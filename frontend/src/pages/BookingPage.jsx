import { useState, useEffect } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { loadStripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import api from "../api/axios";
import { getStoredUser } from "../api/auth";
import { pickImg } from "../api/normalize";
import { sessionNotStarted } from "../utils/sessionTime";
import { promoTotals } from "../utils/promoMath";

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY);

/* -------------------------------- icons -------------------------------- */
const I = ({ children, size = 18, sw = 2 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
const IcCheck = (p) => (
  <I {...p}>
    <polyline points="20 6 9 17 4 12" />
  </I>
);
const IcChild = (p) => (
  <I {...p}>
    <circle cx="12" cy="7" r="4" />
    <path d="M5.5 21a6.5 6.5 0 0 1 13 0" />
  </I>
);
const IcClock = (p) => (
  <I {...p}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </I>
);
const IcLock = (p) => (
  <I {...p}>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </I>
);
const IcAlert = (p) => (
  <I {...p}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </I>
);
const IcBack = (p) => (
  <I {...p}>
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </I>
);
const IcTag = (p) => (
  <I {...p}>
    <path d="M20.59 13.41L11 3.83A2 2 0 0 0 9.59 3.41L4 3a1 1 0 0 0-1 1l.41 5.59a2 2 0 0 0 .58 1.41l9.59 9.59a2 2 0 0 0 2.83 0l4.18-4.18a2 2 0 0 0 0-2.83z" />
    <circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
  </I>
);

/* ------------------------------- helpers ------------------------------- */
function fmtSessionDate(d) {
  const dt = new Date(d);
  return isNaN(dt)
    ? ""
    : dt.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}
function useCountdown(expiresAt) {
  const [msLeft, setMsLeft] = useState(() =>
    expiresAt ? new Date(expiresAt) - Date.now() : null,
  );
  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(
      () => setMsLeft(new Date(expiresAt) - Date.now()),
      1000,
    );
    return () => clearInterval(id);
  }, [expiresAt]);
  return msLeft;
}
function fmtCountdown(ms) {
  if (ms == null) return "";
  if (ms <= 0) return "Expired";
  const totalSec = Math.floor(ms / 1000);
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
}

/**
 * Sibling discount ka andaza - yeh ab is class ke apne instructor ke
 * siblingDiscount setting (enabled + percent) se aata hai, koi platform-wide
 * fixed % nahi. 2 ya zyada bachay hon to poori booking ke subtotal par
 * ek hi baar flat yeh % off. Server final, clamp-ed rakam khud calculate
 * karta hai jab /api/bookings call hoti hai. Jaan boojh kar koi rounding
 * nahi ki - asli number jaisa bane wohi dikhaya jata hai.
 */
function estimatePricing(pricePerChild, numberOfChildren, siblingDiscount) {
  const price = pricePerChild || 0;
  const count = numberOfChildren || 0;
  const subtotalBeforeDiscount = price * count;
  const discountPercent =
    count > 1 && siblingDiscount?.enabled ? siblingDiscount.percent || 0 : 0;
  const hasDiscount = discountPercent > 0;
  const discountAmount = hasDiscount
    ? subtotalBeforeDiscount * (discountPercent / 100)
    : 0;
  const total = subtotalBeforeDiscount - discountAmount;
  return {
    subtotalBeforeDiscount,
    discountAmount,
    discountPercent,
    total,
    hasDiscount,
  };
}

/**
 * Refresh-persistence: agar parent Step 4 (payment) par reload kar de,
 * booking + clientSecret sessionStorage se wapas mil jate hain - dobara
 * seat reserve nahi karni parti. Har activity ke liye alag key.
 */
