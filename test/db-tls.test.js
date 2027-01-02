const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { X509Certificate } = require('node:crypto');
const { sslFor } = require('../aws/lambda/db-tls.cjs');
const root = path.resolve(__dirname, '..');

test('database connections check the certificate unless PGSSL is exactly off', () => {
  assert.equal(sslFor({ PGSSL: 'off' }), false);
  for (const env of [{}, { PGSSL: '' }, { PGSSL: 'on' }, { PGSSL: 'no-verify' }, { PGHOST: 'localhost' }]) {
    const ssl = sslFor(env);
    assert.equal(ssl.rejectUnauthorized, true);
    assert.match(ssl.ca, /BEGIN CERTIFICATE/);
    assert.equal(ssl.checkServerIdentity, undefined, 'the host name check must stay on');
  }
});

test('the bundled list holds only current Amazon RDS authorities', () => {
  const certs = sslFor({}).ca.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g).map(pem => new X509Certificate(pem));
  assert.ok(certs.some(cert => cert.subject.includes('us-east-1 Root CA RSA2048 G1')));
  for (const cert of certs) {
    assert.ok(cert.ca);
    assert.match(cert.subject, /Amazon RDS/);
    assert.ok(Date.parse(cert.validTo) > Date.now(), `${cert.subject} has expired`);
  }
});

test('every connection uses the shared setting, and the release includes its files', () => {
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
  for (const rel of ['aws/lambda/index.mjs', 'aws/lambda/match-store.cjs', 'scripts/stats.js']) {
    assert.match(read(rel), /ssl: (dbTls\.)?sslFor\(/, rel);
    assert.doesNotMatch(read(rel), /rejectUnauthorized/, rel);
  }
  const packaging = read('scripts/package-api.js');
  for (const file of ['db-tls.cjs', 'rds-ca.pem']) assert.ok(packaging.includes(`aws/lambda/${file}`), file);
});
