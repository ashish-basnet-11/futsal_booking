# Project plan

Last updated: 23 December 2026

## The idea

Today one person pays for the futsal court, then chases everyone else for their share.
This app lets the whole team pay their own share before the booking is confirmed.

1. A player holds a slot and gets a link to share on WhatsApp or Messenger.
2. Each player opens the link and pays their share with eSewa or Khalti.
3. Everyone watches the lobby fill up live: "7 of 10 paid, 12 minutes left".
4. If everyone pays in time, the booking is confirmed. If not, the slot is released and
   those who paid get their money back.
5. If the team is short, they can open the lobby to nearby players: "need 2 more".

## How it makes money

- **Futsals pay a flat monthly fee.** Booking is free for players, and there is no cut of each booking.
- The first 2 or 3 futsals get a free trial, in return for honest feedback.
- **Each futsal connects its own Khalti or eSewa merchant account.** Players' money goes straight to the
  futsal, so we never hold it or pay it out.
- We collect the monthly fee ourselves at first, by QR or bank transfer. No billing code is needed yet.
- Maybe later: a fee for new customers the app brings in, or paid top spots in the list.

Why not a percentage: owners won't want to pay for regulars they already have, and could avoid it by taking
bookings by phone. A flat fee gives them no reason to keep bookings out of the app.

## Progress

- [x] **1. Booking API:** venues, slots, prices, 10-minute holds, no double booking
- [x] **2. App screens:** courts, slots and my bookings, in one codebase for web and Android
  - [ ] Try it on a real Android phone
- [ ] **Map home screen**
  - [x] Web: price pins for the chosen day and hour, nearest first, owners place their own pin
  - [ ] Android: the same map with `@maplibre/maplibre-react-native`, in a development build
- [ ] **3. Accounts**
  - [x] Player sign up, login and logout, on the API, web and Android code
  - [ ] Try login on a real Android phone
  - [x] Owners list a futsal, add courts and prices, and see each day's bookings
- [ ] **Ready for a trial with a real futsal**
  - [x] Futsals wait for an admin's approval before players see them
  - [x] Owners find their place by searching, and an admin can place the pin for them
  - [ ] Paste a Google Maps link instead, if owners ask for it
  - [x] Owners block hours for phone and walk-in bookings
  - [ ] Block the same hour every week, for regular teams
  - [x] Players cancel a hold
  - [x] Owners add photos, and admins can remove them
  - [ ] Keep photos in online storage once the app is hosted
- [ ] **4. Single payment**
  - [x] Pay at the futsal: the player asks, and the owner accepts or declines within 2 hours
  - [x] At most 3 unconfirmed hours for each player
  - [x] Khalti and eSewa in test mode, written from their documentation and tested with stand-ins
  - [ ] Pay once with the real Khalti and eSewa test servers
  - [ ] Each futsal connects its own merchant account
  - [ ] Tell owners about new requests, for example by SMS or notification
- [ ] **5. Split payment**
- [ ] **6. Live lobby**
- [ ] **7. "Need 2 more" players**
- [ ] **8. Release:** deploy the web app, then build an Android APK

Each step works on its own, so there is always something to show.

## The steps

### 3. Accounts
- Done: players sign up and log in. Web keeps the session in an httpOnly cookie, Android keeps its
  token in SecureStore. The `X-User-Id` header and the Player A/B switch are gone.
- Done: any account can list a futsal, which makes it an owner. Owners manage courts, hours and
  prices, and see the day's bookings.
- Done: owners block hours for phone and walk-in bookings, or a whole day. Blocks are rows in the bookings
  table, so the same database rule stops them from overlapping a player's booking.
- Later: opening past midnight. Closing time can be 11:30 PM at the latest for now.
- Later: forgotten passwords and confirming email addresses. Both need an email service.
- **Done when:** nobody can book, or see bookings, as someone else.

### 4. Single payment
- One person pays the full price, online or at the futsal. One test merchant is used for every futsal for now.
- Each futsal has its own merchant account. Its secret keys stay on the server, encrypted, and are never
  sent to the app.
- A futsal without a connected account can't take online payments.
- The server confirms every payment with the gateway. It never trusts the success page alone.
- Refunds are sent by hand for now. An admin sees a list of the payments that need one.
- **Done when:** a paid hold becomes a confirmed booking, and the same payment confirmed twice
  counts only once.