const draftKey = (activityId) => `kv_booking_draft_${activityId}`;
const saveDraft = (activityId, draft) => {
  try {
    sessionStorage.setItem(draftKey(activityId), JSON.stringify(draft));
  } catch {
    /* storage full/unavailable - not critical */
  }
};
const loadDraft = (activityId) => {
  try {
    const raw = sessionStorage.getItem(draftKey(activityId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const clearDraft = (activityId) => {
  try {
    sessionStorage.removeItem(draftKey(activityId));
  } catch {
    /* ignore */
  }
};

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4 text-[13px]">
      <span className="opacity-65">{label}</span>
      <span className="text-right font-semibold">{value}</span>
    </div>
  );
}

/* --------------------------- Stripe payment form --------------------------- */
function PaymentForm({ booking, onConfirmed }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState("");

  const pollForConfirmation = async (bookingId) => {
    setConfirming(true);
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const { data } = await api.get(`/bookings/${bookingId}`);
        if (data.booking?.status === "confirmed") {
          onConfirmed(data.booking);
          return;
        }
        if (["cancelled", "refunded"].includes(data.booking?.status)) {
          setErr("This booking is no longer valid. Please book again.");
          setConfirming(false);
          return;
        }
      } catch {
        /* keep retrying */
      }
    }
    setConfirming(false);
    setErr(
      "Payment succeeded but confirmation is taking longer than usual. Check My Bookings in a few minutes, you'll also get an email.",
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setErr("");

    const { error: submitError } = await elements.submit();
    if (submitError) {
      setErr(
        submitError.message || "Please check your card details and try again.",
      );
      setSubmitting(false);
      return;
    }

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });
    if (error) {
      setErr(error.message || "Payment failed. Please try again.");
      setSubmitting(false);
      return;
    }
    if (
      paymentIntent &&
      (paymentIntent.status === "succeeded" ||
        paymentIntent.status === "processing")
    ) {
      await pollForConfirmation(booking._id);
    } else {
      setErr("Payment did not complete. Please try again.");
    }
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement />
      {err && (
        <div className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {err}
        </div>
      )}
      <button
        type="submit"
        disabled={!stripe || submitting || confirming}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-sky py-3.5 text-sm font-bold text-white disabled:opacity-60"
      >
        <IcLock size={16} />
        {confirming
          ? "Confirming booking…"
          : submitting
            ? "Processing…"
            : `Pay AED ${booking.totalAmount}`}
      </button>
      <div className="mt-2.5 text-center text-[11px] opacity-55">
        Secure payment powered by Stripe
      </div>
    </form>
  );
}

