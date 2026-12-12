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

const workshop = {
  title: "Winter Life Skill workshop <x>",
  intro: "Six days of fun, learning and building essential Life Skills.",
  priceText: "AED 300 per child for the full package (6 classes)",
  dates: ["13 Dec 10:30", "14 Dec 10:30", "18 Dec 10:30"],
  learnings: ["Empathy and Compassion", "Brain Reset techniques"],
  siblingPercent: 10,
  url: "https://kidventures.ae/activity/abc123",
};

test("workshop email shows the package, dates, what children learn, TRIAL and the class link", () => {
  const { subject, html } = tpl.trialWorkshopEmail({ parentName: "Sara", workshop });
  assert.match(subject, /Winter Life Skill workshop/);
  assert.match(html, /Winter Life Skill workshop &lt;x&gt;/);
  assert.doesNotMatch(html, /workshop <x>/);
  assert.match(html, /AED 300 per child for the full package \(6 classes\)/);
  assert.match(html, /13 Dec 10:30/);
  assert.match(html, /Empathy and Compassion/);
  assert.match(html, /Brain Reset techniques/);
  assert.match(html, />TRIAL</);
  assert.match(html, /10% off/);
  assert.match(html, /href="https:\/\/kidventures\.ae\/activity\/abc123"/);
});

test("workshop email leaves out the sibling line when there is no sibling discount", () => {
  const { html } = tpl.trialWorkshopEmail({
    parentName: "Sara",
    workshop: { ...workshop, siblingPercent: 0 },
  });
  assert.doesNotMatch(html, /2\+ children/);
});
