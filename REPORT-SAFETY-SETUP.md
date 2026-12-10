# Door Intelligence report safety rollout

This update changes how Door Intelligence stores reports. Do not apply it to a live project until the project owner approves the maintenance window and retains a private export. Test the migration on a disposable project or clone first. Backups and the older report data are not included in this package.

1. Export current data from Door Intelligence. Record the visible dates, counts and Keep flags. Back up or export any newer local-only edits before closing old tabs.
2. In your existing Supabase project's SQL Editor, run **supabase-report-safety.sql** as the project owner. This copies the current shared reports to per-date rows, creates a private recovery point, freezes old writes, replaces the old cleanup routine and schedules daily maintenance. It does not import dates absent from the existing database. Do not rerun the original setup or retention SQL afterward.
3. Deploy the site files to GitHub Pages and refresh tabs. Old versions are intentionally read-only against the frozen legacy endpoint. If there is a deployment gap, wait to edit until the new site opens and shows **Saved**. Keep confirms only after the backend accepts it. Same-date conflicts are not merged silently: export any unsaved local edits before reloading and reapplying them.
4. On the disposable test project only, run **report-safety-staging-test.sql**. It uses synthetic dates and rolls back its changes. Also verify the workflow in two refreshed tabs and test the import preview with a workbook that has a different date from the selected date. Verify the migrated production date counts before enabling cleanup.

## Trash and the nightly job

Automatic expiry starts **paused** while you verify the migration. When testing is complete and the team approves cleanup, run:

```sql
update door_private.settings set expiry_enabled=true where id=1;
```

The nightly job keeps a daily recovery point, then moves unkept report days older than 30 Chicago calendar days into Trash. Kept reports never auto-expire. The same setting gates permanent removal of report contents after 30 days in Trash. Manual moves are recoverable from **Door Intelligence → Overview → Report Trash**. Restore marks the report Keep and preserves the report's previous contents. Gate totals and automatically archived assigned misses can remain after an expired report's flight rows are purged.

The audit log is available to the project owner through SQL Editor:

```sql
select at,actor,day,action from door_private.audit order by at desc limit 50;
```

## Recovery points and off-site backups

The migration creates a private first recovery point and schedules nightly snapshots with about 30 days of retention. Check successful runs under **Integrations → Cron**. Check availability without exposing rows:

```sql
select backup_day,captured_at from door_private.backups order by backup_day desc;
```

These are protected from old tabs, but are **not off-site backups**. For separate backup storage, put **report-backup.sh** on an approved private machine and schedule it daily using that machine's scheduler. Set DOOR_BACKUP_DIR to its approved private destination, DOOR_BACKUP_PG_SERVICE to a locally configured PostgreSQL service with read access to the private tracker schema, and DOOR_BACKUP_GPG_RECIPIENT to the recovery key fingerprint. Configure authentication outside this repo. The script encrypts the database dump before it reaches its final destination. Do not commit any reports, keys, credentials, or backups to GitHub. Verify the job, set organizational retention, and test decrypting and restoring into a separate test database. Off-site backups are not configured by running the SQL.

To drill recovery on a disposable database, first verify that the chosen nightly backup includes the desired report and that its date is missing or in Trash. Then run the following with the actual backup date and report date:

```sql
select door_private.restore_backup_day(date '2026-12-10',date '2026-12-03');
```

The helper returns true only when it restored the specified report, and refuses to overwrite an active report. Check the restored day's flight count and Keep flag, and confirm the surrounding dates are unchanged. Never roll back the entire live database just to recover one day.
