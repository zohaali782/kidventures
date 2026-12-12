const mongoose = require("mongoose");

/**
 * Booking - parent ki ek class ke liye booking (ek ya zyada bachay).
 *
 * Ahem: prices aur children ki details "snapshot" ho jati hain.
 * Yani booking ke waqt jo qeemat thi, wohi hamesha record me rahegi -
 * chahe instructor baad me price badal de. Isi tarah agar parent
 * bachay ka record delete kar de to bhi booking me naam mehfooz rahega.
 */
const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: { type: String, unique: true, index: true },

    /**
     * BOOKING KAHAN SE AAYI
     *
     *   "online" = aam booking. Parent ne khud site par ki aur Stripe se
     *              payment kiya. `parent` hamesha bhara hota hai.
     *
     *   "manual" = charity fundraiser wali class. Wahan payment hamare
     *              system se guzarti hi nahi (parent seedha charity ke
     *              link par donate karta hai aur WhatsApp par screenshot
     *              bhejta hai), is liye koi account bhi nahi hota. Aisi
     *              booking instructor ya admin apne dashboard se likhta
     *              hai taake seat ka hisaab aur attendee list mojood rahe.
     *              Yahan `parent` khali hota hai aur naam/number
     *              `offlineParent` me rakhe jate hain.
     */
    source: {
      type: String,
      enum: ["online", "manual"],
      default: "online",
      index: true,
    },

    /**
     * required: false, kyunke manual booking kisi account se nahi juri
     * hoti. Jahan bhi booking.parent parha jaye, pehle source dekh lo ya
     * optional chaining istemal karo.
     */
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
      /**
       * Manual (fundraiser) booking ka koi account nahi hota, is liye
       * "required: true" hata diya gaya tha. Lekin aam booking par woh
       * pehra zaroori hai: pehle agar kisi bug ki waja se parent set na
       * hota to Mongoose error deta aur masla foran pakra jata, ab woh
       * chup chaap bina malik ke booking save kar leta aur parent ko apni
       * booking kabhi nazar hi na aati.
       *
       * Is liye shart ab source par lagi hai: online booking ke liye
       * parent lazmi, manual ke liye nahi.
       */
      required: function () {
        return this.source !== "manual";
      },
    },

    // Sirf manual booking par: jis shakhs ne WhatsApp par seat li
    offlineParent: {
      name: { type: String, maxlength: 120 },
      phone: { type: String, maxlength: 40 },
      email: { type: String, maxlength: 160 },
    },

    // Kis instructor/admin ne ye manual booking likhi
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    activity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Activity",
      required: true,
      index: true,
    },
    instructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    /* ------------------------------ Session ------------------------------- */
    // Normal (single-session) booking ke liye ye teeno hamesha bharay
    // jate hain. Bundle booking ke liye bhi bharay jate hain - sessionId/
    // sessionDate/startTime/endTime us bundle ki PEHLI (earliest) session
    // ki hoti hai, taake purana code (sorting, reminders, receipts) jo
    // in fields ko directly padhta hai, bundle bookings ke sath bhi chale.
    sessionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    sessionDate: { type: Date, required: true, index: true },
    startTime: String,
    endTime: String,
    // Us session ka label, jaise "Part 1" (agar instructor ne rakha ho)
    sessionLabel: String,

    /**
     * Multi-day bundle booking (dekho Activity.bundles). Jab set ho, to
     * `bundleSessions` me un SAB sessions ka snapshot hota hai jo is
     * bundle me shamil hain (sessionId wali bhi dobara, taake seat
     * reserve/release aur attendee list dono me poora bundle handle ho
     * sake). Normal single-session booking ke liye ye khali rehta hai.
     */
    bundleId: { type: mongoose.Schema.Types.ObjectId },
    bundleTitle: String,
    bundleSessions: [
      {
        sessionId: mongoose.Schema.Types.ObjectId,
        date: Date,
        startTime: String,
        endTime: String,
        // Us din ka label, jaise "Part 1" (snapshot, taake baad me
        // instructor badal de to bhi purani booking wahi dikhaye)
        label: String,
      },
    ],

    // Class ka naam bhi snapshot - listing me har baar populate na karna pare
    activityTitle: String,

    /* ------------------------------ Children ------------------------------ */
    children: [
      {
        child: { type: mongoose.Schema.Types.ObjectId, ref: "Child" },
        name: String,
        age: Number,
        allergies: String,
      },
    ],
    numberOfChildren: { type: Number, required: true, min: 1 },

    /* ------------------------------- Money -------------------------------- */
    // Ye sab SERVER calculate karta hai - frontend se kabhi nahi aata
    pricePerChild: { type: Number, required: true, min: 0 },

    // SIBLING DISCOUNT: discount se pehle ka subtotal, kitna % discount
    // laga, aur kitni rakam discount hui - teeno record rehte hain taake
    // baad me (receipts, admin, disputes) exact hisaab dikha sakein.
    subtotalBeforeDiscount: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },

    // TRIAL PROMO CODE: parent ne jo code lagaya uska record. discountAmount
    // wo rakam hai jo sibling discount ke BAAD wale subtotal se kati.
    // totalAmount / commissionAmount / instructorEarning pehle hi promo ke
    // baad ke hain (bookingController.js createBooking).
    promo: {
      code: String,
      percent: Number,
      discountAmount: { type: Number, min: 0 },
      codeId: { type: mongoose.Schema.Types.ObjectId, ref: "PromoRedemption" },
    },

    subtotal: { type: Number, required: true, min: 0 }, // discount ke BAAD - parent isi ka payment karta hai
    currency: { type: String, default: "AED" },
    commissionPercent: { type: Number, required: true },
    commissionAmount: { type: Number, required: true },
    instructorEarning: { type: Number, required: true },
    totalAmount: { type: Number, required: true, min: 0 },

    /* ------------------------------- Status ------------------------------- */
    // pending   -> seat reserve ho gayi, payment ka intezar
    // confirmed -> payment ho gaya
    // completed -> class ho chuki
    // cancelled -> cancel ho gayi
    status: {
      type: String,
      enum: ["pending", "confirmed", "completed", "cancelled", "refunded"],
      default: "pending",
      index: true,
    },
    /**
     * "external" = paisa Kidventures se hoke guzra hi nahi (charity
     * fundraiser, jahan parent seedha donation link par pay karta hai).
     * Isay "paid" is liye nahi likhte ke phir refund wale raaste isay
     * apna samajh lete, halanke hamare paas is ka ek dirham bhi nahi.
     */
    paymentStatus: {
      type: String,
      enum: [
        "unpaid",
        "paid",
        "external",
        "failed",
        "refunded",
        "partially_refunded",
      ],
      default: "unpaid",
      index: true,
    },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment" },

    // Payment na hone par kab tak seat rok kar rakhni hai
    reservationExpiresAt: Date,

    cancellation: {
      cancelledBy: {
        type: String,
        enum: ["parent", "instructor", "admin", "system"],
      },
      cancelledAt: Date,
      reason: String,

      /**
       * Cancel ke waqt policy ka kaunsa tier laga. Admin ko baad me
       * yeh dekh kar faisla karna hota hai, khaas kar "partial" par,
       * jahan rakam provider ki policy par munhasir hai.
       */
      refundTier: {
        type: String,
        enum: ["full", "partial", "none", "not_applicable"],
      },

      // "full" par poori rakam, warna 0, asli refund admin Stripe se karta hai
      refundAmount: { type: Number, default: 0 },

      // Admin ne refund kar diya ya nahi
      refundStatus: {
        type: String,
        enum: ["not_required", "pending_review", "processed"],
        default: "not_required",
        index: true,
      },

      // Admin ne kab aur kya faisla kiya, audit trail
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      reviewedAt: Date,
      reviewNote: String,
    },

    /* ---------------------------- Notifications --------------------------- */
    emailsSent: {
      confirmation: { type: Boolean, default: false },
      reminder24h: { type: Boolean, default: false },
      /**
       * Jin session dates ki yaad dihani ja chuki hai. Bundle booking me
       * kai din hote hain aur har din ki apni reminder jati hai, is liye
       * ek boolean kaafi nahi tha. Reminder cron isi array ko $addToSet
       * karta hai, isi se dobara email nahi jati.
       */
      reminderSentFor: [Date],
      cancellation: { type: Boolean, default: false },
      // Trial ke baad "thank you + TRIAL code" email ja chuki (send-trial-promo-emails.js)
      trialPromo: { type: Boolean, default: false },
      // Trial parents ko paid workshop/package ki email ja chuki (send-trial-workshop-emails.js)
      trialWorkshop: { type: Boolean, default: false },
      // Fundraiser: expire hone se pehle instructor ko yaad dihani email
      fundraiserReminder: { type: Boolean, default: false },
    },

    parentNotes: { type: String, maxlength: 500 },
    hasReview: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

