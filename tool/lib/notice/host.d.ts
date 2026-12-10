// The rest of the tool's description of the host, read with node.d.ts by every reading (ts.mjs: the reading under the
// coding standard, makeStandardProgram, and the check's, makeProgram; build text 2, section 10), so that a name the one
// finds the other finds too. Two things:
// 1. What Node hands a listener is any, as Node's own descriptions give it, so that R1 lists each use. (The one untyped
//    channel of the language's own library, JSON.parse, is given the kind unknown in standard.d.ts, which the reading
//    under the standard alone reads.)
// 2. The Node modules a product names, so that each use is a facility the inventory lists by its qualified name
//    (R14), and each path, program or worker argument is one the tool evaluates (S5, S6). A member left out is a
//    complaint of the checker: a place, never invisible (study-references §1.3).

type NodePathLike = string | URL;
interface NodeDirent { name: string; isFile(): boolean; isDirectory(): boolean; }
// fs.html (Node 22), fs.Stats: mode is the file's type and permission bits; uid and gid its owner.
interface NodeStats { size: number; mtimeMs: number; mode: number; uid: number; gid: number; isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean; }
interface NodeReadOptions { encoding?: string; flag?: string; }
// fs.rmSync's options: maxRetries and retryDelay, for EBUSY and the like (fs.html#fsrmsyncpath-options)
interface NodeRmOptions { recursive?: boolean; force?: boolean; maxRetries?: number; retryDelay?: number; }

// Buffer (Node 22, buffer.html): a Uint8Array with Node's encodings, global and in node:buffer. What a file read with no
// encoding hands back.
interface Buffer extends Uint8Array {
  toString(encoding?: string, start?: number, end?: number): string;
  toJSON(): { type: 'Buffer'; data: number[] };
  equals(other: Uint8Array): boolean;
  compare(target: Uint8Array, targetStart?: number, targetEnd?: number, sourceStart?: number, sourceEnd?: number): number;
  copy(target: Uint8Array, targetStart?: number, sourceStart?: number, sourceEnd?: number): number;
  write(text: string, offset?: number, length?: number, encoding?: string): number;
  subarray(start?: number, end?: number): Buffer;
  slice(start?: number, end?: number): Buffer;
  indexOf(value: string | number | Uint8Array, byteOffset?: number, encoding?: string): number;
  includes(value: string | number | Uint8Array, byteOffset?: number, encoding?: string): boolean;
  // reading and writing numbers at an offset (buffer.html, buf.readUInt32BE and its kin; the names with Uint are aliases)
  readUInt8(offset?: number): number; readUint8(offset?: number): number; readInt8(offset?: number): number;
  readUInt16BE(offset?: number): number; readUInt16LE(offset?: number): number; readUint16BE(offset?: number): number; readUint16LE(offset?: number): number;
  readUInt32BE(offset?: number): number; readUInt32LE(offset?: number): number; readUint32BE(offset?: number): number; readUint32LE(offset?: number): number;
  readInt16BE(offset?: number): number; readInt16LE(offset?: number): number; readInt32BE(offset?: number): number; readInt32LE(offset?: number): number;
  readUIntBE(offset: number, byteLength: number): number; readUIntLE(offset: number, byteLength: number): number;
  readUintBE(offset: number, byteLength: number): number; readUintLE(offset: number, byteLength: number): number;
  readIntBE(offset: number, byteLength: number): number; readIntLE(offset: number, byteLength: number): number;
  readBigUInt64BE(offset?: number): bigint; readBigUInt64LE(offset?: number): bigint; readBigInt64BE(offset?: number): bigint; readBigInt64LE(offset?: number): bigint;
  writeUInt8(value: number, offset?: number): number; writeUint8(value: number, offset?: number): number; writeInt8(value: number, offset?: number): number;
  writeUInt16BE(value: number, offset?: number): number; writeUInt16LE(value: number, offset?: number): number; writeUint16BE(value: number, offset?: number): number; writeUint16LE(value: number, offset?: number): number;
  writeUInt32BE(value: number, offset?: number): number; writeUInt32LE(value: number, offset?: number): number; writeUint32BE(value: number, offset?: number): number; writeUint32LE(value: number, offset?: number): number;
  writeInt16BE(value: number, offset?: number): number; writeInt16LE(value: number, offset?: number): number; writeInt32BE(value: number, offset?: number): number; writeInt32LE(value: number, offset?: number): number;
  writeUIntBE(value: number, offset: number, byteLength: number): number; writeUIntLE(value: number, offset: number, byteLength: number): number;
  writeUintBE(value: number, offset: number, byteLength: number): number; writeUintLE(value: number, offset: number, byteLength: number): number;
  writeIntBE(value: number, offset: number, byteLength: number): number; writeIntLE(value: number, offset: number, byteLength: number): number;
  writeBigUInt64BE(value: bigint, offset?: number): number; writeBigUInt64LE(value: bigint, offset?: number): number;
  writeBigInt64BE(value: bigint, offset?: number): number; writeBigInt64LE(value: bigint, offset?: number): number;
}
interface BufferConstructor {
  of(...items: number[]): Buffer;
  from(data: string, encoding?: string): Buffer;
  from(data: Uint8Array | readonly number[] | ArrayBuffer): Buffer;
  alloc(size: number, fill?: string | number | Uint8Array, encoding?: string): Buffer;
  allocUnsafe(size: number): Buffer;
  byteLength(data: string | Uint8Array | ArrayBuffer, encoding?: string): number;
  concat(list: readonly Uint8Array[], totalLength?: number): Buffer;
  isBuffer(value: unknown): value is Buffer;
  isEncoding(encoding: string): boolean;
  compare(a: Uint8Array, b: Uint8Array): number;
}
declare var Buffer: BufferConstructor;
declare module 'node:buffer' {
  const Buffer: BufferConstructor;
  export { Buffer };
}
declare module 'buffer' { export * from 'node:buffer'; }

