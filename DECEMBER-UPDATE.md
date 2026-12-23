# Welcome video, new hires, and door misses

Replace the site files on GitHub Pages with the contents of this release folder. Keep the folder structure, including the new file in `assets/` and the new script in `js/`. This release uses the existing report-safety setup in Supabase; it does not require running SQL again on a working installation.

## Import the source workbooks after the site updates

1. Sign in and wait for the shared tracker to show **Saved**.
2. Open **Employee Management → New Hires**. Choose **Complete New Hire List.xlsx**, review the preview, and select **Save to shared roster**. The importer matches by employee number, sets **New Hire** and **Probation Expiry**, keeps existing profile information, and assigns new profiles to **OPEN**. An employee not listed is unchanged. The workbook does not supply CSM assignments or email addresses.
3. Open **Employee Management → Door Misses**. Choose the historical Door Misses workbook and select **Save import**. Re-importing the same workbook does not add duplicate incidents. Review any unmatched names and link them only after confirming the roster profile. Until then, unmatched incidents are listed but do not add to a profile.

Keep both workbooks off GitHub. Neither is part of this release. The site stores only the relevant imported fields in the signed-in tracker.

## Check the results

- Pending / Follow Up, Retraining Requested, and Verbal Coaching can be filtered under **Door Misses**. Linked incidents and follow-up details also appear in the employee's profile.
- Assign a late opening to a roster employee in **Door Intelligence** to include it in the employee's count. The latest count appears in the profile after the assignment is saved. A manager sees an alert when selecting an agent who already has **3 or more** recorded misses. The legacy manual count remains a floor, not an additional set of incidents.
- Use **Concourse** on either **Door Misses** or **Door Intelligence → Flights → Late Door Openings**.
- The takeoff video is the only video on **Welcome**. It loops, starts muted where autoplay is allowed, and waits for manual playback if reduced motion is enabled.

## Gate Performance

- Choose a daily, 7-day, 14-day or 21-day view ending on the selected Chicago date. Use **Previous period** and **Next period** to move between windows, or keep the all-time gate totals view.
- Filter by gate, CSM Group, Reporting CSM, agent name/ID, or notes. The weekly comparison uses consecutive 7-day blocks ending on the selected date.
- Review misses by employee and open any retained miss to add **Reporting CSM** and **CSM notes**. **Zone CSM** stays separate. Existing reasons, corrective actions, follow-ups and pre-positioning notes are searchable.
- Dates with only saved gate totals are labeled; those totals are excluded when an employee, CSM, or notes filter is applied. The detailed view uses retained Door Intelligence reports, not the separate historical employee workbook.
- No database migration is needed for this feature. Update `index.html`, `css/integrated.css`, `js/app.js`, `js/door-performance.js` and add `js/gate-analytics.js`.
