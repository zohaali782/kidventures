import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import "../datepicker-theme.css";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Stars from "../components/Stars";
import api from "../api/axios";
import { addRecentlyViewed } from "../api/favorites";
import { getStoredUser } from "../api/auth";
import FavoriteButton from "../components/FavoriteButton";
import { cldOptimize } from "../utils/img";
import {
  toList,
  normActivity,
  asText,
  pickImg,
  pickLocation,
  asNum,
  fmtDate,
} from "../api/normalize";
import { sessionNotStarted } from "../utils/sessionTime";

/**
 * Activity ki video (videoUrl). Cloudinary ki video website par muted loop
 * mein chalti hai aur tap par bari hoke sound ke saath khulti hai. Poster
 * (thumbnail) Cloudinary khud video ke 2rey second se bana deta hai.
 * YouTube/Vimeo ka link ho to "Watch video" link banta hai.
 */
const isCldVideo = (u) =>
  typeof u === "string" && /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(u);
const cldVideoSrc = (u) =>
  u.replace("/video/upload/", "/video/upload/q_auto,vc_h264/").replace(/\.[a-z0-9]+(\?.*)?$/i, ".mp4");
const cldVideoPoster = (u) =>
  u
    .replace("/video/upload/", "/video/upload/so_2,w_400,q_auto/")
    .replace(/\.[a-z0-9]+(\?.*)?$/i, ".jpg");

const markerIcon = new L.Icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

/**
 * wa.me ko number hamesha international format me chahiye. Admin fundraiser
 * ka number local UAE format me daal sakta hai (jaise 0566820005), aur aise
 * number par WhatsApp "invalid number" keh deta hai.
 *
 * Is liye sirf us soorat me +971 lagate hain jab number bilkul UAE mobile
 * jaisa ho: 10 digits aur shuru "05" se. Baqi har format (doosray mulk ke
 * numbers bhi) jaisa hai waisa hi rehta hai, warna message kisi aur ke paas
 * chala jata.
 */
const waNumber = (phone) => {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.length === 10 && digits.startsWith("05")) {
    digits = "971" + digits.slice(1);
  }
  return digits;
};

const getCoords = (loc) => {
  if (!loc || typeof loc !== "object") return null;
  if (typeof loc.lat === "number" && typeof loc.lng === "number")
    return { lat: loc.lat, lng: loc.lng };
  const c = loc.coordinates || loc.geo?.coordinates;
  if (Array.isArray(c) && c.length === 2) {
    // GeoJSON = [lng, lat]
    return { lat: Number(c[1]), lng: Number(c[0]) };
  }
  if (loc.coordinates && typeof loc.coordinates === "object") {
    const { lat, lng } = loc.coordinates;
    if (lat != null && lng != null)
      return { lat: Number(lat), lng: Number(lng) };
  }
  return null;
};

const AREA_COORDS = {
  jumeirah: { lat: 25.2088, lng: 55.2568 },
  mirdif: { lat: 25.2178, lng: 55.4183 },
  "al barsha": { lat: 25.1131, lng: 55.1969 },
  "motor city": { lat: 25.043, lng: 55.241 },
  "al quoz": { lat: 25.136, lng: 55.233 },
  "dubai silicon oasis": { lat: 25.121, lng: 55.3773 },
  "arabian ranches": { lat: 25.053, lng: 55.267 },
};
const DUBAI_CENTER = { lat: 25.2048, lng: 55.2708 };
const areaCoords = (area) => {
  if (!area) return null;
  return AREA_COORDS[String(area).trim().toLowerCase()] || DUBAI_CENTER;
};
const sameDay = (a, b) =>
  a &&
  b &&
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const Check = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#F5941F"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const Dot = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#3D2B1F"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="opacity-55"
  >
    <circle cx="12" cy="12" r="9" />
  </svg>
);
const ip = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};
const UserIcon = () => (
  <svg {...ip} stroke="#F5941F">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);
const ClockIcon = () => (
  <svg {...ip} stroke="#3FA9E0">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const PinIcon = () => (
  <svg {...ip} stroke="#F5941F">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);
const GlobeIcon = () => (
  <svg {...ip} stroke="#3FA9E0">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
  </svg>
);
const LockIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
const WhatsappIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20.5 11.5a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.4-4.6A8.5 8.5 0 1 1 20.5 11.5Z" />
    <path d="M8.5 10c.3 1.8 2.2 3.7 4 4 .6.1 1 0 1.3-.4l.5-.7c.2-.3.2-.7 0-1L13 10.6" />
  </svg>
);
const ShareIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 13.5 6.8 4M15.4 6.5 8.6 10.5" />
  </svg>
);
const DirectionsArrowIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);
const VerifiedBadge = () => (
  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F9E44]">
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="#2F9E44"
      stroke="none"
    >
      <path d="M12 2l2.4 2.4 3.4-.5.5 3.4L20.6 12l-2.3 2.3.5 3.4-3.4.5L12 20.6l-2.3-2.4-3.4.5-.5-3.4L2.4 12l2.4-2.3-.5-3.4 3.4-.5L12 2z" />
      <path
        d="M9 12l2 2 4-4"
        stroke="#fff"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
    Verified Instructor
  </span>
);

function DetailRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4 border-b border-gray-100 py-2.5 text-[13px]">
      <span className="text-brand-brown/70">{label}</span>
      <span className="max-w-[60%] text-right font-semibold text-brand-brown">
        {value}
      </span>
    </div>
  );
}

