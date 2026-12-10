// What the reader is told about Node, written for the tool (TypeScript is the only development dependency, so
// Node's own descriptions are not installed). It covers what the made-up product uses; anything else of Node's is
// left undescribed, which the check treats as "cannot tell".

declare module 'node:assert/strict' {
  const assert: NodeAssert;
  export default assert;
}
declare module 'node:assert' {
  const assert: NodeAssert;
  export default assert;
}
interface NodeAssert {
  (value: unknown, message?: string | Error): asserts value;
  ok(value: unknown, message?: string | Error): asserts value;
  equal<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
  strictEqual<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
  notEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  deepEqual<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
  deepStrictEqual<T>(actual: unknown, expected: T, message?: string | Error): asserts actual is T;
  notDeepEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  notDeepStrictEqual(actual: unknown, expected: unknown, message?: string | Error): void;
  match(value: string, pattern: RegExp, message?: string | Error): void;
  doesNotMatch(value: string, pattern: RegExp, message?: string | Error): void;
  throws(fn: () => unknown, expected?: unknown, message?: string | Error): void;
  doesNotThrow(fn: () => unknown, message?: string | Error): void;
  rejects(fn: Promise<unknown> | (() => Promise<unknown>), expected?: unknown, message?: string | Error): Promise<void>;
  doesNotReject(fn: Promise<unknown> | (() => Promise<unknown>), message?: string | Error): Promise<void>;
  fail(message?: string | Error): never;
}

interface NodeTimer {
  ref(): NodeTimer;
  unref(): NodeTimer;
  hasRef(): boolean;
  refresh(): NodeTimer;
  [Symbol.toPrimitive](): number;
}
declare function setTimeout(callback: (...args: any[]) => void, ms?: number, ...args: any[]): NodeTimer;
declare function clearTimeout(timer?: NodeTimer | number): void;
declare function setInterval(callback: (...args: any[]) => void, ms?: number, ...args: any[]): NodeTimer;
declare function clearInterval(timer?: NodeTimer | number): void;
declare function setImmediate(callback: (...args: any[]) => void, ...args: any[]): unknown;
declare function queueMicrotask(callback: () => void): void;
declare function structuredClone<T>(value: T): T;

// No member is described as "anything" by an index signature: a member left out is a complaint the check reads as
// "cannot tell" (a part of Node the description leaves out), and the reading under the standard lists it.
// stream.html (Node 22), Writable: write(chunk[, encoding][, callback]) takes a string, Buffer or Uint8Array; end([chunk[,
// encoding]][, callback]); once, as every EventEmitter has.
interface NodeWritable {
  write(chunk: string | Uint8Array, callback?: (error?: Error | null) => void): boolean;
  write(chunk: string | Uint8Array, encoding: string, callback?: (error?: Error | null) => void): boolean;
  end(callback?: () => void): void;
  end(chunk: string | Uint8Array, callback?: () => void): void;
  end(chunk: string | Uint8Array, encoding: string, callback?: () => void): void;
  on(event: string, listener: (...args: any[]) => void): NodeWritable;
  once(event: string, listener: (...args: any[]) => void): NodeWritable;
}
interface NodeReadable {
  on(event: string, listener: (...args: any[]) => void): NodeReadable;
  once(event: string, listener: (...args: any[]) => void): NodeReadable;
  pipe<T extends NodeWritable>(destination: T, options?: { end?: boolean }): T;
  setEncoding(encoding: string): NodeReadable;
  resume(): NodeReadable;
  pause(): NodeReadable;
}
interface NodeProcess {
  stdout: NodeWritable;
  stderr: NodeWritable;
  stdin: NodeReadable;
  execPath: string;
  argv: string[];
  env: Record<string, string | undefined>;
  exitCode: number | undefined;
  platform: string;
  pid: number;
  version: string;
  cwd(): string;
  exit(code?: number): never;
  on(event: string, listener: (...args: any[]) => void): NodeProcess;
  once(event: string, listener: (...args: any[]) => void): NodeProcess;
  off(event: string, listener: (...args: any[]) => void): NodeProcess;
  emit(event: string, ...args: unknown[]): boolean;
  nextTick(callback: (...args: any[]) => void, ...args: unknown[]): void;
  kill(pid: number, signal?: string | number): boolean;
  uptime(): number;
  hrtime: { (time?: [number, number]): [number, number]; bigint(): bigint };
  // process.html (Node 22): getuid and getgid only on POSIX platforms (not on Windows), so they may be missing
  getuid?: () => number;
  getgid?: () => number;
  memoryUsage: { (): NodeMemoryUsage; rss(): number };
  cpuUsage(previousValue?: NodeCpuUsage): NodeCpuUsage;
}
interface NodeMemoryUsage { rss: number; heapTotal: number; heapUsed: number; external: number; arrayBuffers: number; }
interface NodeCpuUsage { user: number; system: number; }
declare var process: NodeProcess;
declare var console: { log(...a: unknown[]): void; error(...a: unknown[]): void; warn(...a: unknown[]): void; info(...a: unknown[]): void; debug(...a: unknown[]): void };

