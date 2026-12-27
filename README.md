# Next Hire

A recruitment platform for recruiters, candidates and vendors.

| Folder                | What it is                                                    |
| --------------------- | ------------------------------------------------------------- |
| `next-hire-frontend/` | The web app: React, Vite, Tailwind                            |
| `next-hire-backend/`  | The API: Express, Sequelize, SQLite on your computer, Postgres on AWS |
| `infrastructure/`     | The AWS setup (CDK)                                           |

## Run it on your computer

You need Node.js 22 (`.nvmrc`). Nothing else: without other settings, the API
keeps its data in two files in `next-hire-backend/`: `database.sqlite` for the demo logins and `database-live.sqlite` for
everyone who signs up.

```bash
cd next-hire-backend
npm install
cp env.example .env      # then fill in the two JWT secrets
npm run seed:demo        # demo records and logins
npm run dev              # http://localhost:5001
```

```bash
cd next-hire-frontend
npm install
cp env.example .env
npm run dev              # http://localhost:8080
```

Demo logins, all with the password `Password@123`:
`recruiter_demo@next-hire.com`, `candidate_demo@next-hire.com`, `vendor_demo@next-hire.com`.

## Before you hand over a change

`npm run check` in each app finds type errors and lint problems and runs the
tests. In the web app it also builds, and fails when the first load gets too big.

## Good to know

- Pages are made of the shared elements in `next-hire-frontend/src/components/shared`
  and `src/components/ui`. `http://localhost:8080/preview` shows them all while
  developing.
- [The API](next-hire-backend/README.md): settings, structure, database changes.
- [How AI search works](AI_SEARCH_ARCHITECTURE.md)
- [Manual test plan](MANUAL_TEST_PLAN.md)
- [Improvement plan](IMPROVEMENT_PLAN.md): what was found in the audit, and what is done.
