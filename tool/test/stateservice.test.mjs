// The state service's client over its real one-call child (stateservice.mjs syncCall), against a small server on this
// machine: an answer larger than the client reads is a plain failure naming the size, asked once, never "unreachable".
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { syncCall } from '../lib/stateservice.mjs';
import { Fail } from '../lib/util.mjs';

// A server in a process of its own (syncCall blocks this one while it waits): GET .../big answers 100 KB of JSON, and
// GET .../count how many requests it was sent before.
const SERVER = `
const http = require('node:http');
let n = 0;
const big = JSON.stringify({ big: 'x'.repeat(100000) });
const s = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url.endsWith('/count')) return res.end(JSON.stringify({ n }));
  n += 1;
  res.end(big);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));
`;

async function server() {
  const child = spawn(process.execPath, ['-e', SERVER], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((done) => child.stdout.once('data', (d) => done(Number(String(d).trim()))));
  return { cfg: { state: { url: `http://127.0.0.1:${port}`, product: 'proddy' } }, stop: () => child.kill() };
}

test('an answer larger than the client reads is a plain failure naming its size, asked once, not an unreachable store asked again', async () => {
  const { cfg, stop } = await server();
  try {
    assert.equal(syncCall(cfg, '/p/proddy/big').big.length, 100000, 'read whole within the bound');
    let err = null;
    const t = Date.now();
    try { syncCall(cfg, '/p/proddy/big?after=0', { maxBuffer: 10000 }); } catch (e) { err = e; }
    assert.ok(err instanceof Fail, String(err));
    assert.ok(!err.unreachable, 'the store answered');
    assert.match(err.message, /^the state service's answer to GET \/p\/proddy\/big was larger than 10000 bytes/);
    assert.ok(Date.now() - t < 2000, 'not waited on and asked again');
    assert.equal(syncCall(cfg, '/p/proddy/count').n, 2, 'the large answer was asked for once');
  } finally {
    stop();
  }
});
