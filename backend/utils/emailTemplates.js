const BRAND = {
  gold: "#F4C542",
  orange: "#F5941F",
  brown: "#3D2B1F",
  cream: "#FBEDDE",
};

// CLIENT_URL ab CORS ke liye comma-separated list ho sakta hai, links ke
// liye sirf pehla URL lete hain (dekhein authController.js ka APP_URL).
//
// ZAROORI: CLIENT_URL ko FRONTEND_URL se PEHLE check karte hain (authController.js
// aur instructorController.js ki tarah). Agar dono set hon (jaise FRONTEND_URL
// purana vercel.app URL ho aur CLIENT_URL me custom domain pehle se list ho),
// to alag order lene se emails me galat domain chala jata tha - CLIENT_URL ko
// hamesha priority dena is mismatch ko rokta hai.
const APP = () =>
  (process.env.CLIENT_URL || process.env.FRONTEND_URL || "http://localhost:5173")
    .split(",")[0]
    .trim();

/**
 * SECURITY, esc()
 *
 * In emails ka har hissa user ka likha hua hota hai: class ka title
 * (instructor likhta hai), bachay ka naam (parent likhta hai), rejection
 * reason (admin likhta hai). Agar wo seedha HTML me chala jaye to koi bhi
 * apna markup inject kar sakta hai, misaal ke taur par class ka title:
 *
 *   Painting</td></tr><tr><td><a href="https://fake-site.com">Payment failed, click here</a>
 *
 * Nateeja: har parent ko Kidventures ke asli domain se phishing link jata.
 * Is liye har interpolated value esc() se guzarti hai.
 */
const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * href me sirf hamare apne app ke http/https URLs jayenge.
 * Warna "javascript:" ya kisi aur domain ka link inject ho sakta hai.
 */
const safeUrl = (url) => {
  try {
    const parsed = new URL(String(url), APP());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return APP();
    }
    return esc(parsed.toString());
  } catch {
    return APP();
  }
};

/**
 * Subject line me user ka data aata hai (class ka title). Us me newline ho
 * to SMTP header injection ho sakti hai, attacker apne extra headers (Bcc
 * waghera) daal sakta hai. Is liye newlines hata kar length cap kar dete hain.
 */
const subj = (text) =>
  String(text ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 180);

// amounts already stored as AED numbers (not fils) in Booking model
const aed = (n) => `AED ${Number(n || 0).toFixed(2)}`;

const fmtDate = (date, startTime) => {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "-";

  const d = parsed.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  // NOTE: yahan escape nahi karte, row() aur body me daalte waqt hota hai,
  // warna double-escaping ho jati hai.
  return startTime ? `${d}, ${startTime}` : d;
};

/**
 * Booking ke "When" ki value banata hai, normal single-session booking ke
 * liye sirf ek date/time, magar multi-day BUNDLE booking ke liye har ek
 * din alag line par (warna sirf pehli/primary date dikhti, parent/instructor
 * ko lagta bas ek hi din book hua hai).
 *
 * SECURITY: ye ready HTML wapas karta hai (rowRaw ise escape nahi karta),
 * is liye har hissa yahan KHUD esc() se guzarta hai. startTime instructor
 * ka likha hua text hai (addSession usay bina format check ke save karta
 * hai), yani bina escape kiye wo seedha parent ke email me markup inject
 * kar sakta tha. Sirf "<br>" hamara apna hai.
 */
const fmtWhen = (booking) => {
  if (booking.bundleSessions && booking.bundleSessions.length > 0) {
    return booking.bundleSessions
      .map((s) =>
        esc(
          `${fmtDate(s.date, s.startTime)}${s.label ? ` (${s.label})` : ""}`,
        ),
      )
      .join("<br>");
  }
  return esc(
    `${fmtDate(booking.sessionDate, booking.startTime)}${
      booking.sessionLabel ? ` (${booking.sessionLabel})` : ""
    }`,
  );
};

