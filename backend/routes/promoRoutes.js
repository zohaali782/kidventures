const express = require("express");
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");
const router = express.Router();

const Activity = require("../models/Activity");
const promoService = require("../utils/promoService");
const { protect, authorize } = require("../middleware/auth");
const { PROMO_CODE, PROMO_PERCENT } = require("../utils/promoMath");

/**
 * @route GET /api/promo/info?activityId=...   (PUBLIC, login nahi chahiye)
 * Site par "Booked a free trial? Use code TRIAL" wali line dikhane ke liye:
 * sirf batata hai ke is class par code chal sakta hai ya nahi. Koi parent ki
 * maloomat nahi; haqdar kaun hai ye checkout par server dekhta hai.
 */
router.get("/info", async (req, res, next) => {
  try {
    const activity = await loadActivity(req.query.activityId);
    const available = activity
      ? await promoService.isAvailableOn(activity)
      : false;
    res.json({
      success: true,
      available,
      ...(available ? { code: PROMO_CODE, percent: PROMO_PERCENT } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.use(protect);

/**
 * Code andaza lagane (brute force) se bachne ke liye: user id par limit.
 * Code sab ke liye ek hi (TRIAL) hai, haqdar server tay karta hai; phir bhi
 * bar bar try (guess) rokna theek hai.
 */
const promoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?._id?.toString() || ipKeyGenerator(req.ip),
  message: {
    success: false,
    message: "Too many attempts. Please wait a few minutes and try again.",
  },
});

const loadActivity = async (id) => {
  if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) return null;
  return Activity.findById(id).select("instructor fundraiser price");
};

/**
 * @route POST /api/promo/check   body: { code, activityId }
 * Sirf dekhta hai ke code is parent ke liye is class par chalega ya nahi
 * (kuch badalta nahi). Asli claim booking banate waqt hota hai.
 */
router.post("/check", promoLimiter, authorize("parent"), async (req, res, next) => {
  try {
    const activity = await loadActivity(req.body.activityId);
    if (!activity || activity.fundraiser?.enabled) {
      return res
        .status(400)
        .json({ success: false, message: promoService.GENERIC_MESSAGE });
    }
    const r = await promoService.checkCode(req.body.code, req.user._id, activity);
    if (!r.ok) {
      return res.status(400).json({ success: false, message: r.message });
    }
    res.json({ success: true, code: r.promo.code, percent: r.promo.percent });
  } catch (err) {
    next(err);
  }
});

/**
 * @route GET /api/promo/mine?activityId=...
 * Parent ka koi chalta hua code is class ke liye, taake checkout par khud
 * suggest ho jaye. Nahi hai to code: null.
 */
router.get("/mine", promoLimiter, authorize("parent"), async (req, res, next) => {
  try {
    const activity = await loadActivity(req.query.activityId);
    if (!activity || activity.fundraiser?.enabled) {
      return res.json({ success: true, code: null });
    }
    const found = await promoService.findUsableCode(req.user._id, activity);
    res.json({
      success: true,
      code: found ? found.code : null,
      percent: found ? found.percent : null,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
