/**
 * Session ki date UTC aadhi raat par store hoti hai, startTime ("15:30")
 * Dubai ka local waqt hai. Asal shuru hone ka waqt nikalne ke liye dono
 * jorne parte hain. Sirf date dekhne se usi din ki shaam wali class subah
 * 4 baje ke baad "guzri hui" lagti thi aur book nahi hoti thi.
 */
const DUBAI_OFFSET_HOURS = 4; // Asia/Dubai, saal bhar (koi DST nahi)

function sessionStartsAt(date, startTime) {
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

/** true jab class shuru ho chuki ho (ya date hi ghalat ho). */
function sessionHasStarted(s, now = new Date()) {
  const start = sessionStartsAt(s?.date, s?.startTime);
  return !start || start <= now;
}

module.exports = { sessionStartsAt, sessionHasStarted };