function layout({ heading, body, ctaText, ctaUrl }) {
  return `
<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:${BRAND.cream};font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};padding:24px 12px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">

        <tr><td align="center" style="background:${BRAND.gold};padding:18px 24px;">
          <a href="${APP()}" style="text-decoration:none;">
            <img src="${APP()}/email-logo.png" width="96" height="96" alt="Kidventures"
                 style="display:block;width:96px;height:96px;border:0;outline:none;font-size:22px;font-weight:bold;color:${BRAND.brown};">
          </a>
        </td></tr>

        <tr><td style="padding:28px 24px 8px 24px;">
          <h1 style="margin:0 0 16px 0;font-size:20px;color:${BRAND.brown};">${esc(heading)}</h1>
          <div style="font-size:15px;line-height:1.6;color:#444;">${body}</div>
        </td></tr>

        ${
          ctaText && ctaUrl
            ? `
        <tr><td style="padding:8px 24px 28px 24px;">
          <a href="${safeUrl(ctaUrl)}" style="display:inline-block;background:${BRAND.orange};color:#ffffff;
             text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;font-size:15px;">
            ${esc(ctaText)}
          </a>
        </td></tr>`
            : `<tr><td style="height:20px;"></td></tr>`
        }

        <tr><td style="background:${BRAND.brown};padding:16px 24px;">
          <p style="margin:0;font-size:12px;color:#d9cec5;line-height:1.5;">
            Kidventures, Dubai, UAE<br>
            Need help? Visit <a href="${APP()}/contact" style="color:${BRAND.gold};">our contact page</a>.
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body></html>`;
}

/**
 * NOTE: `body` yahan raw HTML hai (neeche wale functions markup banate hain).
 * Is liye har template ke andar user ki har value esc() se guzarni ZAROORI hai.
 */
function row(label, value) {
  return `<tr>
    <td style="padding:6px 0;color:#777;font-size:14px;">${esc(label)}</td>
    <td style="padding:6px 0;color:${BRAND.brown};font-size:14px;font-weight:bold;text-align:right;">${esc(value)}</td>
  </tr>`;
}

/**
 * row() jaisa hi, magar value ko esc() NAHI karta - sirf un jagah istemal
 * karo jahan value hamari apni banai hui HTML ho (jaise fmtWhen ka "<br>"
 * wala multi-line date), kabhi bhi seedha user input ke sath nahi.
 */
function rowRaw(label, valueHtml) {
  return `<tr>
    <td style="padding:6px 0;color:#777;font-size:14px;">${esc(label)}</td>
    <td style="padding:6px 0;color:${BRAND.brown};font-size:14px;font-weight:bold;text-align:right;">${valueHtml}</td>
  </tr>`;
}

