/**
 * Ek dafa chalane wali script - kisi FREE trial class par "trial promo" on/off
 * karti hai. On hone par jis parent ki is trial class ka waqt guzar chuka ho
 * (booking confirmed), wo code TRIAL (5% off) usi instructor ki PAID classes
 * par ek baar istemal kar sakta hai. Code site par class page par dikhta hai.
 *
 * Chalane ka tareeqa (backend folder ke andar se):
 *   node set-trial-promo.js "Know Yourself" on
 *   node set-trial-promo.js "Know Yourself" off
 *
 * Pehla argument: class ke title ka koi lafz (chhote bare harf se farq nahi).
 * Agar title se 0 ya 1 se zyada classes milein to kuch change nahi karti,
 * sirf unki list dikha deti hai. "on" sirf FREE (price 0) class par lagta hai.
 * Koi email nahi jati: parent khud site par TRIAL likhta hai.
 */

require("dotenv").config();
const mongoose = require("mongoose");
const Activity = require("./models/Activity");

const [, , needle, mode] = process.argv;

(async () => {
  try {
    if (!needle || !["on", "off"].includes(mode)) {
      console.error('\nIstemal: node set-trial-promo.js "Know Yourself" on|off');
      process.exit(1);
    }
    if (!process.env.MONGO_URI) {
      console.error("\n✗ MONGO_URI .env me nahi mila.");
      process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log("\n✓ Connected to MongoDB\n");

    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const found = await Activity.find({ title: new RegExp(esc, "i") })
      .select("title price instructor trialPromo")
      .lean();

    if (found.length !== 1) {
      console.log(
        found.length === 0
          ? `✗ "${needle}" se koi class nahi mili.`
          : `✗ "${needle}" se ${found.length} classes mili. Kuch change nahi kiya:`,
      );
      found.forEach((a) =>
        console.log(`  - ${a.title}  (price ${a.price}, ${a._id})`),
      );
      process.exit(1);
    }

    const a = found[0];
    if (mode === "on" && a.price !== 0) {
      console.log(
        `✗ "${a.title}" free class nahi hai (price ${a.price}). Trial promo sirf free trial par lagta hai. Kuch change nahi kiya.`,
      );
      process.exit(1);
    }

    await Activity.updateOne(
      { _id: a._id },
      { $set: { "trialPromo.enabled": mode === "on" } },
    );

    console.log(`✓ "${a.title}" par trial promo ab ${mode.toUpperCase()} hai.`);
    console.log(`  Instructor id: ${a.instructor}`);
    await mongoose.disconnect();
  } catch (err) {
    console.error("\n✗ Error:", err.message);
    process.exit(1);
  }
})();