/* --------------------------------- Hooks ---------------------------------- */
/**
 * Booking number banata hai: KV-2026-K3F9A2
 *
 * NOTE: counting ke bajaye time + random istemal kiya hai. Agar do
 * bookings bilkul ek hi lamhe me hon to counting wala tareeqa
 * duplicate number bana deta - ye nahi banata.
 *
 * NOTE 2: Mongoose 9 me hook me "next" nahi hota.
 */
bookingSchema.pre("save", function () {
  if (this.bookingNumber) return;

  const year = new Date().getFullYear();
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  this.bookingNumber = `KV-${year}-${unique.toUpperCase()}`;
});

/* -------------------------------- Virtuals -------------------------------- */
/**
 * CANCELLATION / REFUND POLICY
 *
 * Yeh wohi policy hai jo site ke Refund & Cancellation page par likhi hai:
 *
 *   48 ghante se zyada pehle  -> full refund (processing fees minus)
 *   24 se 48 ghante ke beech  -> partial refund ho sakta hai, provider ki
 *                                policy par, faisla insaan karta hai
 *   24 ghante se kam          -> aam tor par koi refund nahi
 *
 * (Pehle code sirf ek hi shart lagata tha: 24+ ghante = poora refund.
 *  Yaani 30 ghante pehle cancel karne wale ko code full refund ka haqdar
 *  mark kar deta, jabke policy page us par "partial" kehta hai.)
 *
 * Return: "full" | "partial" | "none" | "not_applicable"
 */