declare module 'node:fs' {
  export function readFileSync(path: NodePathLike, options: string | { encoding: string; flag?: string }): string;
  export function readFileSync(path: NodePathLike): Buffer;
  export function writeFileSync(path: NodePathLike, data: string | Uint8Array, options?: string | { encoding?: string; flag?: string }): void;
  export function appendFileSync(path: NodePathLike, data: string | Uint8Array): void;
  export function existsSync(path: NodePathLike): boolean;
  export function readdirSync(path: NodePathLike, options: { withFileTypes: true; recursive?: boolean }): NodeDirent[];
  export function readdirSync(path: NodePathLike, options?: { recursive?: boolean }): string[];
  export function mkdirSync(path: NodePathLike, options?: { recursive?: boolean }): string | undefined;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: NodePathLike, options?: NodeRmOptions): void;
  export function unlinkSync(path: NodePathLike): void;
  export function renameSync(from: NodePathLike, to: NodePathLike): void;
  export function copyFileSync(from: NodePathLike, to: NodePathLike): void;
  export function statSync(path: NodePathLike): NodeStats;
  // fs.html (Node 22): lstatSync (a link's own stats), chmodSync, chownSync, openSync (a file descriptor) and closeSync
  export function lstatSync(path: NodePathLike): NodeStats;
  export function chmodSync(path: NodePathLike, mode: string | number): void;
  export function chownSync(path: NodePathLike, uid: number, gid: number): void;
  export function openSync(path: NodePathLike, flags?: string | number, mode?: string | number): number;
  export function closeSync(fd: number): void;
  export function createReadStream(path: NodePathLike): NodeReadable;
  export function createWriteStream(path: NodePathLike): NodeWritable;
  // fs.html (Node 22): the rest of the synchronous calls a product's jobs named, each as its section there gives it.
  // accessSync throws where the path cannot be reached in the mode given (constants.F_OK and its kin).
  export function accessSync(path: NodePathLike, mode?: number): void;
  export function cpSync(from: NodePathLike, to: NodePathLike, options?: { recursive?: boolean; force?: boolean; errorOnExist?: boolean; dereference?: boolean; preserveTimestamps?: boolean }): void;
  export function realpathSync(path: NodePathLike): string;
  export function symlinkSync(target: NodePathLike, path: NodePathLike, type?: string | null): void;
  export function readlinkSync(path: NodePathLike): string;
  export function linkSync(existingPath: NodePathLike, newPath: NodePathLike): void;
  export function rmdirSync(path: NodePathLike): void;
  export function utimesSync(path: NodePathLike, atime: number | string | Date, mtime: number | string | Date): void;
  export function truncateSync(path: NodePathLike, length?: number): void;
  export function ftruncateSync(fd: number, length?: number): void;
  export function fstatSync(fd: number): NodeStats;
  export function fsyncSync(fd: number): void;
  export function readSync(fd: number, buffer: Uint8Array, offset?: number, length?: number, position?: number | null): number;
  export function writeSync(fd: number, data: string | Uint8Array, position?: number | null, encoding?: string): number;
  export const constants: {
    readonly F_OK: number; readonly R_OK: number; readonly W_OK: number; readonly X_OK: number;
    readonly COPYFILE_EXCL: number; readonly COPYFILE_FICLONE: number; readonly COPYFILE_FICLONE_FORCE: number;
    readonly O_RDONLY: number; readonly O_WRONLY: number; readonly O_RDWR: number; readonly O_CREAT: number; readonly O_EXCL: number;
    readonly O_TRUNC: number; readonly O_APPEND: number;
  };
  // fs.promises (fs.html#fspromises): the same object as node:fs/promises
  export const promises: typeof import('node:fs/promises');
  const fs: {
    accessSync: typeof accessSync; cpSync: typeof cpSync; realpathSync: typeof realpathSync; symlinkSync: typeof symlinkSync;
    readlinkSync: typeof readlinkSync; linkSync: typeof linkSync; rmdirSync: typeof rmdirSync; utimesSync: typeof utimesSync;
    truncateSync: typeof truncateSync; ftruncateSync: typeof ftruncateSync; fstatSync: typeof fstatSync; fsyncSync: typeof fsyncSync;
    readSync: typeof readSync; writeSync: typeof writeSync; constants: typeof constants; promises: typeof promises;
    readFileSync: typeof readFileSync; writeFileSync: typeof writeFileSync; appendFileSync: typeof appendFileSync;
    existsSync: typeof existsSync; readdirSync: typeof readdirSync; mkdirSync: typeof mkdirSync; mkdtempSync: typeof mkdtempSync;
    rmSync: typeof rmSync; unlinkSync: typeof unlinkSync; renameSync: typeof renameSync; copyFileSync: typeof copyFileSync;
    statSync: typeof statSync; createReadStream: typeof createReadStream; createWriteStream: typeof createWriteStream;
    lstatSync: typeof lstatSync; chmodSync: typeof chmodSync; chownSync: typeof chownSync; openSync: typeof openSync; closeSync: typeof closeSync;
  };
  export default fs;
}
// fs.html (Node 22), promises API: open (a FileHandle) and rename, beside the others.
interface NodeFileHandle {
  readFile(options: string | { encoding: string }): Promise<string>;
  readFile(): Promise<Buffer>;
  writeFile(data: string | Uint8Array, options?: string | { encoding?: string }): Promise<void>;
  read(buffer: Uint8Array, offset?: number, length?: number, position?: number | null): Promise<{ bytesRead: number; buffer: Uint8Array }>;
  write(data: string | Uint8Array): Promise<{ bytesWritten: number; buffer: string | Uint8Array }>;
  stat(): Promise<NodeStats>;
  truncate(length?: number): Promise<void>;
  sync(): Promise<void>;
  close(): Promise<void>;
  readonly fd: number;
}
declare module 'node:fs/promises' {
  export function readFile(path: NodePathLike, options: string | { encoding: string }): Promise<string>;
  export function readFile(path: NodePathLike): Promise<Buffer>;
  export function writeFile(path: NodePathLike, data: string | Uint8Array, options?: string | { encoding?: string }): Promise<void>;
  export function readdir(path: NodePathLike): Promise<string[]>;
  export function mkdir(path: NodePathLike, options?: { recursive?: boolean }): Promise<string | undefined>;
  export function mkdtemp(prefix: string): Promise<string>;
  export function rm(path: NodePathLike, options?: NodeRmOptions): Promise<void>;
  export function rename(from: NodePathLike, to: NodePathLike): Promise<void>;
  export function open(path: NodePathLike, flags?: string | number, mode?: string | number): Promise<NodeFileHandle>;
  export function stat(path: NodePathLike): Promise<NodeStats>;
  // fs.html (Node 22), promises API: the rest of the calls a product's jobs named
  export function lstat(path: NodePathLike): Promise<NodeStats>;
  export function access(path: NodePathLike, mode?: number): Promise<void>;
  export function appendFile(path: NodePathLike, data: string | Uint8Array, options?: string | { encoding?: string }): Promise<void>;
  export function chmod(path: NodePathLike, mode: string | number): Promise<void>;
  export function copyFile(from: NodePathLike, to: NodePathLike, mode?: number): Promise<void>;
  export function cp(from: NodePathLike, to: NodePathLike, options?: { recursive?: boolean; force?: boolean; errorOnExist?: boolean; dereference?: boolean; preserveTimestamps?: boolean }): Promise<void>;
  export function realpath(path: NodePathLike): Promise<string>;
  export function unlink(path: NodePathLike): Promise<void>;
  export function rmdir(path: NodePathLike): Promise<void>;
  export function symlink(target: NodePathLike, path: NodePathLike, type?: string | null): Promise<void>;
  export function readlink(path: NodePathLike): Promise<string>;
  export function link(existingPath: NodePathLike, newPath: NodePathLike): Promise<void>;
  export function utimes(path: NodePathLike, atime: number | string | Date, mtime: number | string | Date): Promise<void>;
  export function truncate(path: NodePathLike, length?: number): Promise<void>;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
  export function dirname(path: string): string;
  export function basename(path: string, suffix?: string): string;
  export function extname(path: string): string;
  export function relative(from: string, to: string): string;
  export function normalize(path: string): string;
  export function isAbsolute(path: string): boolean;
  export const sep: string;
  const path: {
    join: typeof join; resolve: typeof resolve; dirname: typeof dirname; basename: typeof basename; extname: typeof extname;
    relative: typeof relative; normalize: typeof normalize; isAbsolute: typeof isAbsolute; sep: string;
  };
  export default path;
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
  export function pathToFileURL(path: string): URL;
  // url.html (Node 22): the WHATWG URL classes, the same as the globals; the domain conversions; a URL as the options
  // http.request takes; a URL written out (url.format(URL, options)); and the legacy parse and format of a URL's parts
  // (url.html#legacy-url-api), all computed on their arguments.
  export { URL, URLSearchParams };
  export function domainToASCII(domain: string): string;
  export function domainToUnicode(domain: string): string;
  export function urlToHttpOptions(url: URL): { protocol: string; hostname: string; hash: string; search: string; pathname: string; path: string; href: string; port?: number; auth?: string };
  export function format(url: URL, options?: { auth?: boolean; fragment?: boolean; search?: boolean; unicode?: boolean }): string;
  export function format(urlObject: string | { protocol?: string | null; slashes?: boolean | null; auth?: string | null; host?: string | null; port?: string | number | null; hostname?: string | null; hash?: string | null; search?: string | null; query?: string | Record<string, unknown> | null; pathname?: string | null }): string;
  export function parse(urlString: string): { protocol: string | null; slashes: boolean | null; auth: string | null; host: string | null; port: string | null; hostname: string | null; hash: string | null; search: string | null; query: string | null; pathname: string | null; path: string | null; href: string };
}
declare module 'node:os' {
  export function tmpdir(): string;
  export function homedir(): string;
  export function totalmem(): number;
  export const EOL: string;
}
interface NodeChild {
  stdout: NodeReadable;
  stderr: NodeReadable;
  stdin: NodeWritable;
  pid: number | undefined;
  on(event: string, listener: (...args: any[]) => void): NodeChild;
  kill(signal?: string | number): boolean;
}
interface NodeSpawnOptions { cwd?: string; env?: Record<string, string | undefined>; input?: string | Uint8Array; encoding?: string; stdio?: unknown; timeout?: number; maxBuffer?: number; killSignal?: string | number; shell?: boolean | string; windowsHide?: boolean; }
// child_process.html#child_processspawnsynccommand-args-options: output is the results from stdio, [stdin's, stdout, stderr]
interface NodeSpawnResult { pid: number; output: (string | null)[]; status: number | null; signal: string | null; stdout: string; stderr: string; error?: Error; }
declare module 'node:child_process' {
  export function spawn(command: string, args?: readonly string[], options?: NodeSpawnOptions): NodeChild;
  export function spawnSync(command: string, args?: readonly string[], options?: NodeSpawnOptions): NodeSpawnResult;
  export function exec(command: string, options?: NodeSpawnOptions, callback?: (error: Error | null, stdout: string, stderr: string) => void): NodeChild;
  export function execSync(command: string, options?: NodeSpawnOptions): string;
  export function execFile(file: string, args?: readonly string[], options?: NodeSpawnOptions, callback?: (error: Error | null, stdout: string, stderr: string) => void): NodeChild;
  export function execFileSync(file: string, args?: readonly string[], options?: NodeSpawnOptions): string;
  export function fork(modulePath: string | URL, args?: readonly string[], options?: NodeSpawnOptions): NodeChild;
}
interface NodeMessagePort {
  on(event: string, listener: (value: any) => void): NodeMessagePort;
  postMessage(value: unknown): void;
  close(): void;
}
declare module 'node:worker_threads' {
  export class Worker {
    constructor(filename: string | URL, options?: { workerData?: unknown; argv?: string[] });
    on(event: string, listener: (value: any) => void): Worker;
    postMessage(value: unknown): void;
    terminate(): Promise<number>;
  }
  export class BroadcastChannel {
    constructor(name: string);
    onmessage: ((message: any) => void) | null;
    postMessage(value: unknown): void;
    close(): void;
  }
  export class MessageChannel { port1: NodeMessagePort; port2: NodeMessagePort; }
  export const parentPort: NodeMessagePort | null;
  export const workerData: any;
  export const isMainThread: boolean;
  export function setEnvironmentData(key: string, value: unknown): void;
  export function getEnvironmentData(key: string): unknown;
}
declare module 'node:module' {
  export function createRequire(path: string | URL): ((id: string) => any) & { resolve(id: string): string };
  // module.register (module.html): installs a module-loader hook, process-wide; no product may use it (S2, refs.mjs NEVER).
  // Declared so a use is recognised and placed by its rule, not read as a missing export (a gap in the description).
  export function register(specifier: string | URL, parentURL?: string | URL, options?: { data?: unknown; transferList?: unknown[] }): void;
  export const builtinModules: string[];
  // module.html (Node 22): whether a name is one of Node's own modules; the package.json that governs a specifier
  // (v22.14.0); and module.syncBuiltinESMExports
  export function isBuiltin(moduleName: string): boolean;
  export function findPackageJSON(specifier: string | URL, base?: string | URL): string | undefined;
  export function syncBuiltinESMExports(): void;
}
declare module 'node:diagnostics_channel' {
  export function channel(name: string): { publish(message: unknown): void; subscribe(listener: (message: any) => void): void };
}
declare module 'node:readline' {
  export function createInterface(options: { input: NodeReadable; crlfDelay?: number }): AsyncIterable<string> & { close(): void; on(event: string, listener: (...args: any[]) => void): unknown };
}
// crypto.html (Node 22). A Hash's digest() with no encoding hands back a Buffer. Keys (KeyObject, createPrivateKey,
// createPublicKey), one-shot signatures (sign, verify), ciphers with a key and IV handed in (createCipheriv,
// createDecipheriv), and webcrypto, the same Web Crypto API as the global crypto.
type NodeKeyInput = string | Uint8Array | { key: string | Uint8Array | NodeJsonWebKey; format?: 'pem' | 'der' | 'jwk'; type?: string; passphrase?: string | Uint8Array; encoding?: string };
interface NodeCipher {
  update(data: string | Uint8Array, inputEncoding?: string): Buffer;
  update(data: string | Uint8Array, inputEncoding: string | undefined, outputEncoding: string): string;
  final(): Buffer;
  final(outputEncoding: string): string;
  setAAD(buffer: Uint8Array, options?: { plaintextLength?: number }): NodeCipher;
  getAuthTag(): Buffer;
  setAutoPadding(autoPadding?: boolean): NodeCipher;
}
interface NodeDecipher {
  update(data: string | Uint8Array, inputEncoding?: string): Buffer;
  update(data: string | Uint8Array, inputEncoding: string | undefined, outputEncoding: string): string;
  final(): Buffer;
  final(outputEncoding: string): string;
  setAAD(buffer: Uint8Array, options?: { plaintextLength?: number }): NodeDecipher;
  setAuthTag(buffer: Uint8Array): NodeDecipher;
  setAutoPadding(autoPadding?: boolean): NodeDecipher;
}
interface NodeHash {
  update(data: string | Uint8Array, inputEncoding?: string): NodeHash;
  digest(): Buffer;
  digest(encoding: string): string;
  copy(): NodeHash;
}
interface NodeWebCrypto { readonly subtle: SubtleCrypto; getRandomValues<T extends ArrayBufferView>(a: T): T; randomUUID(): string; }
declare module 'node:crypto' {
  export function randomUUID(): string;
  export function createHash(algorithm: string): NodeHash;
  export class KeyObject {
    private constructor();
    readonly type: 'secret' | 'public' | 'private';
    readonly asymmetricKeyType?: string;
    readonly symmetricKeySize?: number;
    export(options?: { type?: string; format?: 'pem' | 'der' | 'jwk'; cipher?: string; passphrase?: string | Uint8Array }): string | Buffer | NodeJsonWebKey;
    equals(otherKeyObject: KeyObject): boolean;
  }
  export function createPrivateKey(key: NodeKeyInput): KeyObject;
  export function createPublicKey(key: NodeKeyInput | KeyObject): KeyObject;
  export function sign(algorithm: string | null | undefined, data: Uint8Array, key: NodeKeyInput | KeyObject): Buffer;
  export function verify(algorithm: string | null | undefined, data: Uint8Array, key: NodeKeyInput | KeyObject, signature: Uint8Array): boolean;
  export function createCipheriv(algorithm: string, key: Uint8Array | KeyObject, iv: Uint8Array | null, options?: { authTagLength?: number }): NodeCipher;
  export function createDecipheriv(algorithm: string, key: Uint8Array | KeyObject, iv: Uint8Array | null, options?: { authTagLength?: number }): NodeDecipher;
  export const webcrypto: NodeWebCrypto;
}

