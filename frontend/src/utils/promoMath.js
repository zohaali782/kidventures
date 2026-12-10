/**
 * Checkout par promo ke baad ka total dikhane ke liye (sirf preview).
 * Asli hisaab server karta hai (backend/utils/promoMath.js), jo yahi formula
 * use karta hai: sibling discount ke BAAD ke subtotal par percent kam, paison
 * (2 decimals) tak round.
 */
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function promoTotals(subtotal, percent) {
  const base = Number(subtotal) || 0;
  const total = round2((base * (100 - percent)) / 100);
  return { discount: round2(base - total), total };
}