/* --------------------------------- page --------------------------------- */
export default function BookingPage() {
  const { id } = useParams();
  const location = useLocation();
  const user = getStoredUser();

  const [activity, setActivity] = useState(null);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [children, setChildren] = useState([]);
  const [loadingChildren, setLoadingChildren] = useState(true);

  const [step, setStep] = useState(1); // 1 session, 2 child, 3 review, 4 pay, 5 done
  const [selectedSessionId, setSelectedSessionId] = useState("");
  // Multi-day bundle chuna ho to selectedSessionId khali rehta hai (aur
  // vice versa) - dono mutually exclusive hain, ek waqt me sirf ek hi
  // cheez book ho sakti hai.
  // Class page par package chuna ho to wahi pehle se selected aata hai
  const [selectedBundleId, setSelectedBundleId] = useState(
    () => location.state?.bundleId || "",
  );
  const [selectedChildIds, setSelectedChildIds] = useState([]);
  const [stepError, setStepError] = useState("");
  // Flexible pricing - jab instructor ne "let parents choose their own
  // amount" on kar rakha ho, ye per-child amount parent khud type karta hai.
  const [customAmount, setCustomAmount] = useState("");

  // Trial promo code TRIAL, 5% (server hi asli faisla karta hai)
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null); // { code, percent }
  const [suggestedPromo, setSuggestedPromo] = useState(null); // { code, percent }
  const [promoMsg, setPromoMsg] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);

  // Parent ka apna chalta hua code mile to checkout par suggest kar do.
  // (Hook hai, is liye early returns se PEHLE; activity ki asli id chahiye,
  // URL ka hissa slug bhi ho sakta hai.)
  const promoActivityId = activity?._id || activity?.id;
  useEffect(() => {
    if (!promoActivityId) return undefined;
    let alive = true;
    api
      .get("/promo/mine", { params: { activityId: promoActivityId } })
      .then(({ data }) => {
        if (alive && data?.code) {
          setSuggestedPromo({ code: data.code, percent: data.percent });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [promoActivityId]);

  const [booking, setBooking] = useState(null);
  const [clientSecret, setClientSecret] = useState("");
  const [reserving, setReserving] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [restoredNotice, setRestoredNotice] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoadingActivity(true);
      try {
        const { data } = await api.get(`/activities/${id}`);
        const a = data.activity || data;
        if (!alive) return;
        if (!a || !(a._id || a.id)) {
          setNotFound(true);
        } else {
          setActivity(a);
        }
      } catch {
        if (alive) setNotFound(true);
      } finally {
        if (alive) setLoadingActivity(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  // Flexible ("delegate") pricing wali class ho to suggested amount ko
  // starting point ke tor par pre-fill kar dete hain, parent chahe to badal
  // sakta hai. Bundle chunne par suggestion us bundle ki combined price ban
  // jati hai, aur single date par wapas class ki apni price - is liye ye
  // effect selection badalne par dobara chalta hai.
  useEffect(() => {
    if (!activity?.flexiblePricing?.enabled) return;

    const chosenBundle = selectedBundleId
      ? (activity.bundles || []).find(
          (b) => String(b._id || b.id) === String(selectedBundleId),
        )
      : null;

    const suggested = chosenBundle ? chosenBundle.price : activity.price;
    if (suggested) setCustomAmount(String(suggested));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity, selectedBundleId]);

  useEffect(() => {
    if (!user || user.role !== "parent") {
      setLoadingChildren(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoadingChildren(true);
      try {
        const { data } = await api.get("/children");
        if (alive) setChildren(data.children || data || []);
      } catch {
        /* ignore */
      } finally {
        if (alive) setLoadingChildren(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload par ek reserved-but-unpaid draft restore karo (agar abhi valid hai)
  useEffect(() => {
    if (!id) return;
    const draft = loadDraft(id);
    if (!draft?.booking?.reservationExpiresAt) return;
    if (new Date(draft.booking.reservationExpiresAt) <= new Date()) {
      clearDraft(id);
      return;
    }
    setBooking(draft.booking);
    setClientSecret(draft.clientSecret);
    setSelectedSessionId(draft.selectedSessionId || "");
    setSelectedBundleId(draft.selectedBundleId || "");
    setSelectedChildIds(draft.selectedChildIds || []);
    setStep(4);
    setRestoredNotice(true);
  }, [id]);

  const reservationMs = useCountdown(booking?.reservationExpiresAt);
  const reservationExpired =
    booking && reservationMs != null && reservationMs <= 0;

  // Reservation expire ho jaye to draft hata do - dobara book karna hoga
  useEffect(() => {
    if (reservationExpired && id) clearDraft(id);
  }, [reservationExpired, id]);

  /* ---------------- not logged in / not a parent ---------------- */
  if (!loadingActivity && (!user || user.role !== "parent")) {
    return (
      <div className="min-h-screen bg-[#F7F5F2] font-sans text-brand-brown">
        <Navbar />
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <h2 className="mb-2 text-lg font-bold">
            {user
              ? "Only parent accounts can book classes"
              : "Please log in to book"}
          </h2>
          <p className="mb-5 text-sm opacity-70">
            {user
              ? "Instructor and admin accounts can't make bookings."
              : "Log in with a parent account to reserve a seat for your child."}
          </p>
          {!user && (
            <Link
              to="/login"
              className="inline-block rounded-lg bg-brand-orange px-6 py-2.5 text-sm font-bold text-white no-underline"
            >
              Log In
            </Link>
          )}
        </div>
        <Footer />
      </div>
    );
  }

  if (loadingActivity) {
    return (
      <div className="min-h-screen bg-[#F7F5F2] font-sans text-brand-brown">
        <Navbar />
        <div className="px-4 py-20 text-center opacity-60">Loading…</div>
        <Footer />
      </div>
    );
  }

  if (notFound || !activity) {
    return (
      <div className="min-h-screen bg-[#F7F5F2] font-sans text-brand-brown">
        <Navbar />
        <div className="px-4 py-20 text-center">
          <h2 className="mb-2 text-lg font-bold">Class not found</h2>
          <Link
            to="/activities"
            className="font-bold text-brand-orange no-underline"
          >
            Browse classes
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  // Charity fundraiser classes don't go through normal checkout - parents
  // donate via the instructor's fundraiser link and verify on WhatsApp
  // instead (see ActivityDetailPage.jsx). Send anyone who lands here
  // directly (e.g. an old bookmarked link) back to the class page.
  if (activity.fundraiser?.enabled) {
    return (
      <div className="min-h-screen bg-[#F7F5F2] font-sans text-brand-brown">
        <Navbar />
        <div className="px-4 py-20 text-center">
          <h2 className="mb-2 text-lg font-bold">
            This class isn't booked here
          </h2>
          <p className="mx-auto mb-4 max-w-[420px] text-sm opacity-70">
            This is a charity fundraiser class. Please use the donate link
            and WhatsApp verification on the class page instead.
          </p>
          <Link
            to={`/activities/${activity._id || activity.id}`}
            className="font-bold text-brand-orange no-underline"
          >
            Go to class page
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  const a = activity;
  const activityId = a._id || a.id;
  const cover = pickImg(a.images?.[0]);
  const now = new Date();
  const allSessions = a.sessions || [];

  // Bundle ki dates yahan se hatai NAHI jatin: parent ki apni marzi hai
  // ke poora bundle le (combined price par) ya sirf ek din alag se book
  // kare. Dono soorton me seat isi session se katti hai, aur ek hi bacha
  // dono tareeqon se book na ho jaye iska check backend me hai (dekho
  // createBooking ka duplicate-booking wala hissa).
  // Package-only class (monthly course / multi-day camp): single dates
  // bookable nahi, sirf packages. Backend bhi yehi rokta hai.
  const packageOnly = a.bookingMode === "package";
  const sessions = packageOnly
    ? []
    : allSessions
        .filter((s) => s.status === "scheduled" && sessionNotStarted(s, now))
        .sort((x, y) => new Date(x.date) - new Date(y.date));

  // Bundles jo abhi book kiye ja saktay hain - active, kam se kam 2
  // sessions resolve hui hon, aur SAB abhi bhi scheduled/future hon (ek
  // bhi din guzar chuka ho to poora bundle hide, warna parent sirf aadha
  // bundle book kar payega jo theek nahi).
  const bundles = (a.bundles || [])
    .filter((b) => b.status === "active")
    .map((b) => {
      const bSessions = (b.sessionIds || [])
        .map((sid) =>
          allSessions.find((s) => String(s._id || s.id) === String(sid)),
        )
        .filter(Boolean)
        .sort((x, y) => new Date(x.date) - new Date(y.date));
      return { ...b, sessions: bSessions };
    })
    .filter(
      (b) =>
        b.sessions.length >= 2 &&
        b.sessions.length === (b.sessionIds || []).length &&
        b.sessions.every(
          (s) => s.status === "scheduled" && sessionNotStarted(s, now),
        ),
    );

  const selectedSession = sessions.find(
    (s) => (s._id || s.id) === selectedSessionId,
  );
  const selectedBundle = bundles.find(
    (b) => (b._id || b.id) === selectedBundleId,
  );
  const selectedChildren = children.filter((c) =>
    selectedChildIds.includes(c._id || c.id),
  );

  // Jaan boojh kar selectedBundleId ke bajaye khud bundle object dekhte hain:
  // ho sakta hai chunne ke baad wo bundle bookable na rahe (koi date guzar
  // gayi, ya instructor ne archive kar diya). Us soorat me use "chuna hua"
  // maanna ghalat hoga, aur price ka hisaab bhi undefined par ja girta.
  const isBundleSelected = !!selectedBundle;
  // Flexible ("delegate") pricing class-level setting hai, is liye ye bundle
  // par bhi lagu hoti hai. Bundle chuna ho to uski combined price sirf
  // "suggested" amount ban jati hai, parent apni marzi ka amount likh sakta
  // hai (backend bhi yehi karta hai, dekho bookingController.js createBooking).
  const isFlexiblePricing = !!a.flexiblePricing?.enabled;
  const flexibleMinAmount = Number(a.flexiblePricing?.minAmount) || 0;
  const suggestedPricePerChild = isBundleSelected
    ? Number(selectedBundle?.price) || 0
    : a.price;
  const effectivePricePerChild = isFlexiblePricing
    ? Number(customAmount) || 0
    : suggestedPricePerChild;

  const pricing = estimatePricing(
    effectivePricePerChild,
    selectedChildIds.length,
    a.siblingDiscount,
  );
  const estimatedSubtotal = pricing.subtotalBeforeDiscount;
  const estimatedDiscount = pricing.discountAmount;
  const estimatedDiscountPercent = pricing.discountPercent;
  const estimatedTotal = pricing.total;
  const hasSiblingDiscount = pricing.hasDiscount;
  const offersSiblingDiscount = !!a.siblingDiscount?.enabled;

  const toggleChild = (cid) =>
    setSelectedChildIds((ids) =>
      ids.includes(cid) ? ids.filter((x) => x !== cid) : [...ids, cid],
    );

  const goNext = () => {
    setStepError("");
    if (step === 1) {
      if (!selectedSession && !isBundleSelected) {
        setStepError(
          packageOnly ? "Please choose a package." : "Please choose a date and time.",
        );
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (selectedChildIds.length === 0) {
        setStepError("Please select at least one child attending.");
        return;
      }
      setStep(3);
    }
  };

  const handleReserve = async () => {
    setStepError("");

    if (isFlexiblePricing) {
      const amt = Number(customAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setStepError("Please enter an amount.");
        return;
      }
      if (amt < flexibleMinAmount) {
        setStepError(`Please enter an amount of at least AED ${flexibleMinAmount} per child.`);
        return;
      }
    }

    setReserving(true);
    try {
      const { data } = await api.post("/bookings", {
        activityId,
        ...(isBundleSelected
          ? { bundleId: selectedBundleId }
          : { sessionId: selectedSessionId }),
        childIds: selectedChildIds,
        ...(isFlexiblePricing ? { customAmount: Number(customAmount) } : {}),
        ...(appliedPromo ? { promoCode: appliedPromo.code } : {}),
      });
      setBooking(data.booking);

      // Free class (AED 0): backend booking seedha confirm kar deta hai,
      // payment ka step hai hi nahi
      if (data.booking?.status === "confirmed") {
        handleConfirmed(data.booking);
        return;
      }

      const pi = await api.post("/payments/create-intent", {
        bookingId: data.booking._id,
      });
      setClientSecret(pi.data.clientSecret);
      setStep(4);

      saveDraft(activityId, {
        booking: data.booking,
        clientSecret: pi.data.clientSecret,
        selectedSessionId,
        selectedBundleId,
        selectedChildIds,
      });
    } catch (err) {
      const msg = err?.response?.data?.message;
      // Code ne kaam nahi kiya (expire / use ho gaya): hata do, parent dobara dekh le
      if (appliedPromo && /\bcode\b/i.test(msg || "")) {
        setAppliedPromo(null);
        setPromoMsg(msg);
      }
      setStepError(msg || "Couldn't reserve your seats. Please try again.");
    } finally {
      setReserving(false);
    }
  };

  const handleApplyPromo = async (codeArg) => {
    const code = String(codeArg ?? promoInput).trim();
    if (!code) return;
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const { data } = await api.post("/promo/check", { code, activityId });
      setAppliedPromo({ code: data.code, percent: data.percent });
      setPromoInput("");
    } catch (e) {
      setAppliedPromo(null);
      setPromoMsg(
        e?.response?.data?.message ||
          "Couldn't check that code. Please try again.",
      );
    } finally {
      setPromoBusy(false);
    }
  };

  const handleConfirmed = (b) => {
    clearDraft(activityId);
    setConfirmedBooking(b);
    setStep(5);
  };

  const steps = [
    packageOnly ? "Package" : "Date & Time",
    "Child",
    "Review",
    "Payment",
  ];

  return (
    <div className="min-h-screen bg-[#F7F5F2] font-sans text-brand-brown">
      <Helmet>
        <title>Book {a.title}, Kidventures</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <Navbar />

      <div className="mx-auto max-w-[640px] px-4 py-6 pb-16 sm:px-5">
        {step < 5 && (
          <Link
            to={`/activity/${activityId}`}
            className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-brown no-underline"
          >
            <IcBack size={17} /> Back to class
          </Link>
        )}

        {restoredNotice && step === 4 && !reservationExpired && (
          <div className="mb-4 rounded-lg bg-brand-cream px-3.5 py-2.5 text-[13px]">
            Picking up where you left off, your seat is still held.
          </div>
        )}

        {/* step indicator */}
        {step < 5 && (
          <div className="mb-6 flex items-center gap-1.5">
            {steps.map((s, i) => {
              const n = i + 1;
              const active = step === n;
              const done = step > n;
              return (
                <div key={s} className="flex-1 text-center">
                  <div
                    className={`mx-auto mb-1.5 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${
                      done
                        ? "bg-green-600"
                        : active
                          ? "bg-brand-orange"
                          : "bg-gray-300"
                    }`}
                  >
                    {done ? <IcCheck size={15} /> : n}
                  </div>
                  <div
                    className={`text-[11px] ${active ? "font-bold" : "font-medium"} ${
                      active || done ? "opacity-100" : "opacity-55"
                    }`}
                  >
                    {s}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* class summary banner */}
        {step < 5 && (
          <div className="mb-5 flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-brand-cream">
              {cover && (
                <img
                  src={cover}
                  alt=""
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{a.title}</div>
              <div className="text-xs opacity-65">
                by {a.instructor?.name || "Instructor"} · Ages {a.ageMin}-
                {a.ageMax}
              </div>
            </div>
            <div className="font-bold text-brand-orange">
              {isFlexiblePricing
                ? "Pay what you like"
                : `AED ${suggestedPricePerChild}`}
            </div>
          </div>
        )}

        {stepError && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
            <IcAlert size={15} /> {stepError}
          </div>
        )}

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          {/* STEP 1, session */}
          {step === 1 && (
            <>
              <h2 className="mb-4 text-base font-bold">
                {packageOnly ? "Choose your package" : "Choose date & time"}
              </h2>
              {packageOnly && (
                <p className="-mt-2.5 mb-4 text-xs opacity-60">
                  This class is booked as a full package. One payment covers
                  every date listed.
                </p>
              )}

              {bundles.length > 0 && (
                <div className="mb-4 flex flex-col gap-2.5">
                  {bundles.map((b) => {
                    const bid = b._id || b.id;
                    const seatsLeft = Math.min(
                      ...b.sessions.map((s) =>
                        s.seatsAvailable ??
                        Math.max((s.capacity || 0) - (s.seatsBooked || 0), 0),
                      ),
                    );
                    const full = seatsLeft <= 0;
                    const chosen = selectedBundleId === bid;
                    return (
                      <button
                        key={bid}
                        type="button"
                        disabled={full}
                        onClick={() => {
                          setSelectedBundleId(bid);
                          setSelectedSessionId("");
                        }}
                        className={`rounded-xl border px-4 py-3 text-left text-sm ${
                          full
                            ? "cursor-not-allowed border-gray-100 bg-gray-50 opacity-50"
                            : chosen
                              ? "border-brand-orange bg-brand-cream"
                              : "border-gray-200 bg-white"
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-bold">
                            <IcTag size={14} />
                            {b.title ||
                              (packageOnly ? "Full package" : "Multi-day bundle")}
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              full
                                ? "text-red-600"
                                : seatsLeft <= 3
                                  ? "text-brand-orange"
                                  : "opacity-60"
                            }`}
                          >
                            {full ? "Full" : `${seatsLeft} seats left`}
                          </span>
                        </div>
                        <div className="mb-1.5 flex flex-col gap-1 text-xs opacity-70">
                          {b.sessions.map((s) => (
                            <span
                              key={s._id || s.id}
                              className="flex items-center gap-1.5"
                            >
                              <IcClock size={13} />
                              {fmtSessionDate(s.date)} · {s.startTime}
                              {s.label ? ` · ${s.label}` : ""}
                            </span>
                          ))}
                        </div>
                        <div className="font-bold text-brand-orange">
                          {isFlexiblePricing ? "Suggested " : ""}AED {b.price}{" "}
                          <span className="font-normal opacity-60">
                            per child, all {b.sessions.length} dates
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {sessions.length === 0 && bundles.length === 0 ? (
                <div className="rounded-lg bg-brand-cream/60 px-4 py-6 text-center text-sm opacity-70">
                  {packageOnly
                    ? "No packages open for booking right now."
                    : "No upcoming sessions scheduled for this class."}
                </div>
              ) : (
                sessions.length > 0 && (
                  <div className="flex flex-col gap-2.5">
                    {bundles.length > 0 && (
                      <div className="mb-0.5 text-xs font-semibold opacity-60">
                        Or book a single day at the normal price
                      </div>
                    )}
                    {sessions.map((s) => {
                      const sid = s._id || s.id;
                      const seatsLeft =
                        s.seatsAvailable ??
                        Math.max((s.capacity || 0) - (s.seatsBooked || 0), 0);
                      const full = seatsLeft <= 0;
                      const chosen = selectedSessionId === sid;
                      return (
                        <button
                          key={sid}
                          type="button"
                          disabled={full}
                          onClick={() => {
                            setSelectedSessionId(sid);
                            setSelectedBundleId("");
                          }}
                          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm ${
                            full
                              ? "cursor-not-allowed border-gray-100 bg-gray-50 opacity-50"
                              : chosen
                                ? "border-brand-orange bg-brand-cream"
                                : "border-gray-200 bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <IcClock size={16} />
                            <span className="font-semibold">
                              {fmtSessionDate(s.date)} · {s.startTime}
                              {s.label ? ` · ${s.label}` : ""}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-bold ${
                              full
                                ? "text-red-600"
                                : seatsLeft <= 3
                                  ? "text-brand-orange"
                                  : "opacity-60"
                            }`}
                          >
                            {full ? "Full" : `${seatsLeft} seats left`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              )}
            </>
          )}

          {/* STEP 2, child */}
          {step === 2 && (
            <>
              <h2 className="mb-1 text-base font-bold">Who is attending?</h2>
              {offersSiblingDiscount && (
                <p className="mb-4 text-xs opacity-60">
                  You can select more than one child, booking 2 or more
                  children gets {a.siblingDiscount.percent}% off the total.
                </p>
              )}
              {loadingChildren ? (
                <div className="py-6 text-center text-sm opacity-60">
                  Loading…
                </div>
              ) : children.length === 0 ? (
                <div className="rounded-lg bg-brand-cream/60 px-4 py-6 text-center text-sm opacity-70">
                  You haven't added any children yet.
                </div>
              ) : (
                <div className="mb-4 flex flex-col gap-2.5">
                  {children.map((c) => {
                    const cid = c._id || c.id;
                    const fits = c.age >= a.ageMin && c.age <= a.ageMax;
                    const chosen = selectedChildIds.includes(cid);
                    return (
                      <button
                        key={cid}
                        type="button"
                        disabled={!fits}
                        onClick={() => fits && toggleChild(cid)}
                        className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left ${
                          !fits
                            ? "cursor-not-allowed border-gray-100 opacity-55"
                            : chosen
                              ? "border-brand-orange bg-brand-cream"
                              : "border-gray-200 bg-white"
                        }`}
                      >
                        <div
                          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border-2 ${
                            chosen
                              ? "border-brand-orange bg-brand-orange"
                              : "border-gray-300 bg-white"
                          }`}
                        >
                          {chosen && (
                            <IcCheck size={14} className="text-white" />
                          )}
                        </div>
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gold">
                          <IcChild size={20} />
                        </div>
                        <div className="flex-1">
                          <div className="text-sm font-bold">{c.name}</div>
                          <div className="text-xs opacity-60">
                            {c.age} years old
                          </div>
                        </div>
                        {!fits && (
                          <span className="text-[11px] font-semibold text-red-600">
                            Not in range ({a.ageMin}-{a.ageMax})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedChildIds.length > 1 && hasSiblingDiscount && (
                <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-brand-cream px-3 py-2 text-xs">
                  <IcTag size={14} />
                  {selectedChildIds.length} children selected, sibling discount
                  applied, total AED {estimatedTotal}
                </div>
              )}
              <Link
                to="/parent/dashboard"
                className="text-xs font-semibold text-brand-orange no-underline"
              >
                + Add a new child in your dashboard
              </Link>
            </>
          )}

          {/* STEP 3, review */}
          {step === 3 && (selectedSession || selectedBundle) && (
            <>
              <h2 className="mb-4 text-base font-bold">Review</h2>
              <div className="mb-5 flex flex-col gap-2.5">
                <Row label="Class" value={a.title} />
                <Row label="Instructor" value={a.instructor?.name} />
                {selectedBundle ? (
                  <>
                    <Row
                      label={packageOnly ? "Package" : "Bundle"}
                      value={
                        selectedBundle.title ||
                        (packageOnly ? "Full package" : "Multi-day bundle")
                      }
                    />
                    {selectedBundle.sessions.map((s, i) => (
                      <Row
                        key={s._id || s.id}
                        label={`Date ${i + 1}`}
                        value={`${fmtSessionDate(s.date)} · ${s.startTime}${
                          s.label ? ` · ${s.label}` : ""
                        }`}
                      />
                    ))}
                  </>
                ) : (
                  <>
                    <Row
                      label="Date"
                      value={`${fmtSessionDate(selectedSession.date)}${
                        selectedSession.label
                          ? ` · ${selectedSession.label}`
                          : ""
                      }`}
                    />
                    <Row label="Time" value={selectedSession.startTime} />
                  </>
                )}
                <Row
                  label={selectedChildren.length > 1 ? "Children" : "Child"}
                  value={selectedChildren
                    .map((c) => `${c.name} (${c.age} yrs)`)
                    .join(", ")}
                />
              </div>

              {isFlexiblePricing && (
                <div className="mb-4 rounded-xl border border-gray-100 bg-brand-cream/50 p-4">
                  <label className="mb-1.5 block text-[13px] font-semibold">
                    {selectedBundle
                      ? `Choose your amount per child (AED), for all ${selectedBundle.sessions.length} dates`
                      : "Choose your amount per child (AED)"}
                  </label>
                  <input
                    type="number"
                    min={flexibleMinAmount || 0}
                    className="w-full rounded-lg border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-brand-orange"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    placeholder={
                      suggestedPricePerChild
                        ? String(suggestedPricePerChild)
                        : "0"
                    }
                  />
                  <p className="mt-1.5 text-[11px] opacity-60">
                    {flexibleMinAmount > 0
                      ? `Minimum AED ${flexibleMinAmount} per child. `
                      : ""}
                    {suggestedPricePerChild
                      ? `Suggested amount: AED ${suggestedPricePerChild}${
                          selectedBundle
                            ? packageOnly
                              ? " for the whole package"
                              : " for the whole bundle"
                            : ""
                        }.`
                      : "No suggested amount, it's entirely your choice."}
                  </p>
                </div>
              )}

              {selectedChildren.length > 1 && (
                <div className="mb-1.5 flex justify-between text-xs opacity-70">
                  <span>
                    AED {effectivePricePerChild} × {selectedChildren.length} children
                  </span>
                  <span>AED {estimatedSubtotal}</span>
                </div>
              )}
              {hasSiblingDiscount && (
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-green-700">
                  <span className="flex items-center gap-1">
                    <IcTag size={13} /> Sibling discount (
                    {estimatedDiscountPercent}% off total)
                  </span>
                  <span>-AED {estimatedDiscount}</span>
                </div>
              )}
              {(isFlexiblePricing || Number(estimatedTotal) > 0) && (
                <div className="mb-3 rounded-lg bg-brand-cream/60 p-3">
                  {appliedPromo ? (
                    <div className="flex items-center justify-between text-xs font-semibold text-green-700">
                      <span className="flex items-center gap-1">
                        <IcTag size={13} /> Promo {appliedPromo.code} (
                        {appliedPromo.percent}% off)
                      </span>
                      <span className="flex items-center gap-2">
                        -AED {promoTotals(estimatedTotal, appliedPromo.percent).discount}
                        <button
                          type="button"
                          onClick={() => setAppliedPromo(null)}
                          className="font-bold underline"
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ) : (
                    <>
                      <label className="mb-1.5 block text-xs font-bold">
                        Have a promo code?
                      </label>
                      <div className="flex gap-2">
                        <input
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          placeholder="TRIAL"
                          autoCapitalize="characters"
                          className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => handleApplyPromo()}
                          disabled={promoBusy || !promoInput.trim()}
                          className="rounded-lg bg-brand-orange px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                        >
                          {promoBusy ? "Checking…" : "Apply"}
                        </button>
                      </div>
                      {suggestedPromo && (
                        <button
                          type="button"
                          onClick={() => handleApplyPromo(suggestedPromo.code)}
                          className="mt-2 text-xs font-semibold text-brand-orange underline"
                        >
                          You have a code: use {suggestedPromo.code} (
                          {suggestedPromo.percent}% off)
                        </button>
                      )}
                      {promoMsg && (
                        <p className="mt-2 text-xs font-semibold text-red-600">
                          {promoMsg}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
              <div className="mb-5 flex items-center justify-between border-t border-gray-100 pt-3.5">
                <span className="font-bold">Total</span>
                <span className="text-xl font-bold text-brand-orange">
                  AED{" "}
                  {appliedPromo
                    ? promoTotals(estimatedTotal, appliedPromo.percent).total
                    : estimatedTotal}
                </span>
              </div>
              <button
                onClick={handleReserve}
                disabled={reserving}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-orange py-3.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {reserving
                  ? "Reserving your seat…"
                  : !isFlexiblePricing && Number(estimatedTotal) === 0
                    ? "Confirm free booking"
                    : "Continue to payment"}
              </button>
              <p className="mt-2.5 text-center text-[11px] opacity-55">
                Your seat is held for 15 minutes once you continue.
              </p>
            </>
          )}

          {/* STEP 4, payment */}
          {step === 4 && booking && clientSecret && (
            <>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold">Payment</h2>
                {!reservationExpired && (
                  <span className="rounded-full bg-brand-cream px-3 py-1 text-xs font-bold text-brand-orange">
                    Seat held: {fmtCountdown(reservationMs)}
                  </span>
                )}
              </div>
              {reservationExpired ? (
                <div className="rounded-lg bg-red-50 px-4 py-4 text-center text-sm text-red-700">
                  Your seat reservation expired. Please go back and book again.
                  <div className="mt-3">
                    <Link
                      to={`/activity/${activityId}`}
                      className="font-bold text-brand-orange no-underline"
                    >
                      Back to class
                    </Link>
                  </div>
                </div>
              ) : (
                <Elements
                  stripe={stripePromise}
                  options={{ clientSecret, appearance: { theme: "stripe" } }}
                >
                  <PaymentForm
                    booking={booking}
                    onConfirmed={handleConfirmed}
                  />
                </Elements>
              )}
            </>
          )}

          {/* STEP 5, confirmation */}
          {step === 5 && (
            <div className="py-5 text-center">
              <div className="mx-auto mb-4 flex h-[70px] w-[70px] items-center justify-center rounded-full bg-green-100">
                <IcCheck size={36} className="text-green-600" />
              </div>
              <h2 className="mb-2 text-xl font-bold">Booking confirmed!</h2>
              <p className="mb-2 text-[13px] leading-relaxed opacity-70">
                {selectedChildren.map((c) => c.name).join(" & ")}{" "}
                {selectedChildren.length > 1 ? "are" : "is"} booked for{" "}
                <b>{a.title}</b>
                {selectedBundle ? (
                  <>
                    {" "}
                    (
                    {selectedBundle.sessions
                      .map((s) => `${fmtSessionDate(s.date)} at ${s.startTime}`)
                      .join(", ")}
                    )
                  </>
                ) : (
                  selectedSession && (
                    <>
                      {" "}
                      on {fmtSessionDate(selectedSession.date)} at{" "}
                      {selectedSession.startTime}
                    </>
                  )
                )}
                .
              </p>
              <p className="mb-6 text-xs opacity-60">
                Booking reference: <b>{confirmedBooking?.bookingNumber}</b>. A
                confirmation email is on its way.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <Link
                  to="/parent/dashboard"
                  className="rounded-lg bg-brand-orange px-5 py-3 text-[13px] font-bold text-white no-underline"
                >
                  View my bookings
                </Link>
                <Link
                  to="/activities"
                  className="rounded-lg border border-gray-200 bg-white px-5 py-3 text-[13px] font-bold no-underline"
                >
                  Browse more classes
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* nav buttons */}
        {step < 3 && (
          <div className="mt-4 flex gap-2.5">
            {step > 1 && (
              <button
                onClick={() => {
                  setStep(step - 1);
                  setStepError("");
                }}
                className="rounded-lg border border-gray-200 bg-white px-5 py-3 text-sm font-bold"
              >
                Back
              </button>
            )}
            <button
              onClick={goNext}
              className="flex-1 rounded-lg bg-brand-orange py-3.5 text-sm font-bold text-white"
            >
              Continue
            </button>
          </div>
        )}
        {step === 3 && (
          <div className="mt-4">
            <button
              onClick={() => {
                setStep(2);
                setStepError("");
              }}
              className="rounded-lg border border-gray-200 bg-white px-5 py-3 text-sm font-bold"
            >
              Back
            </button>
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}
