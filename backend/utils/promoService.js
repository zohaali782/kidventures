const PromoRedemptionModel = require("../models/PromoRedemption");
const BookingModel = require("../models/Booking");
const ActivityModel = require("../models/Activity");
const { normalizeCode, PROMO_CODE, PROMO_PERCENT } = require("./promoMath");
const { sessionHasStarted } = require("./sessionTime");

/**
 * Shared "TRIAL" promo code.
 *
 * KAUN USE KAR SAKTA HAI (sab server par):
 *   1. Code (normalise ke baad) bilkul "TRIAL" ho.
 *   2. Class paid ho (price > 0) aur fundraiser na ho.
 *   3. Parent ne is class ke instructor ki aisi trial book ki ho jis par
 *      admin ne trialPromo.enabled on kiya ho (set-trial-promo.js): booking
 *      confirmed, free (AED 0), paymentStatus "external", AUR trial class
 *      shuru ho chuki ho (waqt guzar chuka). Warna koi bhi bhavishya ki trial
 *      book karke code le leta aur trial cancel kar deta.
 *      => abhi sirf Charlotte. Doosre instructor ko on karna ho to unki trial
 *      par wohi script chalani hai, koi code change nahi.
 *   4. Parent ne pehle use na kiya ho (EK baar per parent).
 *
 * Baqi sab ko (galat text, koi aur parent, doosra instructor) EK hi message:
 * "This code is not valid for you". Sirf wo parent jo asal me haqdar hai
 * aur use kar chuka, usay "already used" dikhta hai (isse kuch leak nahi hota).
 *
 * ATOMIC CLAIM: PromoRedemption par (code, user) unique hai, is liye do tabs
 * se ek saath claim karne par sirf ek insert chalta hai.
 */

const GENERIC_MESSAGE = "This code is not valid for you";
const ALREADY_USED_MESSAGE = "You've already used this code";

function makeService({
  Activity = ActivityModel,
  Booking = BookingModel,
  PromoRedemption = PromoRedemptionModel,
  now = () => new Date(),
} = {}) {
  const fail = (message) => ({ ok: false, message });
  const okResult = (extra = {}) => ({
    ok: true,
    promo: { code: PROMO_CODE, percent: PROMO_PERCENT, ...extra },
  });

  /** Class par code chal sakta hai (parent ki baat ke baghair)? */
  const classAllowsPromo = (activity) =>
    !!activity && activity.price > 0 && !activity.fundraiser?.enabled;

  /** Is class ke instructor ki trialPromo-enabled free classes ki ids */
  async function trialActivityIds(activity) {
    const trials = await Activity.find({
      "trialPromo.enabled": true,
      instructor: activity.instructor,
    }).select("_id");
    return trials.map((t) => t._id);
  }

  async function isEligible(userId, activity) {
    if (!classAllowsPromo(activity)) return false;
    const ids = await trialActivityIds(activity);
    if (ids.length === 0) return false;
    const trialBookings = await Booking.find({
      parent: userId,
      status: "confirmed",
      paymentStatus: "external",
      totalAmount: 0,
      activity: { $in: ids },
    })
      .select("sessionDate startTime")
      .limit(20);
    // Date + startTime (Dubai) ke hisaab se trial ho chuki ho
    return trialBookings.some((b) =>
      sessionHasStarted({ date: b.sessionDate, startTime: b.startTime }, now()),
    );
  }

  /** Public banner: is class par TRIAL chal sakta hai (kisi bhi parent ke liye)? */
  async function isAvailableOn(activity) {
    if (!classAllowsPromo(activity)) return false;
    return (await trialActivityIds(activity)).length > 0;
  }

  /** Sirf dekhna (preview), kuch likhta nahi. */
  async function checkCode(rawCode, userId, activity) {
    if (normalizeCode(rawCode) !== PROMO_CODE) return fail(GENERIC_MESSAGE);
    if (!(await isEligible(userId, activity))) return fail(GENERIC_MESSAGE);
    if (await PromoRedemption.exists({ code: PROMO_CODE, user: userId })) {
      return fail(ALREADY_USED_MESSAGE);
    }
    return okResult();
  }

  /** Asli use: booking ki id ke saath atomically record. */
  async function claimCode(rawCode, userId, activity, bookingId) {
    if (normalizeCode(rawCode) !== PROMO_CODE) return fail(GENERIC_MESSAGE);
    if (!(await isEligible(userId, activity))) return fail(GENERIC_MESSAGE);
    try {
      const red = await PromoRedemption.create({
        code: PROMO_CODE,
        user: userId,
        instructor: activity.instructor,
        booking: bookingId,
      });
      return okResult({ _id: red._id });
    } catch (err) {
      if (err.code === 11000) return fail(ALREADY_USED_MESSAGE);
      throw err;
    }
  }

  /** Checkout par suggest karne ke liye: haqdar aur abhi use na kiya ho to code. */
  async function findUsableCode(userId, activity) {
    const r = await checkCode(PROMO_CODE, userId, activity);
    return r.ok ? { code: PROMO_CODE, percent: PROMO_PERCENT } : null;
  }

  /** Booking pay hone se pehle mar gayi: code wapas parent ka. */
  async function releaseCodeForBooking(bookingId) {
    await PromoRedemption.deleteMany({ booking: bookingId });
  }

  return {
    checkCode,
    claimCode,
    findUsableCode,
    isAvailableOn,
    releaseCodeForBooking,
  };
}

module.exports = {
  ...makeService(),
  makeService,
  GENERIC_MESSAGE,
  ALREADY_USED_MESSAGE,
};
