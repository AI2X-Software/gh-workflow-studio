import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const WIDTH = 128;
const HEIGHT = 128;

// Precompute CRC32 table for PNG chunk checksums
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Signed distance to an axis-aligned rounded box centered at (cx, cy) with half-size (hx, hy) and corner radius r
function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const dx = Math.abs(px - cx) - (hx - r);
  const dy = Math.abs(py - cy) - (hy - r);
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inDist = Math.min(Math.max(dx, dy), 0);
  return outDist + inDist - r;
}

// Signed distance to a line segment from (ax, ay) to (bx, by)
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom === 0 ? 0 : clamp((pax * bax + pay * bay) / denom, 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Signed distance to a quarter-circle arc centered at (cx, cy) with radius r in a given quadrant
function sdArcQuadrant(px, py, cx, cy, r, xSign, ySign) {
  const qx = (px - cx) * xSign;
  const qy = (py - cy) * ySign;
  if (qx >= 0 && qy >= 0) {
    return Math.abs(Math.hypot(qx, qy) - r);
  }
  // Nearest endpoint of the quadrant arc: (r, 0) or (0, r) in local quadrant coords
  const d1 = Math.hypot(qx - r, qy);
  const d2 = Math.hypot(qx, qy - r);
  return Math.min(d1, d2);
}

function coverageFromSdf(dist) {
  return clamp(0.5 - dist, 0, 1);
}

function samplePixel(px, py) {
  // Background rounded square: 120x120 centered at (64, 64), corner radius 26
  const bgDist = sdRoundedBox(px, py, 64, 64, 60, 60, 26);
  const bgAlpha = coverageFromSdf(bgDist);
  if (bgAlpha <= 0) {
    return [0, 0, 0, 0];
  }

  // Subtle top-left to bottom-right brand indigo/blue gradient (#2563EB -> #1D4ED8)
  const t = clamp(((px - 4) + (py - 4)) / 240, 0, 1);
  const bgR = 37 + (29 - 37) * t;
  const bgG = 99 + (78 - 99) * t;
  const bgB = 235 + (216 - 235) * t;

  // Workflow motif (3 rounded nodes: 2 top, 1 bottom) connected by smooth lines
  const nodeHalf = 13;
  const nodeRadius = 5.5;
  const lineHalfWidth = 3.0;

  // Nodes
  const dTopLeft = sdRoundedBox(px, py, 38, 40, nodeHalf, nodeHalf, nodeRadius);
  const dTopRight = sdRoundedBox(px, py, 90, 40, nodeHalf, nodeHalf, nodeRadius);
  const dBottom = sdRoundedBox(px, py, 64, 88, nodeHalf, nodeHalf, nodeRadius);

  // Connecting lines
  const dTopLine = sdSegment(px, py, 51, 40, 77, 40) - lineHalfWidth;
  const dLeftStem = sdSegment(px, py, 38, 53, 38, 75) - lineHalfWidth;
  const dRightStem = sdSegment(px, py, 90, 53, 90, 75) - lineHalfWidth;
  // Quarter-circle arcs: left centered at (51, 75) in (-x, +y) quadrant; right at (77, 75) in (+x, +y) quadrant
  const dLeftArc = sdArcQuadrant(px, py, 51, 75, 13, -1, 1) - lineHalfWidth;
  const dRightArc = sdArcQuadrant(px, py, 77, 75, 13, 1, 1) - lineHalfWidth;

  const fgDist = Math.min(
    dTopLeft,
    dTopRight,
    dBottom,
    dTopLine,
    dLeftStem,
    dRightStem,
    dLeftArc,
    dRightArc
  );

  const fgCoverage = coverageFromSdf(fgDist);

  // Composite white foreground over gradient background
  const r = bgR * (1 - fgCoverage) + 255 * fgCoverage;
  const g = bgG * (1 - fgCoverage) + 255 * fgCoverage;
  const b = bgB * (1 - fgCoverage) + 255 * fgCoverage;

  return [r, g, b, bgAlpha * 255];
}

function renderIcon() {
  const stride = WIDTH * 4 + 1;
  const raw = Buffer.alloc(stride * HEIGHT);

  // 4x4 subpixel supersampling for crisp anti-aliased edges
  const subOffsets = [0.125, 0.375, 0.625, 0.875];
  const sampleCount = subOffsets.length * subOffsets.length;

  for (let y = 0; y < HEIGHT; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // PNG filter type 0 (None)

    for (let x = 0; x < WIDTH; x++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (const oy of subOffsets) {
        for (const ox of subOffsets) {
          const [sr, sg, sb, sa] = samplePixel(x + ox, y + oy);
          sumR += sr * (sa / 255);
          sumG += sg * (sa / 255);
          sumB += sb * (sa / 255);
          sumA += sa;
        }
      }

      const avgA = sumA / sampleCount;
      const idx = rowStart + 1 + x * 4;
      if (avgA > 0) {
        const invAlpha = 255 / avgA;
        raw[idx] = Math.round(clamp((sumR / sampleCount) * invAlpha, 0, 255));
        raw[idx + 1] = Math.round(clamp((sumG / sampleCount) * invAlpha, 0, 255));
        raw[idx + 2] = Math.round(clamp((sumB / sampleCount) * invAlpha, 0, 255));
        raw[idx + 3] = Math.round(clamp(avgA, 0, 255));
      } else {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      }
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace method

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outPath = path.resolve(process.cwd(), 'resources', 'icon.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const pngBuffer = renderIcon();
fs.writeFileSync(outPath, pngBuffer);
console.log(`Generated ${outPath} (${pngBuffer.length} bytes, ${WIDTH}x${HEIGHT} RGBA PNG)`);
