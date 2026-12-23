# Futsal Booking

Book futsal courts on web and Android.

- `src/Futsal.Api`: the API, in ASP.NET Core (.NET 10) with EF Core and PostgreSQL
- `client`: the app, in React Native (Expo) with TypeScript, one codebase for web and Android

See [the project plan](docs/plan.md) for what's done and what's next.

## Run everything

Only Docker is needed:

    docker compose up          # Ctrl+C stops it
    docker compose down        # remove the containers, keep the data

Open http://localhost:8081. The API is on http://localhost:5080 and Postgres on port 5434. The first
start takes a few minutes to download everything. Code changes to the API and the app show up by themselves.

In development, the database is created and filled with sample data on startup. You can log in as
`player.a@example.com`, `player.b@example.com`, `owner@example.com` or `admin@example.com`; their password is in
[DevSeed.cs](src/Futsal.Api/Data/DevSeed.cs).

If your Linux user ID isn't 1000, put `DEV_UID` and `DEV_GID` (from `id -u` and `id -g`) in a `.env` file.

## Run the tests

`./dev` runs `dotnet` inside a container, so .NET doesn't have to be installed:

    ./dev test

## Run the parts separately

Useful for a phone, or for a debugger. Stop `docker compose up` first, because it uses the same ports.

    ./dev run --project src/Futsal.Api     # the API

The app needs Node 24 (`client/.node-version`). In a second terminal:

    cd client
    fnm use
    npm install
    npm run web

### On an Android phone

Install Expo Go and join the same Wi-Fi as the computer. Start the API so the phone can reach it:

    ./dev run --project src/Futsal.Api --launch-profile phone

Then run `npm start` in `client` and scan the QR code. Only do this on a network you trust:
the connection isn't encrypted, so others on it could read what you send, including passwords.

If the API is somewhere else, set `EXPO_PUBLIC_API_URL` before starting the app.

## The map

