# Next Hire: audit and improvement plan

Audited 24 December 2026, at commit `ca544da`. No app code was changed for this audit.

**Progress:** Phases 1 to 8 finished 24 December. The table below shows the numbers from before the fixes.

This is the one list we work from. Each item has an ID and a checkbox, and gets ticked when it is fixed and checked. Code quality, reuse and speed come first (phases 1 to 5). The UI comes after (phases 6 to 8). The design stays as it is: the UI phases fix flaws, alignment and consistency.

It replaces `CODE_AUDIT_REPORT.md`, whose unfinished items are carried over here.

**How to read the evidence**
- **Measured**: I ran it on a separate copy with test data (301 jobs, 1,001 candidates, 3,001 submissions, 121 placements, 120 partners).
- **Seen**: visible in the running app or a screenshot.
- **Code**: read in the source, not reproduced.

## Where things stand

| What | At the start | Target |
|---|---|---|
| Main JavaScript download, first visit (compressed) | 913 KB, every page in one file | About 170 KB (measured in a trial with pages loaded on demand) |
| Jobs a recruiter can reach in the Jobs table | 50 of 251 | All |
| Candidates / placements / partners reachable in their tables | 50 of 1,001 / 20 of 121 / 20 of 120 | All |
| Database queries to load 100 jobs | 102 | 3 or fewer |
| Requests when typing "engineer" in Submissions search | 8 | 1 |
| Database queries each time the server starts | 478 | Only pending migrations |
| Type errors / lint problems in the frontend | 164 / 676 | 0 / 0 |
| Backend type errors | 0 | 0 |
| Automated tests for the app | 0 | Key flows covered |
| Known high or critical package vulnerabilities, production only | Backend 25, frontend 18 | 0, or a written reason |

Size: about 67,700 lines of frontend and 21,100 lines of backend code, plus 44,200 lines in an old copy (`frontend-previous`).

---

## Phase 1: Wrong data, broken features and security

These come first because later phases would otherwise build on faulty behaviour.

### Data and features

- [x] **1.1 Tables hide most records.** Jobs and Candidates load only the first 50, Placements and Partners only the first 20. The table then pages within those, so the rest can't be reached. Exports use the same partial list. *Measured.* `ui/data-grid.tsx`, `Jobs.tsx`, `Candidates.tsx`, `Placements.tsx`, `BusinessPartners.tsx`. Fix: let the server do paging, sorting, filtering and search (with 3.1).
- [x] **1.2 Column filters don't open.** Column menu > Filter closes the menu and shows no filter list. *Seen on Jobs; the shared table is used on 9 pages.* `ui/data-grid.tsx`
- [x] **1.3 "Sort Ascending" and "Sort Descending" do the same thing.** Both just flip the order; choosing Ascending twice sorts descending. *Seen.*
- [x] **1.4 Saved table layouts vanish on refresh.** The app says "saved successfully" but keeps them only in memory. *Seen.*
- [x] **1.5 Jobs and Placements clear filters by themselves.** They pass a new empty filter to the table on every redraw, which resets it. *Code.*
- [x] **1.6 The Application Usage report never stops redrawing.** It used 100% of a processor core while idle. *Measured.* Same cause as 1.5.
- [x] **1.7 The vendor home page always shows zeros.** The query asks for a candidate `email` column that doesn't exist; the error is hidden and zeros are returned. The vendor job board listed 301 jobs while the home page said 0. *Measured.* `dashboardController.ts` (`getVendorStats`)
- [x] **1.8 Vendor lists show "Open Roles ()" and "Candidates ()", with no paging.** The backend sends `total_items` where the page expects `totalItems`. "Applications ()" on the candidate's submissions page looks the same. *Seen.* Fix: one paging format for every endpoint.
- [x] **1.9 Summary cards count one page only.** Submissions shows 50 of 3,001; Interviews shows 20 "Scheduled" of 201. *Seen.*
- [x] **1.10 Job details shows "$NaNk (Estimated)", "N/A/hr", "0-0 Years" and "Assigned to Unassigned"** when values are missing. *Seen.* `JobDetail.tsx:1455`
- [x] **1.11 Candidate onboarding shows the literal words "Job" and "Company"** instead of the real names. *Seen.* `Onboarding.tsx`
- [x] **1.12 Different records share a short ID.** Two jobs and two candidates showed as "#1", because only the last number is kept. *Seen.* `lib/format.ts`
- [x] **1.13 Search is case-sensitive in production for some lists.** Placements, partners and public jobs use `LIKE`, which on Postgres won't match "react" to "React". *Code.*
- [x] **1.14 Job and interview search fail locally with an error.** They use an operator SQLite doesn't have. *Measured.* The shared `likeOp` helper already solves this. The "Run the next-hire app" thread has offered to fix it.
- [x] **1.15 Public job filters widen instead of narrow.** Keyword, location and skills are combined with "or". *Code.* `jobController.ts` (`buildJobSearchWhere`)
- [x] **1.16 The candidate Interviews page makes a request that is refused (403).** *Seen.*
- [x] **1.17 Some new record numbers can collide.** Tickets, and placements in at least one path, are numbered by counting rows, so a deletion can lead to a repeat. *Code.*
- [x] **1.18 Salaries and rates arrive as text on Postgres** for Job, Candidate, Partner and Submission. Placement is already fixed. *Code.*
- [x] **1.19 37 menu items do nothing when clicked.** Mostly Users (13) and Submissions (8). *Code.*
- [x] **1.20 The top search bar and notifications are fake.** Search lists fixed sample items; the "3" badge and its messages are fixed text. *Seen.*

- [x] **1.35 Deleting a job leaves its uploaded file on disk.** *Code, reported by the "Run the next-hire app" thread.*

### AI features (found in the "Run the next-hire app" thread)

