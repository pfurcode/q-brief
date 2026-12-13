#!/usr/bin/env node
/**
 * Pure Node.js PNG icon generator for Q Brief (zero native dependencies).
 * Generates anti-aliased rounded blue badge icons with a geometric white "Q"
 * at 16x16, 32x32, 48x48, and 128x128 in public/icons/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

// Precompute CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance to a rounded box centered at (0,0) with half-size (bx, by) and radius r
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Distance from point (px, py) to line segment (ax, ay)-(bx, by)
function distToSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Sample normalized coordinates u, v in [-1, 1]
function samplePixel(u, v) {
  // Rounded square badge
  const boxDist = sdRoundedBox(u, v, 0.92, 0.92, 0.44);
  if (boxDist > 0) {
    return [0, 0, 0, 0];
  }

  // Subtle vertical gradient from #1D7AFC (top) to #0055CC (bottom)
  const t = Math.max(0, Math.min(1, (v + 0.92) / 1.84));
  let r = Math.round(29 + (0 - 29) * t);
  let g = Math.round(122 + (85 - 122) * t);
  let b = Math.round(252 + (204 - 252) * t);

  // Geometric minimalist "Q" (ring + diagonal tail)
  const cx = -0.02;
  const cy = -0.04;
  const distFromCenter = Math.hypot(u - cx, v - cy);
  const ringOuter = 0.54;
  const ringInner = 0.30;
  const inRing = distFromCenter <= ringOuter && distFromCenter >= ringInner;

  // Tail from lower-right inside ring extending past lower-right
  const tailDist = distToSegment(u, v, 0.14, 0.14, 0.56, 0.56);
  const inTail = tailDist <= 0.125;

  if (inRing || inTail) {
    r = 255;
    g = 255;
    b = 255;
  }

  return [r, g, b, 255];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for clean anti-aliasing

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const u = (px / size) * 2 - 1;
          const v = (py / size) * 2 - 1;
          const [r, g, b, a] = samplePixel(u, v);
          rAcc += r * (a / 255);
          gAcc += g * (a / 255);
          bAcc += b * (a / 255);
          aAcc += a;
        }
      }

      const count = samples * samples;
      const alpha = Math.round(aAcc / count);
      const idx = (y * size + x) * 4;
      if (alpha > 0) {
        const aNorm = aAcc / 255;
        rgba[idx] = Math.round(rAcc / aNorm);
        rgba[idx + 1] = Math.round(gAcc / aNorm);
        rgba[idx + 2] = Math.round(bAcc / aNorm);
        rgba[idx + 3] = alpha;
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePng(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  const filePath = resolve(outDir, `icon-${size}.png`);
  writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${size}x${size}, ${png.length} bytes)`);
}
