# Changelog
## ENITIN migration
- Rebranded from Doveeys Kitchen to ENITIN (white / gold #C9A227 / black palette, text wordmark, icons, share image, emails, PDF reports, charts). Layout, features, routes and API contracts unchanged. Internal identifiers kept on purpose: `dk_session` cookie, `dk-theme` and `dovey-cart` localStorage keys, so sessions, theme and carts behave exactly as before.
- Paystack: transactions are initialised with `subaccount` from `PAYSTACK_SUBACCOUNT_CODE`; checkout is blocked server-side when it is missing or invalid.
- Admin: Settings > Payout account (OWNER only): Paystack bank list, `GET /bank/resolve` verification, name comparison, confirmation, masked display, owner email via the existing Nodemailer service (`ENITIN_OWNER_NOTIFICATION_EMAIL`).
- No database migration: the payout account is stored in the existing `SiteSetting` table under key `payout.account`.
- New endpoints (admin, authenticated, OWNER only): `GET/PUT /api/admin/settings/payout`, `GET /api/admin/settings/payout/banks`, `POST /api/admin/settings/payout/verify`.
## Admin completion + SEO
- Administrator dashboard: overview with charts and date filters, orders (search, filters, detail, status, refund records), meals (CRUD, litre options, images, categories, reorder, archive), customers, analytics, reports, settings (business, email, payments, delivery and zones, reports, FAQs).
- Admin APIs, PDF reports with cron, idempotent sending, Cloudinary upload.
- SEO: metadata, JSON-LD, sitemap, robots, manifest, icons, share image, category pages, server-rendered product pages, developer credit.
- Fixes: storefront tracking page failed `next build` (synchronous params); auth pages passed functions to a client component; TypeScript pinned to 5.9 (Next 15 does not support TS 7); brand spelling corrected to DOVEEYS KITCHEN; settings keys `business.owner` split into `business.ownerName`/`ownerBio`.
- API contract: unchanged for customer endpoints. `GET /api/public/config` now also returns `theme`, and `owner` is `{name,bio}`.
## Customer API
Public catalogue, config, delivery quote, order creation with Paystack, verification, webhook, tracking, order emails, order status endpoint.
## Auth
Admin authentication, two-account lock, sessions, password reset, rate limiting.
## Foundation
Schema, configuration layer, design tokens, utilities.
