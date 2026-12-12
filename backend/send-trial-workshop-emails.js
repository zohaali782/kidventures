/**
 * Ek dafa chalane wali script - trial parents ko paid class/package ki email
 * (kya milega, dates, bachay kya seekhenge, code TRIAL).
 *
 * Pehle sirf list dekhein (kuch nahi bhejti):
 *   node send-trial-workshop-emails.js "Winter Life Skill"
 * Phir asal me bhejne ke liye:
 *   node send-trial-workshop-emails.js "Winter Life Skill" --send
 *
 * Pehla argument: paid class ke title ka koi lafz. Sab maloomat (price,
 * dates, "What children will learn") usi class se aati hai jo site par hai.
 *
 * Kis ko jati hai: wohi trial parents jin ki trial ho chuki (set-trial-promo
 * on wali class), siwaye un ke jo is class ko pehle hi book kar chuke.
 * Dobara chalane par jin ko ja chuki unhein dobara nahi jati.
 */

require("dotenv").config();
const mongoose = require("mongoose");
const Booking = require("./models/Booking");
const Activity = require("./models/Activity");
require("./models/User");
const { sendEmail } = require("./utils/sendEmail");
const tpl = require("./utils/emailTemplates");
const { makeSender } = require("./utils/sendTrialPromoEmails");
const { buildWorkshopContext } = require("./utils/workshopMailData");

const args = process.argv.slice(2);
const send = args.includes("--send");
const needle = args.find((a) => !a.startsWith("--"));

const baseUrl = (
  process.env.CLIENT_URL ||
  process.env.FRONTEND_URL ||
  "https://kidventures.ae"
)
  .split(",")[0]
  .trim()
  .replace(/\/$/, "");

(async () => {
  try {
    if (!needle) {
      console.error('\nIstemal: node send-trial-workshop-emails.js "Winter Life Skill" [--send]');
      process.exit(1);
    }
    if (!process.env.MONGO_URI) {
      console.error("\n✗ MONGO_URI .env me nahi mila.");
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log("\n✓ Connected to MongoDB\n");

    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Title ka lafz ya seedha class ki id (site ke address me /activity/<id>)
    const found = /^[a-f0-9]{24}$/i.test(needle)
      ? await Activity.find({ _id: needle })
      : await Activity.find({ title: new RegExp(esc, "i") });
    if (found.length === 0) {
      const all = await Activity.find({})
        .sort({ createdAt: -1 })
        .select("title price bookingMode bundles")
        .limit(30);
      console.log(`✗ "${needle}" se koi class nahi mili. Sab se nayi classes (id bhi likhi hai, id se bhi chal sakta hai):`);
      all.forEach((a) =>
        console.log(`  - ${a.title}  [price ${a.price}, ${a.bookingMode || "-"}, bundles ${(a.bundles || []).length}]  ${a._id}`),
      );
      process.exit(1);
    }
    if (found.length !== 1) {
      console.log(
        found.length === 0
          ? `✗ "${needle}" se koi class nahi mili.`
          : `✗ "${needle}" se ${found.length} classes mili. Kuch nahi bheji:`,
      );
      found.forEach((a) => console.log(`  - ${a.title}  (${a._id})`));
      process.exit(1);
    }
    const activity = found[0];

    const hasPaidBundle = (activity.bundles || []).some(
      (b) => b.status === "active" && b.price > 0,
    );
    if (activity.fundraiser?.enabled || !(activity.price > 0 || hasPaidBundle)) {
      console.log(`✗ "${activity.title}" paid class nahi lag rahi. Kuch nahi bheji.`);
      process.exit(1);
    }

    // Email me code TRIAL likha hai: wo isi instructor ki flagged trial par chalta hai
    const trials = await Activity.countDocuments({
      "trialPromo.enabled": true,
      instructor: activity.instructor,
    });
    if (trials === 0) {
      console.log("✗ Is class ke instructor ki koi trial par trialPromo on nahi, code TRIAL yahan nahi chalega. Kuch nahi bheji.");
      process.exit(1);
    }

    const workshop = buildWorkshopContext(activity, baseUrl);
    console.log(`Class : ${workshop.title}`);
    console.log(`Price : ${workshop.priceText}`);
    console.log(`Dates : ${workshop.dates.join(", ") || "(none)"}`);
    console.log(`Learn : ${workshop.learnings.length} points`);
    console.log(`Link  : ${workshop.url}\n`);

    const sendWorkshopEmails = makeSender({
      Booking,
      Activity,
      sendEmail,
      tpl,
      flagField: "emailsSent.trialWorkshop",
      buildMail: (parent, ctx) =>
        tpl.trialWorkshopEmail({ parentName: parent.name, workshop: ctx }),
    });
    const r = await sendWorkshopEmails({
      dryRun: !send,
      context: workshop,
      excludeActivityId: activity._id,
    });

    if (r.recipients.length === 0) {
      console.log("Koi parent nahi mila (sab ko ja chuki, ya pehle hi book kar chuke).");
    } else {
      console.log(`${r.recipients.length} parent(s):`);
      r.recipients.forEach((p) => console.log(`  - ${p.name || "(no name)"}  <${p.email}>`));
    }

    if (send) {
      console.log(`\n✓ Sent: ${r.sent}   ✗ Failed: ${r.failed}`);
    } else {
      console.log('\nYe sirf list thi, koi email nahi gayi. Bhejne ke liye same command ke aakhir me --send lagayen.');
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error("\n✗ Error:", err.message);
    process.exit(1);
  }
})();
