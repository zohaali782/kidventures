const Booking = require("../models/Booking");
const Activity = require("../models/Activity");
const User = require("../models/User");
const { sendEmail } = require("./sendEmail");
const tpl = require("./emailTemplates");

/**
 * Class se ek din pehle yaad dihani email.
 *
 *   Parent ko:     har booking par ek email, online class ka joining
 *                  link sath. Link har baar Activity se taza parha jata
 *                  hai, to instructor ne Zoom badla ho to naya jata hai.
 *
 *   Instructor ko: poore session ka EK khulasa (kitni bookings, kitne
 *                  bachay), chahe us din 10 bookings hon. Online class
 *                  par link na ho to email saaf kehti hai ke link add
 *                  karna hai, warna kisi ko pata hi nahi chalta.
 *
 * DOBARA EMAIL KYUN NAHI JATI
 *   Parent ki taraf: booking par `emailsSent.reminderSentFor` me us
 *   session ki date $addToSet hoti hai. Bundle booking me kai din hote
 *   hain, is liye boolean ki jagah array hai, har din ki apni reminder.
 *   Instructor ki taraf: Activity ke us session par `reminderSentAt`
 *   set hota hai.
 *
 *   Dono jagah pehle flag set hota hai (sirf tab jab abhi set na ho),
 *   phir email jati hai. Yani do cron run ek email do dafa nahi bhejte,
 *   aur ek hi run me do sessions ka kaam aapas me nahi takrata.
 *
 * server.js me har 15 minute chalta hai.
 */

const REMIND_BEFORE_HOURS = 24;

/**
 * Sessions ki date UTC aadhi raat par store hoti hai aur startTime alag
 * se "19:00" ki shakl me, jo Dubai ka local waqt hai. Asal shuru hone ka
 * waqt nikalne ke liye dono jorne parte hain.
 */
const TZ_OFFSET_HOURS = 4; // Asia/Dubai, saal bhar wahi (koi DST nahi)

function sessionStartsAt(date, startTime) {
  const base = new Date(date);
  if (Number.isNaN(base.getTime())) return null;

  const [hRaw, mRaw] = String(startTime || "00:00").split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);

  return new Date(
    base.getTime() +
      ((Number.isFinite(h) ? h : 0) - TZ_OFFSET_HOURS) * 3600000 +
      (Number.isFinite(m) ? m : 0) * 60000,
  );
}

/** Email me dikhane wali tareekh, Dubai ke waqt ke hisaab se. */
function fmtWhen(date, startTime) {
  const d = new Date(date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC", // date khud UTC aadhi raat par hai
  });
  return startTime ? `${d}, ${startTime}` : d;
}

/** Ek booking ke saare din: bundle ho to har din, warna sirf ek. */
function bookingSessions(booking) {
  if (booking.bundleSessions && booking.bundleSessions.length > 0) {
    return booking.bundleSessions.map((s) => ({
      sessionId: s.sessionId,
      date: s.date,
      startTime: s.startTime,
    }));
  }
  return [
    {
      sessionId: booking.sessionId,
      date: booking.sessionDate,
      startTime: booking.startTime,
    },
  ];
}

let isRunning = false;