/* ---------- 1. Parent: booking confirmed ---------- */
function bookingConfirmedParent({ parentName, booking, onlineLink }) {
  const kids = (booking.children || []).map((c) => c.name).join(", ");

  const discountLine =
    Number(booking.discountAmount) > 0
      ? row(
          `Sibling discount (${booking.discountPercent}%)`,
          `- ${aed(booking.discountAmount)}`,
        )
      : "";

  // Promo code laga ho to alag line, warna total aur price me farq samajh nahi aata
  const promoLine =
    Number(booking.promo?.discountAmount) > 0
      ? row(
          `Promo code ${booking.promo.code} (${booking.promo.percent}%)`,
          `- ${aed(booking.promo.discountAmount)}`,
        )
      : "";

  return {
    subject: subj(`Booking confirmed: ${booking.activityTitle}`),
    html: layout({
      heading: `You're booked in, ${parentName || "there"}!`,
      body: `
        <p style="margin:0 0 16px 0;">${
          Number(booking.totalAmount) === 0 ? "" : "Payment received. "
        }Your spot for
        <strong>${esc(booking.activityTitle)}</strong> is confirmed.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", booking.activityTitle)}
          ${booking.bundleTitle ? row("Bundle", booking.bundleTitle) : ""}
          ${rowRaw("When", fmtWhen(booking))}
          ${row("Children", kids)}
          ${discountLine}
          ${promoLine}
          ${
            Number(booking.totalAmount) === 0
              ? row("Price", "Free")
              : row("Total paid", aed(booking.totalAmount))
          }
          ${row("Booking ref", booking.bookingNumber)}
        </table>
        ${
          onlineLink
            ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td style="background:#f6f3ee;border-radius:10px;padding:14px 16px;">
            <div style="font-weight:bold;font-size:14px;margin-bottom:6px;">Joining link</div>
            <a href="${esc(onlineLink)}" style="font-size:13px;color:#1a73e8;word-break:break-all;">${esc(onlineLink)}</a>
            <div style="font-size:12px;color:#777;margin-top:6px;">
              This is an online class. Use the link above at the start time.
            </div>
          </td></tr>
        </table>`
            : ""
        }
        <p style="margin:0;font-size:13px;color:#777;">
          Cancel more than 48 hours before the class for a full refund.
          Between 24 and 48 hours a partial refund may apply. Within
          24 hours, bookings are generally non-refundable.
        </p>`,
      ctaText: "View my bookings",
      ctaUrl: `${APP()}/parent/dashboard`,
    }),
  };
}

/* ---------- 2. Instructor: new booking ---------- */
function newBookingInstructor({ instructorName, booking }) {
  return {
    subject: subj(`New booking: ${booking.activityTitle}`),
    html: layout({
      heading: `New booking, ${instructorName || "there"}`,
      body: `
        <p style="margin:0 0 16px 0;">A parent just booked
        <strong>${esc(booking.numberOfChildren)} child${Number(booking.numberOfChildren) > 1 ? "ren" : ""}</strong>
        into your class.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", booking.activityTitle)}
          ${booking.bundleTitle ? row("Bundle", booking.bundleTitle) : ""}
          ${rowRaw("Session", fmtWhen(booking))}
          ${row("Children", String(booking.numberOfChildren))}
          ${row("Your earning", aed(booking.instructorEarning))}
        </table>
        <p style="margin:0;font-size:13px;color:#777;">
          Child names and any allergy notes are in your dashboard.
        </p>`,
      ctaText: "Open dashboard",
      ctaUrl: `${APP()}/instructor/dashboard`,
    }),
  };
}

/* ---------- 2b. Parent: class kal hai ---------- */
/**
 * Class se ek din pehle wali yaad dihani.
 *
 * Online class ka joining link yahan dobara jata hai. Booking confirm
 * hone wali email hafton purani ho sakti hai aur parent ko inbox me
 * dhoondhni parti hai, is liye link us waqt bhejna behtar hai jab us ki
 * zaroorat hai. Link har baar Activity se taza parha jata hai, to
 * instructor ne beech me Zoom badla ho to naya hi jayega.
 */
function classReminderParent({ parentName, booking, when, onlineLink }) {
  const kids = (booking.children || []).map((c) => c.name).join(", ");

  return {
    subject: subj(`Tomorrow: ${booking.activityTitle}`),
    html: layout({
      heading: `See you tomorrow, ${parentName || "there"}!`,
      body: `
        <p style="margin:0 0 16px 0;">A quick reminder that
        <strong>${esc(booking.activityTitle)}</strong> is tomorrow.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", booking.activityTitle)}
          ${row("When", when)}
          ${kids ? row("Children", kids) : ""}
          ${row("Booking ref", booking.bookingNumber)}
        </table>
        ${
          onlineLink
            ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td style="background:#f6f3ee;border-radius:10px;padding:14px 16px;">
            <div style="font-weight:bold;font-size:14px;margin-bottom:6px;">Joining link</div>
            <a href="${esc(onlineLink)}" style="font-size:13px;color:#1a73e8;word-break:break-all;">${esc(onlineLink)}</a>
            <div style="font-size:12px;color:#777;margin-top:6px;">
              Open this link at the start time. Joining a few minutes early helps.
            </div>
          </td></tr>
        </table>`
            : ""
        }
        <p style="margin:0;font-size:13px;color:#777;">
          Can't make it? Let us know as early as you can so another child
          can take the spot.
        </p>`,
      ctaText: "View my bookings",
      ctaUrl: `${APP()}/parent/dashboard`,
    }),
  };
}

/* ---------- 2b2. Parent: free trial ke baad thank you + TRIAL code ---------- */
/**
 * Trial class ke baad hauslay wali email, sath me code TRIAL (5% off).
 * Code sab ke liye ek hi hai; haqdar server dekhta hai (promoService.js).
 */
