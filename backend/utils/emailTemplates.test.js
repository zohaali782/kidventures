const test = require("node:test");
const assert = require("node:assert/strict");
const tpl = require("./emailTemplates");

const base = {
  activityTitle: "Know Yourself: Paid Class",
  bookingNumber: "KV-1",
  children: [{ name: "Aya" }],
  sessionDate: new Date("2026-12-20T00:00:00Z"),
  startTime: "15:30",
  totalAmount: 95,
};

test("confirmation email explains the promo discount line", () => {
  const { html } = tpl.bookingConfirmedParent({
    parentName: "Sara",
    booking: { ...base, promo: { code: "TRIAL", percent: 5, discountAmount: 5 } },
  });
  assert.match(html, /Promo code TRIAL \(5%\)/);
  assert.match(html, /- AED 5\.00/);
  assert.match(html, /AED 95\.00/);
});

test("confirmation email without a promo has no promo line", () => {
  const { html } = tpl.bookingConfirmedParent({
    parentName: "Sara",
    booking: { ...base, totalAmount: 100 },
  });
  assert.doesNotMatch(html, /Promo code/);
});

test("trial thank-you email carries the TRIAL code, the parent's name and escapes input", () => {
  const { subject, html } = tpl.trialPromoEmail({
    parentName: "Sara <b>",
    classTitle: "Know Yourself",
  });
  assert.match(subject, /5% off/);
  assert.match(html, />TRIAL</);
  assert.match(html, /Sara &lt;b&gt;/);
  assert.doesNotMatch(html, /Sara <b>/);
  assert.match(html, /Know Yourself/);
  assert.match(html, /same instructor/);
});
