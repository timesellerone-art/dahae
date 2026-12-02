import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function crc32(buffer) {
  let crc = ~0;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function png(size, draw) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = draw(x, y, size);
      const offset = row + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function ellipse(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

function mic(x, y) {
  const head = ellipse(x, y, 0.5, 0.36, 0.09, 0.125);
  const stem = x > 0.482 && x < 0.518 && y > 0.47 && y < 0.64;
  const dx = (x - 0.5) / 0.175;
  const dy = (y - 0.5) / 0.155;
  const outer = dx * dx + dy * dy <= 1;
  const ix = (x - 0.5) / 0.132;
  const iy = (y - 0.5) / 0.112;
  const cradle = outer && ix * ix + iy * iy > 1 && y > 0.48 && y < 0.66;
  const stand = x > 0.482 && x < 0.518 && y > 0.63 && y < 0.71;
  const base = ellipse(x, y, 0.5, 0.72, 0.13, 0.028);
  return head || stem || cradle || stand || base;
}

function insideRound(x, y, size, radius) {
  const max = size - 1;
  if (x >= radius && x <= max - radius) return true;
  if (y >= radius && y <= max - radius) return true;
  const cx = x < radius ? radius : max - radius;
  const cy = y < radius ? radius : max - radius;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function sample(x, y, size, maskable) {
  let red = 0;
  let green = 0;
  let blue = 0;
  let alpha = 0;
  for (const ox of [0.25, 0.75]) {
    for (const oy of [0.25, 0.75]) {
      const px = x + ox;
      const py = y + oy;
      if (!maskable && !insideRound(px, py, size, size * 0.22)) continue;
      const nx = px / size;
      const ny = py / size;
      const scale = maskable ? 0.7 : 0.84;
      const hit = mic((nx - 0.5) / scale + 0.5, (ny - 0.5) / scale + 0.5);
      const color = hit ? [255, 255, 255] : [27, 67, 50];
      red += color[0];
      green += color[1];
      blue += color[2];
      alpha += 255;
    }
  }
  return [Math.round(red / 4), Math.round(green / 4), Math.round(blue / 4), Math.round(alpha / 4)];
}

const out = path.join(__dirname, "..", "public");
fs.writeFileSync(path.join(out, "icon-192.png"), png(192, (x, y, size) => sample(x, y, size, false)));
fs.writeFileSync(path.join(out, "icon-512.png"), png(512, (x, y, size) => sample(x, y, size, false)));
fs.writeFileSync(path.join(out, "icon-maskable-512.png"), png(512, (x, y, size) => sample(x, y, size, true)));