// zlib.html (Node 22): the one-call forms (gzipSync and kin) and the streams (createGzip and kin) in common use.
type NodeZlibInput = string | ArrayBuffer | ArrayBufferView;
interface NodeZlibOptions {
  flush?: number; finishFlush?: number; chunkSize?: number; windowBits?: number; level?: number; memLevel?: number; strategy?: number;
  dictionary?: ArrayBuffer | ArrayBufferView; info?: boolean; maxOutputLength?: number;
}
interface NodeBrotliOptions { flush?: number; finishFlush?: number; chunkSize?: number; params?: Record<number, number | boolean>; maxOutputLength?: number; }
// a zlib stream: written into and read from, as a Transform stream is
interface NodeZlibStream {
  write(chunk: string | Uint8Array, callback?: (error?: Error | null) => void): boolean;
  end(callback?: () => void): void;
  end(chunk: string | Uint8Array, callback?: () => void): void;
  on(event: string, listener: (...args: any[]) => void): NodeZlibStream;
  once(event: string, listener: (...args: any[]) => void): NodeZlibStream;
  pipe<T extends NodeWritable>(destination: T, options?: { end?: boolean }): T;
  close(callback?: () => void): void;
}
declare module 'node:zlib' {
  export function gzipSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function gunzipSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function deflateSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function inflateSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function deflateRawSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function inflateRawSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function unzipSync(buffer: NodeZlibInput, options?: NodeZlibOptions): Buffer;
  export function crc32(data: string | Uint8Array, value?: number): number;
  export function brotliCompressSync(buffer: NodeZlibInput, options?: NodeBrotliOptions): Buffer;
  export function brotliDecompressSync(buffer: NodeZlibInput, options?: NodeBrotliOptions): Buffer;
  export function createGzip(options?: NodeZlibOptions): NodeZlibStream;
  export function createGunzip(options?: NodeZlibOptions): NodeZlibStream;
  export function createDeflate(options?: NodeZlibOptions): NodeZlibStream;
  export function createInflate(options?: NodeZlibOptions): NodeZlibStream;
  export function createDeflateRaw(options?: NodeZlibOptions): NodeZlibStream;
  export function createInflateRaw(options?: NodeZlibOptions): NodeZlibStream;
  export function createUnzip(options?: NodeZlibOptions): NodeZlibStream;
  export function createBrotliCompress(options?: NodeBrotliOptions): NodeZlibStream;
  export function createBrotliDecompress(options?: NodeBrotliOptions): NodeZlibStream;
  export const constants: NodeZlibConstants;
}
interface NodeZlibConstants {
  readonly Z_NO_FLUSH: number; readonly Z_SYNC_FLUSH: number; readonly Z_FULL_FLUSH: number; readonly Z_FINISH: number;
  readonly Z_BEST_SPEED: number; readonly Z_BEST_COMPRESSION: number; readonly Z_DEFAULT_COMPRESSION: number;
  readonly BROTLI_PARAM_QUALITY: number; readonly BROTLI_PARAM_MODE: number; readonly BROTLI_PARAM_SIZE_HINT: number;
  readonly BROTLI_MODE_GENERIC: number; readonly BROTLI_MODE_TEXT: number; readonly BROTLI_MIN_QUALITY: number; readonly BROTLI_MAX_QUALITY: number;
}

