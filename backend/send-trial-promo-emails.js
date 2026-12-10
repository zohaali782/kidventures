/**
 * Ek dafa chalane wali script - trial parents ko "thank you + code TRIAL" email.
 *
 * Pehle sirf list dekhein (kuch nahi bhejti):
 *   node send-trial-promo-emails.js
 * Phir asal me bhejne ke liye:
 *   node send-trial-promo-emails.js --send
 *
 * Pehle `node set-trial-promo.js "Know Yourself" on` chala hona zaroori hai.
 * Dobara chalane par jin ko email ja chuki unhein dobara nahi jati.
 */

require("dotenv").config();
const mongoose = require("mongoose");
const sendTrialPromoEmails = require("./utils/sendTrialPromoEmails");

const send = process.argv.includes("--send");

(async () => {
  try {
    if (!process.env.MONGO_URI) {
      console.error("\n✗ MONGO_URI .env me nahi mila.");
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log("\n✓ Connected to MongoDB\n");

    const r = await sendTrialPromoEmails({ dryRun: !send });

    if (r.recipients.length === 0) {
      console.log("Koi parent nahi mila (trial class ka waqt guzar chuka ho aur set-trial-promo on ho).");
    } else {
      console.log(`${r.recipients.length} parent(s):`);
      r.recipients.forEach((p) => console.log(`  - ${p.name || "(no name)"}  <${p.email}>`));
    }

    if (send) {
      console.log(`\n✓ Sent: ${r.sent}   ✗ Failed: ${r.failed}`);
    } else {
      console.log('\nYe sirf list thi, koi email nahi gayi. Bhejne ke liye: node send-trial-promo-emails.js --send');
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error("\n✗ Error:", err.message);
    process.exit(1);
  }
})();
