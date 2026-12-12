/**
 * Ek dafa chalane wali script - class ke sessions ka waqt badalti hai
 * (Dubai/UAE ka local waqt, 24 ghante wali ghari: 4:00 PM = 16:00).
 *
 * Pehle sirf dekhein (kuch change nahi hota):
 *   node set-class-time.js <classId> 16:00 17:30
 *   node set-class-time.js <classId> 16:00 17:30 --date 2026-12-14   (sirf ek din)
 * Phir asal me badalne ke liye aakhir me --apply lagayen.
 *
 * Safety: agar is class par koi pending/confirmed booking ho to script
 * kuch nahi badalti (booking me purana waqt save hota hai).
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Activity = require("./models/Activity");
const Booking = require("./models/Booking");
const { planTimeChange } = require("./utils/classTimeChange");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const di = args.indexOf("--date");
const date = di >= 0 ? args[di + 1] : undefined;
const [id, start, end] = args.filter((a, i) => !a.startsWith("--") && i !== di + 1);

(async () => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(id || "") || !start || !end) {
      console.error("\nIstemal: node set-class-time.js <classId> 16:00 17:30 [--date 2026-12-14] [--apply]");
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log("\n✓ Connected to MongoDB\n");

    const activity = await Activity.findById(id);
    if (!activity) { console.log("✗ Is id ki class nahi mili."); process.exit(1); }
    console.log(`Class: ${activity.title}\n`);

    const booked = await Booking.countDocuments({
      activity: activity._id,
      status: { $in: ["pending", "confirmed"] },
    });
    if (booked > 0) {
      console.log(`✗ Is class par ${booked} booking(s) hain. Waqt badalne se unka waqt nahi badlega, is liye kuch change nahi kiya.`);
      process.exit(1);
    }

    const plan = planTimeChange(activity.sessions, { start, end, date });
    if (plan.error) { console.log(`✗ ${plan.error}`); process.exit(1); }
    if (plan.changes.length === 0) { console.log("Sab sessions pehle hi isi waqt par hain. Kuch nahi badla."); process.exit(0); }

    plan.changes.forEach((c) => console.log(`  ${c.date}   ${c.from}  →  ${c.to}`));

    if (!apply) {
      console.log(`\nYe sirf dekha tha, kuch change nahi hua. Badalne ke liye same command ke aakhir me --apply lagayen.`);
    } else {
      const ids = new Set(plan.changes.map((c) => String(c.id)));
      activity.sessions.forEach((s) => {
        if (ids.has(String(s._id))) { s.startTime = start; s.endTime = end; }
      });
      await activity.save();
      console.log(`\n✓ ${plan.changes.length} session(s) ka waqt badal diya.`);
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error("\n✗ Error:", err.message);
    process.exit(1);
  }
})();
