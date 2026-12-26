# Bubbaroo backend (NestJS + Postgres)

REST API for the Bubbaroo app, the WhatsApp assistant, the daily 7 AM message, subscriptions (via RevenueCat) and community moderation.
Full launch steps are in `LAUNCH_GUIDE.md` (in the mobile package, `docs/`).

## Run it on your computer
1. Node 20.6 or newer. Create a free Neon database, run `schema.sql` and then `seed_journey.sql` in its SQL editor.
2. `cp .env.example .env` and fill at least `DATABASE_URL`, `JWT_SECRET`, `ADMIN_TOKEN`, `REVENUECAT_WEBHOOK_AUTH`, `META_APP_SECRET`, `WA_VERIFY_TOKEN`. Leave the rest empty to try the app (AI, email and WhatsApp calls simply fail quietly).
3. `npm install && npm run dev` (starts on http://localhost:3000). Try http://localhost:3000/legal/privacy.

## Deploy (Render or any Node host)
Build `npm install && npm run build`, start `npm start`, health check `/health`, set the variables from `.env.example` in the host's dashboard. HTTPS is required for the webhooks. Run **one** instance.

## What is in it
| Area | Endpoints |
|---|---|
| Accounts | `POST /auth/register` (needs consent), `/auth/login`, `GET /auth/me`, `POST /auth/whatsapp/send-otp`, `/auth/whatsapp/verify` |
| Journey | `GET /journey` (reviewed content only, unless `SHOW_DRAFTS=true`) |
| Community | `GET /community/groups`, `/community/posts` (non-subscribers get a 5-post, 120-character preview), `/community/posts/:id`, `POST` posts, comments, report |
| Account | `PATCH /account/profile`, `POST /account/whatsapp` (on/off), `POST /account/block/:id`, `DELETE /account` |
| Subscriptions | `POST /billing/revenuecat` (RevenueCat webhook) |
| WhatsApp | `GET/POST /whatsapp/webhook` (chat, RECIPE, STOP, START), daily 7 AM IST message |
| Legal | `/legal/privacy`, `/legal/terms`, `/legal/delete-account`, `/health` |
| Moderation | `GET /admin/queue`, `POST /admin/posts/:id/approve|remove`, `/admin/users/:id/ban`, `/admin/run-daily` (header `x-admin-token`) |

## Rules built in
- WhatsApp messages go only to parents who are subscribed, have a verified number, consented at sign-up, and have not said STOP.
- Daily messages use only rows marked `reviewed = true`; no reviewed content means no message.
- The AI never gives medicine doses, sends red-flag symptoms to a doctor, is limited to 30 replies per parent per day, and remembers only the last few messages for 2 days (chat history is deleted after 30 days).
- Posts that look like medicine doses are held for review; three different reporters hide a post until a moderator checks it.
- The server needs a payment-free path to test: set `subscribed = true` on a user in the database.

## Tests that were run on this code
Against a real Postgres: 60 API checks (sign-up rules, access gating, reports, blocking, OTP, WhatsApp webhook signature, STOP/START, duplicate delivery, RevenueCat events, profile, legal pages, admin, account deletion) and a daily-message/chat-memory check with the network stubbed. The AI, WhatsApp, email and store calls themselves have **not** been exercised against the real services.