declare class URLSearchParams {
  constructor(init?: string | Record<string, string> | [string, string][]);
  get(name: string): string | null;
  getAll(name: string): string[];
  has(name: string): boolean;
  set(name: string, value: string): void;
  append(name: string, value: string): void;
  delete(name: string): void;
  keys(): IterableIterator<string>;
  values(): IterableIterator<string>;
  entries(): IterableIterator<[string, string]>;
  [Symbol.iterator](): IterableIterator<[string, string]>;
  toString(): string;
}
declare class URL {
  constructor(url: string, base?: string | URL);
  static canParse(url: string | URL, base?: string): boolean;
  href: string;
  origin: string;
  protocol: string;
  host: string;
  hostname: string;
  port: string;
  username: string;
  password: string;
  pathname: string;
  search: string;
  hash: string;
  readonly searchParams: URLSearchParams;
  toString(): string;
}
interface ImportMeta { url: string; dirname: string; filename: string; resolve(specifier: string): string; }
declare class TextEncoder { encode(s?: string): Uint8Array; }
// The Encoding Standard (WHATWG, encoding.spec.whatwg.org), as Node 22 gives it (globals.html, util.html#class-utiltextdecoder),
// a property of globalThis: new TextDecoder([label[, { fatal, ignoreBOM }]]), decode([input[, { stream }]]).
interface TextDecoder {
  readonly encoding: string;
  readonly fatal: boolean;
  readonly ignoreBOM: boolean;
  decode(input?: ArrayBuffer | ArrayBufferView, options?: { stream?: boolean }): string;
}
declare var TextDecoder: { prototype: TextDecoder; new (label?: string, options?: { fatal?: boolean; ignoreBOM?: boolean }): TextDecoder };
// The HTML standard's forgiving-base64 (globals.html: atob, btoa; Node 22 keeps them, as legacy).
declare function atob(data: string): string;
declare function btoa(data: string): string;

