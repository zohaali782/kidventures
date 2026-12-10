const test = require("node:test");
const assert = require("node:assert/strict");
const {
  PROMO_PERCENT,
  PROMO_CODE,
  normalizeCode,
  applyPromo,
} = require("./promoMath");

test("promo percent is 5 and the one shared code is TRIAL", () => {
  assert.equal(PROMO_PERCENT, 5);
  assert.equal(PROMO_CODE, "TRIAL");
});

test("applyPromo: AED 100 single child, parent pays 95 and both sides lose 5%", () => {
  const r = applyPromo(
    { subtotal: 100, commissionAmount: 15, instructorEarning: 85 },
    5,
  );
  assert.equal(r.promoDiscountAmount, 5);
  assert.equal(r.totalAmount, 95);
  assert.equal(r.commissionAmount, 14.25);
  assert.equal(r.instructorEarning, 80.75);
  assert.equal(r.commissionAmount + r.instructorEarning, r.totalAmount);
});

test("applyPromo: stacks after the sibling discount (subtotal 180 -> 171)", () => {
  const r = applyPromo(
    { subtotal: 180, commissionAmount: 30, instructorEarning: 150 },
    5,
  );
  assert.equal(r.promoDiscountAmount, 9);
  assert.equal(r.totalAmount, 171);
  assert.equal(r.commissionAmount, 28.5);
  assert.equal(r.instructorEarning, 142.5);
  assert.equal(r.commissionAmount + r.instructorEarning, r.totalAmount);
});

test("normalizeCode trims and upper-cases", () => {
  assert.equal(normalizeCode(" trial "), "TRIAL");
});

test("normalizeCode returns empty string for non-strings", () => {
  assert.equal(normalizeCode(undefined), "");
  assert.equal(normalizeCode(null), "");
  assert.equal(normalizeCode({ $ne: "" }), "");
});

test("applyPromo rounds to cents and keeps commission + instructor == total", () => {
  // 2 x AED 175, 15% sibling discount -> subtotal 297.5, commission 52.5, instructor 245
  const r = applyPromo(
    { subtotal: 297.5, commissionAmount: 52.5, instructorEarning: 245 },
    5,
  );
  assert.equal(r.totalAmount, 282.63);
  assert.equal(r.promoDiscountAmount, 14.87);
  assert.equal(r.commissionAmount, 49.88);
  assert.equal(r.instructorEarning, 232.75);
  assert.equal(
    Math.round((r.commissionAmount + r.instructorEarning) * 100),
    Math.round(r.totalAmount * 100),
  );
});
