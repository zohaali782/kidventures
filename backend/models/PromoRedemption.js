const mongoose = require("mongoose");

/**
 * "TRIAL" code ka ek istemal. Code sab ke liye ek hi hai, is liye alag
 * code-record nahi; yeh record batata hai ke kis parent ne use kar liya.
 *
 * (code, user) par unique index: ek parent ek hi baar use kar sakta hai, aur
 * do tabs se ek saath claim karne par sirf ek insert kamyab hota hai
 * (doosra duplicate-key error), yani atomic.
 *
 * Booking pay hone se pehle expire ya cancel ho jaye to promoService
 * releaseCodeForBooking yeh record hata deta hai aur parent code dobara
 * istemal kar sakta hai.
 */
const promoRedemptionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      index: true,
    },
  },
  { timestamps: true },
);

promoRedemptionSchema.index({ code: 1, user: 1 }, { unique: true });

module.exports = mongoose.model("PromoRedemption", promoRedemptionSchema);
