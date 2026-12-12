const test = require("node:test");
const assert = require("node:assert/strict");
const { makeSender } = require("./sendTrialPromoEmails");

const NOW = new Date("2026-12-12T14:00:00Z"); // 18:00 Dubai
const STARTED = { sessionDate: new Date("2026-12-12T00:00:00Z"), startTime: "15:30" };
const FUTURE = { sessionDate: new Date("2026-12-20T00:00:00Z"), startTime: "15:30" };

const b = (id, parentId, over = {}) => ({
  _id: id,
  parent: { _id: parentId, name: "P" + parentId, email: `${parentId}@x.com` },
  activityTitle: "Know Yourself",
  ...STARTED,
  ...over,
});

function setup({ bookings, activities = [{ _id: "t1", fundraiser: { enabled: false } }], failFor } = {}) {
  const sent = [];
  const marked = [];
  const seen = {};
  const Activity = {
    find: (f) => {
      seen.activityFilter = f;
      const p = Promise.resolve(activities);
      p.select = () => p;
      return p;
    },
  };
  const Booking = {
    find: (f) => {
      seen.bookingFilter = f;
      const p = Promise.resolve(bookings);
      p.populate = () => p;
      p.limit = () => p;
      return p;
    },
    updateMany: async (filter, update) => marked.push({ filter, update }),
  };
  const send = makeSender({
    Booking,
    Activity,
    sendEmail: async (m) => {
      if (failFor && m.to === failFor) throw new Error("smtp down");
      sent.push(m);
    },
    tpl: { trialPromoEmail: (d) => ({ subject: "s", html: d.parentName }) },
    now: () => NOW,
  });
  return { send, sent, marked, seen };
}

test("dry run lists recipients but sends and marks nothing", async () => {
  const { send, sent, marked } = setup({ bookings: [b("b1", "p1")] });
  const r = await send({ dryRun: true });
  assert.equal(r.recipients.length, 1);
  assert.equal(r.recipients[0].email, "p1@x.com");
  assert.equal(sent.length, 0);
  assert.equal(marked.length, 0);
});

test("one email per parent even with several trial bookings, and all their bookings are marked", async () => {
  const { send, sent, marked } = setup({
    bookings: [b("b1", "p1"), b("b2", "p1"), b("b3", "p2")],
  });
  const r = await send({ dryRun: false });
  assert.equal(sent.length, 2);
  assert.equal(r.sent, 2);
  const p1 = marked.find((m) => m.filter._id.$in.includes("b1"));
  assert.deepEqual(p1.filter._id.$in.sort(), ["b1", "b2"]);
  assert.equal(p1.update.$set["emailsSent.trialPromo"], true);
});

test("a trial that has not started yet is skipped (they get it after the class)", async () => {
  const { send, sent } = setup({ bookings: [b("b1", "p1", FUTURE)] });
  await send({ dryRun: false });
  assert.equal(sent.length, 0);
});

test("only unsent bookings of flagged classes are queried", async () => {
  const { send, seen } = setup({ bookings: [] });
  await send({ dryRun: false });
  assert.equal(seen.activityFilter["trialPromo.enabled"], true);
  assert.equal(seen.bookingFilter["emailsSent.trialPromo"].$ne, true);
  assert.equal(seen.bookingFilter.status, "confirmed");
  assert.equal(seen.bookingFilter.paymentStatus, "external");
  assert.equal(seen.bookingFilter.totalAmount, 0);
});

test("a failed email is not marked as sent and the others still go out", async () => {
  const { send, sent, marked } = setup({
    bookings: [b("b1", "p1"), b("b2", "p2")],
    failFor: "p1@x.com",
  });
  const r = await send({ dryRun: false });
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 1);
  assert.equal(sent[0].to, "p2@x.com");
  assert.equal(marked.length, 1);
  assert.ok(marked[0].filter._id.$in.includes("b2"));
});

test("no flagged classes means nothing is queried or sent", async () => {
  const { send, sent, seen } = setup({ bookings: [b("b1", "p1")], activities: [] });
  const r = await send({ dryRun: false });
  assert.equal(r.recipients.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(seen.bookingFilter, undefined);
});

test("loading the sender registers the User model (populate('parent') crashed without it)", () => {
  const mongoose = require("mongoose");
  require("./sendTrialPromoEmails");
  assert.ok(
    mongoose.models.User,
    "User model must be registered so Booking.populate('parent') works",
  );
});

test("custom flag field and mail builder are used (workshop email reuses the same selection)", async () => {
  const sent = [];
  const marked = [];
  const seen = {};
  const Activity = {
    find: () => {
      const p = Promise.resolve([{ _id: "t1", fundraiser: { enabled: false } }]);
      p.select = () => p;
      return p;
    },
  };
  const Booking = {
    find: (f) => {
      seen.filter = f;
      const p = Promise.resolve([b("b1", "p1")]);
      p.populate = () => p;
      p.limit = () => p;
      return p;
    },
    updateMany: async (filter, update) => marked.push({ filter, update }),
  };
  const send = makeSender({
    Booking,
    Activity,
    sendEmail: async (m) => sent.push(m),
    tpl: {},
    now: () => NOW,
    flagField: "emailsSent.trialWorkshop",
    buildMail: (parent, ctx) => ({ subject: ctx.title, html: parent.name }),
  });
  await send({ dryRun: false, context: { title: "Winter" } });
  assert.equal(seen.filter["emailsSent.trialWorkshop"].$ne, true);
  assert.equal(sent[0].subject, "Winter");
  assert.equal(marked[0].update.$set["emailsSent.trialWorkshop"], true);
});

test("parents who already booked the promoted class are skipped", async () => {
  const sent = [];
  const Activity = {
    find: () => {
      const p = Promise.resolve([{ _id: "t1", fundraiser: { enabled: false } }]);
      p.select = () => p;
      return p;
    },
  };
  const Booking = {
    find: (f) => {
      const isExclusion = typeof f.activity === "string";
      const rows = isExclusion
        ? [{ parent: "p1" }]
        : [b("b1", "p1"), b("b2", "p2")];
      const p = Promise.resolve(rows);
      p.populate = () => p;
      p.select = () => p;
      p.limit = () => p;
      return p;
    },
    updateMany: async () => {},
  };
  const send = makeSender({
    Booking,
    Activity,
    sendEmail: async (m) => sent.push(m),
    tpl: { trialPromoEmail: () => ({ subject: "s", html: "h" }) },
    now: () => NOW,
  });
  const r = await send({ dryRun: false, excludeActivityId: "promoted1" });
  assert.deepEqual(r.recipients.map((x) => x.email), ["p2@x.com"]);
  assert.equal(sent.length, 1);
});
