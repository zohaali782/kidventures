const test = require("node:test");
const assert = require("node:assert/strict");
const { planTimeChange } = require("./classTimeChange");

const S = (id, d, st, en, status = "scheduled") => ({
  _id: id, date: new Date(`${d}T00:00:00Z`), startTime: st, endTime: en, status,
});
const sessions = [
  S("a", "2026-12-14", "14:30", "16:00"),
  S("b", "2026-12-15", "14:30", "16:00"),
  S("c", "2026-12-16", "14:30", "16:00", "cancelled"),
];

test("changes every scheduled session and skips cancelled ones", () => {
  const r = planTimeChange(sessions, { start: "16:00", end: "17:30" });
  assert.deepEqual(r.changes.map((c) => c.id), ["a", "b"]);
  assert.equal(r.changes[0].to, "16:00–17:30");
  assert.equal(r.changes[0].from, "14:30–16:00");
});

test("a date filter limits the change to that one day", () => {
  const r = planTimeChange(sessions, { start: "16:00", end: "17:30", date: "2026-12-14" });
  assert.deepEqual(r.changes.map((c) => c.id), ["a"]);
});

test("sessions already at the new time are left out", () => {
  const r = planTimeChange(sessions, { start: "14:30", end: "16:00" });
  assert.equal(r.changes.length, 0);
});

test("bad or backwards times are rejected", () => {
  assert.match(planTimeChange(sessions, { start: "4pm", end: "17:30" }).error, /HH:MM/);
  assert.match(planTimeChange(sessions, { start: "17:30", end: "16:00" }).error, /after/);
  assert.match(planTimeChange(sessions, { start: "25:00", end: "26:00" }).error, /HH:MM/);
});

test("a date filter that matches nothing is an error, not a silent no-op", () => {
  assert.match(
    planTimeChange(sessions, { start: "16:00", end: "17:30", date: "2026-12-30" }).error,
    /No scheduled session/,
  );
});
