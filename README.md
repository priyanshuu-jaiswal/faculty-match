# Faculty Match allocation workbench

This is a no-sign-in, CSV-in/CSV-out app. Open `index.html` directly in a modern browser; it is packaged to work from a `file://` URL without a local server. It reads selected CSV files in the browser, previews a deterministic allocation, and downloads a new CSV. The app code does not send CSV contents to a server or save them between sessions. If you edit `app.mjs` or `core.mjs`, run `node build-file-site.mjs` to refresh the browser bundle `app.js`.

Student CSV headers: `name,usn,cgpa,section` (CGPA must be from 0 to 10). Faculty CSV headers: `name,id,subject,capacity` (capacity must be a whole number of 0 or more). Volunteer CSV headers: `name,usn`; volunteer USNs must match the student file. Additional columns are ignored. Files are limited to 5 MB each. The sample CSVs are fictional synthetic records, not real student or faculty data. `students.csv` has 210 students, `faculty.csv` has three faculty members with capacities 40, 30, and 30, and `volunteers.csv` contains 30 sample volunteers.

The selection flow first excludes the top N department-wide by CGPA (with configurable exact-count or include-all-ties behavior). It then selects up to M eligible volunteers first and fills the remaining places with the highest-CGPA eligible students. The selected M are distributed among faculty without exceeding each faculty member's capacity. If the volunteer count is greater than M, eligible student count is below M, or faculty capacity totals less than M, the app reports an error instead of silently changing M.

For the calculation-core checks, run `node --test core.test.mjs` from this folder. No third-party package is required.

This prototype does not parse CVs, save run history, support manual reassignment, or create `.xlsx` workbooks. Teachers download and manage their own CSV files; there is no shared database. See `implementation-plan.md` for milestones and operating limitations.

Faculty allocation includes equal group sizes, section balancing, CGPA balancing, and keeping each faculty group within one section. In the last mode, a section can be split among multiple faculty, but faculty groups do not mix sections; there must be at least one faculty member for each selected section, and their combined capacities must cover that section's selected students. The appearance control now has one day mode and one darker charcoal night mode.

## Deploy to Netlify

The `Faculty Match/` folder is a ready-to-drop static site package containing only `index.html`, `styles.css`, and `app.js`. It excludes the sample CSVs. Open [Netlify Drop](https://app.netlify.com/drop), sign in to your Netlify account if you want to manage the deployment there, and drag the whole `Faculty Match/` folder into the drop area. No build command is needed because the app is already packaged. Check the generated `.netlify.app` URL with synthetic CSVs before sharing it.

To refresh the package after changing the source, run `node build-file-site.mjs && cp index.html styles.css app.js "Faculty Match/"`. Then redeploy the updated folder. Anyone with the site URL can open the tool; teachers do not need Netlify accounts.
