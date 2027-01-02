# Operating the live site

For the maintainer: refreshing the live feed, how the site deploys, reviewing company
suggestions, and releasing the API. How the system works is in
[how-it-works.md](how-it-works.md).

## Refresh the live feed

The scrape runs twice a day on GitHub Actions. To run one now:

```bash
scripts/refresh.js              # dispatch, then watch it to completion
scripts/refresh.js --no-watch   # dispatch and get your prompt back
scripts/refresh.js --status     # last few runs, dispatch nothing
```

It fires `workflow_dispatch` on `.github/workflows/deploy.yml`. Needs `gh auth login`.

## Deploy

Every push to `main`, and each scheduled run, does the same
(`.github/workflows/deploy.yml`):

```bash
npm ci --prefix web && npm run build --prefix web   # the pages -> web/dist
node --test test/*.test.js
node scraper/scrape.js                               # -> data/
node scripts/build.js                                # pages + data -> dist/
```

and publishes `dist/` to Cloudflare Pages (which serves find-dev-jobs.org, and answers on the old jobs.ypatodkar.com to redirect it) and to
S3 behind CloudFront (a copy, ready for a DNS move).

`scripts/build.js` writes the data the dev server answers dynamically as real files at
the same paths, so the pages work the same in both places:

| | |
|---|---|
| `api/results.json` | every firm and its role count |
| `api/all-jobs.json` | every role, deduplicated |
| `api/firm/<id>.json` | one per firm |
| `api/desc/<shard>.json` | job descriptions, a few per file |

Schedule: `0 18,0 * * *` UTC, which is 11am/5pm PDT in summer and 10am/4pm PST in
winter. GitHub disables cron workflows after 60 days without a push.

## When a board breaks

The page of each **Scrape and deploy** run on GitHub has two tables: investor boards by
platform, and company boards by ATS. They show how many boards were read, how many are
stale (not read now, but what was found earlier is still listed) or failed (never read),
the roles added and removed since the run before, and how long the phase took. Roles are
counted before classification drops the ones that are not software jobs. The boards that
could not be read are listed below each table with their errors.

The last step of the run (`scripts/board-issues.js`) keeps one `board broken` issue per
board. It opens the issue once the board has failed three runs in a row and for at least
a day, rewrites its text after every run, and closes it when the board can be read again.
A board that breaks again gets the same issue back. At most 20 are open at once, the
boards with the most failed runs first. Close an issue as **not planned** to keep it
closed.

The scheduled runs keep their own state in S3, so a company's new address has to go
there. Pause the schedule and let an active run finish, then:

```sh
node scripts/scraper-state.js restore
node scripts/companies.js add <careers-or-board-url> --website <website> --id <company-id>
node scripts/scraper-state.js save
```

Resume the schedule after that. The issue has the command with the company's ID.

## Reviewing company suggestions

Visitors can write a suggestion in one field, including a company name, website, or careers link
beside the All jobs / Companies tabs. Signed-out visitors can submit. [View the form](company-suggestion.png).
With PostgreSQL connection settings for the portal, read the newest suggestions first:

```sh
psql -X -x -f scripts/company-suggestions.sql
```

The private report includes the original inputs, submission time, browser and page
context, approximate country when supplied by the edge, and the account name and email
for signed-in submissions. Review submissions before adding a company to the registry.

## Releasing the API

The site deploys itself; the API is released by hand.

```sh
npm ci --omit=dev --prefix aws/lambda
node scripts/package-api.js
aws lambda update-function-code --region us-east-1 --function-name find-jobs-api --zip-file fileb://aws/function.zip
aws lambda wait function-updated --region us-east-1 --function-name find-jobs-api
aws lambda invoke --region us-east-1 --function-name find-jobs-api --cli-binary-format raw-in-base64-out --payload '{"releaseAction":"migrate"}' /tmp/find-jobs-migration.json
node -e 'const r=require("/tmp/find-jobs-migration.json"); if(!r.ok) process.exit(1)'
```

The Lambda's handler is `aws/lambda/index.handler`. It needs a 90-second timeout,
outbound HTTPS (Google, TypeSafe, the site's description files) over IPv6 from its
VPC, and these settings: the Google web client ID, the TypeSafe key, the Postgres
credentials (`PGHOST` must be the RDS endpoint's name, not an IP address), `PGSSL=on`,
`SITE_ORIGIN=https://find-dev-jobs.org` and `RESUME_BUCKET`.
The resume bucket is created once with `scripts/setup-resume-bucket.sh`. Release the
API before a site change that needs a new route.

Checks before a release:

```sh
node --test test/*.test.js
node test/match-feedback.integration.cjs   # isolated Postgres; needs initdb/pg_ctl
node test/db-tls.integration.cjs           # database certificate checks; also needs openssl
node test/jd-ux.e2e.cjs                    # the page build in a browser; needs Playwright
```

After a release, check `/api/auth/config`, a signed-out `/api/resumes` (401), a real
Google sign-in, a resume upload and removal, and one analysis with a test resume.

## The database's certificate

The API and `scripts/stats.js` connect to the database over TLS and check its
certificate against Amazon's list of RDS authorities, kept in `aws/lambda/rds-ca.pem`
(the setting is in `aws/lambda/db-tls.cjs`). `PGSSL=off` turns TLS off and is only for a
Postgres on your own computer.

Update the list when Amazon announces new RDS authorities, and before moving the
database to one that is not in it:

```sh
curl -fsS -o aws/lambda/rds-ca.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
node --test test/db-tls.test.js
env -u PGHOST node scripts/stats.js --resumes   # connects to the live database with the new list
```

Then commit the file and release the API. If the API cannot connect after a release,
its log says `self-signed certificate in certificate chain` or `unable to get local
issuer certificate`: the list does not cover the database's certificate.
