const Booking = require("../models/Booking");
const Activity = require("../models/Activity");
const { sendEmail } = require("./sendEmail");
const tpl = require("./emailTemplates");
const { sessionHasStarted } = require("./sessionTime");

/**
 * Trial parents ko "thank you + code TRIAL" email (ek dafa ka kaam, script se).
 *
 * Kis ko: confirmed free (AED 0) booking, jis class par trialPromo.enabled ho
 * (fundraiser nahi) aur class ka waqt guzar chuka ho (code usi waqt se chalta
 * hai, promoService.js). Jin ki trial abhi hui nahi unhein agli dafa script
 * chalane par jayegi.
 *
 * DOBARA NAHI JATI: har booking par emailsSent.trialPromo set hota hai (email
 * kamyab hone ke baad). Ek parent ki kai trials hon to EK hi email jati hai
 * aur uski sab bookings mark ho jati hain. Email fail ho to mark nahi hoti,
 * script dobara chalane par sirf wahi dobara jati hain.
 *
 * dryRun: sirf recipients ki list lauta deta hai, kuch bhejta/mark nahi karta.
 */
function makeSender({
  Booking,
  Activity,
  sendEmail,
  tpl,
  now = () => new Date(),
}) {
  return async function sendTrialPromoEmails({ dryRun = true } = {}) {
    const result = { recipients: [], sent: 0, failed: 0 };

    const activities = await Activity.find({
      "trialPromo.enabled": true,
    }).select("_id fundraiser");
    const ids = activities
      .filter((a) => !a.fundraiser?.enabled)
      .map((a) => a._id);
    if (ids.length === 0) return result;

    const bookings = await Booking.find({
      status: "confirmed",
      paymentStatus: "external",
      totalAmount: 0,
      activity: { $in: ids },
      "emailsSent.trialPromo": { $ne: true },
    })
      .populate("parent", "name email")
      .limit(1000);

    // Parent ke hisaab se jama karo
    const byParent = new Map();
    for (const b of bookings) {
      if (!b.parent?.email) continue;
      const started = sessionHasStarted(
        { date: b.sessionDate, startTime: b.startTime },
        now(),
      );
      if (!started) continue;
      const key = String(b.parent._id);
      if (!byParent.has(key)) {
        byParent.set(key, {
          name: b.parent.name,
          email: b.parent.email,
          classTitle: b.activityTitle,
          bookingIds: [],
        });
      }
      byParent.get(key).bookingIds.push(b._id);
    }

    result.recipients = [...byParent.values()].map((p) => ({
      name: p.name,
      email: p.email,
    }));
    if (dryRun) return result;

    for (const p of byParent.values()) {
      try {
        const mail = tpl.trialPromoEmail({
          parentName: p.name,
          classTitle: p.classTitle,
        });
        await sendEmail({ to: p.email, ...mail });
        await Booking.updateMany(
          { _id: { $in: p.bookingIds } },
          { $set: { "emailsSent.trialPromo": true } },
        );
        result.sent++;
      } catch (err) {
        result.failed++;
        console.error(`! Trial promo email failed (${p.email}): ${err.message}`);
      }
    }
    return result;
  };
}

module.exports = makeSender({ Booking, Activity, sendEmail, tpl });
module.exports.makeSender = makeSender;
