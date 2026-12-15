// One HTTP call for the tool's store client (tool/lib/store.mjs): reads {url, key, method, body, timeoutMs} on stdin, prints {status, body}.
// The bytes are joined before they are decoded: a chunk boundary may fall inside a character, and decoding each chunk alone
// turned such a character into replacement marks (9 Dec: five of civicsmith's uses sets; process/research/uses-whole-timeout-09dec.md).
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const input = Buffer.concat(chunks).toString('utf8');
const { url, key, method, body, timeoutMs } = JSON.parse(input);
const r = await fetch(url, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs || 3000) });
process.stdout.write(JSON.stringify({ status: r.status, body: await r.json() }));
