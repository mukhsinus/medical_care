/** Is somebody at the phone right now? Hours of the office in Tashkent. */
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", weekday: "short", hour: "2-digit", hourCycle: "h23" });
const HOURS: Record<string, [from: number, to: number]> = { Mon: [9, 18], Tue: [9, 18], Wed: [9, 18], Thu: [9, 18], Fri: [9, 18], Sat: [10, 16] };

export function isOpen(at = new Date()) {
  const p = Object.fromEntries(clock.formatToParts(at).map((x) => [x.type, x.value]));
  const today = HOURS[p.weekday];
  return Boolean(today) && Number(p.hour) >= today[0] && Number(p.hour) < today[1];
}
