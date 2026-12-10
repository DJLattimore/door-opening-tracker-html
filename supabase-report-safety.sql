-- Run in SQL Editor after exporting current data. Do not rerun the legacy setup.
begin;
lock table public.app_state in access exclusive mode;
create schema if not exists door_private;
revoke all on schema door_private from public, anon, authenticated;

create table if not exists door_private.settings (
  id integer primary key check (id=1), meta jsonb not null, employees jsonb,
  expiry_enabled boolean not null default false
);
create table if not exists door_private.report_days (
  day date primary key, report jsonb, revision bigint not null default 1,
  gates jsonb, archived_misses jsonb not null default '{}'::jsonb,
  trashed_at timestamptz, trash_reason text
);
create table if not exists door_private.audit (
  at timestamptz not null default clock_timestamp(), actor uuid,
  day date, action text not null
);
create table if not exists door_private.backups (
  backup_day date primary key, captured_at timestamptz not null default clock_timestamp(),
  snapshot jsonb not null
);
revoke all on all tables in schema door_private from public, anon, authenticated;

-- Seed exactly once, including existing Keep flags. The original shared row is left frozen.
do $$
declare legacy jsonb; old_state jsonb;
begin
  if exists(select 1 from door_private.settings where id=1) then return; end if;
  select data into legacy from public.app_state where id='shared';
  old_state:=coalesce(legacy->'state','{}'::jsonb);
  insert into door_private.settings(id,meta,employees)
  values (1,old_state-'days'-'reportKeepDecisions',legacy->'employees');
  insert into door_private.report_days(day,report,gates)
  select k::date, case when old_state #> array['reportKeepDecisions',k,'keep']='true'::jsonb
    then jsonb_set(v,'{keep}','true'::jsonb) else v end, old_state #> array['gateHistory',k]
  from jsonb_each(coalesce(old_state->'days','{}'::jsonb)) as d(k,v);
end $$;

-- Freeze the legacy endpoint even if old tabs still have working login sessions.
revoke insert, update, delete, truncate on public.app_state from public, anon, authenticated;
create or replace function public.cleanup_door_tracker() returns void
language plpgsql set search_path = '' as $$ begin return; end; $$;
revoke all on function public.cleanup_door_tracker() from public, anon, authenticated;

create or replace function door_private.snapshot() returns jsonb
language sql volatile set search_path='' as $$
  select jsonb_build_object(
    'state', s.meta || jsonb_build_object(
      'days',coalesce((select jsonb_object_agg(day,report) from door_private.report_days where report is not null and trashed_at is null),'{}'::jsonb),
      'gateHistory',(coalesce(s.meta->'gateHistory','{}'::jsonb) -
        array(select day::text from door_private.report_days where gates is null or trash_reason='manual')) ||
        coalesce((select jsonb_object_agg(day,gates) from door_private.report_days where gates is not null and trash_reason is distinct from 'manual'),'{}'::jsonb),
      'archivedDoorMisses',coalesce(s.meta->'archivedDoorMisses','{}'::jsonb) ||
        coalesce((select jsonb_object_agg(j.key,j.value) from door_private.report_days r cross join lateral jsonb_each(r.archived_misses) j),'{}'::jsonb)
    ),
    'employees',s.employees,
    'revisions',coalesce((select jsonb_object_agg(day,revision) from door_private.report_days),'{}'::jsonb),
    'trash',coalesce((select jsonb_object_agg(day,jsonb_build_object('at',trashed_at,'reason',trash_reason,'fileName',report->>'fileName','count',jsonb_array_length(coalesce(report->'flights','[]'::jsonb)))) from door_private.report_days where report is not null and trashed_at is not null and trashed_at>now()-interval '30 days'),'{}'::jsonb),
    'expiryEnabled',s.expiry_enabled
  ) from door_private.settings s where s.id=1
$$;

