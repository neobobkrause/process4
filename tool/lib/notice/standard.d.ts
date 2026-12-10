// What the reading under the coding standard alone is told of the host, beside node.d.ts and host.d.ts (ts.mjs,
// makeStandardProgram; build text 2, section 10): every untyped channel has the kind unknown (R1, R2; every-reference
// §3.1), so that R1 lists each use. JSON.parse hands back unknown (an overload merged ahead of the library's). The
// check's two refusals do not read this file (ts.mjs, makeProgram): there JSON.parse hands back any, as the language's
// library gives it, so that no refusal comes from a value read from text.

interface JSON {
  parse(text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown): unknown;
}
