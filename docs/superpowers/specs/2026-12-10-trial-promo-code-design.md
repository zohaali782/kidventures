# Trial-parent promo code (5% off first paid booking) - design

## Intent
Parents who booked a free trial get a personal 5% code for a paid class, to turn trial families into paying ones.

## Goals
- Personal single-use code per trial parent, emailed + shown in their account.
- Parent types it at checkout; sees discount line and new total before paying.
- Server validates everything; frontend only previews.

## Non-goals / anti-goals
- No shareable public code; no use on free (AED 0) trials; no stacking of two promo codes; no price manipulation from the browser.

## Money rule (decided by Zoha)
Promo = 5% off the amount the parent pays (after any sibling discount). Commission (15%) and instructor earning both shrink by the same 5% (proportional). Example AED 100, 1 child: parent 95, commission 14.25, instructor 80.75. Sibling discount logic unchanged.

## Approaches
A. Personal code per parent (chosen). B. One shared code TRIAL5 with server eligibility check (rejected: shareable, less special).

## Design
- New model PromoCode: code (unique), user, percent=5, sourceBooking, expiresAt, usedAt, usedOnBooking.
- Issue: background job (like sendClassReminders) finds confirmed free-trial bookings whose session start has passed, one code per parent (not per booking), emails it. My call: issue after the trial time passes; expiry 14 days from issue.
- Booking: store promoCode, promoDiscountAmount (+ percent); scale commissionAmount/instructorEarning by 0.95-style factor.
- createBooking accepts promoCode: valid, owned by this parent, unused, unexpired, class paid (total > 0). Code marked used when the booking is created and released if the booking is cancelled/expires unpaid (my call).
- Checkout UI: "Have a promo code?" field, Apply, discount line, new total. Account page shows the code.
- Email template: trial thank-you with code.
- Admin: can see code usage (my call: minimal).

## Scope update (Zoha, 10 Dec)
- Zoha: "add it in every activity", given only to parents who hold the code; originally meant for Charlotte's life-skill classes; asked me to pick.
- Decision (my call, Zoha delegated): engine works for every activity, but a code is issued per instructor-trial and only redeemable on paid classes of the SAME instructor (instructor shares the 5%, so they must opt in). Activity gets a `trialPromo.enabled` flag (default false); launch with Charlotte's trial + her paid classes enabled. Other instructors can be turned on later with the flag.

## Build notes (after review)
- One code per parent PER INSTRUCTOR (earlier "one per parent" line superseded by scope update).
- Not built (YAGNI, offered later): account-page display of the code, admin view of code usage.
- Promo amounts are rounded to cents; commission rounded, instructor gets the remainder.
- Deferred minors: receipt/email promo line; looser code typing (spaces/dashes); separate rate limits for /check and /mine; paid-after-release edge case.

## Rework (Zoha, 10 Dec, later): one shared code TRIAL (supersedes personal codes)
- Single code `TRIAL`, 5%, no expiry; shown on site (class page banner via public GET /api/promo/info, plus suggestion + box at checkout). No emails, no issuing job.
- Eligible: parent with a confirmed free trial on a `trialPromo.enabled` class of the SAME instructor AND the trial has already started (stops book-then-cancel abuse). Everyone else: "This code is not valid for you". Today only Charlotte's paid classes ("abhi filhal").
- Once per parent (unique (code,user) redemption record); released if the unpaid booking expires/cancels or booking creation fails; paid cancel keeps it used.
- Receipt PDF and confirmation email show a "Promo code TRIAL (5%)" line.
- Deferred minors: re-booking within the 2-min expiry gap says "already used"; trial class whose price is later raised above 0; instructor-cancelled session uses up the code (policy); run createIndexes once on deploy; suggestion button not hidden after "already used".
