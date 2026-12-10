-- Run only on a disposable staging project after supabase-report-safety.sql.
-- All fixture writes below are rolled back. No live project credentials needed.
begin;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000001","email":"tracker-test@aa.com","role":"authenticated"}';
do $$
declare a date:=date '1970-01-03'; b date:=date '1970-01-04';
  base jsonb:='{"keep":false,"fileName":"Staging fixture","flights":[]}'::jsonb;
  reply jsonb; rev bigint; backup_date date:=date '1970-02-01';
begin
  if has_table_privilege('authenticated','public.app_state','UPDATE') or
     has_table_privilege('authenticated','public.app_state','INSERT') or
     has_table_privilege('authenticated','public.app_state','DELETE') then
    raise exception 'Legacy database write privileges still present';
  end if;
  if exists(select 1 from door_private.report_days where day in (a,b)) then raise exception 'Fixture dates already exist'; end if;
  perform public.door_write_v2(2,jsonb_build_array(jsonb_build_object('date',a,'op','upsert','revision',0,'report',base,'gates','{}'::jsonb)),'[]',null);
  perform public.door_write_v2(2,jsonb_build_array(jsonb_build_object('date',b,'op','upsert','revision',0,'report',base,'gates','{}'::jsonb)),'[]',null);
  begin
    perform public.door_write_v2(2,jsonb_build_array(jsonb_build_object('date',a,'op','upsert','revision',0,'report',base,'gates','{}'::jsonb)),'[]',null);
    raise exception 'Stale write unexpectedly succeeded';
  exception when sqlstate 'PT409' then null;
  end;
  reply:=public.door_write_v2(2,jsonb_build_array(jsonb_build_object('date',a,'op','keep_on','revision',1)),'[]',null);
  if reply #> array['state','days',a::text,'keep'] is distinct from 'true'::jsonb then raise exception 'Missing Keep confirmation'; end if;
  update door_private.settings set expiry_enabled=true where id=1;
  perform door_private.maintain();
  reply:=public.door_read_v2(2);
  if reply #> array['state','days',a::text,'keep'] is distinct from 'true'::jsonb or
      reply #> array['trash',b::text,'reason'] is distinct from '"expired"'::jsonb then
    raise exception 'Expiry failed to distinguish kept and unkept days';
  end if;
  rev:=(reply #>> array['revisions',b::text])::bigint;
  reply:=public.door_write_v2(2,jsonb_build_array(jsonb_build_object('date',b,'op','restore','revision',rev)),'[]',null);
  if reply #> array['state','days',b::text,'keep'] is distinct from 'true'::jsonb then raise exception 'Trash restore failed'; end if;
  insert into door_private.backups(backup_day,snapshot)
  select backup_date,jsonb_build_object('reports',jsonb_object_agg(day,to_jsonb(r)))
  from door_private.report_days r where day in (a,b);
  if door_private.restore_backup_day(backup_date,a) then raise exception 'Backup restore overwrote an active day'; end if;
  update door_private.report_days set report=null where day=a;
  if not door_private.restore_backup_day(backup_date,a) then raise exception 'Single-day backup restore failed'; end if;
  if (select report->>'keep' from door_private.report_days where day=b) is distinct from 'true' then raise exception 'Other report changed'; end if;
end $$;
rollback;
