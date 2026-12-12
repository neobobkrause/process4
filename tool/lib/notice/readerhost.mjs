// The thread that keeps notify's reading process while notify itself works on (notify.mjs readerOf; process/research/
// notify-algorithm-12dec.md, change C). The tool's commands run to their end without yielding, so a process that must be
// told something half way cannot be kept by the command's own thread: this thread starts it (notices.mjs --staged), hears
// what it says, and tells the command's thread, which waits on `state` (Atomics.wait) and reads the messages as they lie
// (receiveMessageOnPort):
//   { ready: true }                       the facts are written: the process waits for its line;
//   { exit: { status, signal, stderr, error } }  the process ended.
// From the command's thread: { go: <line> } is written to the process's standard input; { stop: true } closes it and ends
// the process where it still runs. Nothing here decides anything: it passes on.
import { spawn } from 'node:child_process';
import { workerData } from 'node:worker_threads';

const { args, env, noteFd, state, port, most } = workerData;
const tell = (msg) => { port.postMessage(msg); Atomics.add(state, 0, 1); Atomics.notify(state, 0); };

let child = null;
let stderr = '';
let stdout = '';
let ready = false;
let ended = false;
try {
  child = spawn(process.execPath, args, { env, stdio: noteFd === null ? ['pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe', noteFd] });
  child.stderr.setEncoding('utf8');
  child.stdout.setEncoding('utf8');
  child.stderr.on('data', (d) => { if (stderr.length < most) stderr += d; });
  child.stdout.on('data', (d) => {
    if (ready) return;
    stdout += d;
    if (/^p4-facts$/m.test(stdout)) { ready = true; stdout = ''; tell({ ready: true }); }
  });
  child.stdin.on('error', () => {}); // a process that ended before its line was written says so by its exit
  child.on('error', (e) => { if (!ended) { ended = true; tell({ exit: { status: null, signal: null, stderr, error: e.message } }); } });
  child.on('close', (status, signal) => { if (!ended) { ended = true; tell({ exit: { status, signal, stderr, error: null } }); } });
} catch (e) {
  ended = true;
  tell({ exit: { status: null, signal: null, stderr, error: e.message } });
}

port.on('message', (m) => {
  if (!child || ended) return;
  if (m?.go !== undefined) { try { child.stdin.end(`${m.go}\n`); } catch { /* its exit says so */ } }
  if (m?.stop) { try { child.stdin.end(); } catch { /* gone */ } try { child.kill(); } catch { /* gone */ } }
});
