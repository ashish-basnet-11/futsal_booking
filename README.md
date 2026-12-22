# Futsal Booking

Book futsal courts on web and Android.

- `src/Futsal.Api`: the API, in ASP.NET Core (.NET 10) with EF Core and PostgreSQL
- `client`: the app, in React Native (Expo) with TypeScript, one codebase for web and Android

## Run the API

Only Docker is needed. `./dev` runs `dotnet` inside a container and starts Postgres (port 5434).

    ./dev run --project src/Futsal.Api     # http://localhost:5080
    ./dev test
    docker compose --profile tools down    # stop everything, keep the data

In development, the database is created and filled with sample data on startup.

## Run the app

Needs Node 24 (`client/.node-version`). With the API running, in a second terminal:

    cd client
    fnm use
    npm install
    npm run web                            # http://localhost:8081

### On an Android phone

Install Expo Go and join the same Wi-Fi as the computer. Start the API so the phone can reach it:

    ./dev run --project src/Futsal.Api --launch-profile phone

Then run `npm start` in `client` and scan the QR code. Only do this on a network you trust:
there is no login yet, so anyone on that network could use the API.

If the API is somewhere else, set `EXPO_PUBLIC_API_URL` before starting the app.

## Endpoints

| Method | Path | |
|---|---|---|
| GET | `/venues` | Venues and their courts |
| GET | `/courts/{id}/slots?date=2026-01-31` | Slots with price and availability |
| POST | `/bookings` | Hold a slot for 10 minutes: `{ "courtId": "...", "startsAt": "..." }` |
| GET | `/bookings/mine` | The player's bookings |

The booking endpoints take an `X-User-Id` header as a temporary stand-in for login.
The app refuses to start outside Development until real login replaces it.

## How double booking is prevented

1. A Postgres exclusion constraint (`ex_bookings_no_overlap`) rejects overlapping active bookings on a court.
2. Booking requests lock the court's row first, so simultaneous requests queue instead of deadlocking.
3. Unpaid holds expire after 10 minutes. Expired holds are released when someone next books that slot.

## Changing the tables

Edit `src/Futsal.Api/Data`, then:

    ./dev ef migrations add NameOfChange --project src/Futsal.Api --output-dir Data/Migrations