function trialPromoEmail({ parentName, classTitle }) {
  return {
    subject: subj("A great start! Here is 5% off your next class"),
    html: layout({
      heading: `What a great start, ${parentName || "there"}!`,
      body: `
        <p style="margin:0 0 16px 0;">Thank you for joining
        ${classTitle ? `<strong>${esc(classTitle)}</strong>` : "the free trial"}.
        Trying something new is the hardest part, and your child just did it.
        Every child grows at their own pace, and each class adds a little more
        confidence, curiosity and skill. We would love to see them keep going.</p>
        <p style="margin:0 0 16px 0;">As a thank-you for taking that first step,
        here is a special code for your first paid class with the
        same instructor:</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td align="center" style="background:#f6f3ee;border-radius:10px;padding:18px 16px;">
            <div style="font-size:12px;color:#777;margin-bottom:6px;">Your code for 5% off</div>
            <div style="font-size:28px;font-weight:bold;letter-spacing:4px;color:${BRAND.brown};">TRIAL</div>
          </td></tr>
        </table>
        <p style="margin:0 0 8px 0;font-weight:bold;">How to use it</p>
        <ol style="margin:0 0 16px 18px;padding:0;">
          <li>Open the instructor's paid class on Kidventures and choose a date.</li>
          <li>Tap Book Now and pick your child.</li>
          <li>Type <strong>TRIAL</strong> in the "Have a promo code?" box and tap Apply.</li>
        </ol>
        <p style="margin:0;font-size:13px;color:#777;">
          The code works once per family, only for parents who joined the free
          trial, and only on that instructor's paid classes.
        </p>`,
      ctaText: "Browse classes",
      ctaUrl: `${APP()}/activities`,
    }),
  };
}

/* ---------- 2b3. Parent: trial ke baad agla qadam (paid package) + TRIAL ---------- */
/**
 * workshop = workshopMailData.buildWorkshopContext(...): title, intro,
 * priceText, dates[], learnings[], siblingPercent, url. Sab data Activity se.
 */
function trialWorkshopEmail({ parentName, workshop }) {
  const w = workshop;
  const list = (items) =>
    `<ul style="margin:0 0 16px 18px;padding:0;">${items
      .map((x) => `<li style="margin-bottom:4px;">${esc(x)}</li>`)
      .join("")}</ul>`;

  return {
    subject: subj(`Next up: ${w.title}`),
    html: layout({
      heading: `Keep the momentum going, ${parentName || "there"}!`,
      body: `
        <p style="margin:0 0 16px 0;">Your child has had a taste of what we
        do. If they enjoyed it, here is a great next step.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td style="background:#f6f3ee;border-radius:10px;padding:16px;">
            <div style="font-size:17px;font-weight:bold;color:${BRAND.brown};margin-bottom:6px;">${esc(w.title)}</div>
            ${w.intro ? `<div style="font-size:14px;margin-bottom:10px;">${esc(w.intro)}</div>` : ""}
            <div style="font-size:14px;font-weight:bold;color:${BRAND.brown};margin-bottom:4px;">${esc(w.priceText)}</div>
            ${
              w.dates?.length
                ? `<div style="font-size:13px;color:#555;">${w.dates.map(esc).join(" &middot; ")}</div>`
                : ""
            }
          </td></tr>
        </table>
        ${
          w.learnings?.length
            ? `<p style="margin:0 0 8px 0;font-weight:bold;">What children will learn</p>${list(w.learnings)}`
            : ""
        }
        <p style="margin:0 0 12px 0;">As a thank-you for joining the free trial,
        use this code at checkout for an extra 5% off:</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;">
          <tr><td align="center" style="background:#f6f3ee;border-radius:10px;padding:14px 16px;">
            <div style="font-size:26px;font-weight:bold;letter-spacing:4px;color:${BRAND.brown};">TRIAL</div>
          </td></tr>
        </table>
        ${
          w.siblingPercent > 0
            ? `<p style="margin:0 0 12px 0;font-size:13px;color:#555;">Booking 2+ children together? You also get ${esc(w.siblingPercent)}% off the total.</p>`
            : ""
        }
        <p style="margin:0;font-size:12px;color:#777;">
          Type TRIAL in the "Have a promo code?" box and tap Apply. It works
          once per family.
        </p>`,
      ctaText: "View the workshop",
      ctaUrl: w.url,
    }),
  };
}

/* ---------- 2c. Instructor: kal ki class ka khulasa ---------- */
/**
 * Instructor ko poore session ka EK email, chahe us din 10 bookings hon.
 * Online class par link bhi sath jata hai: agar woh khali ho to email
 * saaf kehti hai ke link abhi add nahi hua, warna parents ko kuch nahi
 * milta aur kisi ko pata nahi chalta.
 */
