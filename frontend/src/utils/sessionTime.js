/**
 * Session ki date database me UTC aadhi raat par store hoti hai, aur
 * shuru hone ka waqt alag se "15:30" ki shakl me (Dubai ka local waqt).
 *
 * Pehle sirf date dekhi jati thi, to jis din class hoti usi din subah
 * 4 baje (Dubai) ke baad woh "guzri hui" maan li jati thi aur booking
 * page se gayab ho jati thi, chahe class shaam ko ho. Ab asal shuru
 * hone ka waqt dekha jata hai.
 */
const DUBAI_OFFSET_HOURS = 4; // Asia/Dubai, saal bhar (koi DST nahi)

export function sessionStartsAt(date, startTime) {
  const base = new Date(date);
  if (Number.isNaN(base.getTime())) return null;
  const [hRaw, mRaw] = String(startTime || "00:00").split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  return new Date(
    base.getTime() +
      ((Number.isFinite(h) ? h : 0) - DUBAI_OFFSET_HOURS) * 3600000 +
      (Number.isFinite(m) ? m : 0) * 60000,
  );
}

/** Class abhi shuru nahi hui (yani abhi book ho sakti hai). */
export function sessionNotStarted(s, now = new Date()) {
  const start = sessionStartsAt(s?.date, s?.startTime);
  return !!start && start > now;
}