// The File API (w3c.github.io/FileAPI), Node 22's global Blob (buffer.html#class-blob).
interface Blob {
  readonly size: number;
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
  bytes(): Promise<Uint8Array>;
  text(): Promise<string>;
  slice(start?: number, end?: number, contentType?: string): Blob;
  stream(): ReadableStream<Uint8Array>;
}
declare var Blob: { prototype: Blob; new (blobParts?: readonly (ArrayBuffer | ArrayBufferView | Blob | string)[], options?: { type?: string; endings?: 'transparent' | 'native' }): Blob };
// The File API's File, Node 22's and workerd's global (globals.html#class-file, buffer.html#class-file): a Blob with a
// name and a time of last change.
interface File extends Blob {
  readonly name: string;
  readonly lastModified: number;
}
declare var File: {
  prototype: File;
  new (fileBits: readonly (ArrayBuffer | ArrayBufferView | Blob | string)[], fileName: string, options?: { type?: string; endings?: 'transparent' | 'native'; lastModified?: number }): File;
};
// FormData (WHATWG XMLHttpRequest standard, xhr.spec.whatwg.org/#interface-formdata), Node 22's and workerd's global
// (globals.html#class-formdata): the names and values of a form, held in memory; a value is text or a File.
type FormDataEntryValue = File | string;
interface FormData {
  append(name: string, value: string | Blob, fileName?: string): void;
  delete(name: string): void;
  get(name: string): FormDataEntryValue | null;
  getAll(name: string): FormDataEntryValue[];
  has(name: string): boolean;
  set(name: string, value: string | Blob, fileName?: string): void;
  forEach(callback: (value: FormDataEntryValue, key: string, parent: FormData) => void): void;
  keys(): IterableIterator<string>;
  values(): IterableIterator<FormDataEntryValue>;
  entries(): IterableIterator<[string, FormDataEntryValue]>;
  [Symbol.iterator](): IterableIterator<[string, FormDataEntryValue]>;
}
declare var FormData: { prototype: FormData; new (): FormData };

// The Streams Standard (WHATWG, streams.spec.whatwg.org), Node 22's globals (webstreams.html). A chunk's kind is the
// stream's; with none stated, unknown.
interface ReadableStreamReadValueResult<R> { done: false; value: R; }
interface ReadableStreamReadDoneResult<R> { done: true; value?: R; }
type ReadableStreamReadResult<R> = ReadableStreamReadValueResult<R> | ReadableStreamReadDoneResult<R>;
interface ReadableStreamDefaultReader<R = unknown> {
  readonly closed: Promise<void>;
  read(): Promise<ReadableStreamReadResult<R>>;
  releaseLock(): void;
  cancel(reason?: unknown): Promise<void>;
}
interface ReadableStreamDefaultController<R = unknown> {
  readonly desiredSize: number | null;
  close(): void;
  enqueue(chunk?: R): void;
  error(e?: unknown): void;
}
interface StreamPipeOptions { preventAbort?: boolean; preventCancel?: boolean; preventClose?: boolean; signal?: AbortSignal; }
interface ReadableStream<R = unknown> {
  readonly locked: boolean;
  cancel(reason?: unknown): Promise<void>;
  getReader(): ReadableStreamDefaultReader<R>;
  pipeThrough<T>(transform: { writable: WritableStream<R>; readable: ReadableStream<T> }, options?: StreamPipeOptions): ReadableStream<T>;
  pipeTo(destination: WritableStream<R>, options?: StreamPipeOptions): Promise<void>;
  tee(): [ReadableStream<R>, ReadableStream<R>];
  values(options?: { preventCancel?: boolean }): AsyncIterableIterator<R, undefined, undefined>;
  [Symbol.asyncIterator](options?: { preventCancel?: boolean }): AsyncIterableIterator<R, undefined, undefined>;
}
declare var ReadableStream: {
  prototype: ReadableStream;
  new <R = unknown>(underlyingSource?: { start?(controller: ReadableStreamDefaultController<R>): unknown; pull?(controller: ReadableStreamDefaultController<R>): unknown; cancel?(reason?: unknown): unknown },
    strategy?: { highWaterMark?: number; size?(chunk: R): number }): ReadableStream<R>;
  from<R>(iterable: Iterable<R> | AsyncIterable<R>): ReadableStream<R>;
};
interface WritableStreamDefaultWriter<W = unknown> {
  readonly closed: Promise<void>;
  readonly desiredSize: number | null;
  readonly ready: Promise<void>;
  abort(reason?: unknown): Promise<void>;
  close(): Promise<void>;
  releaseLock(): void;
  write(chunk?: W): Promise<void>;
}
interface WritableStream<W = unknown> {
  readonly locked: boolean;
  abort(reason?: unknown): Promise<void>;
  close(): Promise<void>;
  getWriter(): WritableStreamDefaultWriter<W>;
}
declare var WritableStream: {
  prototype: WritableStream;
  new <W = unknown>(underlyingSink?: { start?(controller: unknown): unknown; write?(chunk: W, controller: unknown): unknown; close?(): unknown; abort?(reason?: unknown): unknown },
    strategy?: { highWaterMark?: number; size?(chunk: W): number }): WritableStream<W>;
};
// The Compression Standard (WHATWG, compression.spec.whatwg.org), Node 22's globals: a pair of streams that compress or
// decompress what is written into the one and read from the other.
interface CompressionStream { readonly readable: ReadableStream<Uint8Array>; readonly writable: WritableStream<ArrayBuffer | ArrayBufferView>; }
declare var CompressionStream: { prototype: CompressionStream; new (format: 'gzip' | 'deflate' | 'deflate-raw'): CompressionStream };
interface DecompressionStream { readonly readable: ReadableStream<Uint8Array>; readonly writable: WritableStream<ArrayBuffer | ArrayBufferView>; }
declare var DecompressionStream: { prototype: DecompressionStream; new (format: 'gzip' | 'deflate' | 'deflate-raw'): DecompressionStream };
// The DOM standard's AbortSignal (globals.html), as a pipe's options take it. AbortSignal.timeout makes a signal that
// aborts after a span; like a timer, it schedules an intra-process callback and reaches nowhere outside (classified `in`).
interface AbortSignal { readonly aborted: boolean; readonly reason: unknown; throwIfAborted(): void; addEventListener(type: 'abort', listener: () => void): void; removeEventListener(type: 'abort', listener: () => void): void; }
declare var AbortSignal: {
  prototype: AbortSignal;
  new (): AbortSignal;
  abort(reason?: unknown): AbortSignal;
  timeout(milliseconds: number): AbortSignal;
  any(signals: AbortSignal[]): AbortSignal;
};