function classReminderInstructor({
  instructorName,
  activityTitle,
  when,
  bookingsCount,
  childrenCount,
  onlineLink,
  isOnline,
}) {
  return {
    subject: subj(`Tomorrow: ${activityTitle}`),
    html: layout({
      heading: `You have a class tomorrow, ${instructorName || "there"}`,
      body: `
        <p style="margin:0 0 16px 0;">Here's what's booked for tomorrow.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", activityTitle)}
          ${row("When", when)}
          ${row("Bookings", String(bookingsCount))}
          ${row("Children", String(childrenCount))}
        </table>
        ${
          isOnline
            ? onlineLink
              ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td style="background:#f6f3ee;border-radius:10px;padding:14px 16px;">
            <div style="font-weight:bold;font-size:14px;margin-bottom:6px;">Joining link sent to parents</div>
            <a href="${esc(onlineLink)}" style="font-size:13px;color:#1a73e8;word-break:break-all;">${esc(onlineLink)}</a>
          </td></tr>
        </table>`
              : `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr><td style="background:#fdecea;border-radius:10px;padding:14px 16px;">
            <div style="font-weight:bold;font-size:14px;color:#c0392b;margin-bottom:6px;">No joining link yet</div>
            <div style="font-size:13px;color:#7b241c;">
              This is an online class but no Zoom or Meet link has been added,
              so parents haven't received one. Please add it today:
              My Classes &rarr; Edit &rarr; Joining link.
            </div>
          </td></tr>
        </table>`
            : ""
        }
        <p style="margin:0;font-size:13px;color:#777;">
          Child names and any allergy notes are in your dashboard.
        </p>`,
      ctaText: "Open dashboard",
      ctaUrl: `${APP()}/instructor/dashboard`,
    }),
  };
}

/* ---------- 3. Instructor approved ---------- */
function instructorApproved({ name }) {
  return {
    subject: "You're approved on Kidventures",
    html: layout({
      heading: `Welcome aboard, ${name || "there"}!`,
      body: `
        <p style="margin:0 0 12px 0;">Your instructor profile has been verified and approved.
        You can now create classes and start taking bookings.</p>
        <p style="margin:0;">Every new class goes through a quick review before it goes live,
        so create yours early.</p>`,
      ctaText: "Create your first class",
      ctaUrl: `${APP()}/instructor/create-class`,
    }),
  };
}

/* ---------- 4. Instructor rejected ---------- */
function instructorRejected({ name, reason }) {
  return {
    subject: "About your Kidventures application",
    html: layout({
      heading: `Hi ${name || "there"}`,
      body: `
        <p style="margin:0 0 12px 0;">We weren't able to approve your instructor profile just yet.</p>
        ${
          reason
            ? `<p style="margin:0 0 12px 0;padding:12px;background:${BRAND.cream};
          border-radius:8px;"><strong>Reason:</strong> ${esc(reason)}</p>`
            : ""
        }
        <p style="margin:0;">You can update your details and submit again any time.</p>`,
      ctaText: "Update my profile",
      ctaUrl: `${APP()}/instructor/dashboard`,
    }),
  };
}

/* ---------- 5. Class approved / live ---------- */
function classApproved({ name, activity }) {
  return {
    subject: subj(`Your class is live: ${activity.title}`),
    html: layout({
      heading: "Your class is now live",
      body: `
        <p style="margin:0 0 12px 0;">Hi ${esc(name || "there")}, <strong>${esc(activity.title)}</strong>
        has been approved and is now visible to parents.</p>
        <p style="margin:0;">You'll get an email each time someone books.</p>`,
      ctaText: "View class",
      ctaUrl: `${APP()}/activities/${activity._id}`,
    }),
  };
}

/* ---------- 6. Refund confirmation ---------- */
function refundConfirmed({ parentName, booking, refundAmount }) {
  return {
    subject: subj(`Refund processed: ${booking.activityTitle}`),
    html: layout({
      heading: `Refund confirmed, ${parentName || "there"}`,
      body: `
        <p style="margin:0 0 16px 0;">Your refund for <strong>${esc(booking.activityTitle)}</strong>
        has been processed.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Booking ref", booking.bookingNumber)}
          ${row("Refund amount", aed(refundAmount))}
        </table>
        <p style="margin:0;font-size:13px;color:#777;">
          It can take 5-10 business days to appear on your statement.
        </p>`,
    }),
  };
}

