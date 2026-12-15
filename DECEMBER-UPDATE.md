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
- The takeoff video loops on **Welcome**. It starts muted where autoplay is allowed and waits for manual playback if reduced motion is enabled. The original team welcome video remains below it.
