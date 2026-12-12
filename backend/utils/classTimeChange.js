const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/**
 * Class ke "scheduled" sessions ka naya waqt tay karta hai (kuch save nahi karta).
 * Waqt Dubai ka local "HH:MM" hota hai. date = "YYYY-MM-DD" ho to sirf us din.
 */
function planTimeChange(sessions, { start, end, date } = {}) {
  if (!HHMM.test(start || "") || !HHMM.test(end || "")) {
    return { error: 'Time must be written as HH:MM, for example 16:00 and 17:30.' };
  }
  if (toMin(end) <= toMin(start)) {
    return { error: "The end time must be after the start time." };
  }
  const pool = sessions.filter(
    (s) =>
      s.status === "scheduled" &&
      (!date || new Date(s.date).toISOString().slice(0, 10) === date),
  );
  if (pool.length === 0) {
    return { error: "No scheduled session matches (check the class and the date)." };
  }
  const changes = pool
    .filter((s) => s.startTime !== start || s.endTime !== end)
    .map((s) => ({
      id: s._id,
      date: new Date(s.date).toISOString().slice(0, 10),
      from: `${s.startTime}–${s.endTime}`,
      to: `${start}–${end}`,
    }));
  return { changes };
}

module.exports = { planTimeChange };