/* ---------- 7. Email verification ---------- */
function verifyEmail({ name, verifyUrl }) {
  return {
    subject: subj("Confirm your Kidventures email"),
    html: layout({
      heading: `Almost there, ${name || "there"}!`,
      body: `
        <p style="margin:0 0 12px 0;">Please confirm your email address so we know
        we can reach you about your bookings.</p>
        <p style="margin:0;font-size:13px;color:#777;">
          This link expires in 24 hours. If you didn't create a Kidventures
          account, you can safely ignore this email.
        </p>`,
      ctaText: "Confirm my email",
      ctaUrl: verifyUrl,
    }),
  };
}

/* ---------- 8. Password reset ---------- */
function passwordReset({ name, resetUrl }) {
  return {
    subject: subj("Reset your Kidventures password"),
    html: layout({
      heading: `Password reset, ${name || "there"}`,
      body: `
        <p style="margin:0 0 12px 0;">We got a request to reset your Kidventures
        password. Click the button below to choose a new one.</p>
        <p style="margin:0 0 12px 0;font-size:13px;color:#777;">
          This link works once and expires in 1 hour.
        </p>
        <p style="margin:0;font-size:13px;color:#777;">
          If you didn't ask for this, you can ignore this email, your password
          stays as it is.
        </p>`,
      ctaText: "Choose a new password",
      ctaUrl: resetUrl,
    }),
  };
}

/* ---------- 9. Password changed (confirmation) ---------- */
function passwordChanged({ name }) {
  return {
    subject: subj("Your Kidventures password was changed"),
    html: layout({
      heading: `Password updated, ${name || "there"}`,
      body: `
        <p style="margin:0 0 12px 0;">Your Kidventures password was just changed,
        and you've been logged out everywhere else.</p>
        <p style="margin:0;font-size:13px;color:#777;">
          If this wasn't you, reset your password immediately and contact us.
        </p>`,
      ctaText: "Log in",
      ctaUrl: `${APP()}/login`,
    }),
  };
}

/* ---------- Admin: class review ka intezar kar rahi hai ---------- */
/**
 * Owner ko khabar karta hai ke koi class review ke liye ruki hui hai.
 *
 * KYUN: class "pending" hone par ab tak kisi ko kuch pata nahi chalta tha.
 * Owner ko khud admin dashboard kholna parta tha, aur agar woh do din na
 * khole to instructor ki class do din wahin ruki rehti, jabke uske parent
 * us ka intezar kar rahe hote.
 *
 * `reason` batata hai ke yeh nayi class hai ya purani jo edit hone ke baad
 * dobara review me aa gayi, kyunke dono ka taqaza alag hota hai.
 */
function classPendingReviewAdmin({ activity, instructorName, reason }) {
  const isEdit = reason === "edited";

  return {
    subject: subj(
      isEdit
        ? `Edited class needs review: ${activity.title}`
        : `New class needs review: ${activity.title}`,
    ),
    html: layout({
      heading: isEdit
        ? "An edited class is waiting for review"
        : "A new class is waiting for review",
      body: `
        <p style="margin:0 0 16px 0;">
          ${esc(instructorName || "An instructor")} ${
            isEdit
              ? "edited a live class, so it has gone back into review and is no longer visible to parents."
              : "submitted a new class."
          }
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", activity.title)}
          ${row("Instructor", instructorName || "")}
          ${row("Format", activity.format === "online" ? "Online" : "In person")}
          ${row("Price", `AED ${activity.price ?? 0} per child`)}
          ${row("Ages", `${activity.ageMin ?? ""} to ${activity.ageMax ?? ""}`)}
          ${row("Dates added", String((activity.sessions || []).length))}
        </table>
        <p style="margin:0;font-size:13px;color:#777;">
          Approve or reject it from the Classes tab in your admin dashboard.
        </p>`,
      ctaText: "Open admin dashboard",
      ctaUrl: `${APP()}/admin`,
    }),
  };
}

