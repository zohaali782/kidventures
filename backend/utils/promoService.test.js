const test = require("node:test");
const assert = require("node:assert/strict");
const {
  makeService,
  GENERIC_MESSAGE,
  ALREADY_USED_MESSAGE,
} = require("./promoService");

const activity = { _id: "paid1", instructor: "inst1", price: 100 };

const NOW = new Date("2026-12-12T14:00:00Z"); // 18:00 Dubai
const STARTED_TRIAL = { sessionDate: new Date("2026-12-12T00:00:00Z"), startTime: "15:30" };
const FUTURE_TRIAL = { sessionDate: new Date("2026-12-20T00:00:00Z"), startTime: "15:30" };

function setup({
  trialActivities = [{ _id: "trial1" }],
  hasTrialBooking = true,
  trialRow = STARTED_TRIAL,
  usedAlready = false,
} = {}) {
  const calls = { activityFind: [], bookingExists: [], created: [], deleted: [] };
  const Activity = {
    find: (filter) => {
      calls.activityFind.push(filter);
      const p = Promise.resolve(trialActivities);
      p.select = () => p;
      return p;
    },
  };
  const Booking = {
    find: (filter) => {
      calls.bookingExists.push(filter);
      const p = Promise.resolve(hasTrialBooking ? [trialRow] : []);
      p.select = () => p;
      p.limit = () => p;
      return p;
    },
  };
  const PromoRedemption = {
    exists: async () => (usedAlready ? { _id: "r1" } : null),
    create: async (doc) => {
      if (usedAlready) {
        const e = new Error("E11000");
        e.code = 11000;
        throw e;
      }
      calls.created.push(doc);
      return { _id: "red1", ...doc };
    },
    deleteMany: async (filter) => {
      calls.deleted.push(filter);
    },
  };
  return {
    svc: makeService({ Activity, Booking, PromoRedemption, now: () => NOW }),
    calls,
  };
}

test("the message for everyone not allowed is exactly 'This code is not valid for you'", () => {
  assert.equal(GENERIC_MESSAGE, "This code is not valid for you");
});

test("any text other than TRIAL is rejected without touching the database", async () => {
  const { svc, calls } = setup();
  for (const bad of ["SUMMER", "", undefined, null, { $ne: "" }, 5]) {
    const r = await svc.checkCode(bad, "u1", activity);
    assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
  }
  assert.equal(calls.activityFind.length, 0);
  assert.equal(calls.bookingExists.length, 0);
});

test("a parent with a trial booking can claim ' trial ' (normalised) and it is recorded against the booking", async () => {
  const { svc, calls } = setup();
  const r = await svc.claimCode(" trial ", "u1", activity, "book9");
  assert.equal(r.ok, true);
  assert.equal(r.promo.percent, 5);
  assert.equal(r.promo.code, "TRIAL");
  assert.deepEqual(calls.created[0], {
    code: "TRIAL",
    user: "u1",
    instructor: "inst1",
    booking: "book9",
  });
});

test("eligibility = confirmed free external booking on a trialPromo-enabled class of the SAME instructor", async () => {
  const { svc, calls } = setup();
  await svc.checkCode("TRIAL", "u1", activity);
  const af = calls.activityFind[0];
  assert.equal(af["trialPromo.enabled"], true);
  assert.equal(af.instructor, "inst1");
  const bf = calls.bookingExists[0];
  assert.equal(bf.parent, "u1");
  assert.equal(bf.status, "confirmed");
  assert.equal(bf.paymentStatus, "external");
  assert.equal(bf.totalAmount, 0);
  assert.deepEqual(bf.activity, { $in: ["trial1"] });
});

test("a parent with no trial booking gets the generic message and nothing is recorded", async () => {
  const { svc, calls } = setup({ hasTrialBooking: false });
  const r = await svc.claimCode("TRIAL", "u2", activity, "b1");
  assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
  assert.equal(calls.created.length, 0);
});

test("an instructor with no flagged trial class: code is not valid on their classes", async () => {
  const { svc, calls } = setup({ trialActivities: [] });
  const r = await svc.checkCode("TRIAL", "u1", activity);
  assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
  assert.equal(calls.bookingExists.length, 0);
});

test("a free class (price 0) never accepts the code", async () => {
  const { svc } = setup();
  const r = await svc.checkCode("TRIAL", "u1", { ...activity, price: 0 });
  assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
});

test("a fundraiser class never accepts the code", async () => {
  const { svc } = setup();
  const r = await svc.checkCode("TRIAL", "u1", {
    ...activity,
    fundraiser: { enabled: true },
  });
  assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
});

test("an eligible parent who already used TRIAL is told so (check and claim)", async () => {
  const { svc } = setup({ usedAlready: true });
  assert.deepEqual(await svc.checkCode("TRIAL", "u1", activity), {
    ok: false,
    message: ALREADY_USED_MESSAGE,
  });
  assert.deepEqual(await svc.claimCode("TRIAL", "u1", activity, "b2"), {
    ok: false,
    message: ALREADY_USED_MESSAGE,
  });
});

test("releaseCodeForBooking frees the redemption of that booking only", async () => {
  const { svc, calls } = setup();
  await svc.releaseCodeForBooking("book1");
  assert.deepEqual(calls.deleted[0], { booking: "book1" });
});

test("findUsableCode suggests TRIAL to an eligible parent who has not used it", async () => {
  const { svc } = setup();
  assert.deepEqual(await svc.findUsableCode("u1", activity), {
    code: "TRIAL",
    percent: 5,
  });
});

test("findUsableCode gives null to ineligible parents and to ones who already used it", async () => {
  assert.equal(
    await setup({ hasTrialBooking: false }).svc.findUsableCode("u1", activity),
    null,
  );
  assert.equal(
    await setup({ usedAlready: true }).svc.findUsableCode("u1", activity),
    null,
  );
});

test("isAvailableOn: shown only for paid, non-fundraiser classes whose instructor has a flagged trial", async () => {
  const { svc } = setup();
  assert.equal(await svc.isAvailableOn(activity), true);
  assert.equal(await svc.isAvailableOn({ ...activity, price: 0 }), false);
  assert.equal(
    await setup({ trialActivities: [] }).svc.isAvailableOn(activity),
    false,
  );
});

test("a trial that has NOT happened yet does not make the parent eligible (book-then-cancel loophole)", async () => {
  const { svc, calls } = setup({ trialRow: FUTURE_TRIAL });
  const r = await svc.claimCode("TRIAL", "u1", activity, "b1");
  assert.deepEqual(r, { ok: false, message: GENERIC_MESSAGE });
  assert.equal(calls.created.length, 0);
});

test("a trial that already started (today 15:30 Dubai, now 18:00) makes the parent eligible", async () => {
  const { svc } = setup({ trialRow: STARTED_TRIAL });
  assert.equal((await svc.checkCode("TRIAL", "u1", activity)).ok, true);
});
