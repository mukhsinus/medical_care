/**
 * The client's own address: limits are counted by it and an order remembers it.
 *
 * Two proxies stand in front of the server. Railway writes who called it into X-Real-IP.
 * api.medicare.uz also goes through Cloudflare, so that caller can be Cloudflare itself, and then the
 * client is in CF-Connecting-IP. That header is believed only from Cloudflare: anyone else can invent it.
 */
const net = require("net");

// https://www.cloudflare.com/ips/
const CLOUDFLARE = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
  "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];

const family = (address) => (net.isIPv6(address) ? "ipv6" : "ipv4");
const ranges = new net.BlockList();
for (const range of CLOUDFLARE) {
  const [address, bits] = range.split("/");
  ranges.addSubnet(address, Number(bits), family(address));
}

/** "::ffff:1.2.3.4" is 1.2.3.4; anything that is not an address is nothing. */
function address(value) {
  const text = String(value || "").trim().replace(/^::ffff:(?=\d+\.)/i, "");
  return net.isIP(text) ? text : "";
}

function clientIp(req) {
  const caller = address(req.get("x-real-ip")) || address(req.ip);
  const behind = caller && ranges.check(caller, family(caller)) && address(req.get("cf-connecting-ip"));
  return behind || caller;
}

module.exports = { clientIp };
