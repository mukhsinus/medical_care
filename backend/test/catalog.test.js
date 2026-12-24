const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const catalog = require("../lib/catalog");
const { normalizePhone, phoneForms, formatPhone } = require("../lib/phone");

test("every product can be sold: price, unit and a name in three languages", () => {
  const all = catalog.allVariants();
  assert.equal(new Set(all.map((v) => v.id)).size, all.length, "variant ids repeat");
  for (const v of all) {
    assert.ok(Number.isInteger(v.price) && v.price > 0, `${v.id}: price ${v.price}`);
    for (const l of catalog.LANGS) {
      const name = catalog.variantName(v, l);
      assert.ok(name && !/undefined|variants\.|items\./.test(name), `${v.id} ${l}: ${name}`);
    }
    if (v.ikpu) assert.match(v.ikpu, /^\d{17}$/, v.id);
  }
});

test("photos of the catalog exist", () => {
  const root = path.join(__dirname, "../../src/assets/items");
  if (!fs.existsSync(root)) return; // the server may live without the site next to it
  const files = new Set();
  for (const dir of fs.readdirSync(root, { withFileTypes: true }))
    if (dir.isDirectory())
      for (const f of fs.readdirSync(path.join(root, dir.name))) files.add(`${dir.name}/${path.parse(f).name}`.normalize("NFC"));
  const missing = [];
  for (const p of catalog.products)
    for (const list of [p.photos, ...(p.sizes || []).map((s) => s.photos), ...(p.colors || []).map((c) => c.photos)])
      for (const photo of list || []) if (!files.has(photo)) missing.push(`${p.id}: ${photo}`);
  assert.deepEqual(missing, []);
});

test("old and new ways to name a variant lead to the same one", () => {
  const id = "24|20g|";
  for (const line of [
    { productId: 24, size: "20g" },
    { productId: "24", size: "variants.sizes.20g", color: null },
    { productId: "24-variants.sizes.20g-nocolor" },
  ])
    assert.equal(catalog.findVariant(line).id, id);
  for (const line of [null, {}, { productId: 24 }, { productId: 24, size: "99g" }, { productId: 99999 }, { productId: "24-x" }, { productId: 24, size: "20g", color: "red" }])
    assert.equal(catalog.findVariant(line), null);
});

test("phones in any form become one", () => {
  for (const s of ["901234567", "90 123-45-67", "+998 (90) 123 45 67", "998901234567", "8901234567", "00998901234567"])
    assert.equal(normalizePhone(s), "+998901234567", s);
  assert.equal(normalizePhone("99 701 30 22"), "+998997013022");
  assert.equal(normalizePhone("+7 701 123 45 67"), "+77011234567");
  for (const s of ["", "123", "9012345678901234", null, "abc", "77011234567"]) assert.equal(normalizePhone(s), null, String(s));
  assert.ok(phoneForms("+998991234567").includes("+9981234567"), "numbers cut by the old site are looked for");
  assert.equal(formatPhone("+998901234567"), "+998 90 123 45 67");
});