// Web Crypto (w3c.github.io/webcrypto), Node 22's crypto.subtle (webcrypto.html) and workerd's: the parts in common use.
type NodeBufferSource = ArrayBuffer | ArrayBufferView;
type NodeAlgorithmIdentifier = string | {
  name: string; hash?: string | { name: string }; length?: number; iv?: NodeBufferSource; additionalData?: NodeBufferSource; tagLength?: number;
  counter?: NodeBufferSource; label?: NodeBufferSource; namedCurve?: string; saltLength?: number; salt?: NodeBufferSource; info?: NodeBufferSource;
  iterations?: number; public?: CryptoKey; modulusLength?: number; publicExponent?: Uint8Array;
};
interface NodeJsonWebKey {
  kty?: string; use?: string; key_ops?: string[]; alg?: string; ext?: boolean; crv?: string; x?: string; y?: string; d?: string;
  n?: string; e?: string; p?: string; q?: string; dp?: string; dq?: string; qi?: string; k?: string;
}
interface CryptoKey {
  readonly algorithm: { name: string };
  readonly extractable: boolean;
  readonly type: 'secret' | 'private' | 'public';
  readonly usages: string[];
}
interface SubtleCrypto {
  digest(algorithm: NodeAlgorithmIdentifier, data: NodeBufferSource): Promise<ArrayBuffer>;
  importKey(format: 'jwk', keyData: NodeJsonWebKey, algorithm: NodeAlgorithmIdentifier, extractable: boolean, keyUsages: readonly string[]): Promise<CryptoKey>;
  importKey(format: 'raw' | 'pkcs8' | 'spki', keyData: NodeBufferSource, algorithm: NodeAlgorithmIdentifier, extractable: boolean, keyUsages: readonly string[]): Promise<CryptoKey>;
  exportKey(format: 'jwk', key: CryptoKey): Promise<NodeJsonWebKey>;
  exportKey(format: 'raw' | 'pkcs8' | 'spki', key: CryptoKey): Promise<ArrayBuffer>;
  sign(algorithm: NodeAlgorithmIdentifier, key: CryptoKey, data: NodeBufferSource): Promise<ArrayBuffer>;
  verify(algorithm: NodeAlgorithmIdentifier, key: CryptoKey, signature: NodeBufferSource, data: NodeBufferSource): Promise<boolean>;
  encrypt(algorithm: NodeAlgorithmIdentifier, key: CryptoKey, data: NodeBufferSource): Promise<ArrayBuffer>;
  decrypt(algorithm: NodeAlgorithmIdentifier, key: CryptoKey, data: NodeBufferSource): Promise<ArrayBuffer>;
}
// workerd's crypto.DigestStream (developers.cloudflare.com/workers/runtime-apis/web-crypto/#digeststream): a writable
// stream whose digest is ready once it is closed. workerd's only; Node has none.
interface DigestStream extends WritableStream<ArrayBuffer | ArrayBufferView> { readonly digest: Promise<ArrayBuffer>; readonly bytesWritten: number; }

