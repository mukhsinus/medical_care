/**
 * Shop photos for the web: npm run photos
 *
 * Takes the originals from src/assets/items (some are 6000 x 4000 px), evens the studio
 * light out to pure white, crops the empty margins and writes two light copies of each
 * to public/p. Only photos named in backend/data/catalog.json are touched, and only the
 * ones that have no copies yet, so the script runs before every build and is usually instant.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "src/assets/items");
const OUT = path.join(ROOT, "public/p");
const MANIFEST = path.join(ROOT, "src/data/photos.json");
const RECIPE = "3"; // raise it to make every photo again after changing the steps below
const SIZES = { s: [420, 78], l: [1100, 80] };

const catalog = JSON.parse(await readFile(path.join(ROOT, "backend/data/catalog.json"), "utf8"));
const wanted = new Set();
for (const p of catalog.products)
  for (const list of [p.photos, ...(p.sizes || []).map((s) => s.photos), ...(p.colors || []).map((c) => c.photos)])
    for (const ref of list || []) wanted.add(ref.normalize("NFC"));

/** Photo names come from different computers, so letters like "й" are stored in two ways. */
const files = new Map();
for (const dir of await readdir(SOURCE, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  for (const f of await readdir(path.join(SOURCE, dir.name)))
    if (/\.(webp|png|jpe?g)$/i.test(f))
      files.set(`${dir.name}/${f.replace(/\.[^.]+$/, "")}`.normalize("NFC"), path.join(SOURCE, dir.name, f));
}

const manifest = {};
const old = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, "utf8")) : {};
const jobs = [];
const missing = [];
for (const ref of [...wanted].sort()) {
  const file = files.get(ref);
  if (!file) {
    missing.push(ref);
    continue;
  }
  const bytes = await readFile(file);
  const id = createHash("sha1").update(RECIPE).update(bytes).digest("hex").slice(0, 10);
  const ready = old[ref]?.[0] === id && Object.keys(SIZES).every((s) => existsSync(path.join(OUT, `${id}-${s}.webp`)));
  if (ready) manifest[ref] = old[ref];
  else jobs.push({ ref, bytes, id });
}

if (jobs.length) {
  const sharp = (await import("sharp")).default;
  sharp.concurrency(1);
  await mkdir(OUT, { recursive: true });
  let done = 0;
  const work = async () => {
    for (let job = jobs.pop(); job; job = jobs.pop()) {
      manifest[job.ref] = [job.id, ...(await make(sharp, job))];
      if (++done % 50 === 0) console.log(`photos: ${done} ready`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, work));
  console.log(`photos: ${done} made`);
}

const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => (a < b ? -1 : 1)));
const text = `{\n${Object.entries(sorted).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`;
if (!existsSync(MANIFEST) || (await readFile(MANIFEST, "utf8")) !== text) await writeFile(MANIFEST, text);

const keep = new Set(Object.values(sorted).map(([id]) => id));
if (existsSync(OUT))
  for (const f of await readdir(OUT)) if (!keep.has(f.replace(/-[sl]\.webp$/, ""))) await unlink(path.join(OUT, f));

if (missing.length) console.warn(`photos: no file for ${missing.length} name(s) in the catalog:\n  ${missing.join("\n  ")}`);

/** One photo: even light, tight crop, two sizes. Returns the width and height of the big copy. */
async function make(sharp, { bytes, id }) {
  const { data, info } = await sharp(bytes, { limitInputPixels: false })
    .rotate()
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  const at = (x, y) => (y * w + x) * ch;

  // the frame of the picture shows what the background is like
  const frame = [];
  const mx = Math.max(2, Math.round(w * 0.06));
  const my = Math.max(2, Math.round(h * 0.06));
  const step = Math.max(1, Math.round(w / 200));
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) if (x < mx || x >= w - mx || y < my || y >= h - my) frame.push([x, y]);
  const low = ([x, y]) => Math.min(data[at(x, y)], data[at(x, y) + 1], data[at(x, y) + 2]);
  const light = frame.filter((p) => low(p) > 176);
  const studio = light.length > frame.length * 0.86;

  let box = { left: 0, top: 0, width: w, height: h };
  if (studio) {
    // smooth light over the whole frame: a quadratic surface through the light points
    const basis = (x, y) => {
      const u = x / w - 0.5;
      const v = y / h - 0.5;
      return [1, u, v, u * u, v * v, u * v];
    };
    const surface = [0, 1, 2].map((c) => fit(light.map(([x, y]) => [basis(x, y), data[at(x, y) + c]])));
    const inner = median(light.map(low));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const b = basis(x, y);
        const i = at(x, y);
        for (let c = 0; c < 3; c++) {
          let bg = 0;
          for (let k = 0; k < 6; k++) bg += surface[c][k] * b[k];
          bg = Math.min(255, Math.max(inner - 30, bg));
          const v = ((data[i + c] / bg) * 255 - 5) * (255 / (246 - 5));
          data[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    // crop to what is not white, ignoring specks of dust
    const rows = new Uint32Array(h);
    const cols = new Uint32Array(w);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = at(x, y);
        if (Math.min(data[i], data[i + 1], data[i + 2]) < 236) {
          rows[y]++;
          cols[x]++;
        }
      }
    const span = (list) => {
      const need = 3;
      let a = 0;
      let b = list.length - 1;
      while (a < b && !(list[a] >= need && list[a + 1] >= need && list[a + 2] >= need)) a++;
      while (b > a && !(list[b] >= need && list[b - 1] >= need && list[b - 2] >= need)) b--;
      return [a, b];
    };
    const [x0, x1] = span(cols);
    const [y0, y1] = span(rows);
    if (x1 - x0 > w * 0.03 && y1 - y0 > h * 0.02) {
      const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03) + 4;
      const left = Math.max(0, x0 - pad);
      const top = Math.max(0, y0 - pad);
      box = { left, top, width: Math.min(w, x1 + pad) - left, height: Math.min(h, y1 + pad) - top };
    }
  }

  let size;
  for (const [name, [side, quality]] of Object.entries(SIZES)) {
    const result = await sharp(data, { raw: { width: w, height: h, channels: ch } })
      .extract(box)
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .webp({ quality, effort: 5, smartSubsample: true })
      .toFile(path.join(OUT, `${id}-${name}.webp`));
    size = [result.width, result.height];
  }
  return size;
}

function median(list) {
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1] ?? 255;
}

/** Least squares for a handful of unknowns: normal equations, Gaussian elimination. */
function fit(points) {
  const n = points[0][0].length;
  const m = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const [b, v] of points)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i][j] += b[i] * b[j];
      m[i][n] += b[i] * v;
    }
  for (let i = 0; i < n; i++) {
    m[i][i] += 1e-6;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const k = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}
