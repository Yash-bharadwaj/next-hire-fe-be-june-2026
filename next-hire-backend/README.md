# Next Hire API

Express and TypeScript. To run it, see the [main README](../README.md).

## Commands

| Command             | What it does                                                           |
| ------------------- | ---------------------------------------------------------------------- |
| `npm run dev`       | Starts the API and restarts it when a file changes                     |
| `npm run check`     | Type check, lint and tests                                             |
| `npm test`          | Tests only. They start their own server with a new, temporary database |
| `npm run routes`    | Lists every route with the rule that guards it                         |
| `npm run seed:demo` | Adds the demo records and logins                                       |
| `npm run migrate`   | Updates both databases. The server also does this when it starts       |
| `npm run build`     | Compiles to `dist/`; `npm start` runs that                             |

To start over, stop the API and delete `database.sqlite` (the demo data) or `database-live.sqlite` (everyone else's).

## Structure

| Folder             | What belongs there                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/routes/`      | Addresses, who may use them, and checks of the input                                                                                                                       |
| `src/controllers/` | One function per address. Wrap it in `asyncHandler` and report problems with `createError`                                                                                 |
| `src/services/`    | Work that several controllers share: hiring steps, files, AI                                                                                                               |
| `src/utils/`       | Small helpers. `listQuery.ts` gives every list the same paging, sorting, filters and search                                                                                |
| `src/models/`      | Database tables                                                                                                                                                            |
| `src/migrations/`  | Numbered database changes, each applied once per database. A changed model needs a new one                                                                                 |
| `src/middleware/`  | Login, request limits, errors, and `shapeResponse`, which keeps the agency's figures from candidates and vendors and tells the app what the person may do with each record |

Every answer is `{ success, message, data }`; a failed one has `success: false` and the reason in `message`.

A list takes `?page&limit&sort_by&sort_order&search&filters={"status":["active"]}`,
and `?facet=status` gives the values to choose from in that column's filter.

## Settings

`env.example` lists them all. The API reads them from `.env`.

- **Databases:** SQLite unless `DB_HOST` is set. With `DB_HOST`, it connects to Postgres over SSL. There are two of them,
  see below.
- **Logins:** `JWT_SECRET` and `JWT_REFRESH_SECRET` are required.
- **Email:** without `FROM_EMAIL` no email is sent. Set `FIXED_TEST_OTP=123456` to sign up locally with that code.
- **AI:** without `GEMINI_API_KEY`, AI search and reading of files are off; everything else works.
- **Files:** kept in `uploads/`, or in S3 with `STORAGE_PROVIDER=s3` and `DOCUMENTS_BUCKET`.

## Demo data and live data

There are two databases with the same tables on the same server. `demo` (`DB_NAME`) holds the demo accounts and the records
they show. `live` (`DB_NAME` with `_live` behind it) holds everyone else's, and the server makes it when it isn't there.

- **An account is in one of them**, and signing in finds it there. New sign-ups always go to `live`.
- **`src/access/databases.ts` decides** for every request, before anything is read: the sign-in says it, or else the address,
  key or link that came along. A new route that is open to visitors doesn't compile without its line there.
- **`src/config/database.ts` does it:** the models are the same for both, and `inDatabase()` decides which one they use, with
  all that follows from it. Without it a query is refused, so the two can't get mixed up.
- **What the server keeps in memory** about records belongs in `perDatabase()`.
- **Whoever runs the app** can open the demo data from the account menu. It never gives a sign-in for the live data.

`ONE_DATABASE=true` keeps everything in one, as most tests do. `tests/databases.test.mjs` is about the two.

## Who may do what

Every rule is in `src/access/rules.ts`. A route is defined with `accessRouter()` and names its rule, which is checked before anything else runs. Rules never go into a controller.

A new route also goes into the list at the top of `tests/routes.test.mjs`, under the people it is for. That test calls every route as every kind of person, and fails for a route that isn't listed.

The tests use SQLite. To run them on Postgres, as in production, give them a server where they may create databases. They add their own and remove them again:

```sh
TEST_POSTGRES_URL=postgres://user:password@localhost:5432 npm test
```
