# RIS NextGen LMS — Backend (`Express + TypeScript + MongoDB`)

Standalone REST API & LMS engine for **RIS NextGen**, powering JWT HTTP-only auth & Admin TOTP/Email MFA, Google/MX email validation, multi-currency Razorpay checkout & webhooks, Course Workspace endpoints, HMAC-signed protected video streaming, and Swagger API documentation (`/api/docs`).

## Quick Start
```bash
cp .env.example .env
npm install
npm run bootstrap:prod   # Clean production MongoDB setup (Settings, Categories & SuperAdmin)
npm run dev
```

## Useful Scripts
- `npm run build` / `npm start` — Compile TypeScript & start production server
- `npm test` — Run integration tests against MongoDB
- `npm run bootstrap:prod` — Initialize production database with zero demo data (requires `ADMIN_INITIAL_PASSWORD`)
- `npm run clean:mock` — Remove dev demo students/payments/placeholder videos from MongoDB
- `npm run migrate` — Migrate legacy database schemas safely