const sendClassReminders = async () => {
  if (isRunning) return;
  isRunning = true;

  try {
    const now = new Date();

    /**
     * Pehle mota chhanta: sessionDate indexed hai. Ek din peeche se do
     * din aage tak ki bookings uthate hain, phir neeche asal waqt
     * (date + startTime) par theek faisla hota hai. Peeche isliye dekhte
     * hain ke bundle booking ki sessionDate pehle din ki hoti hai, baad
     * ke din aage par hote hain.
     */
    const from = new Date(now.getTime() - 14 * 24 * 3600000);
    const to = new Date(now.getTime() + 2 * 24 * 3600000);

    const candidates = await Booking.find({
      status: "confirmed",
      sessionDate: { $gte: from, $lte: to },
    })
      .populate("parent", "name email")
      .limit(500);

    // Jin sessions par kaam karna hai: instructor ko ek hi email jani hai
    const sessionsToReport = new Map();
    // Ek hi class ki kai bookings hoti hain, Activity baar baar na parhen
    const activityCache = new Map();

    for (const booking of candidates) {
      for (const ses of bookingSessions(booking)) {
        const startsAt = sessionStartsAt(ses.date, ses.startTime);
        if (!startsAt) continue;

        const hoursLeft = (startsAt - now) / 3600000;
        if (hoursLeft <= 0 || hoursLeft > REMIND_BEFORE_HOURS) continue;

        const key = `${booking.activity}_${ses.sessionId}`;
        if (!sessionsToReport.has(key)) {
          sessionsToReport.set(key, {
            activityId: booking.activity,
            sessionId: ses.sessionId,
            date: ses.date,
            startTime: ses.startTime,
          });
        }

        // Flag pehle, email baad me. Jo claim karne me kamyab hua wohi bhejta hai.
        const claimed = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            status: "confirmed",
            "emailsSent.reminderSentFor": { $ne: ses.date },
          },
          {
            $addToSet: { "emailsSent.reminderSentFor": ses.date },
            $set: { "emailsSent.reminder24h": true },
          },
          { new: true },
        );

        if (!claimed) continue;

        try {
          // Manual (fundraiser) booking ka account nahi hota, email
          // offlineParent me hoti hai, aur woh optional hai.
          const recipient =
            booking.parent?.email || booking.offlineParent?.email;
          if (!recipient) continue;

          const activityKey = String(booking.activity);
          if (!activityCache.has(activityKey)) {
            activityCache.set(
              activityKey,
              await Activity.findById(booking.activity)
                .select("+location.onlineLink format")
                .lean(),
            );
          }
          const activity = activityCache.get(activityKey);

          const onlineLink =
            activity?.format === "online"
              ? activity?.location?.onlineLink || ""
              : "";

          const mail = tpl.classReminderParent({
            parentName: booking.parent?.name || booking.offlineParent?.name,
            booking,
            when: fmtWhen(ses.date, ses.startTime),
            onlineLink,
          });
          await sendEmail({ to: recipient, ...mail });
        } catch (err) {
          console.error(
            `! Class reminder (parent) failed, booking ${booking._id}: ${err.message}`,
          );
        }
      }
    }

    /* ---- Instructor: har session ka ek khulasa ---- */
    for (const ses of sessionsToReport.values()) {
      try {
        // Session par nishan lagao. Jo lagane me kamyab hua wohi email bhejta hai.
        const claimed = await Activity.findOneAndUpdate(
          {
            _id: ses.activityId,
            sessions: {
              $elemMatch: { _id: ses.sessionId, reminderSentAt: null },
            },
          },
          { $set: { "sessions.$[s].reminderSentAt": new Date() } },
          {
            new: true,
            arrayFilters: [{ "s._id": ses.sessionId }],
          },
        )
          .select("+location.onlineLink title format instructor")
          .lean();

        if (!claimed) continue;

        const instructor = await User.findById(claimed.instructor).select(
          "name email",
        );
        if (!instructor?.email) continue;

        // Us session ki saari confirmed bookings ginay (bundle wali bhi)
        const sessionBookings = await Booking.find({
          activity: ses.activityId,
          status: "confirmed",
          $or: [
            { sessionId: ses.sessionId },
            { "bundleSessions.sessionId": ses.sessionId },
          ],
        }).select("numberOfChildren");

        if (sessionBookings.length === 0) continue;

        const childrenCount = sessionBookings.reduce(
          (n, b) => n + (Number(b.numberOfChildren) || 0),
          0,
        );

        const mail = tpl.classReminderInstructor({
          instructorName: instructor.name,
          activityTitle: claimed.title,
          when: fmtWhen(ses.date, ses.startTime),
          bookingsCount: sessionBookings.length,
          childrenCount,
          isOnline: claimed.format === "online",
          onlineLink: claimed.location?.onlineLink || "",
        });
        await sendEmail({ to: instructor.email, ...mail });
      } catch (err) {
        console.error(
          `! Class reminder (instructor) failed, session ${ses.sessionId}: ${err.message}`,
        );
      }
    }
  } catch (error) {
    console.error(`✗ Class reminder error: ${error.message}`);
  } finally {
    isRunning = false;
  }
};

module.exports = sendClassReminders;