- [x] **1.21 Résumé and job description parsing fails**: five of the six Gemini models named in the code no longer exist, and the sixth was overloaded. *Fixed and tested in that thread on 24 December; not committed yet.*
- [x] **1.22 AI job search returns nothing**: it matches all the words as one exact phrase. *Fixed and tested in that thread on 24 December; not committed yet.*
- [x] **1.36 Client bill rates, commissions, AI scores and private notes were sent to candidates and vendors**, and job bill rates and notes to the public job page. The screens mostly hid them, but anyone could read them in the browser's network panel. *Found while testing phase 1.* Fixed for every endpoint at once in `middleware/hideInternalFields.ts`.
- [x] **1.37 Candidates and vendors opening a submission, interview or placement caused refused requests**, and saw an Edit button and staff-only tabs that couldn't work. *Found while testing phase 1.*
- [x] **1.38 Placement cards showed 0 for candidates and vendors** above a table with records. *Found while testing phase 1.*
- [x] **1.39 Searching a full name found nobody**, because first and last name are stored apart. Every word now has to match somewhere in the record. *Found while testing phase 1.*
- [x] **1.40 Vendors could only pick from their first 20 candidates** when submitting to a job. *Found while testing phase 1.*
- [x] **1.23 AI candidate search works without its explanation text.** *Confirmed on the Mac with a real search after 1.21 was fixed.*
- [x] **1.24 The Gemini key is sent in the web address of each request**, where logs can capture it. Send it in a header. *Open.* `aiParsingService.ts:90, 154`

### Security

- [x] **1.25 Job search shows other recruiters' jobs.** Typing a search replaces the "my jobs" restriction: 251 permitted jobs became 301 results. *Measured, with the operator from 1.14 swapped so it runs locally.* `recruiterController.ts` (`listJobs`) The "Run the next-hire app" thread has offered to fix it.
- [x] **1.26 A recruiter with no jobs sees company-wide totals.** A leftover "temporary fix" falls back to everything. *Measured.* `dashboardController.ts`
- [x] **1.27 Any signed-in user can make the server open other web addresses.** The file preview accepts a full URL; a candidate login read an internal page. *Measured.* It should accept only stored files the user is allowed to see. `fileController.ts`, `storageService.ts`
- [x] **1.28 File lookups don't check ownership**, and locally stored uploads are public to anyone with the link. *Code.*
- [x] **1.29 The database is open to the whole internet** on its port in the deployment setup, protected only by its password. *Code; I haven't checked the live account.* `infrastructure-stack.ts:41, 67` *Setup change prepared after your go-ahead; it takes effect at the next deployment.*
- [x] **1.30 Login tokens are printed to the browser console**, among 63 leftover console calls. *Code.* `AuthContext.tsx`
- [x] **1.31 Login tokens fall back to a known default secret** if the setting is missing. The server should refuse to start. *Code.* `jwt.ts`
- [x] **1.32 Sign-up codes use a predictable random generator**, and the fixed test code isn't blocked in production. *Code.* `otp.ts`
- [x] **1.33 Vulnerable packages.** Update in small steps. `xlsx` has no fix on npm and needs replacing or its vendor's build.
- [x] **1.34 Request limits are wrong in both directions.** All pages share 100 requests per 15 minutes per IP address, so an office on one connection can be locked out after about 30 page views. Login has no stricter limit of its own. *Code.*

## Phase 2: Loading speed

- [x] **2.1 Load each page on demand.** One change in `App.tsx`; the trial cut the main file from 913 KB to 170 KB compressed.
- [x] **2.2 Load export tools only when Export is clicked.** PDF and Excel code is about 700 KB uncompressed. `utils/exportData.ts`
- [x] **2.3 Load charts, flow diagrams and drag-and-drop only where used.** About 450 KB uncompressed.
- [x] **2.4 Fetch cities from the server for the chosen state.** Opening a city list downloads every city in the world: 2.2 MB compressed.
- [x] **2.5 Stop refetching on every visit.** TanStack Query is installed but never used. Going Jobs > Candidates > Jobs loads Jobs twice. Use it for all lists and details, with a short cache.
- [x] **2.6 Wait for typing to pause before searching** (about 300 ms), and cancel outdated requests. Jobs, Candidates and Placements also lack protection against a slow old answer replacing a new one.
- [x] **2.7 Load fonts with the page**, not through two chained stylesheet imports. `index.css`
- [x] **2.8 Show page-shaped placeholders while loading.** Only 2 files use them today; 44 use spinners.
- [x] **2.9 Split the giant pages** so typing in one field doesn't redraw everything. `JobDetail.tsx` alone holds 49 separate pieces of state.
- [x] **2.10 Add a size check to the build** so the download can't creep up again.
- [x] **2.11 Found on the way: rescheduling a task could save the day before** in India's time zone, and the dashboard calendar showed yesterday until 5:30 AM. Dates now keep the day that was picked.
- [x] **2.12 Found on the way: the sourcing funnel showed "0 years" for every candidate**, and an empty stage menu for older submissions.
- [x] **2.13 Found on the way: the job page's "Personalization" button opened an empty window**, and the menu entry did nothing on four other pages. Removed where there is nothing to set.
- [x] **2.14 Found on the way: "Revenue Generated: Mixed"** for a partner with no placements. It shows $0 now.

*Result: the first download went from 851 KB to 172 KB compressed, and the build now fails if it passes 200 KB. The city list no longer downloads 2.2 MB. The job page went from 3,205 lines to about 700, and its tasks panel (4.20) is now one shared version on six pages.*

## Phase 3: Server and database speed

