# StreamHub backend and local quarantine upload

This is a separate local StreamHub stack. It does not connect to or migrate the public AURORA database. The existing Phase 2 authentication checkpoint remains early-stage: its tests use in-memory Prisma/Redis substitutes; live PostgreSQL/Redis, SMTP and Google OAuth have not been verified here.

## Requirements and startup

Use Node.js 22+, npm, and Docker Compose v2. Run commands from this `backend/` directory. The compose file starts a new PostgreSQL database, Redis, Mailpit, private MinIO storage, API and the local frontend. Local credentials below are disposable development values only.

```sh
cp .env.example .env
npm ci
npm run generate
npm run validate
docker compose up --build -d
npx prisma migrate deploy
```

Open the frontend at `http://localhost:5173`, Swagger at `http://localhost:3001/api/docs`, Mailpit at `http://localhost:8025`, and the MinIO console at `http://localhost:9001`. PostgreSQL and Redis are bound only to loopback on ports 5432 and 6379; object storage is bound to loopback on 9000. The storage-init service attempts to configure a private bucket with browser CORS and lifecycle rules. MinIO support varies by build; verify the browser preflight and read the lifecycle policy back before any browser upload. No public-read policy is created.

The compose project uses a dedicated `streamhub` database with a local password. The migration command above applies only to the compose service because `DATABASE_URL` in the API container points to `postgres`, never the public AURORA database. To create the first local account, submit `POST /api/v1/auth/register`, then open Mailpit and use the verification token in the email to call `POST /api/v1/auth/verify-email`. Login at `POST /api/v1/auth/login`; the API returns a short-lived access token and a refresh cookie. This backend checkpoint has no supported production account UI or guaranteed email verification page.

## Run tests and checks

```sh
npm run build
npm test
npx prisma validate
npx prisma migrate status
```

Tests include unit and mocked HTTP auth scenarios plus upload input/completion validation. They do not prove a real PostgreSQL/Redis/SMTP/S3 integration. `docker compose ps` reports local service health. To inspect only quarantined objects, use the MinIO console or a local S3 client; never make the bucket public.

## Upload setup

`S3_ENDPOINT` is the API's internal storage endpoint. `S3_PUBLIC_ENDPOINT` is used only to sign browser part requests and must resolve from the user's browser. `S3_BUCKET` must be private. Production values must use HTTPS. Configure object-store CORS for only the deployed frontend origin, methods `PUT`/`HEAD`, request headers required by the signed part upload, and expose `ETag`. Never expose S3 credentials to browser code. Set `APP_ORIGIN` to the exact frontend origin and configure strict API CORS to that same origin.

The frontend reads `STREAMHUB_API_ORIGIN` (see the repository-root `.dev.vars.example`) for both its auth and upload proxy. Local Mac testing must set `http://localhost:3001`; isolated Compose injects `http://api:3000` on its private container network. If the variable is missing or points to the local AURORA port or known AURORA backend, the proxy fails closed with `503 STREAMHUB_API_NOT_CONFIGURED`; it never falls back to another authentication service. The account token must be issued by this same StreamHub API.

The API validates extension, declared media type, file-size limits, exact part count, part order, immutable per-part SHA-256 fingerprints, storage-verified part checksums, ETags, part sizes and completed object size. The fingerprint prevents resuming an existing part with a same-size replacement file. It does not inspect file magic bytes, scan malware, run copyright checks, transcode, or publish. Quarantine objects remain private. Before any processing or publication, a later phase must inspect actual media contents in an isolated worker, perform malware/content/rights workflows, and explicitly transition the video status. There is no public playback endpoint for quarantine keys.

An abandoned multipart session is marked failed when its status is next read after expiry; MinIO's bucket lifecycle aborts incomplete uploads after one day. Cancel requests abort active multipart uploads. Session rows are retained for audit and are not automatically deleted. Completed objects are retained by default: the lifecycle expires only objects that an operator explicitly tags `streamhub-cleanup=eligible`, after 180 days. Do not apply that tag until the database confirms that the object is not active or retained. For a reviewed object, the operator can opt it into the policy with `aws --endpoint-url http://localhost:9000 s3api put-object-tagging --bucket streamhub-quarantine --key 'quarantine/OWNER/VIDEO/OBJECT.mp4' --tagging 'TagSet=[{Key=streamhub-cleanup,Value=eligible}]'`. Production object storage must configure and verify equivalent rules. No application code automatically tags or deletes completed objects.

## Google OAuth and SMTP

For local Google OAuth, create a Google Web OAuth client with callback `http://localhost:3001/api/v1/auth/google/callback`, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `API_ORIGIN`. For local mail, Compose uses Mailpit at `mailpit:1025`; no external SMTP credentials are needed. Production SMTP values are placeholders and must be supplied through a secret manager. Never commit a filled `.env`.

## Known limits

This checkpoint has not been security-audited or integrated against live services in this workspace. It has no virus scanner, MIME magic-byte validation, transcoder, HLS, public playback, publishing, account UI, or scheduled cleanup worker for database session rows. Run only with disposable local content until PostgreSQL, Redis, MinIO, auth origin, race/retry behavior and browser uploads have passed real integration testing.
