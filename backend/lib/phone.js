/**
 * Phones are typed in every possible way: 901234567, 90 123-45-67, +998 90 123 45 67,
 * 998901234567. They are all stored as +998901234567.
 */
function normalizePhone(input) {
  const raw = String(input ?? "").trim();
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) return "+998" + d;
  if (d.length === 10 && d.startsWith("8")) return "+998" + d.slice(1);
  if (d.length === 12 && d.startsWith("998")) return "+" + d;
  // other countries only with their code: +7 701 123 45 67
  if ((raw.startsWith("+") || raw.startsWith("00")) && d.length >= 10 && d.length <= 15 && !d.startsWith("998"))
    return "+" + d;
  return null;
}

/**
 * How the same number may stand in old records. The old sign-up cut the leading 99
 * of numbers like 99 123 45 67, so "+9981234567" is looked for as well.
 */
function phoneForms(phone) {
  const p = normalizePhone(phone);
  if (!p) return [];
  const forms = [p, p.slice(1)];
  if (p.startsWith("+998")) {
    const local = p.slice(4);
    forms.push(local);
    if (local.startsWith("99")) forms.push("+998" + local.replace(/^998?/, ""));
  }
  return [...new Set(forms)];
}

function formatPhone(phone) {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(String(phone ?? ""));
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : String(phone ?? "");
}

module.exports = { normalizePhone, phoneForms, formatPhone };