- [x] **3.1 One standard list endpoint**: page, size, sort, filters and search in; rows and total out, in one format. Needed for 1.1, 1.8 and 1.9. Every list now reads its page, size and search the same way.
- [x] **3.2 Count submissions in one query, not one per job.** Affects recruiter and vendor job lists. Done for candidate counts too.
- [x] **3.3 Send only what a list shows.** 100 jobs weigh 368 KB and 50 candidates 251 KB, mostly full descriptions, bios and work history. 100 jobs: 371 → 139 KB; 50 public jobs: 163 → 60 KB; 50 candidates: 251 → 109 KB. Rows carry the first 300 characters of long texts.
- [x] **3.4 Don't read AI vectors for lists.** They are fetched from the database, then thrown away.
- [x] **3.5 Run dashboard counts together.** The recruiter home runs 16 queries, mostly one after another. Done with 1.26: 14 queries, sent together.
- [x] **3.6 Join instead of passing long ID lists** in Submissions and dashboard queries.
- [x] **3.7 Replace start-up table changes with real migrations.** Every production start alters tables, and failures are only logged. Changes are numbered files in `next-hire-backend/src/migrations`, applied once per database. A failed change stops the start, so a deployment keeps the previous version.
- [x] **3.8 Add indexes** for job owner (`assigned_to`) and default sort dates. Add Postgres text-search indexes for "contains" searches.
- [x] **3.9 Send emails and AI work in the background** so screens don't wait for them. Interview and password-reset emails, and preparing jobs and candidates for AI search. Reading an uploaded file and the sign-up code still make the person wait, because the page shows their result.
- [x] **3.10 Use database transactions for multi-step saves.** Only one place does today. Sign-up, adding and deleting candidates, résumés, skills, scheduling interviews, hiring and placements.
- [x] **3.11 Review server size.** The setup gives the app a quarter of a CPU and 512 MB. Checking a password alone takes about 0.2 seconds on a full CPU, so I estimate close to a second on the live server. Recommended when you next deploy: 1 CPU and 2 GB. It raises the AWS bill, so it is left for you to decide.
- [x] **3.12 The notifications list was fetched again on every page change** (found on the Mac).
- [x] **3.13 "Forgot password" revealed whether an email has an account**, through its reply and its timing.
- [x] **3.14 Résumé, interview and placement saving existed twice** with small differences; each is now one shared piece of code.

## Phase 4: One shared version of every element

Counts cover pages and feature components.

| Element | Today | Shared version |
|---|---|---|
| [x] **4.1 Tables** | `DataGrid` on 9 pages, 13 hand-built tables in 11 files, 5 raw tables | One `DataTable`: server or local data, sort, filter, columns, layouts, selection, fixed header |
| [x] **4.2 Paging** | 6 hand-built versions, 2 "Load more" styles, an unused component | One `Pagination`, always "1–25 of 251" |
| [x] **4.3 Search bars** | About 28, with 3 behaviours: live, Apply button, Enter | One `SearchInput` with icon, clear button and delay |
| [x] **4.4 Filters** | About 35 "All…" dropdowns, each built separately | One `FilterBar` with active-filter chips and Clear all, kept in the page address |
| [x] **4.5 Form fields** | 316 inputs, 198 dropdowns, 312 + 101 labels in two styles; the form system is used in 2 files | One `FormField` set: label, required mark, help, error |
| [x] **4.6 Date fields** | 33 browser date boxes in 16 files, plus calendar pop-ups | One `DatePicker` and `DateRangePicker` |
| [x] **4.7 Summary cards** | Copied on 7 pages; at least 4 looks | One `StatCard` and `StatCardGrid` |
| [x] **4.8 Status chips** | 215 badges; colours defined page by page | One `StatusBadge` with a single colour map |
| [x] **4.9 Page headers** | 14 title styles | One `PageHeader`: title, count, subtitle, actions |
| [x] **4.10 Detail page headers and tabs** | 6 detail pages, several tab styles | One `DetailHeader` and one `PageTabs` |
| [x] **4.11 Toasts** | Two systems at once: 153 calls in one, 205 in the other | One system, one position, one wording style |
| [x] **4.12 Tooltips** | 26 styled, 8 browser-default, many icon buttons with none | One `IconButton` that requires a label and shows it as a tooltip |
| [x] **4.13 Dialogs** | 75 in 34 files, over 12 width styles | One `FormDialog` with small, medium and large sizes |
| [x] **4.14 Confirmations** | One shared version, used in 15 files | Keep it; use it for every delete |
| [x] **4.15 Buttons** | 565 shared, 69 raw; main actions are green, blue or gradient | Fixed variants: main, secondary, quiet, danger, icon |
| [x] **4.16 Export menu** | Shared logic on 3 pages, copies on others | One `ExportMenu` everywhere |
| [x] **4.17 Row and page action menus** | 46 menus built by hand | One `ActionMenu` |
| [x] **4.18 Empty, loading and error states** | Shared empty state in 10 files, page loader in 5, 105 separate spinners | One set of three, used everywhere |
| [x] **4.19 Avatars and initials** | Rebuilt in about 9 files | One `UserAvatar` |
| [x] **4.20 Tasks (To-dos)** | Add, reassign and filter copied across 5 detail pages | One `TasksPanel` |
| [x] **4.21 Sidebar** | Three sidebars; the same link code repeated | One `Sidebar` with a menu per role and a shared `NavItem` |
| [x] **4.22 Banners and AI panels** | Styled one by one | One `Banner` and one `AiPanel` |
| [x] **4.23 Accordions, progress, switches, checkboxes, sliders** | Mostly shared; 22 raw inputs remain | Replace the raw ones |
| [x] **4.24 Dates, money and names** | Local copies on over 15 pages, though `lib/format.ts` exists | Use the shared functions only |

**Also here**
- [x] **4.25 One set of data hooks** to replace the repeated list, stats and detail logic in the domain hook files (with 2.5).
- [x] **4.26 One place for colours, spacing, icon sizes and text sizes.** 4,946 colour classes are written directly in pages, against 215 uses of the theme.
- [x] **4.27 A private preview page showing every shared element and state**, so changes are checked in one place.

*Result: every element above now has one shared version in `components/shared` or `components/ui`, and `/preview` shows all of them while developing. The three sidebars are one, with the menus in `config/navigation.ts`. Neutral text, line and background colours come from the theme; accent colours inside single pages are finished in 7.9 and 7.10. All 39 server tests pass on both databases, about 170 browser checks pass, and every page opens without errors for recruiter, candidate and vendor.*

