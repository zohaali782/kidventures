const test = require("node:test");
const assert = require("node:assert/strict");
const { buildWorkshopContext } = require("./workshopMailData");

const act = {
  _id: "abc123",
  title: "Winter Life Skill workshop",
  description: "Six days of fun.\n\nLet's end the year well!!",
  whatChildrenLearn: ["Empathy and Compassion", "Brain Reset techniques"],
  siblingDiscount: { enabled: true, percent: 10 },
  price: 300,
  bookingMode: "package",
  sessions: [
    { _id: "s2", date: new Date("2026-12-14T00:00:00Z"), startTime: "10:30" },
    { _id: "s1", date: new Date("2026-12-13T00:00:00Z"), startTime: "10:30" },
    { _id: "s3", date: new Date("2026-12-18T00:00:00Z"), startTime: "10:30" },
  ],
  bundles: [
    { price: 450, status: "archived", sessionIds: ["s1"] },
    { price: 300, status: "active", sessionIds: ["s1", "s2", "s3"] },
  ],
};

test("package class: price and dates come from the cheapest ACTIVE bundle, dates sorted", () => {
  const w = buildWorkshopContext(act, "https://kidventures.ae");
  assert.equal(w.priceText, "AED 300 per child for the full package (3 classes)");
  assert.deepEqual(w.dates, ["13 Dec 10:30", "14 Dec 10:30", "18 Dec 10:30"]);
});

test("context carries title, intro, learnings, sibling percent and the class link", () => {
  const w = buildWorkshopContext(act, "https://kidventures.ae");
  assert.equal(w.title, "Winter Life Skill workshop");
  assert.equal(w.intro, "Six days of fun.");
  assert.deepEqual(w.learnings, ["Empathy and Compassion", "Brain Reset techniques"]);
  assert.equal(w.siblingPercent, 10);
  assert.equal(w.url, "https://kidventures.ae/activity/abc123");
});

test("no sibling discount configured gives 0", () => {
  const w = buildWorkshopContext(
    { ...act, siblingDiscount: { enabled: false, percent: 10 } },
    "https://kidventures.ae",
  );
  assert.equal(w.siblingPercent, 0);
});
