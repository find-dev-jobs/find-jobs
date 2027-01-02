// The TLS setting for every Postgres connection: the analytics pool (index.mjs), the
// account and resume pool (match-store.cjs) and scripts/stats.js.
//
//   PGSSL=off       no TLS, for a local Postgres
//   anything else   encrypted, and the server must prove it is the database: its
//                   certificate has to come from Amazon's RDS authority (rds-ca.pem)
//                   and name the host in PGHOST, so PGHOST cannot be an IP address
//
// Updating rds-ca.pem is described in docs/operations.md.

const fs = require("fs");
const path = require("path");

let ca;

function sslFor(env = process.env) {
  if (env.PGSSL === "off") return false;
  ca ||= fs.readFileSync(path.join(__dirname, "rds-ca.pem"), "utf8");
  return { rejectUnauthorized: true, ca };
}

module.exports = { sslFor };