*Found and fixed on the way: finding a record by its ID led to a page that didn't exist; three buttons on the candidate page did nothing; row selection boxes looked like radio buttons; the pinned Actions column let other headings show through; deleting tasks, users, roles and events asked for no confirmation.*

**Where each main page changes**

| Page | Table | Paging | Search/filter | Cards | Forms/dialogs | Tasks |
|---|---|---|---|---|---|---|
| Jobs | yes | yes | yes | yes | yes | |
| Candidates | yes | yes | yes | yes | yes | |
| Submissions | list | yes | yes | yes | yes | |
| Interviews | list | yes | yes | yes | yes | yes |
| Placements | yes | yes | yes | yes | yes | |
| Business Partners | yes | yes | yes | yes | yes | |
| Task Planner | list | yes | yes | yes | yes | yes |
| Tickets | list | yes | yes | yes | yes | |
| Candidate Search, Search Jobs | list | yes | yes | | yes | |
| Vendor Jobs, Vendor Candidates | list | yes | yes | | yes | |
| Job Search, Marketplace, My Jobs | list | yes | yes | yes | | |
| Six detail pages | small | | yes | yes | yes | five of six |
| Users, Roles, Permissions, Usage | yes | yes | yes | yes | yes | |
| Add Job, Profile, Sign-up, Settings | | | | | yes | |

## Phase 5: Code health

- [x] **5.1 Remove unused code.** 20 files (3,655 lines) are never loaded, including `Calendar.tsx`, `TimeSheets.tsx` and `useRecruiter.ts`. Keep any that phase 4 will use, such as `pagination.tsx`. *Also 20 unused packages.*
- [ ] **5.2 (your decision) Decide on `frontend-previous`** (44,200 lines). I recommend removing it; Git keeps the history.
- [x] **5.3 Break up the largest files.** `JobDetail` 3,189 lines, `MyProfile` 2,377, `AddNewJob` 2,199, `SubmissionDetail` 1,721, `CandidateDetail` 1,665; on the server, `recruiterController` 1,853. *All pages of the working app are split into parts of the shared elements. Still long: User details, Mapping Builder, Communication Manager and Settings, which only show sample data (5.11), and three server files.*
- [x] **5.4 Fix the 164 type errors, then turn on strict checking.** The build ignores them today.
- [x] **5.5 Replace about 555 uses of `any`** with real types, starting with shared code. *None left in either app.*
- [x] **5.6 Clear lint problems and check them on every change.** 34 are effect-dependency warnings that can hide real bugs. *`npm run check` in each app runs types, lint and tests; none reports a problem.*
- [x] **5.7 Add tests** for sign-in, permissions, list endpoints, shared elements and the main hiring flow. *20 tests in the web app, 13 on the server. The server tests start their own server with a temporary database, so they never touch real data.*
- [x] **5.8 One error-handling style on the server.** Hidden errors caused 1.7.
- [x] **5.9 One lock file per app.** Both have npm and Yarn files; the frontend also has Bun.
- [x] **5.10 Correct the docs.** They name the wrong port and database, and the two deployment setups disagree on the Node version. `AI_SEARCH_ARCHITECTURE.md` still lists retired Gemini models. Ignore `database.sqlite` in Git. *One start guide in `README.md`. Both deployments now ask for Node 22; not tried on AWS.*
- [x] **5.11 Decide what to do with sample-data pages.** These look real but save nothing: Users, Roles, Permissions, Email Center, Communication Manager, Reports, My Relationships, Mapping Builder, Event Manager, Event Binding, Sourcing Funnel, Application Usage, AI Workbench and Org Hierarchy. For each: connect, label as sample, or hide. *Every one of these pages now says at the top that it shows sample data and saves nothing.*
- [ ] **5.12 (your decision) The country, state and city list has a GPL-3.0 licence.** This can matter if you ever hand the app's code to someone else. The browser still receives its country names. Replacing it with a freely licensed list removes the question.
- [x] **5.13 Buttons and settings that do nothing**: notification and privacy choices in My Profile, and several buttons in My Relationships, Event Binding, Email Center and Settings (with 5.11). *The notification and privacy choices are gone, because nothing read them.*
- [x] **5.14 Candidate tasks and to-dos show sample data.** Tasks can't be linked to a candidate yet. *The sample tabs are gone from the candidate page. Real candidate tasks would be a new feature.*
- [x] **5.15 Server development tools have 7 known vulnerabilities rated high** (not part of the running app). *All come from `tar`, which only unpacks the SQLite package during installation. There is no fixed SQLite package yet.*
- [x] **5.16 Clearing a field didn't save.** The old value came back after a refresh.
- [x] **5.17 Editing from a list could replace a long text with its shortened version.**
- [x] **5.18 Candidates and vendors could receive commission figures and internal remarks** of their placement. The page hid them, but the server sent them.
- [x] **5.19 A deleted or changed note stayed visible** in the summary of interviews and submissions.
- [x] **5.20 The collapsed sidebar opened again on every page change.**
- [x] **5.21 The date picker showed its month and year twice.**
- [x] **5.22 A candidate's Interviews tab was always empty.**
- [x] **5.23 The home calendar left out events outside its fixed hours.**
- [x] **5.24 Interviews couldn't be scheduled from the submission page.**
- [x] **5.25 My Jobs and Job Search said "nothing found" when loading had failed.** They now say so and offer to try again.
- [x] **5.26 The same skill could be added twice** when typed in another case.
- [x] **5.27 Exported CSV files could run text from a record as a formula** when opened in a spreadsheet.
- [x] **5.28 The chat button hid its own icon.**
- [x] **5.29 Table text fell back to the heading font.** (Part of 6.11.)

---

## Phase 6: UI flaws

The look stays the same. Screenshots are in the project's `audit/screenshots` folder.

