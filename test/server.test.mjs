import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// Every request made by this suite targets loopback. The child cannot fetch
// upstream, even if a future input-validation regression reaches that branch.
const fakeKey = `offline-test-only-not-a-real-key-${randomUUID()}`;
const upstreamBlockedMarker = 'OFFLINE_TEST_BLOCKED_UPSTREAM_FETCH';
const projectUrl = new URL('../', import.meta.url);
const serverUrl = new URL('../serve.mjs', import.meta.url);
let child;
let childClosed;
let port;
let output = '';
const responseBodies = [];

async function unusedLoopbackPort() {
  const reservation = net.createServer();
  await new Promise((resolve, reject) => {
    reservation.once('error', reject);
    reservation.listen(0, '127.0.0.1', resolve);
  });
  const selectedPort = reservation.address().port;
  await new Promise((resolve, reject) => {
    reservation.close(error => error ? reject(error) : resolve());
  });
  return selectedPort;
}

function request(requestPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: requestPath,
      method,
      headers,
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('error', reject);
      response.on('end', () => {
        responseBodies.push(body);
        resolve({ status: response.statusCode, headers: response.headers, body });
      });
    });
    req.setTimeout(3000, () => req.destroy(new Error('Loopback request timed out.')));
    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  port = await unusedLoopbackPort();
  assert.ok(port >= 1024 && port <= 65535);
  const bootstrap = `
    globalThis.fetch = async () => {
      process.stderr.write(${JSON.stringify(upstreamBlockedMarker + '\n')});
      throw new Error('External networking is disabled for this offline test.');
    };
    await import(${JSON.stringify(serverUrl.href)});
  `;
  child = spawn(process.execPath, ['--input-type=module', '--eval', bootstrap], {
    cwd: projectUrl,
    env: {
      ...process.env,
      PORT: String(port),
      COINGECKO_API_KEY: fakeKey,
      COINGECKO_PLAN: 'demo',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  childClosed = new Promise(resolve => child.once('close', resolve));
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Local test server did not become ready.')), 8000);
    const started = chunk => {
      if (output.includes(`http://127.0.0.1:${port}`)) finish();
    };
    const failed = () => finish(new Error('Local test server exited before readiness.'));
    const spawnFailed = () => finish(new Error('Local test server could not start.'));
    function finish(error) {
      clearTimeout(timer);
      child.stdout.off('data', started);
      child.off('exit', failed);
      child.off('error', spawnFailed);
      error ? reject(error) : resolve();
    }
    child.stdout.on('data', started);
    child.once('exit', failed);
    child.once('error', spawnFailed);
  });
});

after(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill();
  }
  if (childClosed) await childClosed;
  // Boolean assertions keep any accidental key-bearing output out of test logs.
  assert.equal(output.includes(fakeKey), false, 'Server output exposed the configured API key.');
  assert.equal(output.includes(upstreamBlockedMarker), false, 'An offline request attempted an upstream fetch.');
});

test('GET serves only the intended static HTML and modules', async () => {
  for (const pathname of ['/', '/index.html', '/core.mjs', '/app.mjs']) {
    const result = await request(pathname, { headers: { Origin: `http://127.0.0.1:${port}` } });
    assert.equal(result.status, 200, pathname);
    assert.match(result.headers['content-type'], pathname.endsWith('.mjs') ? /javascript/ : /text\/html/);
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
    assert.equal(result.body.includes(fakeKey), false, 'A static response exposed the configured API key.');
  }
});

test('POST is refused for both a static page and the API route', async () => {
  for (const pathname of ['/', '/api/pools?mint=invalid']) {
    const result = await request(pathname, { method: 'POST' });
    assert.equal(result.status, 405);
  }
});

test('unknown paths and unlisted source files return 404', async () => {
  for (const pathname of ['/not-a-route', '/serve.mjs', '/test/server.test.mjs']) {
    const result = await request(pathname);
    assert.equal(result.status, 404, pathname);
  }
});

test('missing and malformed mints return 400 before any provider call', async () => {
  for (const pathname of ['/api/pools', '/api/pools?mint=invalid', '/api/pools?mint=' + 'O'.repeat(32)]) {
    const result = await request(pathname);
    assert.equal(result.status, 400, pathname);
    assert.match(result.headers['content-type'], /application\/json/);
    assert.equal(typeof JSON.parse(result.body).error, 'string');
  }
});

test('foreign Host, Origin and cross-site fetch metadata are refused', async () => {
  const attempts = [
    { Host: `example.invalid:${port}` },
    { Origin: 'https://example.invalid' },
    { 'Sec-Fetch-Site': 'cross-site' },
  ];
  for (const headers of attempts) {
    const result = await request('/', { headers });
    assert.equal(result.status, 403);
  }
});

test('a configured fake API key appears in neither logs nor offline responses', () => {
  assert.equal(output.includes(fakeKey), false, 'Server output exposed the configured API key.');
  assert.equal(responseBodies.some(body => body.includes(fakeKey)), false, 'A response exposed the configured API key.');
  assert.equal(output.includes(upstreamBlockedMarker), false, 'The suite attempted an upstream fetch.');
});

test('a malformed request target returns 400 without terminating the server', async () => {
  const malformed = await request('http://%/');
  assert.equal(malformed.status, 400);
  const subsequent = await request('/');
  assert.equal(subsequent.status, 200);
});