The web app draws its map with [MapLibre](https://maplibre.org) and free tiles from
[OpenFreeMap](https://openfreemap.org), which need no key or card. The credits on the map are required,
so keep them visible. To use another provider, set `EXPO_PUBLIC_MAP_STYLE` to its MapLibre style address.

Owners find their futsal by searching. The API asks [Photon](https://photon.komoot.io), which searches
OpenStreetMap data. Its free public server is for light use and has no guarantees, so searches are limited
and remembered for a day. For a real launch, run your own Photon or use a paid provider: `Places__Url` sets
the address of any Photon server.

The Android app shows the same futsals as a list for now. Its map needs a development build, because
Expo Go doesn't include MapLibre. "Near me" works out distances on the device and never sends them to our API.

## Test payments

Development uses the test servers of both gateways, so no real money moves. One merchant account is used for
every futsal for now.

- **eSewa** works without setup, with eSewa's shared test merchant `EPAYTEST`.
- **Khalti** needs your own test key. Create a test merchant at
  [Khalti's test dashboard](https://develop-admin.khalti.com/#/join/merchant), copy its live secret key, and put
  it in a `.env` file next to `compose.yaml`. Git ignores that file. Then restart.

      KHALTI_SECRET_KEY=your_test_key

Until its key is set, a gateway isn't offered to players.

If their test servers can't be reached, practice payments let you try the whole flow without them. Our own
page with "Pay" and "Cancel" takes their place. It proves nothing about the real gateways:

    docker compose -f compose.yaml -f compose.practice.yaml up -d    # on
    docker compose up -d --remove-orphans                            # off again

In production, set `Payments__PublicUrl` to the API's own address, because gateways send players back to it.
Also set `Payments__Khalti__Url` and `Payments__Khalti__SecretKey`, and for eSewa `Payments__Esewa__FormUrl`,
`StatusUrl`, `ProductCode` and `SecretKey`.

## Endpoints

| Method | Path | |
|---|---|---|
| GET | `/venues` | Approved venues, their courts and their place on the map |
| GET | `/courts/{id}/slots?date=2026-01-31` | Slots with price and availability |
| GET | `/slots?date=2026-01-31` | The same for every court at once |
| POST | `/auth/register` | Create an account and log in |
| POST | `/auth/login` | Log in |
| POST | `/auth/logout` | End this login |
| GET | `/auth/me` | Who is logged in |
| POST | `/bookings` | Hold a slot for 10 minutes: `{ "courtId": "...", "startsAt": "..." }` (login needed) |
| GET | `/bookings/mine` | Your bookings (login needed) |
| POST | `/bookings/{id}/cancel` | Give up a hold, so others can book the hour (login needed) |
| POST | `/bookings/{id}/pay-at-futsal` | Ask to pay on arrival: `{ "phone": "..." }`. The owner has 2 hours to accept |
| GET | `/payments/gateways` | Which gateways are set up |
| POST | `/bookings/{id}/payments` | Start paying online: `{ "gateway": "Khalti", "client": "Web" }`. Answers with the page to open |
| POST | `/payments/{id}/check` | Ask the gateway how a payment went |
| GET | `/payments/{id}/return/web` or `/phone` | Where gateways send the player back to |
| GET | `/places?q=royal futsal` | Look up a place in Nepal by name (login needed) |
| GET, POST | `/owner/venues` | Your futsals, or list a new one |
| PUT | `/owner/venues/{id}` | Change its name, address, map pin or hours |
| POST | `/owner/venues/{id}/photos` | Add a photo: the request body is the JPEG, PNG or WebP file |
| PUT | `/owner/venues/{id}/photos` | Put its photos in order, the cover first: `{ "photoIds": [...] }` |
| DELETE | `/owner/photos/{id}` | Remove a photo |
| GET | `/photos/{id}/small` or `/large` | The photo itself |
| POST | `/owner/venues/{id}/courts` | Add a court with its prices |
| PUT | `/owner/courts/{id}` | Change a court and its prices |
| GET | `/owner/venues/{id}/schedule?date=2026-01-31` | Who has booked that day, and which hours are free |
| POST | `/owner/venues/{id}/blocks` | Take hours off sale, for phone bookings or a closed court |
| DELETE | `/owner/blocks/{id}` | Put a blocked hour back on sale |
| GET | `/owner/requests` | Players waiting for an answer about paying at the futsal |
| POST | `/owner/bookings/{id}/accept` or `/decline` | Answer one, or call off an accepted one |
| GET | `/admin/venues?status=Pending` | Futsals to review (admins only) |
| GET | `/admin/venues/{id}` | One futsal with its owner, past decisions and look-alikes |
| PUT | `/admin/venues/{id}/pin` | Place or move its map pin |
| POST | `/admin/venues/{id}/review` | Approve, reject or suspend it |
| DELETE | `/admin/photos/{id}` | Take down a photo |
| GET | `/admin/refunds` | Payments that have to be sent back |
| POST | `/admin/refunds/{id}/done` | Record that the money was sent back |

Any account can list a futsal, which makes it an owner account. Owners only reach their own futsals:
anyone else's answers "not found".

## How futsals are approved

1. A new futsal is `Pending`. Its owner can set it up, but players can't see or book it.
   The map pin is optional at this point, because an admin can place it. Approval needs one.
2. An admin checks that it exists and who runs it, then approves or rejects it. Every decision is kept,
   with who made it, how they checked, and a copy of the details they saw.
3. If the owner later changes the name or address, or moves the pin over 200 m from what was approved,
   it goes back to `Pending`.
4. An admin can suspend a futsal. That stops new bookings and keeps the existing ones.

Admin rights are only given on the server, never in the app. Create an account first, then:

    ./dev run --project src/Futsal.Api -- make-admin you@example.com

`remove-admin` takes them away again. In development, `admin@example.com` is a sample admin.

## How photos are kept

1. A futsal can have 5 photos of up to 15 MB each. New ones show straight away, and admins can remove them.
2. The API reads the picture and saves two new, smaller JPEGs. The original isn't kept, and hidden details
   such as where it was taken are never copied.
3. The files are in the folder set by `Photos__Folder`, which is `data/photos` in development. Many free hosts
   wipe their disk on every restart. For those, write another `IPhotoStore` that uses online storage.
4. Back up that folder together with the database, because the database only knows the photos' ids.

## How login works

1. Logging in creates a random token that lasts 30 days. The database only stores a hash of it, so
   a leaked database can't be used to log in. Passwords are stored as slow, salted hashes.
2. The web app gets the token in an `httpOnly` cookie that scripts can't read. The phone app gets it
   in the response and keeps it in the device's encrypted storage.
3. Logging out deletes the token on the server, so a stolen copy stops working too.
4. Login and sign up allow 10 tries a minute from one address, to slow down password guessing.

## How double booking is prevented

1. A Postgres exclusion constraint (`ex_bookings_no_overlap`) rejects overlapping active bookings on a court,
   and the hours an owner blocked.
2. Booking requests lock the court's row first, so simultaneous requests queue instead of deadlocking.
3. Unpaid holds expire after 10 minutes. Expired holds are released when someone next books that slot.
4. A player can have 3 unconfirmed hours at a time, so nobody can block a whole evening.

## How payments are kept safe

1. The amount comes from the booking on the server, never from the app.
2. A booking is only confirmed after our server asks the gateway and it answers "paid", with the right amount.
   What the browser brings back from the payment page is ignored.
3. Every payment is settled once. The booking and payment are locked first, so asking again changes nothing.
4. Every minute the server asks about unfinished payments, for players who paid and closed the page.
5. Starting a payment keeps the hour for 10 more minutes, up to 30 in total.
6. If the money arrives after that, the booking is still confirmed when the hour is free. Otherwise, or if someone
   paid twice, it's listed for an admin to refund by hand in the gateway's dashboard.

## Changing the tables

Edit `src/Futsal.Api/Data`, then:

    ./dev ef migrations add NameOfChange --project src/Futsal.Api --output-dir Data/Migrations