create or replace function public.door_read_v2(p_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_tracker_user() then raise insufficient_privilege; end if;
  if p_version is distinct from 2 then raise exception 'Reload to update Door Intelligence'; end if;
  return door_private.snapshot();
end $$;

create or replace function public.door_write_v2(p_version integer,p_reports jsonb,p_meta jsonb,p_employee jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare change jsonb; settings door_private.settings; item door_private.report_days;
  target_day date; operation text; new_report jsonb; field text; current_value jsonb;
begin
  if auth.uid() is null or not public.is_tracker_user() then raise insufficient_privilege; end if;
  if p_version is distinct from 2 then raise exception 'Reload to update Door Intelligence'; end if;
  perform pg_advisory_xact_lock(72421,2);
  select * into settings from door_private.settings where id=1;
  for change in select value from jsonb_array_elements(p_reports) loop
    target_day:=(change->>'date')::date;operation:=change->>'op';new_report:=change->'report';
    select * into item from door_private.report_days where day=target_day;
    if coalesce(item.revision,0) is distinct from (change->>'revision')::bigint then
      raise sqlstate 'PT409' using message='Report changed on another device: '||target_day;
    end if;
    if operation='trash' and item.report is not null and item.trashed_at is null then
      update door_private.report_days set trashed_at=clock_timestamp(),trash_reason='manual',revision=revision+1 where day=target_day;
    elsif operation in ('keep_on','keep_off') and item.report is not null and item.trashed_at is null then
      update door_private.report_days set report=jsonb_set(report,'{keep}',to_jsonb(operation='keep_on')),revision=revision+1 where day=target_day;
    elsif operation='restore' and item.report is not null and item.trashed_at>now()-interval '30 days' then
      update door_private.report_days set trashed_at=null,trash_reason=null,revision=revision+1,
        report=jsonb_set(report,'{keep}','true'::jsonb),gates=coalesce(change->'gates',gates),archived_misses='{}'::jsonb where day=target_day;
    elsif operation='upsert' and (item.trashed_at is null or item.report is null) and
      jsonb_typeof(new_report)='object' and jsonb_typeof(new_report->'flights')='array'
      and jsonb_typeof(new_report->'keep')='boolean' then
      if item.report->'keep' is distinct from new_report->'keep' and
        (item.report is not null or new_report->'keep'='true'::jsonb) then
        insert into door_private.audit(actor,day,action) values(auth.uid(),target_day,
          case when new_report->'keep'='true'::jsonb then 'keep_on' else 'keep_off' end);
      end if;
      insert into door_private.report_days(day,report,revision,gates)
      values(target_day,new_report,1,change->'gates')
      on conflict(day) do update set report=excluded.report,gates=excluded.gates,
        revision=report_days.revision+1,trashed_at=null,trash_reason=null,archived_misses='{}'::jsonb;
    else raise sqlstate 'PT409' using message='Report cannot be changed in its current state: '||target_day;
    end if;
    if operation in ('trash','restore','keep_on','keep_off') then
      insert into door_private.audit(actor,day,action) values(auth.uid(),target_day,operation);
    end if;
  end loop;
  for change in select value from jsonb_array_elements(p_meta) loop
    field:=change->>'key';
    if field is null or field in ('days','gateHistory','archivedDoorMisses','reportKeepDecisions') then raise exception 'Reserved field'; end if;
    current_value:=coalesce(settings.meta->field,'null'::jsonb);
    if current_value is distinct from change->'before' then raise sqlstate 'PT409' using message='Tracker settings changed on another device'; end if;
    settings.meta:=jsonb_set(settings.meta,array[field],change->'after',true);
  end loop;
  if p_employee is not null then
    if coalesce(settings.employees,'null'::jsonb) is distinct from p_employee->'before' then
      raise sqlstate 'PT409' using message='Roster changed on another device';
    end if;
    if jsonb_typeof(p_employee->'after') is distinct from 'array' then raise exception 'Invalid roster'; end if;
    settings.employees:=p_employee->'after';
  end if;
  if jsonb_array_length(p_meta)>0 or p_employee is not null then
    update door_private.settings set meta=settings.meta,employees=settings.employees where id=1;
  end if;
  return door_private.snapshot();
end $$;

revoke all on function public.door_read_v2(integer) from public, anon, authenticated;
revoke all on function public.door_write_v2(integer,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.door_read_v2(integer) to authenticated;
grant execute on function public.door_write_v2(integer,jsonb,jsonb,jsonb) to authenticated;

-- Nightly recovery points are private and separate from the live rows, but inside
-- this project. They are not off-site disaster recovery.
create or replace function door_private.maintain() returns void
language plpgsql set search_path='' as $$
declare cutoff date:=(now() at time zone 'America/Chicago')::date-30;
begin
  perform pg_advisory_xact_lock(72421,2);
  insert into door_private.backups(backup_day,snapshot)
  select (now() at time zone 'America/Chicago')::date,jsonb_build_object(
    'settings',to_jsonb(s),'reports',coalesce((select jsonb_object_agg(day,to_jsonb(r)) from door_private.report_days r),'{}'::jsonb))
  from door_private.settings s where id=1 on conflict(backup_day) do nothing;
  delete from door_private.backups where backup_day<cutoff;
  if not (select expiry_enabled from door_private.settings where id=1) then return; end if;
  with moved as (
    update door_private.report_days r set trashed_at=clock_timestamp(),trash_reason='expired',revision=revision+1,
      archived_misses=coalesce((select jsonb_object_agg(f->>'id',jsonb_build_object(
        'id',f->>'id','source','Door Intelligence','date',r.day,'agentId',f->>'agentId',
        'agent',f->>'agentName','flight',f->>'flightNumber','gate',f->>'gate','duration',f->>'opening',
        'action',f->>'action','reason',f->>'reason','followUp',f->>'followUp'))
        from jsonb_array_elements(r.report->'flights') f
        where f->'lateOpening'='true'::jsonb and coalesce(f->>'agentId','')<>'' and coalesce(f->>'id','')<>''),'{}'::jsonb)
    where r.day<cutoff and r.report is not null and r.trashed_at is null
      and r.report->>'keep' is distinct from 'true'
    returning day
  ) insert into door_private.audit(day,action) select day,'expired_to_trash' from moved;
  update door_private.report_days set report=null,revision=revision+1
    where report is not null and trashed_at<=now()-interval '30 days';
end $$;
revoke all on all functions in schema door_private from public, anon, authenticated;

create or replace function door_private.restore_backup_day(p_backup date,p_day date) returns boolean
language plpgsql set search_path='' as $$
declare saved jsonb; written integer;
begin
  perform pg_advisory_xact_lock(72421,2);
  select snapshot #> array['reports',p_day::text] into saved from door_private.backups where backup_day=p_backup;
  if jsonb_typeof(saved->'report') is distinct from 'object' then return false; end if;
  insert into door_private.report_days(day,report,gates)
  values(p_day,jsonb_set(saved->'report','{keep}','true'::jsonb),nullif(saved->'gates','null'::jsonb))
  on conflict(day) do update set report=excluded.report,gates=excluded.gates,trashed_at=null,
    trash_reason=null,archived_misses='{}'::jsonb,revision=report_days.revision+1
    where report_days.report is null or report_days.trashed_at is not null;
  get diagnostics written=row_count;
  if written=1 then insert into door_private.audit(day,action) values(p_day,'restored_from_backup'); end if;
  return written=1;
end $$;
revoke all on function door_private.restore_backup_day(date,date) from public,anon,authenticated;
select door_private.maintain();
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job
where jobname in ('door-tracker-seven-day-cleanup','door-tracker-fourteen-day-cleanup','door-tracker-thirty-day-cleanup','door-report-safety-nightly');
select cron.schedule('door-report-safety-nightly','15 8 * * *','select door_private.maintain();');
notify pgrst,'reload schema';
commit;
