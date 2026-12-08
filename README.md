# Faculty Match allocation workbench

This is a no-sign-in, CSV-in/CSV-out app. Open `index.html` directly in a modern browser; it is packaged to work from a `file://` URL without a local server. It reads selected CSV files in the browser, previews a deterministic allocation, and downloads a new CSV. The app code does not send CSV contents to a server or save them between sessions. If you edit `app.mjs` or `core.mjs`, run `node build-file-site.mjs` to refresh the browser bundle `app.js`.

Student CSV headers: `name,usn,section,email_id,cgpa,mentor_name,placement_mentor_name,phone_number` (CGPA must be from 0 to 10). Faculty CSV headers: `name,email_id,subject,designation_in_department,capacity` (capacity must be a whole number of 0 or more). Volunteer CSV headers: `name,usn,email_id`; volunteer USNs must match the student file. Email fields must use a valid email format; phone numbers must contain 10 to 15 digits. Additional columns are ignored. Files are limited to 5 MB each. The sample records are synthetic; sample emails use the reserved `example.com` domain and phone values are dummy placeholders. `students.csv` has 210 students, `faculty.csv` has three faculty members with capacities 40, 30, and 30, and `volunteers.csv` contains 40 sample volunteers.

The selection flow first excludes the top N department-wide by CGPA (with configurable exact-count or include-all-ties behavior). N can be an exact count or a percentage of the full student roster; a fractional result rounds up. It then selects all eligible volunteers first and fills remaining places with the highest-CGPA eligible students. M can be an exact count or a percentage of students remaining after the top-N exclusion and tie handling; a fractional result rounds up. The selected M are distributed among faculty without exceeding each faculty member's capacity. If eligible volunteers exceed M, eligible student count is below M, or faculty capacity totals less than M, the app reports an error instead of silently changing M.

For the calculation-core checks, run `node --test core.test.mjs` from this folder. No third-party package is required.

This prototype does not parse CVs, save run history, support manual reassignment, or create `.xlsx` workbooks. Teachers download and manage their own CSV files; there is no shared database. See `implementation-plan.md` for milestones and operating limitations.

Faculty allocation offers CGPA balancing, a combined mode that prefers to keep groups mostly within the same section while spreading CGPA ranks across faculty capacities, and a strict mode that keeps every faculty group within one section. The combined mode is selected by default and may mix sections where capacities require it; strict section grouping may fail when capacities cannot cover the selected section sizes. The appearance control has one day mode and one darker charcoal night mode.

## Deploy to Netlify

The site is static and its browser bundle is already built. For a Git-connected Netlify project, publish the repository root with no build command. The three sample CSV files in the repository contain synthetic records and may be publicly downloadable with the site; they are not real personal data. For a manual Netlify Drop deploy, the site itself only needs `index.html`, `styles.css`, and `app.js`.

To refresh the browser bundle after editing `app.mjs` or `core.mjs`, run `node build-file-site.mjs`. Anyone with the site URL can open the tool; teachers do not need Netlify accounts.