declare var crypto: {
  randomUUID(): string;
  getRandomValues<T extends ArrayBufferView>(a: T): T;
  readonly subtle: SubtleCrypto;
  DigestStream: { prototype: DigestStream; new (algorithm: string | { name: string }): DigestStream };
};
// The Fetch standard (WHATWG, fetch.spec.whatwg.org), Node 22's and workerd's globals (globals.html): Headers, Response
// and Request build and read an HTTP message held in memory, in the process; `fetch` itself (below) reaches out. Declared
// once as globals, so a module hits the same model whichever runtime (Node or workerd) it runs on.
interface Headers {
  get(name: string): string | null;
  has(name: string): boolean;
  set(name: string, value: string): void;
  append(name: string, value: string): void;
  delete(name: string): void;
  forEach(callback: (value: string, key: string, parent: Headers) => void): void;
  keys(): IterableIterator<string>;
  values(): IterableIterator<string>;
  entries(): IterableIterator<[string, string]>;
  [Symbol.iterator](): IterableIterator<[string, string]>;
}
declare var Headers: { prototype: Headers; new (init?: Headers | Record<string, string> | readonly (readonly [string, string])[]): Headers };
type NodeBodyInit = string | Uint8Array | ArrayBuffer | ArrayBufferView | Blob | ReadableStream | URLSearchParams | FormData | null;
// The Fetch standard's RequestInit (fetch.spec.whatwg.org/#requestinit), as Node 22 and workerd take it: what a product
// names for the options of `fetch` and of `new Request`. Every member `fetch` and `new Request` take below is here with
// the same kind, so a value of this kind is one they take.
interface RequestInit {
  method?: string;
  headers?: Headers | Record<string, string> | readonly (readonly [string, string])[];
  body?: NodeBodyInit;
  signal?: AbortSignal;
  redirect?: string;
  cache?: string;
  credentials?: string;
  mode?: string;
  referrer?: string;
  referrerPolicy?: string;
  integrity?: string;
  keepalive?: boolean;
  duplex?: 'half';
}
// Response's and Request's body members are written on each (not a shared base), so each is named by its own kind
// (Response.text, Request.json): the body is read in memory, so these classify `in` with the rest of Response/Request.
interface Response {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
  readonly url: string;
  readonly redirected: boolean;
  readonly type: string;
  readonly body: ReadableStream<Uint8Array> | null;
  readonly bodyUsed: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
  bytes(): Promise<Uint8Array>;
  blob(): Promise<Blob>;
  formData(): Promise<FormData>;
  text(): Promise<string>;
  json(): Promise<unknown>;
  clone(): Response;
}
declare var Response: {
  prototype: Response;
  new (body?: NodeBodyInit, init?: { status?: number; statusText?: string; headers?: Headers | Record<string, string> | readonly (readonly [string, string])[] }): Response;
  json(data: unknown, init?: { status?: number; statusText?: string; headers?: Headers | Record<string, string> }): Response;
  redirect(url: string | URL, status?: number): Response;
  error(): Response;
};
interface Request {
  readonly method: string;
  readonly url: string;
  readonly headers: Headers;
  readonly signal: AbortSignal;
  readonly redirect: string;
  readonly body: ReadableStream<Uint8Array> | null;
  readonly bodyUsed: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
  bytes(): Promise<Uint8Array>;
  blob(): Promise<Blob>;
  formData(): Promise<FormData>;
  text(): Promise<string>;
  json(): Promise<unknown>;
  clone(): Request;
}
declare var Request: {
  prototype: Request;
  new (input: string | URL | Request, init?: { method?: string; headers?: Headers | Record<string, string> | readonly (readonly [string, string])[]; body?: NodeBodyInit; signal?: AbortSignal; redirect?: string }): Request;
};
// The Streams Standard's TransformStream (WHATWG, streams.spec.whatwg.org), Node 22's and workerd's globals
// (webstreams.html): a writable and a readable paired by a transform, in the process.
interface TransformStreamDefaultController<O = unknown> {
  readonly desiredSize: number | null;
  enqueue(chunk?: O): void;
  error(reason?: unknown): void;
  terminate(): void;
}
interface TransformStream<I = unknown, O = unknown> {
  readonly readable: ReadableStream<O>;
  readonly writable: WritableStream<I>;
}
declare var TransformStream: {
  prototype: TransformStream;
  new <I = unknown, O = unknown>(transformer?: { start?(controller: TransformStreamDefaultController<O>): unknown; transform?(chunk: I, controller: TransformStreamDefaultController<O>): unknown; flush?(controller: TransformStreamDefaultController<O>): unknown },
    writableStrategy?: { highWaterMark?: number; size?(chunk: I): number }, readableStrategy?: { highWaterMark?: number; size?(chunk: O): number }): TransformStream<I, O>;
};
// workerd's FixedLengthStream (developers.cloudflare.com/workers/runtime-apis/streams): a TransformStream of a known length.
interface FixedLengthStream extends TransformStream<ArrayBuffer | ArrayBufferView | string, Uint8Array> {}
declare var FixedLengthStream: { prototype: FixedLengthStream; new (length: number | bigint): FixedLengthStream };
// WebAssembly (webassembly.github.io/spec, the JS API), Node 22's and workerd's: compiling and instantiating a module
// from bytes, both the value (WebAssembly.instantiate) and the types (WebAssembly.Instance), in the process.
declare namespace WebAssembly {
  interface Module {}
  interface Instance { readonly exports: Record<string, unknown>; }
  interface Memory { readonly buffer: ArrayBuffer; grow(delta: number): number; }
  interface Table { readonly length: number; get(index: number): unknown; set(index: number, value: unknown): void; grow(delta: number): number; }
  interface Global<T = unknown> { value: T; valueOf(): T; }
  function instantiate(bytes: ArrayBuffer | ArrayBufferView, importObject?: Record<string, Record<string, unknown>>): Promise<{ module: Module; instance: Instance }>;
  function instantiate(moduleObject: Module, importObject?: Record<string, Record<string, unknown>>): Promise<Instance>;
  function compile(bytes: ArrayBuffer | ArrayBufferView): Promise<Module>;
  function validate(bytes: ArrayBuffer | ArrayBufferView): boolean;
  const Module: { prototype: Module; new (bytes: ArrayBuffer | ArrayBufferView): Module };
  const Instance: { prototype: Instance; new (moduleObject: Module, importObject?: Record<string, Record<string, unknown>>): Instance };
  const Memory: { prototype: Memory; new (descriptor: { initial: number; maximum?: number; shared?: boolean }): Memory };
  const Table: { prototype: Table; new (descriptor: { element: string; initial: number; maximum?: number }): Table };
}
declare function fetch(input: string | URL | Request, init?: { method?: string; headers?: Headers | Record<string, string> | readonly (readonly [string, string])[]; body?: NodeBodyInit; signal?: AbortSignal; redirect?: string }): Promise<Response>;
declare var performance: { now(): number };
