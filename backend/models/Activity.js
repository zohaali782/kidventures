const mongoose = require("mongoose");

/**
 * Session - ek class ka individual date/time slot.
 * Activity ke andar embed kiya hai kyunke sessions hamesha
 * apni class ke saath hi load hote hain.
 */
const sessionSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    startTime: { type: String, required: true }, // "10:00"
    endTime: { type: String, required: true }, // "11:30"
    /**
     * Optional chhota naam is din ke liye, jaise "Part 1" ya "Intro".
     * Multi-session classes me kaam aata hai jahan har din ka material
     * alag hota hai, taake parent ko pata ho ke kaunsa din kya hai.
     */
    label: { type: String, trim: true, maxlength: 60 },
    capacity: { type: Number, required: true, min: 1 },
    seatsBooked: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["scheduled", "cancelled", "completed"],
      default: "scheduled",
    },
    /**
     * Instructor ko is session ki yaad dihani email kab gayi. Reminder
     * cron isi se tay karta hai ke email ja chuki hai: parent ko har
     * booking par alag email jati hai, magar instructor ko poore session
     * ka ek hi khulasa, chahe us din 10 bookings hon.
     */
    reminderSentAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Real-time availability - kitni seats bachi hain
sessionSchema.virtual("seatsAvailable").get(function () {
  return Math.max(this.capacity - this.seatsBooked, 0);
});

sessionSchema.virtual("isFull").get(function () {
  return this.seatsBooked >= this.capacity;
});

/**
 * Activity - ek class jo instructor create karta hai.
 */
