# FleetPulse — Real-Time Logistics Intelligence Platform

**Live demo:** https://fleetpulse-web-19tw.onrender.com  
Demo admin: `admin@fleet.demo` / `demo1234` (simulated data only; the first load may be slow)

Admin web dashboard and Android driver app sharing one API and database. **All data is simulated.**

![Dashboard (map tiles did not load in the offline capture environment)](docs/dashboard.png)

## Features
- Admin: KPIs, status mix, vehicle map, deliveries, incidents (refreshes every 4 s)
- Driver: login, assigned deliveries, status updates, incident reports (refreshes every 5 s)
- Role-based signed tokens, validated status transitions
- Delay risk: logistic regression (distance, rush hour, rain) fitted on simulated history

## Architecture
React + TypeScript (`web/`) and Expo (`mobile/`) → FastAPI (`backend/`) → SQLite

## Run
    cd backend && pip install -r requirements.txt && uvicorn app:app --host 0.0.0.0
    cd web && npm install && npm run dev
    cd mobile && npm install && npm run android

On a physical phone (Expo Go, same Wi-Fi): `EXPO_PUBLIC_API_URL=http://<computer-ip>:8000 npm start`

Demo password `demo1234`: `admin@fleet.demo` (web); `asha@`, `ravi@`, `meera@fleet.demo` (mobile).

## Tests
`cd backend && pytest` · `cd web && npm test && npm run build` · `cd mobile && npm run typecheck`

## Limitations
- Vehicle positions are fixed demo points, not GPS. Map tiles need internet (OpenStreetMap).
- Polling, not WebSockets. SQLite only; PostgreSQL is not implemented.
- The delay model is illustrative; its accuracy has not been evaluated.
- Demo security only: public passwords and default secret (`FLEET_SECRET` overrides), open CORS, no rate limiting.
- Tokens are kept in memory, so reloading signs you out.
- Mobile has no automated UI tests and has not been run on a device or emulator. No APK is included.
