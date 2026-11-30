/**
 * Ek dafa chalane wali script - kisi class ki page par Cloudinary video lagati hai.
 *
 * Chalane ka tareeqa (backend folder ke andar se):
 *   node set-class-video.js "finger" "https://res.cloudinary.com/.../video/upload/.../Afton_Intro_Video.mp4"
 *
 * Pehla argument: class ke title ka koi lafz (chhote bare harf se farq nahi).
 * Doosra argument: Cloudinary video ka link.
 *
 * Ye script sirf videoUrls me link jorti hai (addToSet), is liye dobara
 * chala dein to link do dafa nahi judta. Koi aur field nahi chhoti.
 * Agar title se 0 ya 1 se zyada classes milein to kuch change nahi karti,
 * sirf unki list dikha deti hai. Tab title me aur lafz barha ke dobara chalayein.
 *
 * Kaam hone ke baad ye file delete kar sakti hain.
 */

require("dotenv").config();
const mongoose = require("mongoose");
const Activity = require("./models/Activity");

const [, , needle, url] = process.argv;

(async () => {
  try {
    if (!needle || !url) {
      console.error('\nIstemal: node set-class-video.js "finger" "https://res.cloudinary.com/..."');
      process.exit(1);
    }
    if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url)) {
      console.error("\n✗ Ye Cloudinary video ka link nahi lag raha (…/video/upload/… hona chahiye).");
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
      .select("title slug videoUrls")
      .lean();

    if (found.length !== 1) {
      console.log(
        found.length === 0
          ? `✗ "${needle}" se koi class nahi mili.`
          : `✗ "${needle}" se ${found.length} classes mili. Kuch change nahi kiya:`
      );
      found.forEach((a) => console.log(`  - ${a.title}  (${a._id})`));
      process.exit(1);
    }

    const a = found[0];
    await Activity.updateOne({ _id: a._id }, { $addToSet: { videoUrls: url } });
    const after = await Activity.findById(a._id).select("videoUrls").lean();

    console.log(`✓ "${a.title}" me video lag gayi.`);
    console.log(`  Ab is class ki videos: ${after.videoUrls.length}`);
    console.log(`  Slug: ${a.slug || "(nahi hai)"}`);
    await mongoose.disconnect();
  } catch (err) {
    console.error("\n✗ Error:", err.message);
    process.exit(1);
  }
})();
