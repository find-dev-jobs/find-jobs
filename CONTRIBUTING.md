# Contributing to Find Dev Jobs

Bug fixes, focused improvements, and tests are welcome. Open an issue before a large
feature or architectural change so we can agree on its scope.

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Set up and check your changes

Fork the repository, clone your fork, and create a branch from the latest `main`.
Use Node.js 22, matching CI. If you use nvm, run `nvm install` and `nvm use`.

From the repository root:

```sh
npm ci --prefix web
npm run build --prefix web
node --test test/*.test.js
```

These are the required PR checks. They do not require account credentials, a live
scrape, cloud access, or a production database. There is no root `package.json`;
run the commands from the root with the prefixes shown above.

For interactive development, follow [Run it on your computer](#run-it-on-your-computer) below.
The live scrape accesses external job boards and is separate from the required
checks. Account and resume-matching features need the optional local database and
configuration described below. The Lambda's dependencies can be installed
with `npm ci --prefix aws/lambda` when working on those features.

For UI changes, follow [the web design contract](web/DESIGN.md). Include screenshots
and check the affected page at desktop and mobile widths.

## Run it on your computer

You need [Node.js](https://nodejs.org) version 22. Then run these in the project folder:

```bash
# 1. Fetch the jobs. This takes a while and needs the internet.
node scraper/scrape.js

# 2. Start the helper that hands the jobs to the website.
node scripts/dev-server.js

# 3. In a second window, start the website.
npm ci --prefix web
npm run dev --prefix web
```

Now open <http://localhost:5173>.

Good to know:

- Without a `TYPESAFE_API_KEY` in `.env`, the scraper can't sort jobs, so a few
  non-software jobs stay in the list, and the resume check is off. Everything else works.
- Sign-in and the resume check also need a local Postgres database (`findjobs_dev`)
  and a `GOOGLE_CLIENT_ID`. You can skip them. Other tools that use a local database,
  such as `scripts/stats.js`, need `PGSSL=off`.
- `node scripts/dev-server.js` on its own shows the last built site at
  <http://localhost:4173>.

### What is in each folder?

| Folder | What it holds |
|---|---|
| `web/` | The website. |
| `scraper/` | The scraper that fetches and sorts jobs. |
| `shared/` | Code the scraper, the website and the server all use. |
| `aws/` | The server for sign-in, saved jobs and resume checks, and its database. |
| `deploy/` | A small helper that sends website requests to that server. |
| `scripts/` | Tools: build the site, run the server on your computer, and more. |
| `config/` | The starting list of companies. |
| `test/` | The tests. |
| `docs/` | Longer guides: [how it works](docs/how-it-works.md), [running the live site](docs/operations.md), [change log](docs/CHANGES.md). |

## Additional checks

The repository also has browser and database integration checks:

```sh
node test/jd-ux.e2e.cjs
node test/match-feedback.integration.cjs
```

The browser check needs a web build, Playwright, and Chromium. The database check
needs the Lambda dependencies and PostgreSQL's `initdb` and `pg_ctl` on `PATH`; it
creates an isolated temporary cluster. These are currently manual checks, not part
of required PR CI. Report which additional checks you ran and any missing prerequisites.

## Submit a pull request

- Keep the PR focused and describe the problem and the resulting behavior.
- Add or update tests for behavior changes and run the required checks above.
- Document any configuration, database migration, or API release ordering changes.
- Commit lockfile updates when dependencies change. Do not commit secrets, scraped
  data, database exports, uploaded resumes, installed packages, or build outputs.
- Wait for CI and maintainer review; address review comments before merging.

PR CI builds and tests the proposed merge on GitHub-hosted runners with read-only
repository permissions. It does not deploy or receive deployment credentials.
Deployment remains a separate maintainer workflow.

The project uses the [MIT license](LICENSE).
