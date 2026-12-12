const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Session ki date UTC aadhi raat par store hoti hai, is liye UTC se parhte hain
const fmtDate = (s) => {
  const d = new Date(s.date);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${s.startTime ? ` ${s.startTime}` : ""}`;
};

/**
 * Email ke liye class ki maloomat, seedha database wali Activity se (wohi jo
 * site par dikhti hai), koi cheez hand-written nahi.
 *
 * Package class (bundles): sab se sasta ACTIVE bundle ki price aur uski
 * dates. Warna class ki apni price aur sessions.
 */
function buildWorkshopContext(activity, baseUrl) {
  const sessions = activity.sessions || [];
  const activeBundles = (activity.bundles || [])
    .filter((b) => b.status === "active")
    .sort((a, b) => a.price - b.price);
  const bundle = activeBundles[0];

  let chosen;
  let priceText;
  if (bundle) {
    const ids = new Set((bundle.sessionIds || []).map(String));
    chosen = sessions.filter((s) => ids.has(String(s._id)));
    priceText = `AED ${bundle.price} per child for the full package (${chosen.length} ${chosen.length === 1 ? "class" : "classes"})`;
  } else {
    chosen = sessions.slice(0, 8);
    priceText = `AED ${activity.price} per child`;
  }
  chosen = [...chosen].sort((a, b) => new Date(a.date) - new Date(b.date));

  const firstParagraph = String(activity.description || "")
    .split(/\n\s*\n/)[0]
    .trim()
    .slice(0, 300);

  return {
    title: activity.title,
    intro: firstParagraph,
    priceText,
    dates: chosen.map(fmtDate),
    learnings: (activity.whatChildrenLearn || []).filter(Boolean),
    siblingPercent: activity.siblingDiscount?.enabled
      ? activity.siblingDiscount.percent || 0
      : 0,
    url: `${baseUrl}/activity/${activity._id}`,
  };
}

module.exports = { buildWorkshopContext };
