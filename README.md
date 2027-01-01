# Smart Banking Management System

A BCA final-year learning project that simulates digital banking workflows. Every account, rupee balance, transfer, bill payment, OTP and support ticket is fictional. It must not be used for real banking.

## Implemented modules

- Session-based registration, login, logout, profile update and password reset
- Fictional savings account dashboard, account status and transaction filtering/pagination
- OTP-verified fictional transfers with expiry, attempt limits, database transactions and duplicate-request protection
- Beneficiary add, edit, delete and selection in the transfer form
- Fictional bill payments for electricity, mobile, broadband, gas and insurance
- CSV export and dashboard activity summaries by month/category
- Support-ticket creation and per-user ticket history
- Role-protected admin panel for users, account blocking/unblocking and ticket-status updates

## Technology

HTML, CSS and browser JavaScript frontend; Node.js/Express backend; MySQL 8 database; bcrypt password hashing; server-side sessions; Helmet, CORS and rate limiting.

## Run locally

1. In `server`, run `npm install`.
2. Copy `server/.env.example` to `server/.env`, then set a private `SESSION_SECRET` and your local MySQL credentials. Never commit this file.
3. For a new database, run `server/sql/schema.sql` in MySQL. For an existing database, run `npm run migrate` from `server`.
4. Optionally set `ADMIN_EMAIL` in `.env`, register that email, then run `npm run migrate` again to give it the `admin` role.
5. Run `npm start` in `server` and serve the project root with a static server at an origin listed in `FRONTEND_ORIGINS` (for example `http://localhost:5500`).
6. Open `pages/homepage.html` through that static server.

Run `npm test` in `server` for utility tests. See [server/TESTING.md](server/TESTING.md) for the manual functional checklist.

## Database tables

`users`, `accounts`, `transactions`, `transfer_requests`, `transfer_challenges`, `beneficiaries`, `bill_payments`, `support_tickets` and `password_reset_tokens`.

## Demo limitations

- Transfers and password resets use six-digit OTPs delivered through local temporary JSON files in development; no SMS or email is sent. The page shows the folder/file to open on the API server computer. OTP values are not returned in API responses or printed to the console.
- OTP files live outside the web root in the operating system temp folder (`smart-bank-otps-<project-id>`). Each challenge has a separate file containing its purpose, request ID, OTP and expiry. Files are removed on success, replacement, or attempt exhaustion; expired files are cleaned while the server runs and after restart. Database hashes remain the source of truth for verification.
- Both flows use `OTP_TTL_MINUTES` (default 5) and `OTP_MAX_ATTEMPTS` (default 5). Run `npm run migrate` from `server` before using password-reset OTPs with an existing database. The previous reset-token API is replaced by `{ requestId, otp, newPassword }`.
- Temp-file OTP issuance is disabled in production because no delivery provider is connected.
- No real bank, card, biller, investment, payment gateway or customer-support system is connected.
- The biller account is a local fictional ledger account created by the app.
