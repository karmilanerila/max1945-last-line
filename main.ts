// Last-Line Deduper: keep each distinct line at its last occurrence, byte-exact.
// Backward byte scan. Lines up to 4 bytes pack into one int32 key (exact
// identity); longer lines key on a hash of all their bytes (packed words for
// 5-8 bytes, word-wise FNV-style beyond) and confirm table hits byte by byte.
// Open-addressing table in two Int32Arrays (key, start+1), grown at 70% load.
// Kept lines copy backward into the output, ending in last-occurrence order.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const inDir = process.env.INPUT_DIR || "/input";
const outDir = process.env.OUTPUT_DIR || "/output";
const name = readdirSync(inDir).find((f) => f.endsWith(".in")) as string;
const b = readFileSync(inDir + "/" + name);
const n = b.length;
const out = Buffer.allocUnsafe(n);
let cap = 1024, shift = 22;
const est = n >> 2;
while (cap < est && cap < 4194304) { cap <<= 1; shift--; }
let mask = cap - 1, growAt = (cap * 7) / 10;
let A = new Int32Array(cap), P = new Int32Array(cap);
let count = 0, dest = n, e = n - 1;
while (e > 0) {
  let s = e - 1;
  while (s >= 0 && b[s] !== 10) s--;
  s++;
  const len = e - s;
  let a: number, h: number;
  if (len <= 4) {
    a = b[s] | (len > 1 ? b[s+1] << 8 : 0) | (len > 2 ? b[s+2] << 16 : 0) | (len > 3 ? b[s+3] << 24 : 0);
    h = Math.imul(a ^ len, 0x9e3779b1);
  } else if (len <= 8) {
    const pa = b[s] | b[s+1] << 8 | b[s+2] << 16 | b[s+3] << 24;
    const bb = b[s+4] | (len > 5 ? b[s+5] << 8 : 0) | (len > 6 ? b[s+6] << 16 : 0) | (len > 7 ? b[s+7] << 24 : 0);
    // Mix bb separately: a plain pa^bb fold cancels structured (digit) bytes.
    a = h = Math.imul(pa ^ Math.imul(bb, 0x85ebca6b) ^ len, 0x9e3779b1);
  } else {
    a = (0x811c9dc5 ^ len) | 0;
    let i = s;
    const e4 = e - 4;
    for (; i <= e4; i += 4) { a ^= b[i] | b[i+1] << 8 | b[i+2] << 16 | b[i+3] << 24; a = Math.imul(a, 0x01000193); }
    if (i < e) { a ^= b[e-4] | b[e-3] << 8 | b[e-2] << 16 | b[e-1] << 24; a = Math.imul(a, 0x01000193); }
    h = Math.imul(a, 0x9e3779b1);
  }
  let idx = h >>> shift;
  for (;;) {
    const p = P[idx];
    if (p === 0) {
      A[idx] = a; P[idx] = s + 1; count++;
      let d = dest; out[--d] = 10;
      for (let i = e - 1; i >= s; i--) out[--d] = b[i];
      dest = d;
      if (count >= growAt && cap < 4194304) {
        const oA = A, oP = P;
        cap <<= 1; shift--; mask = cap - 1; growAt = (cap * 7) / 10;
        A = new Int32Array(cap); P = new Int32Array(cap);
        for (let i = 0; i < oP.length; i++) {
          const op = oP[i];
          if (op === 0) continue;
          const oa = oA[i];
          let olen = 0;
          while (b[op - 1 + olen] !== 10) olen++;
          const oh = olen <= 4 ? Math.imul(oa ^ olen, 0x9e3779b1)
            : olen <= 8 ? oa : Math.imul(oa, 0x9e3779b1);
          let oi = oh >>> shift;
          while (P[oi] !== 0) oi = (oi + 1) & mask;
          A[oi] = oa; P[oi] = op;
        }
      }
      break;
    }
    if (A[idx] === a) {
      const ps = p - 1;
      // The LF check also rejects a longer line whose hash equals a packed
      // short key: its byte at this offset is never an LF.
      let same = b[ps + len] === 10;
      if (len <= 4) { if (same) break; }
      else if (same) {
        for (let i = 0; i < len; i++) if (b[ps+i] !== b[s+i]) { same = false; break; }
        if (same) break;
      }
    }
    idx = (idx + 1) & mask;
  }
  if (s === 0) break;
  e = s - 1;
}
writeFileSync(outDir + "/" + name.slice(0, -3) + ".out", out.subarray(dest, n));
