# Door Miss Tracker

After deploying the updated site, sign in and open **Employee Management > Door Misses**. Select the historical Excel workbook, check the preview counts, and choose **Save import**. Do not commit the workbook or exported employee history to GitHub.

The import keeps historical incidents and their corrective actions, including Pending / Follow Up, Retraining Requested, and Verbal Coaching. Exact, unique roster-name matches are linked automatically. Use **historical incidents need an employee match** to inspect and link remaining records. Verify identities before linking. Re-importing the same workbook updates matching historical incidents rather than adding them again.

A saved late Door Intelligence flight counts when it has a roster agent assigned. Correcting the flight or changing the assigned agent updates the active count. Assigned misses are kept in the tracker when report days age out. Matching historical and operational incidents are counted together only once when the date, flight, gate and employee agree and the match is unique.

Existing manual counts remain as a floor: employee totals are the higher of linked incidents or the legacy manual count. Door Intelligence shows a warning when you select an employee with three or more recorded misses; it does not block the assignment.

Use the **Concourse** filter in the flight list or Door Miss Tracker. The tracker also filters by corrective action. Unmatched historical records appear in incident results but are not attributed to a profile until linked.