/* ---------- Instructor: fundraiser booking tasdeeq ka intezar kar rahi hai ---------- */
/**
 * Fundraiser class par parent charity ke link par donate karta hai aur
 * screenshot instructor ko WhatsApp par bhejta hai. Booking "pending" bani
 * rehti hai jab tak instructor Confirm na kare. Pehle instructor ko is
 * booking ki koi email nahi jati thi, is liye usay pata hi nahi chalta tha
 * ke koi seat rok kar baitha hai, aur 24 ghante guzar jate the.
 */
function fundraiserBookingPendingInstructor({ instructorName, booking, holdHours }) {
  const parent = booking.offlineParent || {};

  return {
    subject: subj(`New fundraiser booking to confirm: ${booking.activityTitle}`),
    html: layout({
      heading: `New booking waiting, ${instructorName || "there"}`,
      body: `
        <p style="margin:0 0 16px 0;">A parent held a spot on your fundraiser class
        <strong>${esc(booking.activityTitle)}</strong>. They will donate on the
        charity link and send you a screenshot on WhatsApp.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Parent", parent.name || "")}
          ${row("WhatsApp", parent.phone || "")}
          ${row("Children", String(booking.numberOfChildren))}
          ${rowRaw("When", fmtWhen(booking))}
          ${row("Booking ref", booking.bookingNumber)}
        </table>
        <p style="margin:0 0 12px 0;">When you receive the screenshot, open your
        dashboard and press <strong>Confirm</strong> on this booking.</p>
        <p style="margin:0;font-size:13px;color:#777;">
          The spot is held for ${esc(holdHours)} hours. If it expires before you
          confirm, you can still confirm it later as long as the seat is free.
        </p>`,
      ctaText: "Open dashboard",
      ctaUrl: `${APP()}/instructor/dashboard`,
    }),
  };
}

/* ---------- Instructor: fundraiser booking expire hone wali hai ---------- */
function fundraiserReminderInstructor({ instructorName, booking, hoursLeft }) {
  const parent = booking.offlineParent || {};

  return {
    subject: subj(`Reminder: confirm fundraiser booking, ${booking.activityTitle}`),
    html: layout({
      heading: `Still waiting, ${instructorName || "there"}`,
      body: `
        <p style="margin:0 0 16px 0;">This fundraiser booking has not been confirmed yet
        and its held seat will be released in about
        <strong>${esc(hoursLeft)} hours</strong>.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", booking.activityTitle)}
          ${row("Parent", parent.name || "")}
          ${row("WhatsApp", parent.phone || "")}
          ${row("Children", String(booking.numberOfChildren))}
          ${rowRaw("When", fmtWhen(booking))}
          ${row("Booking ref", booking.bookingNumber)}
        </table>
        <p style="margin:0;font-size:13px;color:#777;">
          If you already received the donation screenshot, press Confirm in your
          dashboard. If not, no action is needed and the seat will open up again.
        </p>`,
      ctaText: "Open dashboard",
      ctaUrl: `${APP()}/instructor/dashboard`,
    }),
  };
}

/* ---------- Parent: fundraiser booking confirmed ---------- */
function fundraiserConfirmedParent({ parentName, booking }) {
  return {
    subject: subj(`Your spot is confirmed: ${booking.activityTitle}`),
    html: layout({
      heading: `You're in, ${parentName || "there"}!`,
      body: `
        <p style="margin:0 0 16px 0;">Thank you for your donation. Your spot on
        <strong>${esc(booking.activityTitle)}</strong> is confirmed.</p>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee;margin-bottom:16px;">
          ${row("Class", booking.activityTitle)}
          ${rowRaw("When", fmtWhen(booking))}
          ${row("Children", String(booking.numberOfChildren))}
          ${row("Booking ref", booking.bookingNumber)}
        </table>
        <p style="margin:0;font-size:13px;color:#777;">
          Please keep this booking reference. If you need to change anything,
          message your instructor on WhatsApp.
        </p>`,
    }),
  };
}

module.exports = {
  fundraiserReminderInstructor,
  fundraiserConfirmedParent,
  fundraiserBookingPendingInstructor,
  bookingConfirmedParent,
  newBookingInstructor,
  classReminderParent,
  trialPromoEmail,
  trialWorkshopEmail,
  classReminderInstructor,
  instructorApproved,
  instructorRejected,
  classApproved,
  classPendingReviewAdmin,
  refundConfirmed,
  verifyEmail,
  passwordReset,
  passwordChanged,
};
