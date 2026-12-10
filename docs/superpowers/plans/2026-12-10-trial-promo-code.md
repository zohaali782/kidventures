# Trial-parent promo code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parents who attended a flagged free trial get a personal single-use 5% code, redeemable at checkout on paid classes of the same instructor.

**Architecture:** New `PromoCode` model + pure money helper (`promoMath.js`, unit-tested with `node --test`). A 15-min job (like `sendClassReminders`) issues + emails codes. `createBooking` accepts `promoCode`, claims it atomically, scales commission/instructor earning by (1 - percent/100). Checkout page gets a code box.

**Tech Stack:** Node/Express/Mongoose (CommonJS), React/Vite, nodemailer templates, `node:test` (no test framework exists in backend).

**Spec:** `docs/superpowers/specs/2026-12-10-trial-promo-code-design.md`

## Global Constraints

- Percent is 5. Code format `KV5-XXXXX` (5 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`). Expires 14 days after issue.
- Commission rule unchanged: 15% from `getCommissionPercent()`. Do NOT `Math.round` booking amounts (existing convention); Stripe already rounds via `toFils`.
- Sibling discount logic stays untouched; promo applies AFTER it, to `subtotal`.
- One code per (parent, instructor). Only for bookings that are free (`totalAmount === 0`), `paymentStatus: "external"`, `status: "confirmed"`, activity not fundraiser, `activity.trialPromo.enabled`.
- Redeemable only: by the owning parent, unexpired, unused, on a paid (`totalAmount > 0` before promo), non-fundraiser activity whose `instructor` equals the code's `instructor`.
- Invalid-code errors never reveal whether a code belongs to someone else (one generic message).
- Existing code comments are Roman-Urdu; follow that style. Cloud sandbox cannot push: finish with commands for Zoha to run.

## Review Focus

- Lower-case / spaced input ("kv5-a8f2x ") must still match (normalise).
- Double-click / two tabs redeeming the same code: only one booking gets it.
- Another parent's code, or Charlotte's code on another instructor's class: same generic rejection.
- Code applied to a free class or fundraiser: rejected.
- Booking expires unpaid or parent cancels pending booking: code becomes usable again; a PAID booking cancel does not restore it.
- Parent with several trials / cancelled trial: exactly one code / none.
- Booking creation fails after code claimed: code released.

---

### Task 1: Money helper + code generator (pure, tested)

**Files:**
- Create: `backend/utils/promoMath.js`
- Test: `backend/utils/promoMath.test.js`

**Interfaces:**
- Produces: `PROMO_PERCENT = 5`; `normalizeCode(input: any): string` (trim, uppercase, "" if not string); `generateCode(): string`; `applyPromo({ subtotal, commissionAmount, instructorEarning }, percent): { promoDiscountAmount, totalAmount, commissionAmount, instructorEarning }`.

- [ ] **Step 1: Write failing tests** in `promoMath.test.js` (`node:test` + `assert`): `applyPromo({subtotal:100,commissionAmount:15,instructorEarning:85},5)` → `{promoDiscountAmount:5,totalAmount:95,commissionAmount:14.25,instructorEarning:80.75}`; sibling case `{subtotal:180,commissionAmount:30,instructorEarning:150},5` → total 171, commission 28.5, instructor 142.5; invariant `commission + instructor === total` for both; `normalizeCode(" kv5-a8f2x ")==="KV5-A8F2X"`, `normalizeCode(undefined)===""`; `generateCode()` matches `/^KV5-[A-HJ-NP-Z2-9]{5}$/` and 200 generated codes are not all identical.
- [ ] **Step 2:** Run `cd backend && node --test utils/promoMath.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the four exports in `promoMath.js` (use `crypto.randomInt` for generateCode).
- [ ] **Step 4:** Re-run. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: promo math helpers`.

### Task 2: Models

**Files:**
- Create: `backend/models/PromoCode.js`
- Modify: `backend/models/Booking.js` (after `discountAmount`, ~line 141), `backend/models/Activity.js` (next to `siblingDiscount`, ~line 129)

**Interfaces:**
- Produces: `PromoCode` fields `code` (unique, String), `user` (ref User), `instructor` (ref User, same type as `Activity.instructor`), `percent` (Number, default 5), `sourceBooking` (ref Booking), `expiresAt` (Date), `status` (`"active" | "used"`, default active), `usedAt`, `usedOnBooking`, `emailedAt`; unique compound index `{user, instructor}`.
- Booking gets `promo: { code: String, percent: Number, discountAmount: Number, codeId: ObjectId }` (all optional).
- Activity gets `trialPromo: { enabled: { type: Boolean, default: false } }`.

- [ ] **Step 1:** Add the three schema changes exactly as above.
- [ ] **Step 2:** Run `cd backend && node -e "require('./models/PromoCode');require('./models/Booking');require('./models/Activity');console.log('ok')"`. Expected: `ok`.
- [ ] **Step 3:** Commit `feat: promo code models`.

### Task 3: Redeem service (claim / release) and use in createBooking

**Files:**
- Create: `backend/utils/promoService.js`
- Modify: `backend/controllers/bookingController.js` (destructure `promoCode` at ~line 41; pricing block ~lines 367-399; `Booking.create` ~line 424-470; wrap create failure)

**Interfaces:**
- Consumes: Task 1 `normalizeCode`, `applyPromo`, `PROMO_PERCENT`; Task 2 models.
- Produces: `promoService.checkCode(rawCode, userId, activity): Promise<{ ok: true, promo } | { ok: false, message }>` (read-only; used by preview endpoint); `claimCode(rawCode, userId, activity): same shape, but atomically flips status active→used via findOneAndUpdate with conditions {code, user, instructor: activity.instructor, status:"active", expiresAt:{$gt:now}}`; `attachBooking(codeId, bookingId)`; `releaseCode(codeId)`; `releaseCodeForBooking(bookingId)` (sets status active, clears usedAt/usedOnBooking where usedOnBooking = bookingId). Generic message for every failure: `"This promo code isn't valid for this class"`; only "expired" is distinguishable: `"This promo code has expired"`.

- [ ] **Step 1:** Implement `promoService.js` per Interfaces.
- [ ] **Step 2:** In `createBooking`, after `totalAmount` is computed: if `promoCode` provided and `activity.fundraiser?.enabled` is false and `totalAmount > 0`, call `claimCode`; on failure return 400 with its message. Apply `applyPromo` to override `totalAmount`, `commissionAmount`, `instructorEarning` (use `let`/new vars; keep `subtotal` as pre-promo). Add `promo: {code, percent, discountAmount, codeId}` to `Booking.create`. After create call `attachBooking`; if `Booking.create` throws, `releaseCode` then rethrow (use existing try/catch structure at ~line 421).
- [ ] **Step 3:** Run `node --check backend/controllers/bookingController.js backend/utils/promoService.js`. Expected: no output.
- [ ] **Step 4:** Add `backend/utils/promoService.test.js` using `node:test` with the model's `findOneAndUpdate` stubbed (replace `PromoCode.findOneAndUpdate` with a fake): asserts that `claimCode` passes `instructor`, `user`, `status:"active"` and an `expiresAt.$gt` in the filter, that a `null` result gives `{ok:false, message:"This promo code isn't valid for this class"}`, and that `" kv5-ab12c "` is normalised before the lookup. Run `node --test utils/promoService.test.js`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: redeem promo code in createBooking`.

### Task 4: Release code when an unpaid booking dies

**Files:**
- Modify: `backend/utils/releaseExpiredReservations.js` (after the atomic cancel succeeds), `backend/controllers/bookingController.js` `cancelBooking` (after `cancelled` is confirmed non-null, ~line 1520)

**Interfaces:** Consumes `promoService.releaseCodeForBooking(bookingId)`.

- [ ] **Step 1:** In both places call `releaseCodeForBooking(booking._id)` only when the booking being cancelled has `paymentStatus` of `"unpaid"` or `"failed"`; wrap in `.catch(console.error)` so cancellation never fails because of it. (Paid cancellations keep the code used.)
- [ ] **Step 2:** `node --check` both files. Expected: no output.
- [ ] **Step 3:** Commit `feat: release promo code on unpaid cancel/expiry`.

### Task 5: Issue + email codes after the trial

**Files:**
- Create: `backend/utils/issueTrialPromoCodes.js`
- Modify: `backend/utils/emailTemplates.js` (add + export `trialPromoCode({ parentName, code, percent, expiresAt, classTitle })` following `classReminderParent` layout helpers), `backend/server.js` (next to the `sendClassReminders` interval: `setInterval(issueTrialPromoCodes, 15*60*1000); issueTrialPromoCodes();`)

**Interfaces:** Consumes `sessionHasStarted({date, startTime}, now)` from `backend/utils/sessionTime.js`, `generateCode`, `PROMO_PERCENT`, `sendEmail`. Produces `issueTrialPromoCodes(): Promise<void>` with an `isRunning` guard like `sendClassReminders`.

- [ ] **Step 1:** Implement the job: find `Booking` with `status:"confirmed"`, `paymentStatus:"external"`, `totalAmount:0`, `sessionDate` in last 14 days; populate parent; load activity (cache) and skip unless `trialPromo.enabled` and not fundraiser; skip if `!sessionHasStarted({date: b.sessionDate, startTime: b.startTime})`; `PromoCode.create` (catch duplicate-key 11000 → skip silently, one code per user+instructor); then send the email and set `emailedAt`. Also retry any code with `emailedAt` unset and created in last 3 days.
- [ ] **Step 2:** `node --check` the three files. Expected: no output.
- [ ] **Step 3:** Add `backend/utils/issueTrialPromoCodes.test.js` with fake Booking/PromoCode/Activity modules injected (export a `makeIssuer(deps)` factory used by the default export). Cases: trial not yet started → no code; cancelled booking → no code; two trial bookings, same parent → one code; activity flag off → none; duplicate-key error → no second email. Run `node --test utils/issueTrialPromoCodes.test.js`. Expected: PASS.
- [ ] **Step 4:** Commit `feat: issue and email trial promo codes`.

### Task 6: Preview endpoint + enable script

**Files:**
- Create: `backend/routes/promoRoutes.js`, `backend/set-trial-promo.js`
- Modify: `backend/server.js` (`app.use("/api/promo", require("./routes/promoRoutes"));` beside the other routes)

**Interfaces:**
- Produces: `POST /api/promo/check` body `{ code, activityId }` (auth, `authorize("parent")`) → `{ success:true, percent }` or 400 `{success:false,message}`; `GET /api/promo/mine?activityId=` → `{ success:true, code, percent, expiresAt }` for the parent's active unexpired code usable on that activity, else `{success:true, code:null}`. Both rate-limited like `bookingLimiter` pattern. Script usage: `node set-trial-promo.js "<title word>" on|off` following `set-class-video.js` conventions (single match only, lists matches otherwise).

- [ ] **Step 1:** Implement routes using `promoService.checkCode`.
- [ ] **Step 2:** Implement script.
- [ ] **Step 3:** `node --check` all three files. Expected: no output.
- [ ] **Step 4:** Commit `feat: promo check endpoints and enable script`.

### Task 7: Checkout UI

**Files:**
- Modify: `frontend/src/pages/BookingPage.jsx` (state near other `useState`; summary block ~lines 1070-1100; reserve call ~line 611)
- Create: `frontend/src/utils/promoMath.js` (same `applyPromo` arithmetic, mirror of backend, for the preview total only)

**Interfaces:** Consumes the Task 6 endpoints and `estimatedTotal` (BookingPage ~line 566).

- [ ] **Step 1:** On mount of the checkout step, `GET /promo/mine?activityId=` and, if a code returns, prefill the box with an "Apply" prompt ("You have a 5% trial thank-you code").
- [ ] **Step 2:** Add "Have a promo code?" input + Apply button (calls `POST /promo/check`; on success store `appliedPromo = {code, percent}`; on failure show server message). Show line "Promo code (-5%)  -AED x" and total = `applyPromo(...).totalAmount`; Remove link clears it.
- [ ] **Step 3:** Include `promoCode: appliedPromo.code` in the `api.post("/bookings", ...)` body; if the booking is rejected for the code, show the message and clear `appliedPromo`.
- [ ] **Step 4:** Syntax check: run the TypeScript parser as used earlier (`ts.createSourceFile` parse of `BookingPage.jsx` and `utils/promoMath.js`, expect no diagnostics). Reveals only syntax; real check is Task 8.
- [ ] **Step 5:** Commit `feat: promo code box at checkout`.

### Task 8: Verify end to end and hand over

- [ ] **Step 1:** Run all tests: `cd backend && node --test utils/`. Expected: all PASS.
- [ ] **Step 2:** `node --check` every changed backend file. Expected: no output.
- [ ] **Step 3:** Write the handover for Zoha: git commands, then after deploy run `node set-trial-promo.js "Know Yourself" on`, then manual test: book Charlotte's trial → after class time check email → book a paid Charlotte class with the code (95 for 100) → confirm instructor payout + admin booking show discounted amounts; try the code on another instructor's class (rejected) and a second time (rejected).
