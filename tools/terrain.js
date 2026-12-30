// Elevation from the public Terrain Tiles dataset (USGS 3DEP in the US): slope
// profiles for the trails, and a shaded background picture for each map.
import { deflateSync, inflateSync } from 'node:zlib';

const Z = 14; // about 7 m per pixel at these latitudes
const TILE = 256;
const STEP = 20; // metres between profile points
const tiles = new Map();

/** Decode an 8-bit RGB, non-interlaced PNG. */
function decodePng(buf) {
  let at = 8;
  let width, height;
  const data = [];
  while (at < buf.length) {
    const size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const body = buf.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0) throw new Error('Unexpected tile format');
    } else if (type === 'IDAT') data.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 3;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 3 ? out[y * stride + x - 3] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= 3 && y ? out[(y - 1) * stride + x - 3] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v + add;
    }
  }
  return out;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function encodeGray(pixels, width, height) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const out = Buffer.alloc(named.length + 8);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc(named), named.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const pixel = ([lon, lat]) => {
  const n = TILE * 2 ** Z;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};

/** Load every tile that covers the bounds, so elevation() can answer without waiting. */
async function loadTiles([west, south, east, north]) {
  const [x0, y0] = pixel([west, north]).map((v) => Math.floor((v - 1) / TILE));
  const [x1, y1] = pixel([east, south]).map((v) => Math.floor((v + 1) / TILE));
  const wanted = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!tiles.has(`${x}/${y}`)) wanted.push([x, y]);
  const worker = async () => {
    for (let t; (t = wanted.pop()); ) {
      const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${t[0]}/${t[1]}.png`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Elevation tile answered ${res.status}`);
      tiles.set(t.join('/'), decodePng(Buffer.from(await res.arrayBuffer())));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

function at(x, y) {
  const tile = tiles.get(`${Math.floor(x / TILE)}/${Math.floor(y / TILE)}`);
  const i = ((y % TILE) * TILE + (x % TILE)) * 3;
  return tile[i] * 256 + tile[i + 1] + tile[i + 2] / 256 - 32768;
}

function elevation(point) {
  const [px, py] = pixel(point).map((v) => v - 0.5);
  const x = Math.floor(px), y = Math.floor(py), fx = px - x, fy = py - y;
  return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
}

const metres = (a, b) => Math.hypot((b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110570);

/** Elevations at even steps along a line, lightly smoothed. */
function profile(line) {
  const total = line.slice(1).reduce((s, p, i) => s + metres(line[i], p), 0);
  const count = Math.max(2, Math.round(total / STEP) + 1);
  const points = [];
  let seg = 0, before = 0;
  for (let i = 0; i < count; i++) {
    const want = (total * i) / (count - 1);
    while (seg < line.length - 2 && before + metres(line[seg], line[seg + 1]) < want) before += metres(line[seg], line[++seg]);
    const len = metres(line[seg], line[seg + 1]) || 1;
    const f = Math.min(1, (want - before) / len);
    points.push(elevation([line[seg][0] + (line[seg + 1][0] - line[seg][0]) * f, line[seg][1] + (line[seg + 1][1] - line[seg][1]) * f]));
  }
  const smooth = points.map((v, i) => (i === 0 || i === count - 1 ? v : (points[i - 1] + 2 * v + points[i + 1]) / 4));
  return { length: Math.round(total), elev: smooth.map((v) => Math.round(v * 10) / 10) };
}

const inside = ([x, y], ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/** Average ground slope (rise over run) inside an area, and its vertical range. */
function areaTerrain(ring) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const d = 0.0001;
  const slopes = [];
  const heights = ring.map(elevation);
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 24; j++) {
      const p = [w + ((e - w) * (i + 0.5)) / 24, s + ((n - s) * (j + 0.5)) / 24];
      if (!inside(p, ring)) continue;
      const dx = (elevation([p[0] + d, p[1]]) - elevation([p[0] - d, p[1]])) / metres([p[0] - d, p[1]], [p[0] + d, p[1]]);
      const dy = (elevation([p[0], p[1] + d]) - elevation([p[0], p[1] - d])) / metres([p[0], p[1] - d], [p[0], p[1] + d]);
      slopes.push(Math.hypot(dx, dy));
      heights.push(elevation(p));
    }
  }
  if (!slopes.length) return {};
  return { slope: Math.round((slopes.reduce((a, b) => a + b) / slopes.length) * 1000) / 1000, drop: Math.round(Math.max(...heights) - Math.min(...heights)) };
}

/** Hill shading with 40 m contour lines, light enough to draw trails on. */
function background([west, south, east, north]) {
  const wide = metres([west, north], [east, north]), high = metres([west, north], [west, south]);
  const scale = 720 / Math.max(wide, high);
  const W = Math.round(wide * scale), H = Math.round(high * scale), cell = 1 / scale;
  const z = new Float32Array((W + 2) * (H + 2));
  for (let y = 0; y < H + 2; y++) for (let x = 0; x < W + 2; x++) z[y * (W + 2) + x] = elevation([west + ((x - 0.5) / W) * (east - west), north - ((y - 0.5) / H) * (north - south)]);
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y + 1) * (W + 2) + x + 1;
      const dx = (z[i + 1] - z[i - 1]) / (2 * cell), dy = (z[i + W + 2] - z[i - W - 2]) / (2 * cell);
      const lit = (0.7 + 0.5 * dx + 0.5 * dy) / Math.sqrt(1 + dx * dx + dy * dy); // light from the north-west
      let v = 205 + 50 * Math.min(1, Math.max(0, lit));
      const steep = Math.hypot(dx, dy) * cell;
      const off = Math.abs(z[i] / 40 - Math.round(z[i] / 40)) * 40;
      if (steep > 0 && off / steep < 0.6) v -= 26;
      out[y * W + x] = Math.round(v / 6) * 6;
    }
  }
  return encodeGray(out, W, H);
}

/** Add slope data to a map and return its background picture. */
export async function addTerrain(map) {
  const all = [...map.trails, ...map.lifts].flatMap((t) => t.line);
  const lon = all.map((p) => p[0]), lat = all.map((p) => p[1]);
  const b = [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
  const pad = Math.max((b[2] - b[0]) * 0.75, b[3] - b[1]) * 0.05;
  map.bounds = [b[0] - pad * 1.33, b[1] - pad, b[2] + pad * 1.33, b[3] + pad].map((v) => Number(v.toFixed(5)));
  tiles.clear();
  await loadTiles([map.bounds[0] - 0.002, map.bounds[1] - 0.002, map.bounds[2] + 0.002, map.bounds[3] + 0.002]);
  for (const t of map.trails) Object.assign(t, t.area ? areaTerrain(t.line) : profile(t.line));
  const heights = map.trails.flatMap((t) => t.elev ?? []);
  Object.assign(map, { top: Math.round(Math.max(...heights)), bottom: Math.round(Math.min(...heights)) });
  return background(map.bounds);
}
