// The database certificate check against a real Postgres with its own test authority.
// Requires local initdb/pg_ctl and openssl. Always shuts the database down.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const { Pool } = require('../aws/lambda/node_modules/pg');
const { poolFromEnv } = require('../aws/lambda/match-store.cjs');
const { sslFor } = require('../aws/lambda/db-tls.cjs');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.error?.message || result.stderr || result.stdout}`);
}
async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function encrypted(pool) {
  try {
    return (await pool.query('SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()')).rows[0].ssl;
  } finally { await pool.end(); }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'findjobs-tls-'));
  const file = name => path.join(dir, name);
  const data = file('data');
  let started = false;
  try {
    run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=Test authority', '-keyout', file('ca.key'), '-out', file('ca.pem')]);
    const certificate = (name, host) => {
      run('openssl', ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', `/CN=${host}`, '-keyout', file(`${name}.key`), '-out', file(`${name}.csr`)]);
      fs.writeFileSync(file(`${name}.cnf`), `subjectAltName=DNS:${host}\n`);
      run('openssl', ['x509', '-req', '-in', file(`${name}.csr`), '-CA', file('ca.pem'), '-CAkey', file('ca.key'), '-CAcreateserial', '-days', '1', '-extfile', file(`${name}.cnf`), '-out', file(`${name}.pem`)]);
      fs.chmodSync(file(`${name}.key`), 0o600);
    };
    certificate('server', 'localhost');
    certificate('other', 'another-host.invalid');

    const port = await freePort();
    run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '--no-locale']);
    fs.appendFileSync(path.join(data, 'postgresql.conf'), `\nssl = on\nssl_cert_file = '${file('server.pem')}'\nssl_key_file = '${file('server.key')}'\n`);
    run('pg_ctl', ['-D', data, '-l', file('postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -k ${dir}`, '-w', 'start']);
    started = true;

    const env = { PGHOST: 'localhost', PGPORT: String(port), PGDATABASE: 'postgres', PGUSER: 'postgres' };
    const trusting = () => new Pool({ host: 'localhost', port, database: 'postgres', user: 'postgres', ssl: { ...sslFor({}), ca: fs.readFileSync(file('ca.pem'), 'utf8') } });

    assert.equal(await encrypted(poolFromEnv({ ...env, PGSSL: 'off' })), false, 'the opt-out connects without TLS');
    assert.equal(await encrypted(trusting()), true, 'a trusted certificate connects');
    for (const PGSSL of [undefined, 'on']) {
      await assert.rejects(encrypted(poolFromEnv({ ...env, PGSSL })), /certificate/, 'an authority outside the RDS list is refused');
    }

    fs.copyFileSync(file('other.pem'), file('server.pem'));
    fs.copyFileSync(file('other.key'), file('server.key'));
    run('pg_ctl', ['-D', data, '-l', file('postgres.log'), '-m', 'fast', '-w', 'restart']);
    await assert.rejects(encrypted(trusting()), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, 'a certificate for another host is refused');
    console.log('Database certificate checks passed');
  } finally {
    if (started) spawnSync('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