function ActivityDetailPage() {
  const { id } = useParams();

  const [activity, setActivity] = useState(null);

  // "Booked a free trial? Use code TRIAL" wali line: server batata hai ke is
  // class par code chal sakta hai ya nahi (hook hai, early returns se pehle).
  const [trialPromo, setTrialPromo] = useState(null);
  const [trialCopied, setTrialCopied] = useState(false);

  // Code ek tap me copy (clipboard na chale to purana tareeqa)
  const copyTrialCode = async () => {
    if (!trialPromo?.code) return;
    try {
      await navigator.clipboard.writeText(trialPromo.code);
    } catch {
      try {
        const t = document.createElement("textarea");
        t.value = trialPromo.code;
        document.body.appendChild(t);
        t.select();
        document.execCommand("copy");
        document.body.removeChild(t);
      } catch {
        return;
      }
    }
    setTrialCopied(true);
    setTimeout(() => setTrialCopied(false), 2000);
  };
  const trialPromoActivityId = activity?._id || activity?.id;
  useEffect(() => {
    if (!trialPromoActivityId) return undefined;
    let alive = true;
    api
      .get("/promo/info", { params: { activityId: trialPromoActivityId } })
      .then(({ data }) => {
        if (alive) {
          setTrialPromo(
            data?.available
              ? { code: data.code, percent: data.percent }
              : null,
          );
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [trialPromoActivityId]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [related, setRelated] = useState([]);
  const [insProfile, setInsProfile] = useState(null);

  const [tab, setTab] = useState("details");
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedTime, setSelectedTime] = useState("");
  const [count, setCount] = useState(1);
  /**
   * Charity fundraiser class par parent ek se zyada dates chun sakta hai
   * (jaise 2-day workshop). Normal class par ye istemal nahi hota, wahan
   * upar wali single date/time hi chalti hai, kyunke wahan booking flow
   * ek session par chalta hai.
   */
  const [pickedSessionIds, setPickedSessionIds] = useState([]);
  // Package-only class (monthly course / multi-day camp): parent ek poora
  // package chunta hai, single date nahi
  const [pickedPackageId, setPickedPackageId] = useState("");

  /* ---- fundraiser: parent apni seat khud rok leta hai ----
   *
   * Payment charity ki apni site par hoti hai aur woh humein kuch wapas
   * nahi bhejti, is liye parent pehle yahan apni tafseel bhar kar seat
   * rok leta hai. Booking usi waqt ban jati hai, "pending" halat me, aur
   * instructor WhatsApp par screenshot dekh kar usay confirm karta hai.
   */
  const [fbName, setFbName] = useState("");
  const [fbPhone, setFbPhone] = useState("");
  const [fbEmail, setFbEmail] = useState("");
  const [fbSaving, setFbSaving] = useState(false);
  const [fbError, setFbError] = useState("");
  const [fbBookingNumber, setFbBookingNumber] = useState("");
  /**
   * Seat rukne ke waqt ki dates alag se mehfooz kar lete hain. Warna parent
   * baad me checkbox badal de to WhatsApp message me ghalat dates chali
   * jatin, jabke booking me purani hi hoti hain.
   */
  const [fbHeldWhen, setFbHeldWhen] = useState("");
  const [copied, setCopied] = useState(false);
  // Gallery lightbox - kaunsi image (images array ka index) bari dikha rahe
  // hain. null matlab lightbox band hai.
  const [lightboxIndex, setLightboxIndex] = useState(null);
  // Activity ki video bari hoke sound ke saath dekhne ke liye
  const [videoOpen, setVideoOpen] = useState(false);
  const [activeVideo, setActiveVideo] = useState(0);
  const [reviewList, setReviewList] = useState([]);
  const [myRating, setMyRating] = useState(0);
  const [myComment, setMyComment] = useState("");
  const [myName, setMyName] = useState("");
  const [revError, setRevError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = async () => {
    try {
      const r = await api.get("/reviews", {
        params: { activity: id, limit: 20 },
      });
      setReviewList(r.data?.reviews || []);
    } catch {
      /* ignore */
    }
  };
  const submitReview = async () => {
    setRevError("");
    if (!myRating) {
      setRevError("Please select a star rating");
      return;
    }
    // Login na ho to naam lazmi hai, warna review list bay-naam ho jati hai
    if (!isLoggedIn && !myName.trim()) {
      setRevError("Please enter your name");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/reviews", {
        activity: id,
        rating: myRating,
        comment: myComment.trim(),
        ...(isLoggedIn ? {} : { guestName: myName.trim() }),
      });
      setMyRating(0);
      setMyComment("");
      setMyName("");
      await loadReviews();
      try {
        const r = await api.get(`/activities/${id}`);
        setActivity(r.data?.activity || r.data);
      } catch {
        /* ignore */
      }
    } catch (err) {
      setRevError(
        err?.response?.data?.message || "Could not submit your review.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, [id]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const res = await api.get(`/activities/${id}`);
        if (!active) return;
        const a = res.data?.activity || res.data;
        if (!a || !(a._id || a.id)) {
          setNotFound(true);
          return;
        }
        setActivity(a);

        // sessions se pehli future date default
        const dates = futureSessionDates(a);
        if (dates.length) {
          setSelectedDate(dates[0]);
          const t = timesForDate(a, dates[0]);
          setSelectedTime(t[0] || "");
        }

        // related (same category)
        const slug = a.category?.slug;
        api
          .get("/activities", {
            params: slug ? { category: slug, limit: 5 } : { limit: 5 },
          })
          .then((r) => {
            if (!active) return;
            setRelated(
              toList(r.data)
                .map(normActivity)
                .filter((x) => x.id !== (a._id || a.id))
                .slice(0, 4),
            );
          })
          .catch(() => {});

        // instructor profile (best-effort, bio/experience ke liye)
        const insId = a.instructor?._id || a.instructor?.id;
        if (insId) {
          api
            .get(`/instructors/${insId}`)
            .then((r) => active && setInsProfile(r.data?.instructor || null))
            .catch(() => {});
        }
      } catch (err) {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [id]);

  // recently viewed (localStorage)
  useEffect(() => {
    if (!activity) return;
    const a = activity;
    addRecentlyViewed({
      id: a._id || a.id,
      title: a.title,
      image: pickImg(a.images?.[0], a.coverImage),
      price: a.price ?? "",
      ageGroup:
        a.ageMin != null && a.ageMax != null ? `${a.ageMin}-${a.ageMax}` : "",
      rating: asNum(a.rating?.average ?? a.rating),
      reviews: asNum(a.rating?.count ?? a.reviews),
      format: a.format || (a.isOnline ? "online" : ""),
    });
  }, [activity]);

  /* ---- helpers on raw activity ---- */

  /**
   * Jis session ki saari seats bhar chuki hain woh calendar me bilkul
   * nahi aani chahiye. Pehle full date bhi click ho jati thi, parent
   * poora form bhar leta tha aur usay lagta tha booking ho gayi, jabke
   * seat na hone ki wajah se booking banti hi nahi thi.
   */
  function sessionHasSeats(s) {
    if (!s || s.capacity == null) return true; // capacity set hi nahi
    return s.capacity - (s.seatsBooked || 0) > 0;
  }
  function isBookableSession(s, now) {
    return (
      s?.date &&
      sessionNotStarted(s) &&
      s.status !== "cancelled" &&
      sessionHasSeats(s)
    );
  }
  function futureSessionDates(a) {
    if (!Array.isArray(a?.sessions)) return [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const uniq = new Map();
    a.sessions
      .filter((s) => isBookableSession(s, now))
      .forEach((s) => {
        const d = new Date(s.date);
        d.setHours(0, 0, 0, 0);
        uniq.set(d.getTime(), d);
      });
    return [...uniq.values()].sort((x, y) => x - y);
  }
  /** Woh future sessions jo cancel nahi huin, full chahe ho gayi hon. */
  function futureSessionsAny(a) {
    if (!Array.isArray(a?.sessions)) return [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return a.sessions.filter(
      (s) => s?.date && sessionNotStarted(s) && s.status !== "cancelled",
    );
  }
  /**
   * Woh tareekhen jin ka har session bhar chuka hai. Calendar me inhen
   * laal aur kata hua dikhate hain, chhupate nahi: parent ko dikhna
   * chahiye ke class us din hai magar jagah nahi bachi.
   */
  function fullSessionDateKeys(a) {
    const byDay = new Map();
    futureSessionsAny(a).forEach((s) => {
      const d = new Date(s.date);
      d.setHours(0, 0, 0, 0);
      const key = d.getTime();
      byDay.set(key, (byDay.get(key) || false) || sessionHasSeats(s));
    });
    return new Set(
      [...byDay.entries()].filter(([, hasSeats]) => !hasSeats).map(([k]) => k),
    );
  }
  function timesForDate(a, date) {
    if (!Array.isArray(a?.sessions) || !date) return [];
    return a.sessions
      .filter(
        (s) =>
          s?.date &&
          sameDay(new Date(s.date), date) &&
          s.status !== "cancelled" &&
          sessionNotStarted(s) &&
          sessionHasSeats(s),
      )
      .map((s) => s.startTime || s.time)
      .filter(Boolean);
  }

  /* ---------------- loading / not found ---------------- */
  if (loading) {
    return (
      <div className="min-h-screen bg-white font-sans text-brand-brown [color-scheme:light]">
        <Navbar />
        <div className="px-4 py-20 text-center text-brand-brown/60 sm:px-10">
          Loading…
        </div>
        <Footer />
      </div>
    );
  }

  if (notFound || !activity) {
    return (
      <div className="min-h-screen bg-white font-sans text-brand-brown [color-scheme:light]">
        <Helmet>
          <title>Activity not found, Kidventures</title>
        </Helmet>
        <Navbar />
        <div className="px-4 py-20 text-center sm:px-10">
          <h2 className="mb-2 text-xl font-bold text-brand-brown">
            Activity not found
          </h2>
          <p className="mb-4 text-brand-brown/70">
            This link may be incorrect or the activity was removed.
          </p>
          <Link
            to="/activities"
            className="font-bold text-brand-orange no-underline"
          >
            Back to all activities
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  /* ---------------- derived display values ---------------- */
  const a = activity;
  const images = (Array.isArray(a.images) ? a.images : [])
    .map((im) => pickImg(im))
    .filter(Boolean);
  const cover = images[0] || null;
  // Activity ki videos: pehle videoUrls (kai), warna purani ek videoUrl
  const videos = (
    Array.isArray(a.videoUrls) && a.videoUrls.length > 0
      ? a.videoUrls
      : [a.videoUrl]
  ).filter((u) => isCldVideo(u));
  const hasVideo = videos.length > 0;
  const curVideo = videos[Math.min(activeVideo, videos.length - 1)] || null;
  const isOnline = a.format === "online" || a.isOnline;
  const insName = asText(a.instructor?.name) || "Instructor";
  const insId = a.instructor?._id || a.instructor?.id;
  const insAvatar = pickImg(a.instructor?.avatar);
  const categoryName = asText(a.category?.name) || asText(a.category);
  const rating = asNum(a.rating?.average ?? a.rating);
  const reviews = asNum(a.rating?.count ?? a.reviews);
  const ageGroup =
    a.ageMin != null && a.ageMax != null
      ? `${a.ageMin}-${a.ageMax}`
      : a.ageGroup || "";
  const duration = a.durationMinutes
    ? `${a.durationMinutes} min`
    : a.duration || "";
  const locationText = isOnline ? "Online" : pickLocation(a.location) || "";
  const language =
    Array.isArray(a.languages) && a.languages.length
      ? a.languages.join(", ")
      : "English";
  // Parent bilkul yehi deta hai, commission instructor se katta hai
  const price = a.price ?? "";
  const siblingDiscountPercent =
    a.siblingDiscount?.enabled && Number(a.siblingDiscount.percent) > 0
      ? Number(a.siblingDiscount.percent)
      : null;
  const exactCoords = isOnline ? null : getCoords(a.location);
  const coords =
    exactCoords || (isOnline ? null : areaCoords(pickLocation(a.location)));
  const approxLocation = !!coords && !exactCoords;
  const learn = Array.isArray(a.whatChildrenLearn) ? a.whatChildrenLearn : [];
  const faqs = Array.isArray(a.faqs) ? a.faqs : [];
  /**
   * Review ab sab ke liye khuli hai, login ho ya na ho. Client ka faisla
   * tha, taake wo log bhi likh saken jinhon ne instructor ki onsite class
   * attend ki thi magar is site par account nahi banaya.
   *
   * Sirf ek rok bachi hai: instructor apni hi class par review na likhe.
   */
  const storedUser = getStoredUser();
  const isLoggedIn = !!storedUser;
  const storedUserId = storedUser?._id || storedUser?.id;
  const classInstructorId =
    a.instructor?._id || a.instructor?.id || a.instructor;
  const ownClass =
    !!storedUserId && String(classInstructorId || "") === String(storedUserId);

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const favItem = {
    id: a._id || a.id,
    title: a.title,
    image: cover,
    price,
    ageGroup,
    rating,
    reviews,
    format: a.format || (isOnline ? "online" : ""),
    category: categoryName,
  };
  const handleShare = async () => {
    const data = {
      title: a.title,
      text: `Check out "${a.title}" on Kidventures`,
      url: shareUrl,
    };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch {
        /* user cancelled */
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const dates = futureSessionDates(a);
  const times = timesForDate(a, selectedDate);

  /* ---- fundraiser class: multi-date selection ---- */
  const isFundraiser = !!a.fundraiser?.enabled;
  const now = new Date();
  const upcomingSessions = (a.sessions || [])
    .filter(
      (s) => s?.date && sessionNotStarted(s, now) && s.status !== "cancelled",
    )
    .sort((x, y) => new Date(x.date) - new Date(y.date));

  const pickedSessions = upcomingSessions.filter((s) =>
    pickedSessionIds.includes(String(s._id || s.id)),
  );

  const toggleSession = (sid) =>
    setPickedSessionIds((ids) =>
      ids.includes(sid) ? ids.filter((x) => x !== sid) : [...ids, sid],
    );

  const holdFundraiserSpot = async () => {
    setFbError("");

    if (pickedSessionIds.length === 0) {
      setFbError("Please pick at least one date");
      return;
    }
    if (!fbName.trim()) {
      setFbError("Please enter your name");
      return;
    }
    if (!fbPhone.trim()) {
      setFbError("Please enter your WhatsApp number");
      return;
    }

    setFbSaving(true);
    try {
      const { data } = await api.post("/bookings/fundraiser", {
        activityId: a._id || a.id,
        sessionIds: pickedSessionIds,
        parentName: fbName.trim(),
        parentPhone: fbPhone.trim(),
        parentEmail: fbEmail.trim(),
        numberOfChildren: count,
      });
      setFbBookingNumber(data.bookingNumber || "");
      setFbHeldWhen(whenText);
    } catch (err) {
      // Agar is number se pehle hi seat ruki hui hai to server wahi booking
      // number wapas bhejta hai, usay dikha dena behtar hai bajaye error ke
      const existing = err?.response?.data?.bookingNumber;
      if (existing) {
        setFbBookingNumber(existing);
        setFbSaving(false);
        return;
      }

      /**
       * Sirf wo paighaam dikhao jo hum ne khud likha ho (4xx). Server ke
       * andar ka koi masla (5xx) ho to us ka asli text parent ko nahi
       * dikhana chahiye, warna us ke samne database ki error aa jati hai
       * jaisi "Path `parent` is required", jis ka us ke liye koi matlab
       * nahi aur jo humari andarooni tafseel bhi zahir kar deti hai.
       */
      const status = err?.response?.status;
      const serverMessage = err?.response?.data?.message;

      setFbError(
        status >= 400 && status < 500 && serverMessage
          ? serverMessage
          : "Something went wrong at our end. Please try again, or message the instructor on WhatsApp.",
      );
    } finally {
      setFbSaving(false);
    }
  };

  // WhatsApp message me dates ki line: fundraiser par jitni dates chuni
  // hain sab, warna purani single date/time wali soorat.
  const whenText = isFundraiser
    ? pickedSessions
        .map(
          (s) =>
            `${fmtDate(s.date)}${s.startTime ? ` at ${s.startTime}` : ""}${
              s.label ? ` (${s.label})` : ""
            }`,
        )
        .join(" and ")
    : `${selectedDate ? fmtDate(selectedDate) : ""}${
        selectedTime ? ` at ${selectedTime}` : ""
      }`.trim();
  const selectedSession = (a.sessions || []).find(
    (s) =>
      s?.date &&
      sameDay(new Date(s.date), selectedDate) &&
      (s.startTime || s.time) === selectedTime,
  );
  const sessionSeatsLeft =
    selectedSession && selectedSession.capacity != null
      ? Math.max(
          0,
          selectedSession.capacity - (selectedSession.seatsBooked || 0),
        )
      : null;

  /* ---- package-only class: sirf poore packages bookable hain ----
   * Wohi packages dikhate hain jin ki SAARI dates abhi aane wali hain
   * (BookingPage bhi yehi rule lagata hai), warna parent aadha package
   * khareedta. */
  const isPackageOnly = a.bookingMode === "package" && !isFundraiser;
  const packages = isPackageOnly
    ? (a.bundles || [])
        .filter((b) => b.status === "active")
        .map((b) => {
          const pSessions = (b.sessionIds || [])
            .map((sid) =>
              (a.sessions || []).find(
                (s) => String(s._id || s.id) === String(sid),
              ),
            )
            .filter(Boolean)
            .sort((x, y) => new Date(x.date) - new Date(y.date));
          const left = pSessions.length
            ? Math.min(
                ...pSessions.map((s) =>
                  Math.max((s.capacity || 0) - (s.seatsBooked || 0), 0),
                ),
              )
            : 0;
          return { ...b, sessions: pSessions, seatsLeft: left };
        })
        .filter(
          (b) =>
            b.sessions.length >= 2 &&
            b.sessions.length === (b.sessionIds || []).length &&
            b.sessions.every(
              (s) => s.status === "scheduled" && sessionNotStarted(s, now),
            ),
        )
        .sort(
          (x, y) => new Date(x.sessions[0].date) - new Date(y.sessions[0].date),
        )
    : [];
  const chosenPackage =
    packages.find((p) => String(p._id || p.id) === pickedPackageId) ||
    packages.find((p) => p.seatsLeft > 0) ||
    packages[0] ||
    null;
  const chosenPackageId = chosenPackage
    ? String(chosenPackage._id || chosenPackage.id)
    : "";
  const nothingToBook = isPackageOnly
    ? packages.length === 0
    : dates.length === 0;
  /* Dates to hain, magar sab bhar chuki hain. Parent ko "koi class hi
     nahi" kehna galat hoga, is liye alag paighaam. */
  const allDatesFull =
    !isPackageOnly && dates.length === 0 && futureSessionsAny(a).length > 0;
  const fullDateKeys = fullSessionDateKeys(a);
  const seatsLeft = isPackageOnly
    ? chosenPackage
      ? chosenPackage.seatsLeft
      : null
    : sessionSeatsLeft;

  return (
    <div className="min-h-screen bg-white font-sans text-brand-brown [color-scheme:light]">
      <Helmet>
        <title>{a.title}, Kidventures</title>
        <meta
          name="description"
          content={String(a.description || "").slice(0, 155)}
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={`${a.title}, Kidventures`} />
        <meta
          property="og:description"
          content={String(a.description || "").slice(0, 155)}
        />
        {cover && <meta property="og:image" content={cover} />}
        <meta property="og:url" content={shareUrl} />
        <meta name="twitter:card" content="summary_large_image" />
        {/* SEO: Google ko batata hai ke yeh ek kids' class hai, kis ne
            sikhayi, kitne ki hai — search me behtar dikhti hai */}
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Course",
                name: String(a.title || ""),
                description: String(a.description || "").slice(0, 500),
                ...(cover ? { image: cover } : {}),
                provider: {
                  "@type": "Organization",
                  name: "Kidventures",
                  url: "https://kidventures.ae/",
                },
                ...(insName ? { instructor: { "@type": "Person", name: insName } } : {}),
                ...(price !== "" && price != null
                  ? {
                      offers: {
                        "@type": "Offer",
                        price: String(price),
                        priceCurrency: "AED",
                        category: "Paid",
                      },
                    }
                  : {}),
                hasCourseInstance: {
                  "@type": "CourseInstance",
                  courseMode: isOnline ? "Online" : "Onsite",
                  ...(locationText && !isOnline ? { location: locationText } : {}),
                },
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "Home", item: "https://kidventures.ae/" },
                  { "@type": "ListItem", position: 2, name: "Activities", item: "https://kidventures.ae/activities" },
                  { "@type": "ListItem", position: 3, name: String(a.title || "") },
                ],
              },
            ],
          })}
        </script>
      </Helmet>

      <Navbar />

      {/* Breadcrumb */}
      <div className="px-4 py-4 text-xs text-brand-brown/70 sm:px-10">
        <Link to="/" className="text-brand-brown no-underline">
          Home
        </Link>{" "}
        ›{" "}
        <Link to="/activities" className="text-brand-brown no-underline">
          Activities
        </Link>{" "}
        › {categoryName && <>{categoryName} › </>}
        <span className="text-brand-orange">{a.title}</span>
      </div>

      <section className="flex flex-col gap-8 px-4 pb-12 sm:px-6 md:px-10 lg:flex-row lg:items-start">
        {/* LEFT */}
        <div className="min-w-0 flex-[2]">
          {/* Gallery */}
          <div className="mb-6 flex gap-3">
            {hasVideo && (
              <div className="relative h-[360px] flex-[2] overflow-hidden rounded-2xl bg-brand-brown sm:h-[460px]">
                {/* Vertical video ke dono taraf saaf brand background:
                    halki roshni aur chhote dots, blur photo ki jagah */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(ellipse at 50% 40%, rgba(245,148,31,0.28), transparent 60%), radial-gradient(rgba(251,237,222,0.10) 1.2px, transparent 1.4px) 0 0 / 22px 22px, #3d2b1f",
                  }}
                />
                <video
                  key={curVideo}
                  src={cldVideoSrc(curVideo)}
                  poster={cldVideoPoster(curVideo)}
                  muted
                  loop
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="relative mx-auto h-full w-auto max-w-full object-contain shadow-[0_10px_40px_rgba(0,0,0,0.45)]"
                />
                <button
                  type="button"
                  onClick={() => setVideoOpen(true)}
                  aria-label="Play class video with sound"
                  className="absolute inset-0"
                />
                <span
                  className={`pointer-events-none absolute left-3.5 top-3.5 rounded-full px-3 py-1 text-[11px] font-bold text-white ${
                    isOnline ? "bg-brand-sky" : "bg-brand-orange"
                  }`}
                >
                  {isOnline ? "Online" : "In-person"}
                </span>
                <span className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[12px] font-bold text-white">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="#fff">
                    <path d="M6 4l14 8-14 8z" />
                  </svg>
                  Tap to watch with sound
                </span>
                {videos.length > 1 && (
                  <div className="absolute bottom-3 right-3 z-10 flex gap-1.5">
                    {videos.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setActiveVideo(i)}
                        aria-label={`Video ${i + 1}`}
                        className={`h-7 w-7 rounded-full text-[12px] font-bold ${
                          i === activeVideo
                            ? "bg-brand-orange text-white"
                            : "bg-white/80 text-brand-brown"
                        }`}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {!hasVideo && (
            <div
              className={`relative flex h-[240px] flex-[2] items-center justify-center overflow-hidden rounded-2xl bg-brand-cream sm:h-[300px] ${
                cover ? "cursor-pointer" : ""
              }`}
              onClick={() => cover && setLightboxIndex(0)}
            >
              {cover ? (
                <img
                  src={cldOptimize(cover, 700)}
                  alt={a.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <svg
                  width="46"
                  height="46"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#F5941F"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="m21 15-5-5L5 21" />
                </svg>
              )}
              <span
                className={`absolute left-3.5 top-3.5 rounded-full px-3 py-1 text-[11px] font-bold text-white ${
                  isOnline ? "bg-brand-sky" : "bg-brand-orange"
                }`}
              >
                {isOnline ? "Online" : "In-person"}
              </span>
            </div>
            )}
            {/* Baqi images. Mobile par side column mein nahi aa sakti (cover
                dab jata), is liye wahan cover ke neeche ek scroll hone wali
                qatar ban jati hai, aur bari screen par purani side column
                hi rehti hai. Pehle ye poori tarah "hidden sm:flex" thi, yani
                phone par sirf ek hi tasveer dikhti thi. */}
            {(hasVideo ? images.length > 0 : images.length > 1) && (
              <div className="hidden w-[120px] flex-col gap-3 sm:flex">
                {images.slice(hasVideo ? 0 : 1, hasVideo ? 3 : 4).map((src, i) => (
                  <img
                    key={i}
                    src={cldOptimize(src, 200)}
                    alt={`${a.title} ${i + (hasVideo ? 1 : 2)}`}
                    className="h-full w-full flex-1 cursor-pointer rounded-xl object-cover"
                    onClick={() => setLightboxIndex(i + (hasVideo ? 0 : 1))}
                  />
                ))}
              </div>
            )}
          </div>

          {(hasVideo ? images.length > 0 : images.length > 1) && (
            <div className="-mx-4 mb-6 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:hidden">
              {images.slice(hasVideo ? 0 : 1).map((src, i) => (
                <img
                  key={i}
                  src={cldOptimize(src, 300)}
                  alt={`${a.title} ${i + (hasVideo ? 1 : 2)}`}
                  loading="lazy"
                  className="h-[88px] w-[112px] shrink-0 cursor-pointer rounded-xl object-cover"
                  onClick={() => setLightboxIndex(i + (hasVideo ? 0 : 1))}
                />
              ))}
            </div>
          )}

          <h1 className="mb-2.5 text-2xl font-bold text-brand-brown sm:text-[28px]">
            {a.title}
          </h1>

          <div className="mb-2 flex flex-wrap items-center gap-3.5">
            <div className="flex items-center gap-2">
              {insAvatar ? (
                <img
                  src={cldOptimize(insAvatar, 60)}
                  alt={insName}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="h-7 w-7 rounded-full bg-brand-gold" />
              )}
              <span className="text-[13px]">by {insName}</span>
            </div>
            {insProfile?.verificationStatus === "approved" && <VerifiedBadge />}
          </div>

          <div className="mb-4 flex items-center gap-4 text-[13px]">
            <span className="flex items-center gap-1.5 font-bold">
              <Stars value={rating} size={18} />
              {reviews > 0 ? (
                <>
                  <span className="text-brand-brown">
                    {Number(rating).toFixed(1)}
                  </span>
                  <span className="font-semibold text-brand-brown/60">
                    ({reviews} {reviews === 1 ? "review" : "reviews"})
                  </span>
                </>
              ) : (
                <span className="font-semibold text-brand-brown/60">
                  No reviews yet
                </span>
              )}
            </span>
          </div>

          <div className="mb-5 flex flex-wrap gap-2.5">
            <FavoriteButton item={favItem} withLabel />
            <button
              type="button"
              onClick={handleShare}
              className="flex items-center gap-2 rounded-[10px] border-2 border-gray-200 px-4 py-2 text-[13px] font-bold text-brand-brown"
            >
              <ShareIcon /> {copied ? "Link copied!" : "Share"}
            </button>
          </div>

          {/* Quick facts */}
          <div className="mb-6 flex flex-wrap gap-3 rounded-2xl border border-gray-100 p-4 text-[13px]">
            {ageGroup && (
              <div className="flex min-w-[120px] flex-1 items-center gap-2">
                <UserIcon /> <b>Ages {ageGroup}</b>
              </div>
            )}
            {duration && (
              <div className="flex min-w-[120px] flex-1 items-center gap-2">
                <ClockIcon /> {duration}
              </div>
            )}
            {locationText && (
              <div className="flex min-w-[120px] flex-1 items-center gap-2">
                <PinIcon /> {locationText}
              </div>
            )}
            <div className="flex min-w-[120px] flex-1 items-center gap-2">
              <GlobeIcon /> {language}
            </div>
          </div>

          <h3 className="mb-2.5 text-base font-bold text-brand-brown">
            About this class
          </h3>
          {/* Instructor jo paragraph breaks likhta hai wo pehle gum ho jate
              the (HTML newlines ko ek space bana deta hai), is liye poori
              tafseel ek thos block ban jati thi. Ab har khali line ke hisaab
              se alag paragraph banta hai, aur ek line ka break bhi qaim
              rehta hai (whitespace-pre-line). */}
          <div className="mb-6 space-y-3 text-sm leading-relaxed text-brand-brown/85">
            {String(a.description || "")
              .split(/\n\s*\n/)
              .map((para) => para.trim())
              .filter(Boolean)
              .map((para, i) => (
                <p key={i} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
          </div>

          {learn.length > 0 && (
            <>
              <h3 className="mb-3.5 text-base font-bold text-brand-brown">
                What children will learn
              </h3>
              <ul className="mb-8 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
                {learn.map((item, i) => (
                  <li key={i} className="flex items-center gap-2.5 text-[13px]">
                    <Check /> {asText(item)}
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Tabs */}
          <div className="mb-4 flex gap-6 border-b border-gray-100">
            {[
              { key: "details", label: "Details" },
              { key: "instructor", label: "Instructor" },
              { key: "reviews", label: `Reviews (${reviews})` },
              { key: "faqs", label: `FAQs (${faqs.length})` },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`-mb-px border-b-2 pb-2.5 text-[13px] ${
                  tab === t.key
                    ? "border-brand-orange font-bold text-brand-orange"
                    : "border-transparent font-medium text-brand-brown"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "details" && (
            <div className="flex flex-wrap gap-6">
              <div className="min-w-[280px] flex-1">
                <DetailRow
                  label="Age Group"
                  value={ageGroup ? `${ageGroup} years` : ""}
                />
                <DetailRow label="Class Duration" value={duration} />
                <DetailRow
                  label="Class Size"
                  value={a.capacity ? `Up to ${a.capacity}` : ""}
                />
                <DetailRow
                  label="What to Bring"
                  value={asText(a.whatToBring)}
                />
                <DetailRow
                  label="Materials"
                  value={
                    a.materialsIncluded
                      ? asText(a.materialsNote) || "All materials included"
                      : asText(a.materialsNote)
                  }
                />
                <DetailRow label="Language" value={language} />
                <div className="flex justify-between gap-4 border-b border-gray-100 py-2.5 text-[13px]">
                  <span className="text-brand-brown/70">
                    Cancellation Policy
                  </span>
                  <span className="max-w-[60%] text-right font-semibold text-brand-brown">
                    For this,{" "}
                    <Link
                      to="/refund-policy"
                      className="text-brand-orange no-underline"
                    >
                      refer to our Refund Policy
                    </Link>
                    .
                  </span>
                </div>
              </div>
              <div className="min-w-[260px] flex-1">
                {coords ? (
                  <>
                    <div className="h-[220px] overflow-hidden rounded-xl">
                      <MapContainer
                        center={[coords.lat, coords.lng]}
                        zoom={14}
                        style={{ height: "100%", width: "100%" }}
                        scrollWheelZoom={false}
                      >
                        <TileLayer
                          attribution="&copy; OpenStreetMap contributors"
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        <Marker
                          position={[coords.lat, coords.lng]}
                          icon={markerIcon}
                        >
                          <Popup>
                            {a.title}
                            <br />
                            {locationText}
                          </Popup>
                        </Marker>
                      </MapContainer>
                    </div>
                    {/* Poora pata, agar instructor ne class me likha hai.
                        Pehle map ke neeche sirf "Approximate area" likha
                        aata tha aur address kahin nazar nahi aata tha. */}
                    {asText(a.location?.address) && (
                      <div className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-brand-brown">
                        <span aria-hidden="true">📍</span>
                        <span className="font-semibold">
                          {asText(a.location.address)}
                        </span>
                      </div>
                    )}
                    <a
                      href={
                        // Exact pin na ho magar address ho, to address se
                        // directions do, area ke beech wale andazan pin se nahi
                        approxLocation && asText(a.location?.address)
                          ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(asText(a.location.address))}`
                          : `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1 text-[13px] font-semibold text-brand-orange no-underline"
                    >
                      <DirectionsArrowIcon /> Get Directions
                    </a>
                    {approxLocation && !asText(a.location?.address) && (
                      <div className="mt-1 text-[11px] text-brand-brown/50">
                        Approximate area, exact address shared after booking.
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex h-[220px] items-center justify-center rounded-xl bg-[#e8eef2] text-[13px] text-brand-brown/60">
                    {isOnline
                      ? "Online class, no location"
                      : asText(a.location?.address) ||
                        "Location shared after booking"}
                  </div>
                )}
              </div>
            </div>
          )}
          {tab === "instructor" && (
            <div className="text-sm leading-relaxed text-brand-brown/85">
              <div className="mb-1 font-bold">{insName}</div>
              {insProfile?.bio ? (
                <p>{insProfile.bio}</p>
              ) : (
                <p className="text-brand-brown/55">
                  Profile details will appear here.
                </p>
              )}
            </div>
          )}
          {tab === "reviews" && (
            <div>
              {/* Rating ki line sirf tab jab waqai koi review ho. Pehle
                  yahan khali "-" aur "0 reviews" dikhta tha, jo tootay
                  hue jaisa lagta tha. */}
              {reviews > 0 && (
                <div className="mb-4 flex items-center gap-3">
                  <span className="text-3xl font-bold text-brand-brown">
                    {rating}
                  </span>
                  <div className="text-[13px] text-brand-brown/70">
                    ★ average · {reviews} {reviews === 1 ? "review" : "reviews"}
                  </div>
                </div>
              )}

              {ownClass ? (
                <div className="mb-6 rounded-[10px] bg-brand-cream/50 px-4 py-3 text-[13px] text-brand-brown/75">
                  This is your class, so you can't leave a review on it.
                </div>
              ) : (
                <div className="mb-6 rounded-2xl border border-gray-100 p-4">
                  <div className="mb-1 text-[13px] font-bold">
                    {reviews === 0
                      ? "Be the first to review this class"
                      : "Write a review"}
                  </div>
                  <div className="mb-3 text-[11px] text-brand-brown/60">
                    Attended this class? Tell other parents how it went.
                  </div>

                  <div className="mb-3 flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMyRating(n)}
                        aria-label={`${n} star${n > 1 ? "s" : ""}`}
                        className={`text-2xl leading-none ${n <= myRating ? "text-brand-gold" : "text-gray-300"}`}
                      >
                        ★
                      </button>
                    ))}
                  </div>

                  {/* Login hua ho to naam account se aata hai */}
                  {!isLoggedIn && (
                    <input
                      value={myName}
                      onChange={(e) => setMyName(e.target.value)}
                      placeholder="Your name"
                      maxLength={60}
                      className="mb-2 w-full rounded-[10px] border border-gray-200 px-3 py-2 text-sm text-brand-brown outline-none focus:border-brand-orange"
                    />
                  )}

                  <textarea
                    value={myComment}
                    onChange={(e) => setMyComment(e.target.value)}
                    placeholder="Share your experience with other parents..."
                    className="mb-2 min-h-[80px] w-full resize-y rounded-[10px] border border-gray-200 px-3 py-2 text-sm text-brand-brown outline-none focus:border-brand-orange"
                  />

                  {revError && (
                    <div className="mb-2 text-xs text-[#c0392b]">
                      {revError}
                    </div>
                  )}

                  <button
                    onClick={submitReview}
                    disabled={submitting}
                    className="rounded-[10px] bg-brand-orange px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
                  >
                    {submitting ? "Posting..." : "Post review"}
                  </button>

                  {!isLoggedIn && (
                    <div className="mt-2 text-[11px] text-brand-brown/55">
                      <Link
                        to="/login"
                        className="font-bold text-brand-orange no-underline"
                      >
                        Log in
                      </Link>{" "}
                      instead if you booked through Kidventures, your review
                      will show as a verified booking.
                    </div>
                  )}
                </div>
              )}

              {reviewList.length > 0 && (
                <div className="flex flex-col gap-4">
                  {reviewList.map((rv) => (
                    <div key={rv._id} className="border-b border-gray-100 pb-4">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        {pickImg(rv.user?.avatar) ? (
                          <img
                            src={cldOptimize(pickImg(rv.user?.avatar), 60)}
                            alt=""
                            className="h-7 w-7 rounded-full object-cover"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-brand-gold" />
                        )}
                        <span className="text-[13px] font-bold text-brand-brown">
                          {asText(rv.user?.name) ||
                            asText(rv.guestName) ||
                            "Parent"}
                        </span>
                        <span className="text-xs text-brand-gold">
                          {"★".repeat(rv.rating)}
                        </span>
                        {rv.verifiedBooking && (
                          <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-800">
                            Booked on Kidventures
                          </span>
                        )}
                      </div>
                      {rv.comment && (
                        <p className="text-[13px] text-brand-brown/80">
                          {rv.comment}
                        </p>
                      )}
                      <div className="mt-1 text-[11px] text-brand-brown/50">
                        {fmtDate(rv.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {tab === "faqs" && (
            <div>
              {faqs.length === 0 ? (
                <div className="text-sm text-brand-brown/60">
                  No FAQs added for this class yet.
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {faqs.map((f, i) => (
                    <div key={i} className="border-b border-gray-100 pb-4">
                      <div className="mb-1.5 text-[13px] font-bold text-brand-brown">
                        {asText(f.question)}
                      </div>
                      <p className="text-[13px] leading-relaxed text-brand-brown/80">
                        {asText(f.answer)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT, booking card */}
        <div className="min-w-0 flex-1 lg:max-w-[340px]">
          <div className="mb-4 rounded-2xl bg-white p-5 shadow-[0_2px_20px_rgba(61,43,31,0.12)]">
            {a.fundraiser?.enabled ? (
              <>
                <div className="mb-1 inline-block rounded-full bg-brand-orange/10 px-3 py-1 text-xs font-bold text-brand-orange">
                  Charity fundraiser class
                </div>
                <div className="text-sm text-brand-brown/70">
                  All proceeds support this instructor's fundraiser, pay
                  directly through their link, then verify on WhatsApp.
                </div>
              </>
            ) : a.flexiblePricing?.enabled && !price ? (
              <>
                <div className="mb-1 inline-block rounded-full bg-brand-orange/10 px-3 py-1 text-xs font-bold text-brand-orange">
                  Delegate pricing
                </div>
                <div className="text-sm text-brand-brown/70">
                  No fixed price, you choose the amount per child at
                  checkout.
                </div>
              </>
            ) : isPackageOnly ? (
              <>
                <div className="text-2xl font-bold text-brand-brown">
                  {a.flexiblePricing?.enabled ? "From " : ""}AED{" "}
                  {chosenPackage ? chosenPackage.price : price}
                </div>
                <div className="text-xs text-brand-brown/60">
                  per child · full package
                  {chosenPackage
                    ? ` (${chosenPackage.sessions.length} classes)`
                    : ""}
                  {a.flexiblePricing?.enabled ? " · pay what you like" : ""}
                </div>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold text-brand-brown">
                  {a.flexiblePricing?.enabled
                    ? `From AED ${price}`
                    : price !== ""
                      ? `AED ${price}`
                      : "-"}
                </div>
                <div className="text-xs text-brand-brown/60">
                  {a.flexiblePricing?.enabled
                    ? "per child · pay what you like"
                    : "per child"}
                </div>
              </>
            )}
            {!a.fundraiser?.enabled && siblingDiscountPercent && (
              <div className="mt-2 inline-block rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-700">
                {siblingDiscountPercent}% off when you book 2+ children together
              </div>
            )}
            <div className="mb-4 mt-3 border-b border-gray-100 pb-4" />

            {nothingToBook ? (
              <div className="rounded-[10px] bg-brand-cream/60 px-4 py-4 text-center text-[13px] text-brand-brown/70">
                {isPackageOnly
                  ? "No packages open for booking right now."
                  : allDatesFull
                    ? "Every upcoming date is fully booked. Please check back soon, new dates are added regularly."
                    : "No upcoming sessions scheduled yet."}
              </div>
            ) : (
              <>
                {isPackageOnly ? (
                  /* Package-only class: parent poora package chunta hai
                     (jaise ek mahine ki 4 classes ya 6-day camp). */
                  <>
                    <div className="mb-1 text-[13px] font-bold">
                      Choose a package
                    </div>
                    <div className="mb-2.5 text-[11px] text-brand-brown/60">
                      This class is booked as a full package, one payment
                      covers every date.
                    </div>
                    <div className="mb-4 flex flex-col gap-2">
                      {packages.map((p) => {
                        const pid = String(p._id || p.id);
                        const chosen = pid === chosenPackageId;
                        const full = p.seatsLeft <= 0;
                        return (
                          <label
                            key={pid}
                            className={`block rounded-[10px] border px-3.5 py-2.5 text-[13px] ${
                              chosen
                                ? "border-brand-orange bg-brand-cream"
                                : "border-gray-200 bg-white"
                            } ${full ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="radio"
                                name="package"
                                checked={chosen}
                                disabled={full}
                                onChange={() => setPickedPackageId(pid)}
                                className="h-4 w-4 accent-brand-orange"
                              />
                              <span className="font-bold">
                                {p.title || "Full package"}
                              </span>
                              <span className="ml-auto shrink-0 whitespace-nowrap font-bold text-brand-orange">
                                AED {p.price}
                              </span>
                            </div>
                            <div className="mt-1 pl-[26px] text-[11px] text-brand-brown/65">
                              {p.sessions.length} classes ·{" "}
                              {p.sessions
                                .map(
                                  (s) =>
                                    `${fmtDate(s.date)}${s.startTime ? ` ${s.startTime}` : ""}`,
                                )
                                .join(", ")}
                            </div>
                            <div
                              className={`mt-0.5 pl-[26px] text-[11px] font-semibold ${
                                full
                                  ? "text-[#c0392b]"
                                  : p.seatsLeft <= 3
                                    ? "text-brand-orange"
                                    : "text-brand-brown/45"
                              }`}
                            >
                              {full ? "Full" : `${p.seatsLeft} spots left`}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </>
                ) : isFundraiser ? (
                  /* Fundraiser class: parent jitni dates chahe chun sakta
                     hai (misaal ke tor par 2-day workshop ke dono din),
                     aur sab chuni hui dates WhatsApp message me chali
                     jati hain. Payment donation link se hoti hai, is liye
                     yahan seat reserve karne wala koi step nahi. */
                  <>
                    <div className="mb-1 text-[13px] font-bold">
                      Select your dates
                    </div>
                    <div className="mb-2.5 text-[11px] text-brand-brown/60">
                      {fbBookingNumber
                        ? "These are the dates we're holding for you."
                        : "Pick every date you'd like to attend. Your seat is held on each one."}
                    </div>
                    <div className="mb-4 flex flex-col gap-2">
                      {upcomingSessions.map((s) => {
                        const sid = String(s._id || s.id);
                        const chosen = pickedSessionIds.includes(sid);
                        // Seat ruk chuki ho to ab dates badalna nahi chahiye,
                        // warna screen par kuch aur dikhta hai aur booking me
                        // kuch aur mehfooz hota hai.
                        const locked = !!fbBookingNumber;
                        const left =
                          s.capacity != null
                            ? Math.max(s.capacity - (s.seatsBooked ?? 0), 0)
                            : null;
                        const full = left === 0;

                        return (
                          <label
                            key={sid}
                            className={`flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[13px] ${
                              chosen
                                ? "border-brand-orange bg-brand-cream"
                                : "border-gray-200 bg-white"
                            } ${
                              locked || (full && !chosen)
                                ? "cursor-not-allowed opacity-60"
                                : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={chosen}
                              disabled={locked || (full && !chosen)}
                              onChange={() => toggleSession(sid)}
                              className="h-4 w-4 accent-brand-orange"
                            />
                            <span className="font-semibold">
                              {fmtDate(s.date)}
                              {s.startTime ? ` · ${s.startTime}` : ""}
                              {s.label ? ` · ${s.label}` : ""}
                            </span>
                            {left != null && (
                              <span
                                className={`ml-auto text-[11px] font-semibold ${
                                  full
                                    ? "text-[#c0392b]"
                                    : left <= 3
                                      ? "text-brand-orange"
                                      : "text-brand-brown/45"
                                }`}
                              >
                                {full ? "Full" : `${left} left`}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-2.5 text-[13px] font-bold">
                      Select Date
                    </div>
                    <div
                      className={`flex justify-center [&_.react-datepicker]:border-gray-200 ${
                        fullDateKeys.size > 0 ? "mb-2" : "mb-4"
                      }`}
                    >
                      <DatePicker
                        selected={selectedDate}
                        onChange={(date) => {
                          setSelectedDate(date);
                          const t = timesForDate(a, date);
                          setSelectedTime(t[0] || "");
                        }}
                        includeDates={dates}
                        minDate={new Date()}
                        dayClassName={(d) => {
                          const k = new Date(d);
                          k.setHours(0, 0, 0, 0);
                          return fullDateKeys.has(k.getTime())
                            ? "react-datepicker__day--kv-full"
                            : undefined;
                        }}
                        inline
                      />
                    </div>

                    {fullDateKeys.size > 0 && (
                      <div className="mb-4 flex items-center justify-center gap-4 text-[11px] text-brand-brown/60">
                        <span className="flex items-center gap-1.5">
                          <span className="inline-block h-2.5 w-2.5 rounded-full border border-brand-orange bg-white" />
                          Available
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#fdecea] ring-1 ring-[#c0392b]/40" />
                          <span className="line-through">Fully booked</span>
                        </span>
                      </div>
                    )}

                    <div className="mb-2.5 text-[13px] font-bold">
                      Available Time
                    </div>
                    <div className="mb-4 flex flex-wrap gap-2">
                      {times.map((t) => (
                        <button
                          key={t}
                          onClick={() => setSelectedTime(t)}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                            selectedTime === t
                              ? "border-brand-orange bg-brand-orange text-white"
                              : "border-gray-200 bg-white text-brand-brown"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                <div className="mb-2.5 text-[13px] font-bold">
                  Number of Children
                </div>
                <div className="mb-4 flex items-center overflow-hidden rounded-[10px] border border-gray-200">
                  <button
                    onClick={() => setCount((c) => Math.max(1, c - 1))}
                    className="h-10 w-11 bg-brand-cream text-lg"
                  >
                    −
                  </button>
                  <div className="flex-1 text-center font-bold">{count}</div>
                  <button
                    onClick={() => setCount((c) => c + 1)}
                    className="h-10 w-11 bg-brand-cream text-lg"
                  >
                    +
                  </button>
                </div>

                {/* Fundraiser class par seats manually coordinate hoti hain
                    (koi auto reservation nahi), aur wahan single session
                    select bhi nahi hota, is liye ye line sirf normal
                    classes par dikhati hai. */}
                {!isFundraiser &&
                  seatsLeft != null &&
                  (seatsLeft <= 0 ? (
                    <div className="mb-3.5 flex items-center gap-1.5 text-xs text-[#c0392b]">
                      <span className="inline-block h-2 w-2 rounded-full bg-current" />{" "}
                      Fully booked
                    </div>
                  ) : seatsLeft <= 5 ? (
                    <div className="mb-3.5 rounded-lg bg-brand-orange/10 px-3 py-2 text-center text-xs font-bold text-brand-orange">
                      Only {seatsLeft} {seatsLeft === 1 ? "spot" : "spots"}{" "}
                      left, book soon!
                    </div>
                  ) : (
                    <div className="mb-3.5 flex items-center gap-1.5 text-xs text-[#2F9E44]">
                      <span className="inline-block h-2 w-2 rounded-full bg-current" />{" "}
                      {seatsLeft} spots available
                    </div>
                  ))}
              </>
            )}

            {a.fundraiser?.enabled ? (
              fbBookingNumber ? (
                /* Seat ruk chuki hai. Ab donate aur screenshot wala qadam,
                   aur dono jagah booking number sath jata hai taake
                   instructor ko dhoondhna na pare. */
                <>
                  <div className="mb-3 rounded-[10px] bg-green-50 px-4 py-3 text-center">
                    <div className="text-[13px] font-bold text-green-800">
                      Your spot is held
                    </div>
                    <div className="mt-0.5 text-[11px] text-green-900/70">
                      Booking {fbBookingNumber}
                    </div>
                    <div className="mt-1.5 text-[11px] leading-relaxed text-green-900/70">
                      We're holding it for 24 hours. Donate below, then send
                      the screenshot on WhatsApp so the instructor can confirm
                      it.
                    </div>
                  </div>

                  <a
                    href={a.fundraiser.link}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-[10px] bg-brand-orange py-3 text-center text-sm font-bold text-white no-underline"
                  >
                    Donate now
                  </a>
                  <a
                    href={`https://wa.me/${waNumber(
                      a.fundraiser.whatsapp,
                    )}?text=${encodeURIComponent(
                      `Hi! Booking ${fbBookingNumber}, ${count} spot(s) for "${a.title}"${
                        fbHeldWhen ? ` on ${fbHeldWhen}` : ""
                      }. I've made my fundraiser payment and I'm attaching the screenshot.`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2.5 flex items-center justify-center gap-1.5 rounded-[10px] border border-[#25D366] py-3 text-center text-sm font-bold text-[#25D366] no-underline"
                  >
                    <WhatsappIcon /> Send screenshot on WhatsApp
                  </a>
                </>
              ) : (
                /* Pehla qadam: tafseel bhar kar seat rok lo */
                <>
                  <div className="mb-2.5 text-[13px] font-bold">Your details</div>

                  <input
                    value={fbName}
                    onChange={(e) => setFbName(e.target.value)}
                    placeholder="Your name"
                    maxLength={120}
                    className="mb-2 w-full rounded-[10px] border border-gray-200 px-3 py-2.5 text-sm text-brand-brown outline-none focus:border-brand-orange"
                  />
                  <input
                    value={fbPhone}
                    onChange={(e) => setFbPhone(e.target.value)}
                    placeholder="WhatsApp number"
                    inputMode="tel"
                    maxLength={40}
                    className="mb-2 w-full rounded-[10px] border border-gray-200 px-3 py-2.5 text-sm text-brand-brown outline-none focus:border-brand-orange"
                  />
                  {/* Online class ka joining link bhejne ke liye, is liye
                      marzi ka hai magar maangna zaroori hai */}
                  <input
                    value={fbEmail}
                    onChange={(e) => setFbEmail(e.target.value)}
                    placeholder="Email (optional)"
                    type="email"
                    inputMode="email"
                    maxLength={160}
                    className="mb-2 w-full rounded-[10px] border border-gray-200 px-3 py-2.5 text-sm text-brand-brown outline-none focus:border-brand-orange"
                  />

                  {fbError && (
                    <div className="mb-2 text-xs text-[#c0392b]">{fbError}</div>
                  )}

                  <button
                    onClick={holdFundraiserSpot}
                    disabled={fbSaving}
                    className="block w-full rounded-[10px] bg-brand-orange py-3 text-center text-sm font-bold text-white disabled:opacity-60"
                  >
                    {fbSaving ? "Holding your spot..." : "Reserve my spot"}
                  </button>

                  <div className="mt-2.5 text-center text-[11px] leading-relaxed text-brand-brown/55">
                    No payment here. We hold your seat, then you donate on the
                    charity's page and send the screenshot on WhatsApp.
                  </div>
                </>
              )
            ) : (
              <>
                <Link
                  to={`/book/${a._id || a.id}`}
                  state={{
                    sessionDate: selectedDate,
                    sessionTime: selectedTime,
                    count,
                    ...(isPackageOnly && chosenPackageId
                      ? { bundleId: chosenPackageId }
                      : {}),
                  }}
                  className={`block rounded-[10px] py-3 text-center text-sm font-bold text-white no-underline ${
                    nothingToBook ||
                    (isPackageOnly && (!chosenPackage || chosenPackage.seatsLeft <= 0)) ||
                    /* Seat baqi na ho to button dabna hi nahi chahiye,
                       warna parent form bhar kar samajhta hai booking
                       ho gayi. */
                    (!isPackageOnly && seatsLeft != null && seatsLeft <= 0)
                      ? "pointer-events-none bg-gray-300"
                      : "bg-brand-sky"
                  }`}
                >
                  {isPackageOnly
                    ? "Book Package"
                    : seatsLeft != null && seatsLeft <= 0
                      ? "Fully booked"
                      : "Book Now"}
                </Link>
                {trialPromo && (
                  <p className="mt-3 rounded-lg bg-brand-cream px-3 py-2 text-center text-xs font-semibold text-brand-brown">
                    Booked a free trial? Use code{" "}
                    <button
                      type="button"
                      onClick={copyTrialCode}
                      aria-label={`Copy code ${trialPromo.code}`}
                      className="inline-flex items-center gap-1 rounded-md border border-brand-orange/40 bg-white px-2 py-0.5 align-middle font-bold tracking-wider text-brand-orange"
                    >
                      {trialPromo.code}
                      <span className="text-[10px] font-semibold tracking-normal">
                        {trialCopied ? "Copied!" : "Copy"}
                      </span>
                    </button>{" "}
                    at checkout for {trialPromo.percent}% off.
                  </p>
                )}
                <div className="mt-2.5 flex items-center justify-center gap-1 text-[11px] text-brand-brown/55">
                  <LockIcon /> Secure payment
                </div>
              </>
            )}
          </div>

          {/* Instructor card */}
          <div className="rounded-2xl border border-gray-100 bg-white p-5">
            <div className="mb-3 flex items-center gap-3">
              {insAvatar ? (
                <img
                  src={cldOptimize(insAvatar, 100)}
                  alt={insName}
                  className="h-12 w-12 flex-shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="h-12 w-12 flex-shrink-0 rounded-full bg-brand-gold" />
              )}
              <div>
                <div className="text-sm font-bold text-brand-brown">
                  {insName}
                </div>
                {insProfile?.verificationStatus === "approved" && (
                  <VerifiedBadge />
                )}
              </div>
            </div>
            {insProfile?.bio && (
              <p className="mb-3.5 text-xs leading-relaxed text-brand-brown/80">
                {insProfile.bio}
              </p>
            )}
            {insId ? (
              <Link
                to={`/instructor/${insId}`}
                className="block rounded-[10px] border-2 border-brand-orange bg-white py-2.5 text-center text-[13px] font-bold text-brand-orange no-underline"
              >
                View Instructor Profile
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* Related */}
      {related.length > 0 && (
        <section className="px-4 pb-16 sm:px-6 md:px-10">
          <h3 className="mb-5 text-lg font-bold text-brand-brown">
            You might also like
          </h3>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((r) => (
              <Link
                key={r.id}
                to={`/activity/${r.id}`}
                className="block overflow-hidden rounded-2xl bg-white shadow-[0_2px_14px_rgba(61,43,31,0.10)] no-underline"
              >
                <div className="relative h-[130px] bg-brand-cream">
                  {r.image && (
                    <img
                      src={cldOptimize(r.image, 300)}
                      alt={r.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  )}
                  {r.format && (
                    <span
                      className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-[10px] font-bold text-white ${r.format === "online" ? "bg-brand-sky" : "bg-brand-orange"}`}
                    >
                      {r.format === "online" ? "Online" : "In-person"}
                    </span>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-sm font-bold text-brand-brown">
                    {r.title}
                  </div>
                  {r.instructor && (
                    <div className="text-xs text-brand-brown/70">
                      by {r.instructor}
                    </div>
                  )}
                  {r.reviews > 0 && (
                    <div className="my-1 flex items-center gap-1.5">
                      <Stars value={r.rating} size={14} />
                      <span className="text-xs font-bold text-brand-brown">
                        {Number(r.rating).toFixed(1)}
                      </span>
                      <span className="text-[11px] text-brand-brown/55">
                        ({r.reviews})
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs">
                    <span className="text-brand-brown/70">
                      Ages {r.ageGroup}
                    </span>
                    <span className="font-bold text-brand-brown">
                      {r.price !== "" ? `AED ${r.price}` : ""}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Class video, bari screen par sound ke saath */}
      {videoOpen && curVideo && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setVideoOpen(false)}
        >
          <button
            type="button"
            onClick={() => setVideoOpen(false)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white"
          >
            ×
          </button>
          <video
            src={cldVideoSrc(curVideo)}
            poster={cldVideoPoster(curVideo)}
            controls
            autoPlay
            playsInline
            loop
            className="max-h-[88vh] max-w-full rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Gallery lightbox - cover/thumbnail par click karne se poori
          image bari hoke yahan khulti hai */}
      {lightboxIndex !== null && images[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white"
          >
            ×
          </button>

          {images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex(
                  (lightboxIndex - 1 + images.length) % images.length,
                );
              }}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl text-white sm:left-5"
            >
              ‹
            </button>
          )}

          <img
            src={cldOptimize(images[lightboxIndex], 1400)}
            alt={`${a.title} ${lightboxIndex + 1}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-full rounded-lg object-contain"
          />

          {images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex((lightboxIndex + 1) % images.length);
              }}
              aria-label="Next image"
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl text-white sm:right-5"
            >
              ›
            </button>
          )}
        </div>
      )}

      <Footer />
    </div>
  );
}

export default ActivityDetailPage;
