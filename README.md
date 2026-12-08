# Faculty Match allocation workbench

This is a no-sign-in, CSV-in/CSV-out app. Open `index.html` directly in a modern browser; it is packaged to work from a `file://` URL without a local server. It reads selected CSV files in the browser, previews a deterministic allocation, and downloads a new CSV. The app code does not send CSV contents to a server or save them between sessions. If you edit `app.mjs` or `core.mjs`, run `node build-file-site.mjs` to refresh the browser bundle `app.js`.

Student CSV headers: `name,usn,section,email_id,cgpa,mentor_name,placement_mentor_name,phone_number` (CGPA must be from 0 to 10). Faculty CSV headers: `name,email_id,subject,designation_in_department,capacity` (capacity must be a whole number of 0 or more). Volunteer CSV headers: `name,usn,email_id`; volunteer USNs must match the student file. Email fields must use a valid email format; phone numbers must contain 10 to 15 digits. Additional columns are ignored. Files are limited to 5 MB each. The sample records are synthetic; sample emails use the reserved `example.com` domain and phone values are dummy placeholders. `students.csv` has 210 students, `faculty.csv` has three faculty members with capacities 40, 30, and 30, and `volunteers.csv` contains 40 sample volunteers.

The selection flow first excludes the top N department-wide by CGPA (with configurable exact-count or include-all-ties behavior). N can be an exact count or a percentage of the full student roster; a fractional result rounds up. It then selects all eligible volunteers first and fills remaining places with the highest-CGPA eligible students. M can be an exact count or a percentage of students remaining after the top-N exclusion and tie handling; a fractional result rounds up. The selected M are distributed among faculty without exceeding each faculty member's capacity. If eligible volunteers exceed M, eligible student count is below M, or faculty capacity totals less than M, the app reports an error instead of silently changing M.

For the calculation-core checks, run `node --test core.test.mjs` from this folder. No third-party package is required.

This prototype does not parse CVs, save run history, support manual reassignment, or create `.xlsx` workbooks. Teachers download and manage their own CSV files; there is no shared database. See `implementation-plan.md` for milestones and operating limitations.

Faculty allocation offers CGPA balancing, a combined mode that prefers to keep groups mostly within the same section while spreading CGPA ranks across faculty capacities, and a strict mode that keeps every faculty group within one section. The combined mode is selected by default and may mix sections where capacities require it; strict section grouping may fail when capacities cannot cover the selected section sizes. The appearance control has one day mode and one darker charcoal night mode.

## Deploy to Netlify

This repository is connected to Netlify for continuous deployment. The production site deploys from the `main` branch. After a change is committed and pushed to GitHub, Netlify automatically creates a new deploy; check the Netlify project's **Deploys** page to see whether it succeeded.

The site is static and the browser bundle is already built. Netlify's build settings should use the repository root as the base directory, leave the build command blank, and use `.` as the publish directory. No packages or server-side build step are required. If the repository is linked again, choose the existing `priyanshuu-jaiswal/faculty-match` repository and the `main` branch, then confirm those settings.

When changing allocation logic in `core.mjs` or browser interactions in `app.mjs`, rebuild `app.js` from the repository root with `node build-file-site.mjs`. Commit and push the source file and rebuilt `app.js` together so Netlify deploys the updated browser bundle. Run `node --test core.test.mjs` before pushing logic changes. Changes to `index.html`, `styles.css`, or an already-built `app.js` need no separate build command.

Netlify Drop can still be used for a manual deploy, but the Git-connected workflow is the normal way to publish updates. Anyone with the site URL can open this no-sign-in app; teachers do not need Netlify accounts. CSV uploads are processed in the browser and are not sent to the site. The sample CSV files in the repository are synthetic and will be publicly downloadable with the deployed site. Never commit real student or faculty data to GitHub.