- [x] **6.1 Collapsed sidebar icons are cut off.** The highlight is 16 px wide around a 20 px icon, so the sides are clipped. Give each item a 32 px square with a centred icon.
- [x] **6.2 Two active styles in one sidebar.** Main links use a gradient with an arrow, quick actions a flat brighter green. Icons are 20 px in one group and 16 px in the other.
- [x] **6.3 "Search Candidates" is cut to "Search Cand…"** by its AI badge, and the badge text is too small to read.
- [x] **6.4 The chat button covers content**: paging, row actions and Apply buttons. Reserve space or let it be moved.
- [x] **6.5 The Salary column on Jobs is cut to two letters** behind the fixed Actions column at 1440 px.
- [x] **6.6 Tables are wider than most laptops.** Jobs needs about 1,780 px and has 974 px on a 1280 px screen. Choose better default columns.
- [x] **6.7 Phones: pages scroll sideways** by 195 to 278 px on Jobs, Candidates and Submissions, and the Actions column covers job titles.
- [x] **6.8 Page titles sit in different places and sizes.** 24 px on 26 screens, 30 px on 20; the starting position varies by up to 48 px because some pages add extra padding.
- [x] **6.9 Mixed control heights in one row.** Jobs has 36 px and 40 px buttons side by side; tables add 32 px.
- [x] **6.10 Main buttons change colour.** Green on most pages, blue on Tickets, Templates and Event Binding.
- [x] **6.11 Two fonts in one table row.** Text is Poppins while chips are Roboto Slab. Choose one rule for data.
- [x] **6.12 Status text differs**: "active", "Active", "full_time", "permanent". Use one readable format.
- [x] **6.13 Icon buttons without names.** Some have no tooltip and no label for screen readers.
- [x] **6.14 Partner rows show stray commas** where the location is empty, and email and phone icons with nothing behind them.
- [x] **6.15 An unknown Settings tab opens a blank page.** Send people to the first tab.
- [x] **6.16 Mapping Builder buttons spill out of their panels.**
- [x] **6.17 Organisation chart: "Drag to reorganize" is repeated on every row**, squeezing the names.
- [x] **6.18 "No matching records" can sit off-screen in wide tables**, so a search with no results looks blank. Seen on Jobs on the Mac.
- [x] **6.19 The "Overview" and "Sourcing Funnel" tab labels overlap** on the job page at about 1,024 px wide.
- [x] **6.20 A dialog on the job page has no description for screen readers.** Check every dialog.
- [x] **6.21 Dropdowns block clicks until their closing animation ends** (seen on Add New Job).
- [x] **6.22 Empty rows and labels on detail pages**: blank phone and location rows, "Not specified" shown twice without saying of what, raw values such as "full time" and "onsite" (with 8.6).
- [x] **6.23 The search on Submissions gets very narrow** at about 1,024 px wide.
- [x] **6.24 Card headings differ in size and colour** between and within detail pages.
- [x] **6.25 The first row under the tabs sits closer on some detail pages than on others.**
- [x] **6.26 The Jobs table shows white square corners outside its rounded border.**
- [x] **6.27 At about 1,024 px, header buttons wrap and the last tabs are cut off** on job, candidate, interview, placement and partner pages; "Total Submissions" is shortened on Jobs.
- [x] **6.28 The same tab has different names**: "Todos" on Interviews, "ToDos" on a job, "Tasks" elsewhere.
- [x] **6.29 An empty Skills card on the candidate page**, and "Not specified expected" in its header.
- [x] **6.30 The Candidate card on a submission has a mail icon.**
- [x] **6.31 The pencil in the Candidates list opens the edit form.** Found on the way.
- [x] **6.32 Job Marketplace shows the real number of applicants, and no more "0-+ years exp".** Found on the way.
- [x] **6.33 The interview page shows its number, such as INT-0002, not part of an internal code.** Found on the way.
- [x] **6.34 On the job form, a red message goes away once its field is put right.** Found on the way.
- [x] **6.35 Search Jobs and Candidate Search keep their results when going back from a result.** Found on the way.
- [x] **6.36 Candidates no longer read "Expenses Paid: No" as a job's description.** Found on the way.
- [x] **6.37 On the hiring board, a candidate can be dropped on a stage that already has many people.** Found on the way.
- [x] **6.38 Permissions, Roles, Org Hierarchy, Integrations and AI Workbench have a title with their main button beside it.** Found on the way.
- [x] **6.39 On phones, the cut-off search bar at the top is now a search button.** Found on the way.
- [x] **6.40 The chat assistant opens from the top bar, so it never covers the page.** Found on the way.

## Phase 7: Consistent elements and better use of space

- [x] **7.1 One page layout**: header, cards, toolbar, content, always in the same position.
- [x] **7.2 Shorter summary cards.** On Jobs, the table starts 317 px down and only 8 rows fit on a laptop screen. Use the compact Candidates card everywhere.
- [x] **7.3 One table toolbar**: search always visible, then filters, columns, layouts and export. Search is hidden behind the filter icon today.
- [x] **7.4 Better saved layouts.** One dropdown instead of a second row; remembered per person and page; a default; "Update" and "Save as new"; the last one reopens.
- [x] **7.5 Comfortable and compact row heights**, 25 rows by default (Partners and Users show 5), header stays visible.
- [x] **7.6 Bulk actions appear when rows are selected.** Selecting a candidate offers nothing today.
- [x] **7.7 Tooltips on every icon button and shortened text**: one or two words, the same delay, also shown on keyboard focus. Nothing essential only in a tooltip.
- [x] **7.8 Same position, length and wording for toasts**, clear of the chat button, with Undo where possible.
- [x] **7.9 Same chips everywhere**: size, shape, colour meaning.
- [x] **7.10 Three icon sizes** (16, 20, 24 px) instead of more than 8, and one icon per meaning. Candidates and Interviews share an icon, as do Dashboards and Reports.
- [x] **7.11 Dialog sizes, button order and spacing** the same everywhere.
- [x] **7.12 Keyboard and contrast check** on every shared element.
- [x] **7.13 Check at 1280, 1440 and 1920 px**, and on a phone.
- [x] **7.14 Found on the way:** settings tabs shared each other's saved table layouts; deleting layouts could not be taken back; checkboxes on tables without any action for them; closing a dialog lost the keyboard position; the star in Email Center did nothing; the AI writer's description box vanished after one letter; report charts did not use the width of a large screen.
- [x] **7.15 Found in the check on the Mac:** a vendor could submit another vendor's candidate by its id; the back arrow always went to the list instead of the previous page; Edit Job lost the country (codes and names were mixed; existing data is converted); one busy moment at the AI service left candidates unscored (it now retries, and the Sourcing Funnel offers "Get scores" for the missing ones); texts overlapped at 1024 px; vendors and candidates could open recruiter pages such as Settings by address.

