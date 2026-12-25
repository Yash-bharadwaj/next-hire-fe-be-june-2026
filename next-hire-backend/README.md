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
| `npm run migrate`   | Updates the database. The server also does this when it starts         |
| `npm run build`     | Compiles to `dist/`; `npm start` runs that                             |

To start over with an empty local database, stop the API and delete `database.sqlite`.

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

- **Database:** SQLite unless `DB_HOST` is set. With `DB_HOST`, it connects to Postgres over SSL.
- **Logins:** `JWT_SECRET` and `JWT_REFRESH_SECRET` are required.
- **Email:** without `FROM_EMAIL` no email is sent. Set `FIXED_TEST_OTP=123456` to sign up locally with that code.
- **AI:** without `GEMINI_API_KEY`, AI search and reading of files are off; everything else works.
- **Files:** kept in `uploads/`, or in S3 with `STORAGE_PROVIDER=s3` and `DOCUMENTS_BUCKET`.

## Who may do what

Every rule is in `src/access/rules.ts`. A route is defined with `accessRouter()` and names its rule, which is checked before anything else runs. Rules never go into a controller.

A new route also goes into the list at the top of `tests/routes.test.mjs`, under the people it is for. That test calls every route as every kind of person, and fails for a route that isn't listed.

The tests use SQLite. To run them on Postgres, as in production, give them a server where they may create databases. They add their own and remove them again:

```sh
TEST_POSTGRES_URL=postgres://user:password@localhost:5432 npm test
```