bookingSchema.virtual("refundTier").get(function () {
  // Paisa liya hi nahi (pending/unpaid) to refund ka sawal hi nahi
  if (this.status !== "confirmed" || this.paymentStatus !== "paid") {
    return "not_applicable";
  }

  const hoursLeft =
    (new Date(this.sessionDate) - Date.now()) / (1000 * 60 * 60);

  if (hoursLeft >= 48) return "full";
  if (hoursLeft >= 24) return "partial";
  return "none";
});

/**
 * Sirf "full" tier par booking khud-ba-khud poore refund ki haqdar hai.
 * Partial ka faisla admin karta hai, is liye woh yahan false hai.
 */
bookingSchema.virtual("isRefundable").get(function () {
  return this.refundTier === "full";
});

bookingSchema.virtual("hoursUntilClass").get(function () {
  return Math.round(
    (new Date(this.sessionDate) - Date.now()) / (1000 * 60 * 60),
  );
});

/* -------------------------------- Indexes --------------------------------- */
bookingSchema.index({ parent: 1, sessionDate: -1 });
bookingSchema.index({ instructor: 1, sessionDate: -1 });
bookingSchema.index({ status: 1, sessionDate: 1 }); // reminder cron ke liye
bookingSchema.index({ status: 1, reservationExpiresAt: 1 }); // cleanup ke liye

module.exports = mongoose.model("Booking", bookingSchema);