## Phase 8: The right information for each person

These are my recommendations, not findings. Please correct them where your users work differently.

| Person | Needs first | Change |
|---|---|---|
| **Recruiter** | Today's interviews, submissions waiting for review, jobs with no recent activity, overdue tasks | Home: replace general totals with "needs action" counts that open the filtered list. Shrink the empty calendar. |
| **Vendor** | Open roles they can fill, status of their submissions, slots left per job, placements | Home: correct the zeros (1.7) and show status changes. Use a compact list; the job board is over 5,000 px tall for 20 jobs. |
| **Candidate** | Application status, next interview, missing profile details, matching jobs | Add a Home link to the menu. Show the next step per application. Merge "My Applications" and "My Submissions", which overlap. |
| **Client company** | Candidates to review, interviews, open positions | A client menu exists in the code but isn't connected. Decide if clients will sign in. |

- [x] **8.1 Recruiter home**: interviews today, applications to review, quiet jobs (no news in 14 days) and overdue tasks. Each number opens the matching filtered list.
- [x] **8.2 Vendor home**: open roles, submissions in progress, interviews and placements, with the newest roles to fill. The job board went from over 5,000 px to about 1,400 px tall.
- [x] **8.3 Candidate home**: next interview, open applications with the next step, offers, missing profile details and matching jobs. "My Applications" and "My Submissions" are one page.
- [x] **8.4 Client access**: clients can't sign in today, so the unused client menu was removed. Client sign-in would be a new feature.
- [x] **8.5 Default columns**: every table fits at 1280 px. Less used columns start hidden and are one click away under Columns. In Jobs, Status now comes right after Title.
- [x] **8.6 Detail pages**: key facts and the next action are at the top, empty fields are left out, unknown figures show a dash instead of "N/A" or "$0".
- [x] **8.7 Recruiter home counts placements from hired submissions**, not from the Placements page.
- [x] **8.8 Vendors are shown by contact person or company**, no longer as "Vendor_demo".
- [x] **8.9 "Company News" removed**: it was general news. Hiring news stays, named as such.
- [x] **8.10 One job search**: Job Marketplace and My Jobs are part of Find Jobs; old addresses still work.
- [x] **8.11 The assistant "Maya" is now called a guide**, answers questions about finding your way, differs per role, and says so when it has no answer.
- [x] **8.12 The "Internal Job Description" stays with recruiters.** Job pages tell the recruiter when there is no external description yet. Easy to undo if you want candidates to see it.
- [x] **8.13 Saved jobs are kept** per candidate, with a "Saved" filter.
- [x] **8.14 Found in the phase 7 check on the Mac:** vendors and candidates could request every business partner with tax id, revenue and notes; deleting a candidate left the résumé file behind; search and job form pages opened for vendors and candidates by address; the vendor's candidate card was 3 px too wide on phones; the Actions column covered Status in Jobs at 1024 px.
- [x] **8.15 Interview score and feedback were visible to the candidate.** They are for recruiters now; a public note is the way to share feedback.

