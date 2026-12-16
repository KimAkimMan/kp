# SIPANTAU WASKIM

Sistem Informasi Penyimpanan Data dan Pemantauan Kegiatan PSU

“Data Tersimpan, Progres Terpantau”

Platform terpadu penyimpanan data teknis dan pemantauan target capaian fisik, realisasi lapangan, pagu, dan penyerapan anggaran PSU Dinas PKPP Kabupaten Kuningan.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Backend API

The backend uses a modular route-service-repository architecture. Protected
routes use the signed JWT `kp_session` HTTP-only cookie created by
`POST /api/auth/login`. Login also returns the same JWT as `data.accessToken`
for API clients that need to store it outside the browser cookie.

Required environment variables:

- `DATABASE_HOST`
- `DATABASE_PORT` (default `3306`)
- `DATABASE_USER`
- `DATABASE_PASSWORD`
- `DATABASE_NAME`
- `JWT_SECRET` (minimum 32 characters; use a high-entropy production secret)
- `APP_ORIGIN` (recommended for CSRF origin validation, for example
  `https://example.com`)

Idempotency and login rate limiting use bounded in-memory stores; no Redis
service or additional environment variables are required. Run the application
as a single server instance: these protections are not shared across instances
and their state is cleared when the process restarts. Login rate limiting
blocks after five failures for one hour, keyed by client IP and email. If the
application later scales to multiple instances, use a shared store before
enabling that deployment model.

The readiness endpoint requires all required environment variables and a
reachable database:

- `GET /api/health` checks that the application is running.
- `GET /api/ready` checks configuration and database connectivity.

List endpoints use global pagination:

```text
?page=1&pageSize=25
```

The maximum page size is 100. Mutating API requests with an `Origin` header
must match `APP_ORIGIN`.

Core endpoints:

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST /api/users`, `GET/PATCH/DELETE /api/users/:id`
- `GET/POST /api/programs`, `GET/PATCH/DELETE /api/programs/:id`
- `POST /api/programs/:id/claim`, `/progress`, `/costs`, and `/complete`
- `GET/POST /api/surveys`, `GET/PATCH/DELETE /api/surveys/:id`
- `POST /api/surveys/:id/verify` and `/convert`
- `GET/POST /api/advice`, `GET/PATCH/DELETE /api/advice/:id`
- `GET /api/reports/summary`
- `GET /api/health`, `GET /api/ready`

Apply database changes with `npx prisma migrate deploy`, followed by
`npx prisma generate`.

For a development database, run the idempotent seed after applying migrations:

```bash
npm run db:seed
```

The seed creates `admin@kp.local`, `operator@kp.local`, and
`pimpinan@kp.local`. All three use the development password
`Password123!`. Do not use these credentials outside local development.

API documentation is available at:

- OpenAPI JSON: `/api/openapi`
- Swagger UI: `/api/docs`

Run backend unit tests with `npm test` or use `npm run test:watch` during
development.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deployment with Node.js

Run this application as one persistent Node.js 24 process using `npm run build`
and `npm start`. TiDB Cloud and Cloudflare R2 remain the database and file storage.
See [the deployment guide](docs/DEPLOY_NODE.md) for GitHub deployment, environment
variables, health checks, and connecting the Cloudflare domain.
For the alternative Ubuntu 22.04 VPS setup with local MySQL and Caddy, see the
[VPS setup instructions](docs/DEPLOY_NODE.md#alternatif-vps-ubuntu-2204-dengan-mysql-lokal-dan-caddy).
