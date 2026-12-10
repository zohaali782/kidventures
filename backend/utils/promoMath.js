/**
 * Trial promo code (TRIAL) ka hisaab (pure functions, DB se koi wasta nahi).
 *
 * Rule (Zoha ka faisla): promo parent ke diye hue amount (sibling discount ke
 * BAAD) par lagta hai. Phir Kidventures ka commission aur instructor ki
 * earning DONO usi 5% se kam hoti hain (proportional), yaani discount ka
 * bojh dono par barabar. Misaal, AED 100: parent 95, commission 14.25,
 * instructor 80.75.
 *
 * NOTE: sirf promo wale amounts round hote hain (neeche applyPromo dekho).
 */

const PROMO_PERCENT = 5;
// Sab ke liye EK hi code (personal codes nahi); kaun use kar sakta hai ye
// server tay karta hai (promoService.js).
const PROMO_CODE = "TRIAL";

/** Parent ka likha code saaf karna: spaces hatao, bare hurf. Non-string = "". */
function normalizeCode(input) {
  return typeof input === "string" ? input.trim().toUpperCase() : "";
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * @param {{subtotal:number, commissionAmount:number, instructorEarning:number}} amounts
 *        subtotal = sibling discount ke baad parent ka amount
 * @param {number} percent
 *
 * Promo wale amounts paison (2 decimals) tak round hote hain, taake parent ko
 * wohi dikhe jo Stripe se katta hai (282.625 nahi, 282.63). Commission round
 * hota hai aur instructor ko baqi milta hai, is liye commission + instructor
 * hamesha total ke barabar rehte hain.
 */
function applyPromo({ subtotal, commissionAmount }, percent) {
  const keep = 100 - percent;
  const totalAmount = round2((subtotal * keep) / 100);
  const commission = round2((commissionAmount * keep) / 100);
  return {
    promoDiscountAmount: round2(subtotal - totalAmount),
    totalAmount,
    commissionAmount: commission,
    instructorEarning: round2(totalAmount - commission),
  };
}

module.exports = { PROMO_PERCENT, PROMO_CODE, normalizeCode, applyPromo };
