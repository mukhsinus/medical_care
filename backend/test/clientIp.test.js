/** Whose address the limits count when Railway and Cloudflare stand in front. Needs no database. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clientIp } = require("../lib/clientIp");

const from = (headers, ip = "100.64.0.3") => clientIp({ ip, get: (name) => headers[name] });

test("behind Cloudflare and Railway it is the client, whichever of the two names them", () => {
  assert.equal(from({ "x-real-ip": "213.230.90.7", "cf-connecting-ip": "213.230.90.7" }), "213.230.90.7");
  assert.equal(from({ "x-real-ip": "172.68.12.4", "cf-connecting-ip": "213.230.90.7" }), "213.230.90.7");
  assert.equal(from({ "x-real-ip": "2a06:98c0:3600::103", "cf-connecting-ip": "2a02:6b8::1" }), "2a02:6b8::1");
});

test("an address in a header is believed only from Cloudflare", () => {
  assert.equal(from({ "x-real-ip": "45.12.3.9", "cf-connecting-ip": "1.1.1.1" }), "45.12.3.9");
  assert.equal(from({ "cf-connecting-ip": "1.1.1.1" }, "45.12.3.9"), "45.12.3.9");
});

test("without proxies, and with rubbish in the headers, it is the connection itself", () => {
  assert.equal(from({}, "127.0.0.1"), "127.0.0.1");
  assert.equal(from({}, "::ffff:192.168.1.5"), "192.168.1.5");
  assert.equal(from({ "x-real-ip": "unknown" }, "192.168.1.5"), "192.168.1.5");
  assert.equal(from({ "x-real-ip": "172.68.12.4", "cf-connecting-ip": "<script>" }), "172.68.12.4");
});
