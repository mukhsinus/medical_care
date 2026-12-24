const escapeHtml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** 742000 -> "742 000" (non-breaking spaces) */
const money = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

/** One line of plain text from user input: no control characters, trimmed, cut. */
const clean = (s, max = 200) =>
  typeof s === "string" || typeof s === "number"
    ? String(s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max)
    : "";

/** Date and time in Tashkent, whatever the zone of the server is. */
function tashkent(date) {
  const d = new Date(new Date(date).getTime() + 5 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return {
    date: `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`,
    time: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
  };
}

module.exports = { escapeHtml, money, clean, tashkent };
