/**
 * MD5 (RFC 1321) — vendored, dependency-free implementation.
 *
 * MD5 is cryptographically broken and MUST NOT be used for security purposes
 * (signatures, password storage, integrity checks against a malicious actor). It is
 * used here purely as a secondary, non-sensitive hash of a customer identifier for
 * the GTM `purchase` event (see hash.ts / hashIdentifier), matching the hash formats
 * ad platforms (Meta/Google Enhanced Conversions) accept alongside SHA-256.
 *
 * Source: reimplemented directly from the RFC 1321 specification
 * (https://www.ietf.org/rfc/rfc1321.txt) and its widely-mirrored Wikipedia
 * pseudocode (https://en.wikipedia.org/wiki/MD5#Pseudocode), which is the common
 * basis for MIT-licensed browser MD5 libraries (e.g. blueimp-md5,
 * https://github.com/blueimp/JavaScript-MD5, MIT License). Per-round additive
 * constants (K) are computed from `floor(2^32 * abs(sin(i)))` as specified by RFC
 * 1321 rather than hardcoded, so there is no 64-entry magic-number table to
 * transcribe incorrectly.
 *
 * MIT License
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in the
 * Software without restriction, including without limitation the rights to use,
 * copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN
 * AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
 * WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/** Per-round left-rotate amounts (4 rounds x 16 steps), per RFC 1321 Section 3.4. */
const SHIFT_AMOUNTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

/** Additive constants K[i] = floor(2^32 * |sin(i + 1)|), i = 0..63 (RFC 1321 Section 3.4). */
const ADDITIVE_CONSTANTS = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  ADDITIVE_CONSTANTS[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32);
}

function add32(a: number, b: number): number {
  return (a + b) | 0;
}

function rotateLeft(x: number, c: number): number {
  return (x << c) | (x >>> (32 - c));
}

/** Right-pads with 0x80, zero-fills, then appends the 64-bit little-endian bit length. */
function padMessage(bytes: Uint8Array): Uint8Array {
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 2 ** 32), true);
  return padded;
}

/** MD5 digest of raw bytes, returned as 16 raw digest bytes (little-endian per word). */
function md5Bytes(bytes: Uint8Array): Uint8Array {
  const padded = padMessage(bytes);
  const view = new DataView(padded.buffer);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;

  for (let chunkStart = 0; chunkStart < padded.length; chunkStart += 64) {
    const words = new Int32Array(16);
    for (let j = 0; j < 16; j++) {
      words[j] = view.getInt32(chunkStart + j * 4, true);
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      // Non-null: `i` is bounded to 0..63 by the loop (matching both 64-entry tables),
      // and `g` is always reduced mod 16 into the 16-word block — both in range by construction.
      f = add32(add32(add32(f, a), ADDITIVE_CONSTANTS[i]!), words[g]!);
      a = d;
      d = c;
      c = b;
      b = add32(b, rotateLeft(f, SHIFT_AMOUNTS[i]!));
    }

    a0 = add32(a0, a);
    b0 = add32(b0, b);
    c0 = add32(c0, c);
    d0 = add32(d0, d);
  }

  const digest = new Uint8Array(16);
  const digestView = new DataView(digest.buffer);
  digestView.setInt32(0, a0, true);
  digestView.setInt32(4, b0, true);
  digestView.setInt32(8, c0, true);
  digestView.setInt32(12, d0, true);
  return digest;
}

/** MD5 digest of a UTF-8 string, as lowercase hex. */
export function md5Hex(input: string): string {
  const digest = md5Bytes(new TextEncoder().encode(input));
  return Array.from(digest)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