### 5. Split payment
- Add match lobbies, a share for each player, and a double-entry ledger.
- The shares are paid into the futsal's account, so refunds for a team that doesn't fill up come from there too.
- Shares must add up to the exact price. Rs 1,000 split 3 ways leaves paisa to assign.
- **Done when:** tests cover every case in the table below.

### 6. Live lobby
- SignalR sends updates to everyone in the lobby. The database stays the source of truth.
- **Done when:** two phones show the same lobby changing live, and catch up after losing connection.

### 7. "Need 2 more" players
- The host can open the empty places to other players.
- **Done when:** a stranger can find, join and pay for a place, and a full lobby can't be joined.

## The hard problems

These are the best parts to explain in an interview.

| Problem | Approach | Shows |
|---|---|---|
| Two people book one slot at once | Postgres exclusion constraint (done) | Concurrency |
| Two people pay for the last place at once | Reserve the place before payment starts | Concurrency |
| The gateway confirms one payment twice | Unique transaction ID, safe to repeat (done) | Idempotency |
| Time runs out while someone is paying | Check with the gateway, then confirm or refund (done) | Partial failure |
| Tracking every rupee | Double-entry ledger, entries never edited | Financial correctness |
| Updates on every phone | SignalR | Real-time systems |

## Decisions made

- **.NET, PostgreSQL and Expo:** .NET for the job market in Nepal, Postgres because it can block
  overlapping bookings itself, Expo for one web and Android codebase.
- **No blockchain here:** a court has one trusted owner, so a normal database fits better.
- **Money is stored in whole paisa**, and times in UTC but shown in Nepal time.
- **A monthly fee instead of a percentage**, with each futsal using its own merchant account. See
  [How it makes money](#how-it-makes-money).
- **An admin approves every futsal by hand**, because a visit proves more than an uploaded document.
- **iOS is skipped for now**, because distributing there needs a paid Apple developer account.

## Deploying for free

- Web app on Vercel, API on Render, database on Neon (Render's free databases expire after 30 days).
- Send the web app's API calls through its own address (a Vercel rewrite). The login cookie doesn't
  work reliably when the app and API are on unrelated addresses.
- Vercel rewrites may not carry SignalR's live connection, so check this before step 6.
- Behind a proxy every user seems to have the same address. Set up forwarded headers, or the login
  limit will be shared by everyone.
- Render's free API sleeps when idle, so show "Waking up the server" on a slow first load.

## Design

The day is drawn as a pitch: each mown stripe is an hour, from opening time at one goal line to
closing time at the other. Worn stripes are taken, and the ball rolls to the hour you choose.

- Everything else stays quiet. Orange is only for the main action and what is selected or held.
- Colours and fonts live in `client/src/lib/theme.ts`, and all text goes through `components/txt.tsx`.
- The font is Anek Latin (free licence, `client/assets/fonts/OFL.txt`): condensed for names, times
  and prices, normal width for reading.

The home screen works like a ride app: the map fills the screen, and a sheet asks when you want to play.

- Each pin shows the lowest price at the chosen hour, or "Full". The selected pin is orange.
- The map is only extra. If it can't load, the list in the sheet still does everything.
- Files ending in `.web.tsx` hold the web map. The same name without `.web` is what phones get.

## Still to decide

- What proof do paid futsals need? Perhaps business registration or PAN, and a merchant account in the same name.
- How much is the monthly fee? Ask owners before setting it.
- How easily can a small futsal get a Khalti or eSewa merchant account, and what does it cost?
- What happens when a futsal stops paying? Bookings already made should still count.
- Do players who asked to pay at the futsal turn up? If not, limit those who often don't.
- Can we refund through a futsal's own account, and do the sandboxes support it? In-app credit is harder when
  each futsal holds its own money.
- How long does a team get to pay? The current 10-minute hold is probably too short for 10 people.
- What stops someone from blocking slots with lobbies that never fill? Perhaps the host pays first.
- Can the host pay for the missing shares when time is nearly up?

## Outside the code

- [ ] Ask the staff at my usual futsal how they handle bookings, no-shows and advance payments.
- [ ] Ask 3 nearby owners how they take bookings, how many hours stay empty, and what they'd pay to fill them.
- [ ] Before charging anyone, ask an accountant about registering a business and tax.
- [ ] surakshya-pay: tie the login proof to the user, then improve the README with a diagram,
      screenshots and a short screen recording.
- [ ] Pin the four strongest projects on GitHub and add screenshots to each.