// http.html (Node 22): a server (createServer, its request and response) and a client request (request, get), the basics.
type NodeHeaderValue = number | string | readonly string[];
interface NodeIncomingMessage extends NodeReadable {
  readonly headers: Record<string, string | string[] | undefined>;
  readonly rawHeaders: string[];
  readonly httpVersion: string;
  readonly method?: string;
  readonly url?: string;
  readonly statusCode?: number;
  readonly statusMessage?: string;
  [Symbol.asyncIterator](): AsyncIterableIterator<Buffer, undefined, undefined>;
}
interface NodeServerResponse extends NodeWritable {
  statusCode: number;
  statusMessage: string;
  readonly headersSent: boolean;
  setHeader(name: string, value: NodeHeaderValue): NodeServerResponse;
  getHeader(name: string): number | string | string[] | undefined;
  removeHeader(name: string): void;
  writeHead(statusCode: number, headers?: Record<string, NodeHeaderValue>): NodeServerResponse;
  writeHead(statusCode: number, statusMessage: string, headers?: Record<string, NodeHeaderValue>): NodeServerResponse;
}
interface NodeServer {
  listen(port?: number, hostname?: string, callback?: () => void): NodeServer;
  listen(port?: number, callback?: () => void): NodeServer;
  close(callback?: (error?: Error) => void): NodeServer;
  address(): { port: number; family: string; address: string } | string | null;
  on(event: string, listener: (...args: any[]) => void): NodeServer;
  once(event: string, listener: (...args: any[]) => void): NodeServer;
}
interface NodeClientRequest extends NodeWritable {
  setHeader(name: string, value: NodeHeaderValue): NodeClientRequest;
  destroy(error?: Error): NodeClientRequest;
  setTimeout(timeout: number, callback?: () => void): NodeClientRequest;
}
interface NodeRequestOptions {
  protocol?: string; host?: string; hostname?: string; port?: number | string; path?: string; method?: string;
  headers?: Record<string, NodeHeaderValue>; timeout?: number; signal?: AbortSignal;
}
declare module 'node:http' {
  export function createServer(requestListener?: (request: NodeIncomingMessage, response: NodeServerResponse) => void): NodeServer;
  export function request(url: string | URL | NodeRequestOptions, callback?: (response: NodeIncomingMessage) => void): NodeClientRequest;
  export function request(url: string | URL, options: NodeRequestOptions, callback?: (response: NodeIncomingMessage) => void): NodeClientRequest;
  export function get(url: string | URL | NodeRequestOptions, callback?: (response: NodeIncomingMessage) => void): NodeClientRequest;
  export function get(url: string | URL, options: NodeRequestOptions, callback?: (response: NodeIncomingMessage) => void): NodeClientRequest;
  export const STATUS_CODES: Record<number, string | undefined>;
  export const METHODS: string[];
  export type IncomingMessage = NodeIncomingMessage;
  export type ServerResponse = NodeServerResponse;
  export type Server = NodeServer;
  export type ClientRequest = NodeClientRequest;
}