const activitySchema = new mongoose.Schema(
  {
    instructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      // "Other" case: agar suggestedCategory di ho to category optional hai.
      // Admin review par ise real category assign karega (tab tak pending).
      required: [
        function () {
          return !this.suggestedCategory;
        },
        "Category is required",
      ],
      index: true,
    },
    // Instructor ne "Other" chuna - free text. Admin isay official category
    // bana deta hai ya kisi maujooda se map kar deta hai; tab tak pending.
    suggestedCategory: { type: String, trim: true, maxlength: 80 },

    /* ------------------------------ Content ------------------------------ */
    title: {
      type: String,
      required: [true, "Class title is required"],
      trim: true,
      maxlength: [120, "Title cannot exceed 120 characters"],
    },
    slug: { type: String, index: true },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: 3000,
    },
    whatChildrenLearn: [{ type: String, trim: true, maxlength: 200 }],
    faqs: [
      {
        question: { type: String, trim: true, maxlength: 150 },
        answer: { type: String, trim: true, maxlength: 500 },
      },
    ],
    images: [
      {
        url: String,
        publicId: String,
        isCover: { type: Boolean, default: false },
      },
    ],
    videoUrl: String,
    // Kai videos (sirf admin script se set hoti hain, instructor edit nahi karta)
    videoUrls: [String],

    /* --------------------------- Filter fields ---------------------------- */
    ageMin: { type: Number, required: true, min: 0, max: 18 },
    ageMax: { type: Number, required: true, min: 0, max: 18 },
    price: { type: Number, required: true, min: 0 }, // per child
    currency: { type: String, default: "AED" },

    /**
     * Sibling discount - ab yeh PLATFORM ka feature nahi, instructor ka
     * apna control hai. Har instructor khud decide karta hai ke uski class
     * par sibling discount ho ya nahi, aur kitne percent ho.
     *
     * Ahem: Kidventures ka 15% commission hamesha FULL (pre-discount)
     * price par calculate hota hai - is discount ka poora cost instructor
     * ki apni earning se aata hai, platform ki commission se nahi.
     * (Dekho bookingController.js ka createBooking.)
     */
    siblingDiscount: {
      enabled: { type: Boolean, default: false },
      percent: { type: Number, min: 0, max: 50, default: 0 },
    },
    /**
     * TRIAL PROMO: free trial class par on ho to jis parent ki ye trial ho
     * chuki ho wo code "TRIAL" (5% off) usi instructor ki paid classes par
     * ek baar istemal kar sakta hai (promoService.js). Sirf admin script se on
     * hota hai (set-trial-promo.js), instructor ke forms se nahi.
     */
    trialPromo: {
      enabled: { type: Boolean, default: false },
    },
    /**
     * Flexible/pay-what-you-can pricing - instructor apni class par ye on
     * kar sake to `price` field sirf ek "suggested" amount reh jata hai,
     * aur booking ke waqt parent khud apni marzi ka amount likh sakta hai
     * (kam se kam `minAmount`, agar set ho). bookingController.js me
     * asal validation hoti hai.
     */
    flexiblePricing: {
      enabled: { type: Boolean, default: false },
      minAmount: { type: Number, min: 0, default: 0 },
    },
    /**
     * Charity fundraiser mode - ADMIN-ONLY (instructor apne Create/Edit
     * Class form se ye khud set nahi kar sakta). Jab ek khaas instructor
     * ki class ke liye admin ye on kar de, to normal Stripe checkout ki
     * jagah frontend par ek "donate via link + WhatsApp verify" flow
     * dikhta hai - koi seat auto-reserve nahi hoti, na hi commission
     * lagta hai, sab manual coordination WhatsApp par hoti hai.
     */
    fundraiser: {
      enabled: { type: Boolean, default: false },
      link: { type: String, trim: true, default: "" },
      whatsapp: { type: String, trim: true, default: "" },
    },
    durationMinutes: { type: Number, required: true, min: 15 },
    format: {
      type: String,
      enum: ["online", "in-person"],
      required: true,
      index: true,
    },
    languages: [{ type: String, trim: true }],

    location: {
      area: { type: String, trim: true, index: true },
      city: { type: String, default: "Dubai" },
      address: { type: String, trim: true },
      coordinates: { lat: Number, lng: Number },
      // Online link sirf booking ke baad parent ko bhejna hai,
      // public listing me kabhi expose nahi karna.
      onlineLink: { type: String, select: false },
    },

    /* ----------------------------- Logistics ------------------------------ */
    capacity: { type: Number, required: true, min: 1 }, // default per session
    materialsIncluded: { type: Boolean, default: false },
    materialsNote: String,
    whatToBring: String,
    /**
     * Default text site ke Refund & Cancellation page se match karta hai.
     * Instructor chahe to apni class ke liye alag policy likh sakta hai,
     * page bhi yehi kehta hai ke terms activity ke hisaab se badal sakti hain.
     */
    cancellationPolicy: {
      type: String,
      default:
        "Full refund if cancelled more than 48 hours before the class. " +
        "Between 24 and 48 hours, a partial refund may apply. " +
        "Within 24 hours, bookings are generally non-refundable.",
    },

    sessions: [sessionSchema],

    /**
     * Multi-day bundle - 2 (ya zyada) sessions ko jor kar EK combined
     * price par, EK payment mein bechna hai (jese "2-Day Financial
     * Literacy Bundle"). sessionIds un sessions ke _id hain jo isi
     * activity ke `sessions` array mein already maujood hain.
     *
     * Bundle EXTRA option hai, replacement nahi: jo sessions bundle mein
     * shamil hain wo booking page par ALAG se (single day, normal price)
     * bhi book ho sakti hain. Parent khud faisla karta hai ke poora
     * bundle le ya sirf ek din. Dono soorton me seat isi session se
     * katti hai, aur ek hi bacha dono tareeqon se book na ho jaye iska
     * check bookingController.js ke createBooking mein hai.
     */
    /**
     * Booking ka tareeqa:
     *   "session" -> parent koi bhi single date book kar sakta hai (purana
     *                default), bundles sirf ek EXTRA option hain.
     *   "package" -> class SIRF poore package (bundle) ki soorat me bikti hai,
     *                jaise monthly course (4 weekly classes, fees monthly) ya
     *                6-day winter camp. Single date ki booking band hai, dekho
     *                bookingController.js createBooking.
     *
     * Package mode me `price` khud set hoti hai (sab se sasta active package),
     * neeche pre-save hook dekho, taake cards, price filter aur sorting sahi
     * qeemat dikhayein.
     */
    bookingMode: {
      type: String,
      enum: ["session", "package"],
      default: "session",
    },

    bundles: [
      {
        title: { type: String, trim: true, maxlength: 120 },
        sessionIds: [mongoose.Schema.Types.ObjectId],
        price: { type: Number, required: true, min: 0 }, // total, per child
        status: {
          type: String,
          enum: ["active", "archived"],
          default: "active",
        },
      },
    ],

    /* ------------------------------- Status ------------------------------- */
    // draft     -> instructor abhi bana raha hai
    // pending   -> admin ki approval ka intezar
    // active    -> website par live
    // suspended -> admin ne rok diya
    // archived  -> hata di gayi (magar purani bookings ke liye record baaqi)
    status: {
      type: String,
      enum: ["draft", "pending", "active", "suspended", "archived"],
      default: "draft",
      index: true,
    },
    statusNote: String, // admin ki wajah (reject/suspend)

    isFeatured: { type: Boolean, default: false },

    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0 },
    },
    stats: {
      totalBookings: { type: Number, default: 0 },
      totalStudents: { type: Number, default: 0 },
      viewCount: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

/* ------------------------------- Virtuals -------------------------------- */
/**
 * Activity card par "Next available date" dikhani hai.
 * Sirf woh session jo aane wala ho aur jisme seat bachi ho.
 */
activitySchema.virtual("nextSession").get(function () {
  if (!this.sessions || this.sessions.length === 0) return null;

  const now = new Date();
  const upcoming = this.sessions
    .filter(
      (s) =>
        s.status === "scheduled" && s.date >= now && s.seatsBooked < s.capacity,
    )
    .sort((a, b) => a.date - b.date);

  return upcoming[0] || null;
});

activitySchema.virtual("coverImage").get(function () {
  if (!this.images || this.images.length === 0) return null;
  return this.images.find((img) => img.isCover) || this.images[0];
});

/* --------------------------------- Hooks ---------------------------------- */
function makeSlug(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * NOTE: Mongoose 9 me hook ke andar "next" nahi hota - promise based hai.
 */
activitySchema.pre("save", function () {
  if (this.isModified("title")) {
    // Slug ke aakhir me id ke 6 characters - taake do same naam ki
    // classes ka slug alag alag rahe.
    this.slug = `${makeSlug(this.title)}-${this._id.toString().slice(-6)}`;
  }

  if (this.ageMax < this.ageMin) {
    throw new Error("Maximum age must be greater than or equal to minimum age");
  }

  // Cap the number of FAQs per class, 20 is plenty.
  if (this.faqs && this.faqs.length > 20) {
    throw new Error("A class can have at most 20 FAQs");
  }

  // Sibling discount off hai to percent bhi clean rakho (0).
  if (this.siblingDiscount && !this.siblingDiscount.enabled) {
    this.siblingDiscount.percent = 0;
  }

  // Flexible pricing off hai to minAmount bhi clean rakho (0).
  if (this.flexiblePricing && !this.flexiblePricing.enabled) {
    this.flexiblePricing.minAmount = 0;
  }

  // Fundraiser off hai to link/whatsapp bhi clean rakho.
  if (this.fundraiser && !this.fundraiser.enabled) {
    this.fundraiser.link = "";
    this.fundraiser.whatsapp = "";
  }

  // Bundles: kam se kam 2 alag alag sessions honi chahiye, aur har sessionId
  // isi activity ki apni sessions me se hi hona chahiye (koi doosri class ka
  // session id yahan na aa jaye).
  //
  // Sirf ACTIVE bundles check hote hain. Archived bundle purana record hai,
  // ho sakta hai uski koi session baad me hata di gayi ho. Agar us par bhi
  // yehi shart lagti to poori activity dobara kabhi save na hoti (har edit,
  // har seat update par yahi error aata) - yani ek chhoti si safai poori
  // class ko hamesha ke liye lock kar deti.
  for (const bundle of this.bundles || []) {
    if (bundle.status !== "active") continue;

    const validSessionIds = new Set(
      (this.sessions || []).map((s) => s._id.toString()),
    );
    const ids = (bundle.sessionIds || []).map((id) => id.toString());
    const uniqueIds = new Set(ids);

    if (uniqueIds.size < 2) {
      throw new Error("A bundle needs at least 2 different sessions");
    }
    // Ek hi session do baar: seat reserve karte waqt MongoDB ke arrayFilters
    // aapas me takra jate hain (conflict error), is liye yahin rok dete hain.
    if (uniqueIds.size !== ids.length) {
      throw new Error("A bundle cannot include the same session twice");
    }
    if (ids.some((id) => !validSessionIds.has(id))) {
      throw new Error("A bundle can only include this class's own sessions");
    }
  }

  // Package-only class: listing par wohi qeemat dikhe jo parent waqai deta
  // hai, yaani sab se sasta ACTIVE package. Koi active package na ho to
  // purani price hi rehne do (class us waqt bookable bhi nahi hoti).
  if (this.bookingMode === "package") {
    const activePrices = (this.bundles || [])
      .filter((b) => b.status === "active" && Number.isFinite(b.price))
      .map((b) => b.price);
    if (activePrices.length > 0) {
      this.price = Math.min(...activePrices);
    }
  }
});

/* -------------------------------- Indexes --------------------------------- */
activitySchema.index({ status: 1, category: 1 });
activitySchema.index({ status: 1, ageMin: 1, ageMax: 1 });
activitySchema.index({ status: 1, price: 1 });
activitySchema.index({ status: 1, isFeatured: -1, "rating.average": -1 });
activitySchema.index({ "sessions.date": 1 });

module.exports = mongoose.model("Activity", activitySchema);
