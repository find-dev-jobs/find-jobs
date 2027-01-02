const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { once } = require('node:events');

// Run the real request handler on an ephemeral local port. Stub only the payload
// builder in the unexpected-error test and the unrelated account API, keeping
// PostgreSQL dependencies optional. No database, scrape or fixed port is used.
async function start(t, { failResults = false } = {}) {
  const file = path.join(__dirname, '../scripts/dev-server.js');
  const localRequire = createRequire(file);
  const errors = [];
  let server;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    __dirname: path.dirname(file), Buffer, URL,
    process: { env: { PORT: '0', HOST: '127.0.0.1' } },
    console: { log() {}, error(...args) { errors.push(args); } },
    require(name) {
      if (name === 'http') return { createServer(handler) { server = http.createServer(handler); return server; } };
      if (name === '../aws/lambda/account-api.cjs') return { createAccountApi: () => ({ handle: async () => [200, { clientId: null }] }) };
      if (name === '../scraper/pipeline' && failResults) return {
        ...localRequire(name), resultsPayload() { throw new Error('synthetic payload failure'); },
      };
      return localRequire(name);
    },
  }, { filename: file });
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  return { port: server.address().port, errors };
}
function get(port, urlPath) {
  return new Promise((resolve, reject) => {
    const request = http.get({ hostname: '127.0.0.1', port, path: urlPath }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
      response.on('error', reject);
    });
    request.setTimeout(3000, () => request.destroy(new Error('request timed out')));
    request.on('error', reject);
  });
}

test('bad firm encodings return 400 and the next normal request still works', async t => {
  const { port } = await start(t);
  for (const route of ['/api/firm/%', '/api/firm/%E0%A4%A.json']) {
    assert.equal((await get(port, route)).status, 400);
    assert.equal((await get(port, '/api/auth/config')).status, 200);
  }
});

test('static null bytes and bad encodings return 400 without stopping the server', async t => {
  const { port } = await start(t);
  for (const route of ['/file%00.txt', '/%E0%A4%A']) {
    assert.equal((await get(port, route)).status, 400);
    assert.equal((await get(port, '/api/auth/config')).status, 200);
  }
});

test('unexpected request errors are logged, return a generic 500 and leave the server usable', async t => {
  const { port, errors } = await start(t, { failResults: true });
  const response = await get(port, '/api/results');
  assert.equal(response.status, 500);
  assert.ok(!response.body.includes('synthetic payload failure'));
  assert.ok(errors.some(args => args[0] === 'request:' && args[1].message === 'synthetic payload failure'));
  assert.equal((await get(port, '/api/auth/config')).status, 200);
});