// sqlite.html (Node 22.5 and later): a database opened in the process (DatabaseSync) and its prepared statements.
// A bound blob is a Uint8Array (a byte view), not the writable ArrayBufferView shape, so a real Uint8Array is bound
// without a writable-member place (R6).
type NodeSQLInputValue = null | number | bigint | string | Uint8Array;
type NodeSQLOutputValue = null | number | bigint | string | Uint8Array;
interface NodeStatementSync {
  run(...anonymousParameters: NodeSQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  run(namedParameters: Record<string, NodeSQLInputValue>, ...anonymousParameters: NodeSQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...anonymousParameters: NodeSQLInputValue[]): Record<string, NodeSQLOutputValue> | undefined;
  get(namedParameters: Record<string, NodeSQLInputValue>, ...anonymousParameters: NodeSQLInputValue[]): Record<string, NodeSQLOutputValue> | undefined;
  all(...anonymousParameters: NodeSQLInputValue[]): Record<string, NodeSQLOutputValue>[];
  all(namedParameters: Record<string, NodeSQLInputValue>, ...anonymousParameters: NodeSQLInputValue[]): Record<string, NodeSQLOutputValue>[];
  readonly sourceSQL: string;
  readonly expandedSQL: string;
  setReadBigInts(enabled: boolean): void;
  // statement.columns() (sqlite.html): the metadata of the columns the statement returns.
  columns(): { column: string | null; database: string | null; name: string; table: string | null; type: string | null }[];
}
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(location: string, options?: { open?: boolean; readOnly?: boolean; enableForeignKeyConstraints?: boolean; enableDoubleQuotedStringLiterals?: boolean });
    open(): void;
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): NodeStatementSync;
  }
  export type StatementSync = NodeStatementSync;
}
// workerd's Durable Object SQL storage (developers.cloudflare.com/durable-objects/api/storage-api, /sql-api): the raw,
// per-instance SQLite a Durable Object reads and writes through ctx.storage.sql, with no get/list/put handle. sql.exec
// runs a statement and hands back a cursor over the rows it read; the cursor's one(), toArray(), raw(), next() and
// iteration read those rows back. Modelled as host-declared (the owner's decision D, 2 Dec 2026, deeper piece), so a
// module reading its own Durable Object storage has a known host type, as node:sqlite's DatabaseSync gives one for a
// database opened in the process. The state (ctx/state) is handed to the Durable Object by the runtime; its stored rows
// are the module's own channel (refs.mjs, ownChannel/ownSqlCursor), as node:sqlite's and @storedrows rows are.
type SqlStorageValue = ArrayBuffer | string | number | null;
interface SqlStorageCursor<T extends Record<string, SqlStorageValue> = Record<string, SqlStorageValue>> {
  next(): IteratorResult<T>;
  toArray(): T[];
  one(): T;
  raw(): IterableIterator<SqlStorageValue[]>;
  readonly columnNames: string[];
  readonly rowsRead: number;
  readonly rowsWritten: number;
  [Symbol.iterator](): IterableIterator<T>;
}
interface SqlStorage {
  exec<T extends Record<string, SqlStorageValue> = Record<string, SqlStorageValue>>(query: string, ...bindings: SqlStorageValue[]): SqlStorageCursor<T>;
  readonly databaseSize: number;
}
interface DurableObjectStorage {
  readonly sql: SqlStorage;
}
interface DurableObjectState {
  readonly storage: DurableObjectStorage;
}
declare module 'node:events' {
  export class EventEmitter {
    on(event: string, listener: (...args: any[]) => void): EventEmitter;
    emit(event: string, ...args: unknown[]): boolean;
  }
}
// process.versions (Node 22, process.html#processversions): the version strings of Node and its parts, "an object
// similar to" the example there, so only node, v8 and modules (which the text names) are certain; the others in the
// example depend on how Node was built and may be missing (no index signature: a part not named is a checker complaint).
// Fixed at start, read from the host: out, as process.version is (facilities-build).
interface NodeProcessVersions {
  readonly node: string;
  readonly v8: string;
  readonly modules: string;
  readonly acorn?: string; readonly ada?: string; readonly ares?: string; readonly base64?: string; readonly brotli?: string;
  readonly cjs_module_lexer?: string; readonly cldr?: string; readonly icu?: string; readonly llhttp?: string; readonly napi?: string;
  readonly nghttp2?: string; readonly nghttp3?: string; readonly ngtcp2?: string; readonly openssl?: string; readonly simdjson?: string;
  readonly simdutf?: string; readonly sqlite?: string; readonly tz?: string; readonly undici?: string; readonly unicode?: string;
  readonly uv?: string; readonly uvwasi?: string; readonly zlib?: string;
}
interface NodeProcess { readonly versions: NodeProcessVersions; }
declare module 'node:process' {
  const p: NodeProcess;
  export const versions: NodeProcessVersions;
  export default p;
}
interface NodeUtilTypes {
  isPromise(value: unknown): boolean; isDate(value: unknown): boolean; isRegExp(value: unknown): boolean;
  isTypedArray(value: unknown): boolean; isUint8Array(value: unknown): boolean; isAsyncFunction(value: unknown): boolean;
  isMap(value: unknown): boolean; isSet(value: unknown): boolean; isNativeError(value: unknown): boolean;
}
declare module 'node:util' {
  export function promisify<F extends (...args: never[]) => unknown>(original: F): (...args: unknown[]) => Promise<unknown>;
  export function callbackify(original: (...args: never[]) => Promise<unknown>): (...args: unknown[]) => void;
  export function format(format?: unknown, ...args: unknown[]): string;
  export function inspect(object: unknown, options?: { depth?: number | null; colors?: boolean; compact?: boolean | number; sorted?: boolean; breakLength?: number }): string;
  export function isDeepStrictEqual(a: unknown, b: unknown): boolean;
  export function inherits(constructor: Function, superConstructor: Function): void;
  export function deprecate<F extends Function>(fn: F, message: string, code?: string): F;
  export function parseArgs(config?: { args?: string[]; options?: object; strict?: boolean; allowPositionals?: boolean }): { values: Record<string, unknown>; positionals: string[] };
  export const types: NodeUtilTypes;
  export { TextEncoder, TextDecoder };
  const util: {
    promisify: typeof promisify; callbackify: typeof callbackify; format: typeof format; inspect: typeof inspect;
    isDeepStrictEqual: typeof isDeepStrictEqual; inherits: typeof inherits; deprecate: typeof deprecate; parseArgs: typeof parseArgs;
    types: typeof types; TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder;
  };
  export default util;
}
declare module 'node:vm' {
  export function runInNewContext(code: string, context?: object): unknown;
  export class Script { constructor(code: string); runInThisContext(): unknown; }
}
interface NodeTestContext {
  name: string;
  fullName: string;
  filePath: string | undefined;
  signal: AbortSignal;
  test(name: string, fn: (t: NodeTestContext) => unknown): Promise<void>;
  // a subtest's hooks, on the context (test.html#contextbeforefn-options and its kin)
  before(fn: (t: NodeTestContext) => unknown): void;
  after(fn: (t: NodeTestContext) => unknown): void;
  beforeEach(fn: (t: NodeTestContext) => unknown): void;
  afterEach(fn: (t: NodeTestContext) => unknown): void;
  runOnly(shouldRunOnlyTests: boolean): void;
  diagnostic(message: string): void;
  skip(message?: string): void;
  todo(message?: string): void;
  plan(count: number): void;
  mock: NodeMock;
}
interface NodeMockFunction { mock: { calls: { arguments: unknown[]; result: unknown }[]; callCount(): number }; }
// mock.property (test.html#mockpropertyobject-propertyname-value, added in Node v22.20.0): the object, its property
// mocked, with the property's MockPropertyContext as `mock`
interface NodeMockPropertyContext<V> {
  readonly accesses: { type: 'get' | 'set'; value: V; stack: Error }[];
  accessCount(): number;
  mockImplementation(value: V): void;
  mockImplementationOnce(value: V, onAccess?: number): void;
  resetAccesses(): void;
  restore(): void;
}
interface NodeMock {
  fn<F extends (...args: never[]) => unknown>(original?: F): F & NodeMockFunction;
  method<O extends object, K extends keyof O>(object: O, methodName: K, implementation?: O[K]): NodeMockFunction;
  property<O extends object, K extends keyof O>(object: O, propertyName: K, value?: O[K]): O & { mock: NodeMockPropertyContext<O[K]> };
  module(specifier: string, options?: { namedExports?: object; defaultExport?: unknown }): { restore(): void };
  timers: { enable(options?: { apis?: string[]; now?: number | Date }): void; tick(ms?: number): void; reset(): void; runAll(): void; setTime(ms: number): void };
  restoreAll(): void;
}
type NodeTestFn = (t: NodeTestContext) => unknown;
declare module 'node:test' {
  export function test(name: string, fn: NodeTestFn): Promise<void>;
  export function test(name: string, options: { skip?: boolean | string; todo?: boolean | string; timeout?: number }, fn: NodeTestFn): Promise<void>;
  export function it(name: string, fn: NodeTestFn): Promise<void>;
  export function describe(name: string, fn: () => unknown): Promise<void>;
  export function suite(name: string, fn: () => unknown): Promise<void>;
  export function before(fn: () => unknown): void;
  export function after(fn: () => unknown): void;
  export function beforeEach(fn: () => unknown): void;
  export function afterEach(fn: () => unknown): void;
  export const mock: NodeMock;
  export default test;
}

// The same modules under their names without the node: prefix.
declare module 'fs' { export * from 'node:fs'; import fs from 'node:fs'; export default fs; }
declare module 'fs/promises' { export * from 'node:fs/promises'; }
declare module 'path' { export * from 'node:path'; import path from 'node:path'; export default path; }
declare module 'url' { export * from 'node:url'; }
declare module 'os' { export * from 'node:os'; }
declare module 'child_process' { export * from 'node:child_process'; }
declare module 'worker_threads' { export * from 'node:worker_threads'; }
declare module 'module' { export * from 'node:module'; }
declare module 'crypto' { export * from 'node:crypto'; }
declare module 'events' { export * from 'node:events'; }
declare module 'readline' { export * from 'node:readline'; }
declare module 'zlib' { export * from 'node:zlib'; }
declare module 'http' { export * from 'node:http'; }
declare module 'util' { export * from 'node:util'; import util from 'node:util'; export default util; }