**References used:** [Carbon tooltip guidelines](https://carbondesignsystem.com/components/tooltip/usage/) (7.7), [Basis saved views](https://design.basis.com/patterns/saved-views) (7.4), [LogRocket data table practices](https://blog.logrocket.com/ux-design/data-table-design-best-practices/) (6.5, 7.5).

---

## Final audit: everything checked again

**Security.** All 176 server addresses were tried as each role and signed out. Only the public job list, job pages and locations answer without signing in, and no role reached another's records.

**Speed.** First load is 164 KB (limit 200). Every page has its data in about 0.3 s locally, asks for nothing twice, and lists answer in under 20 ms.

**Screens.** Every page for every role at 390, 1024, 1280 and 1440 px, including sign-in, sign-up, code and password pages.

- [x] **9.1 Forms that existed several times share one version:** add/edit dialogs (candidates, vendor pool, users, roles, permissions, notes) and the sign-in and sign-up pages. Copied code is down to 0.13%.
- [x] **9.2 The vendor pool said "Candidate added" and closed even when saving failed.**
- [x] **9.3 Sign-up cut names of three or more words**, and a new account was greeted by its email name.
- [x] **9.4 Phone numbers with spaces, landlines and extensions were refused.**
- [x] **9.5 "View Job Details" gave candidates and vendors an error.** It opens the public job page, where a vendor now gets "Submit a candidate" instead of an Apply button that always failed.
- [x] **9.6 Candidates and vendors saw buttons that could only fail** (add note, upload, full profile). Those are for recruiters now.
- [x] **9.7 Job profitability showed "Net Margin" twice with different numbers.** The first is now "Operating Margin".
- [x] **9.8 The code page** named the wrong expiry, linked to a missing page, and said "check your email" when sending had failed.
- [x] **9.9 Phones:** filters fold behind a "Filters" button so the list is in view; a task's delete button no longer runs off the card.
- [x] **9.10 "Match my skills"** asks for skills first when there are none, and matches whole skills ("C" no longer finds React). One-letter skills such as C and R can be added.
- [x] **9.11 From the check on the Mac:** back arrow keeps its size beside long titles, Status is in view on Placements at 1024 px, the vendor's Placements number opens the list, placement and interview pages have a main button, empty people on a job are left out.
- [x] **9.12 Screen readers:** main areas, account button, task checkboxes and vendor link colours.
- [x] **9.13 Any recruiter account could list every partner in full**, tax id included, through the client list of the job form. That list gives only names now. A client's activity, jobs, revenue and contact changes are for the recruiters who look after it.
- [x] **9.14 The job form offered only the first 100 clients.** It has all of them now, with a search box.

## Experience: loading and messages (25 December 2026)

- [x] **10.1 Shimmer placeholders** in the shape of what is coming: tables, cards, forms, tabs and record pages. They wait a moment before showing, so quick pages don't flash.
- [x] **10.2 One circular loader** in every button, search box, picker and upload, and around the logo while the app starts.
- [x] **10.3 Tables keep their rows while refreshing**, with a thin moving line under the toolbar.
- [x] **10.4 No false zeros.** Totals and counts shimmer until the real number arrives.
- [x] **10.5 One look for all toasts:** a coloured icon and edge per type, room for a longer explanation, an Undo button and a close button.
- [x] **10.6 Bulk changes count up in one toast** ("3 of 12 jobs updated"), which then becomes the result.
- [x] **10.7 Less motion** for people who ask for it on their device: the shimmer stops and the circle turns slowly.
- [x] **10.8 Found on the way:** delete buttons are a darker red so their text is easier to read, and "Page not found" has a heading for screen readers.
- [x] **10.9 Every role checked:** all pages of recruiters, candidates and vendors, and the sign-in page, on desktop and phone.
- [x] **10.10 Closing a toast closed the form behind it** and lost what was typed. The form stays open now.
- [x] **10.11 On phones toasts come from the top**, so they never cover a form's buttons.
- [x] **10.12 Pages no longer jump when loading ends.** Home remembers the size of each part from the last visit; a first visit can still move a little.
- [x] **10.13 No "Nothing here" before the answer is in** (a client's activity, jobs and figures; the calendar on Home).
- [x] **10.14 Older unused files are kept** for features still to be built, as decided on 25 December. `next-hire-frontend/parked-files.json` lists them, and the code check skips what is on that list. Take a file off when its feature is built. `frontend-previous` stays for reference.
- [x] **10.15 A candidate can change the notes of their own interview only.** The server accepted any interview's id.
- [x] **10.16 AI matching for a job is for the recruiters on that job**, like the rest of the job.
- [x] **10.17 What happened with a candidate on a job is for that job's recruiters.** Every recruiter still sees the profile. Applications, notes, interviews and feedback show only for jobs they are on; for the rest the page gives only a number.
- [x] **10.18 Everyone on a job can edit and delete its interviews and send reminders,** the primary recruiter and account manager too. The same rule now covers adding a placement.
- [x] **10.19 Home and Jobs glide instead of jumping** when loading ends on a first visit, and number cards remember their height on every page.
- [x] **10.20 Only a job's creator and assignee can assign it to someone else.** Anyone else on the job could make it theirs and then delete it.
- [x] **10.21 A candidate's header counts all their submissions,** and a table's placeholder has the exact height of the real toolbar and title row.

### Access and security, phase 1 (shared access component)

Full plan: https://claude.ai/artifact/EpPh7R9FK6LQX8BcTntmz9

- [x] 11.1 One table says who may do what (backend `src/access/rules.ts`). Every route names its rule through `accessRouter`; without one the code doesn't compile, and lint refuses the plain Express router in route files. All 176 routes are moved over.
- [x] 11.2 Signing up with the email of a candidate a vendor added no longer removes that candidate. The person takes the profile over after confirming the email.
- [x] 11.3 Changing or resetting a password ends all earlier sign-ins. The device that changed it stays signed in (database change `0007`).
- [x] 11.4 A suspended account stops working at once, not after up to 15 minutes.
- [x] 11.5 Asking for or entering a sign-in code gives the same answer whether or not the email has an account. Sign-up still says when an email is taken.

Found by trying the 60 routes left out of the first search, and by the check on the Mac:

- [x] 11.6 Someone could sign up again with a person's unconfirmed email and have their own password take effect once that person entered the code. The code now counts only together with the sign-up it belongs to.
- [x] 11.7 Job lists and AI job search showed the internal description and bill rates of other recruiters' jobs. The shared answer filter now removes them everywhere, and the internal text is only searched on your own jobs.
- [x] 11.8 A web page could be uploaded as a "profile picture" and was then served as a page. Files are now named after what they are.
- [x] 11.9 The current password could be guessed without limit from an open session. Ten wrong tries now mean a 15 minute wait.
- [x] 11.10 Bulk changes show one message: what worked, what didn't and why, with Undo only when it can work.
- [x] 11.11 The sign-in page says when a sign-in has ended.
- [x] 11.12 AI requests have their own limit (100 per account in 15 minutes, `AI_RATE_LIMIT_MAX`), so one account can't use up the AI allowance.

### Access and security, phase 2 (jobs, submissions, interviews, placements, notes and files)

- [x] 12.1 The shared table now also says whose records each role may use ("only on their own"). The record is looked up and checked before the route runs, so the separate checks in the job, submission, interview, placement, client and to-do code are gone. Opening a stored file follows the same rules.
- [x] 12.2 A private note only reaches the person who wrote it. Colleagues on the same job were sent it too.
- [x] 12.3 Only the author can change or delete a note, on the server and on screen.
- [x] 12.4 An edit saves only the listed fields of a job, placement or client (backend `src/access/fields.ts`), so notes, files or an owner can't be slipped in.
- [x] 12.5 Only recruiters can be put on a job, team, interview, client or to-do.
- [x] 12.6 A candidate's résumé downloads again.
- [x] 12.7 Undo is offered after a bulk change when the jobs that changed can be put back, even if others failed.
- [x] 12.8 Signing in with an unconfirmed email shows its message once, and asking for a new code no longer claims it was sent.
- [x] 12.9 A replaced profile picture, and all files of a deleted candidate, are removed from storage. Tests keep their uploads in their own folder.

### Access and security, phase 3 (candidates, clients, to-dos, tickets, calendar and settings)

- [x] 13.1 To-dos of a client can be changed by everyone who looks after that client, as they could already see them.
- [x] 13.2 A ticket is seen and changed by its reporter and the recruiter it is assigned to. Until someone takes it on, every recruiter can. Deleting is for the reporter (if a recruiter) and the assignee.
- [x] 13.3 Only the recruiter or vendor who added a candidate can delete them, and not once that person uses the account themselves or has applied to a job.
- [x] 13.4 Deleting a candidate with a calendar event or ticket no longer fails.
- [x] 13.5 Every recruiter has their own pay rate prompt. The one saved before is the starting point for all.
- [x] 13.6 Vendor pools, calendar events, skills and experience follow the shared table too.
- [x] 13.7 A page of someone else's record says "You don't have access to this job" once, instead of "Job not found" and several red messages.
- [x] 13.8 Someone finishing their own sign-up is told when the email with a new code couldn't be sent.
- [x] 13.9 The note form says when the candidate or their vendor can read the note.

## Access, phase 4: the app's pages, menus and buttons

- [x] 14.1 The server sends, with the sign-in, what this person may do, and with every job, submission, interview, placement, client, candidate, to-do and ticket what they may do with that one (`may`). It comes from the same rules table that guards the routes, so no route has to ask for it.
- [x] 14.2 One list says who may open each page (`config/pages.ts`). The pages, the menu and the search follow it, and a page that isn't on it stays closed.
- [x] 14.3 The separate role checks in about 30 files of the app are gone; buttons ask `isAllowed(record, rule)`.
- [x] 14.4 Delete only shows on candidates and jobs the person may delete. For a mixed selection, Delete and "Assign to recruiter" act on the allowed ones and say so: "Delete (17 of 25)".
- [x] 14.5 An interviewer who isn't on the job no longer sees Edit Interview, which the server refused; adding notes stays.
- [x] 14.6 A refused or unknown job or client shows its own message without extra red pop-ups.
- [x] 14.7 An address that can't be anyone's id, such as `/business-partners/abc`, says "not found" on every page.
- [x] 14.8 Only candidates get the application form; vendors and recruiters used to be refused after filling it in.

## Access, phase 5: a permanent test

- [x] 15.1 A test calls all 176 routes as ten kinds of people: a visitor, the owner, a colleague on the job, the interviewer, another recruiter, two candidates, two vendors and an administrator. It checks who gets in, who is refused, and that no answer holds a private note, team text or profile meant for others.
- [x] 15.2 A route without a rule doesn't compile, and one that isn't in the test's list fails the check. `npm run routes` lists every route with its rule.
- [x] 15.3 All server tests also run on Postgres, as in production (`TEST_POSTGRES_URL=... npm test`, see the server's README).
- [x] 15.4 A lost connection or a server that restarts no longer signs people out. Only a refused sign-in does.
- [x] 15.5 After signing in, or signing up, people land on the page they asked for. Only pages of this app count.
- [x] 15.6 Someone who is only the interviewer no longer gets a Tasks tab that can't load, and a to-do list that fails says so instead of "No tasks".
- [x] 15.7 "Go back" on a refused page opens Home when the tab has no earlier page.
- [x] 15.8 The candidate's own list of interviews only admits candidates; recruiters got "profile not found".
- [x] 15.9 The public job pages sent visitors the recruiter's email address, the accounts and client behind a job, and its priority. Visitors now get a fixed list of fields, which are the ones the pages show, so a new field stays private by itself. Candidates and vendors no longer get those details of a job either.
- [x] 15.10 When the server can't be reached, the number tiles on Jobs, Candidates, Placements, Interviews and Business Partners show a dash instead of 0, without a second message.
- [x] 15.11 Candidates and vendors got email addresses and account ids of recruiters next to a job, such as the reviewer, the interviewer and whoever created a record. They now get names only, on every route. The names of these fields come from the database models, so a new one is covered too. The placement page keeps the recruiter's address on purpose.
- [x] 15.12 "Try again" on Business Partners also reloads the number tiles, and the vendor Job Board marks featured jobs.

## After going live (25 December)

- [x] 16.1 Recruiters see "Deadline passed" on an active job that candidates, vendors and visitors no longer find, in the job list and on its page. The public page says it is closed instead of offering to apply.
- [x] 16.2 A job stays open for the whole of its last day. It used to close as that day began.
- [x] 16.3 A document stays valid for the whole of its last day too, and on a phone the counts above the documents no longer touch the search box.
- [ ] 16.4 Pages opened directly answer with status 200 instead of 404. Written in `infrastructure-stack.ts`; needs a `cdk deploy`.
- [ ] 16.5 Database backups are kept for 7 days instead of 1. Same file, same deployment.

**Left open**

- "Company" sign-up stays open to anyone, and companies share the same data, as decided on 25 December ("for now"). So any new company account can search everyone's candidates and read client names and contacts. Look at this once more before real customer data goes in.
- `tar`, used only while installing `sqlite3`, has a known weakness. The fix needs a version `sqlite3` doesn't accept yet; check again before release.
- A withdrawn application is stored as "Rejected". Its own status needs a change to the live database, so it belongs with the new features.
- Pages marked "This page shows sample data" are not connected to the server yet. Connecting them is new work.
- Assumed, not decided yet: when a job has no external description, the internal one stays hidden from candidates, vendors and visitors.

---

## How we work through it

1. One phase at a time, in small steps you can check.
2. Each shared element is built once, tried on one page, then rolled out.
3. After each step: type check, lint, tests, and before/after screenshots.
4. Phases 1 to 5 keep the look as it is. Where a fix must change something visible, I'll point it out.

Suggested first step: **1.25 to 1.27** (data exposure), then **3.1 with 4.1** (one table and one list format), which also resolves most of 1.1 to 1.9.

## Not covered

- The live site and AWS account. Timings are local, on SQLite; the server tests also pass on Postgres.
- Real customer data. Very long names and other languages need a check in phase 7.
