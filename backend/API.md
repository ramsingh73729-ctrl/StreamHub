# StreamHub API — Phase 4A upload foundation

Successes use `{ "data": ... }`; failures use `{ "error": { "code": "...", "message": "..." } }`. Paths begin `/api/v1`. Auth endpoints share an IP-based Redis rate limit of 20 requests per minute, including `GET /auth/me`. Auth POSTs require an `Origin` exactly matching `APP_ORIGIN`. This is an early implementation and has not passed a security review or integration test.

| Method and path | Body | Auth | Success |
|---|---|---|---|
| GET `/health/live` | none | public | 200 `{data:{status:"ok"}}` |
| GET `/health/ready` | none | public | 200 `{data:{status:"ok",database:"ok",redis:"ok"}}`; 503 on dependency failure |
| GET `/auth/google` | none | public | 302 to Google; state cookie and PKCE |
| GET `/auth/google/callback` | query: `state`, `code` | state cookie | 302 to frontend callback; refresh cookie |
| POST `/auth/register` | `{email,password,displayName}` | public | 202 `{data:{message}}` |
| POST `/auth/verify-email` | `{token}` | public | 200 `{data:{message}}` |
| POST `/auth/login` | `{email,password}` | public | 200 `{data:{accessToken,user}}` and refresh cookie |
| POST `/auth/refresh` | none | refresh cookie | 200 `{data:{accessToken,user}}` and rotated refresh cookie |
| POST `/auth/logout` | none | refresh cookie | 200 `{data:{message}}` |
| POST `/auth/logout-all` | none | bearer token | 200 `{data:{message}}` |
| POST `/auth/forgot-password` | `{email}` | public | 202 `{data:{message}}` |
| POST `/auth/reset-password` | `{token,password}` | public | 200 `{data:{message}}` |
| GET `/auth/me` | none | bearer token | 200 `{data:{user}}` |

Email is trimmed, normalized to lowercase and validated; password length is 12–256 characters, display name 1–80 characters, and opaque tokens 32–256 characters. Unknown body properties are rejected. Expected error statuses include 400 (invalid input or token), 401 (invalid credentials/session), 403 (invalid Origin), 429 (rate limit) and 503 (health dependency unavailable). An error example is `{ "error": { "code": "REQUEST_ERROR", "message": "Invalid request" } }`.

Swagger is `/api/docs`; generated documentation includes auth request schemas and common error examples, and representative success/error responses. Google OAuth and role guards are implemented but have not been verified against real Google, PostgreSQL, Redis or SMTP. Test mail URLs point to future frontend routes and cannot complete the flow through a UI yet.

## Upload and draft endpoints

All routes below use `/api/v1`. Auth is required with a StreamHub bearer access token. Cookie-authenticated state-changing requests must include the exact configured `Origin`; the app also requires `Origin` on these mutations. Upload controller calls share a Redis per-user limit of 30 requests per minute. Mutations return the common `{data: ...}` envelope; errors use `{error:{code,message}}`.

| Method and path | Request | Success | Expected errors |
|---|---|---|---|
| GET `/uploads/channels` | none | `200 {data:[{id,name,handle}]}` | 401, 429, 503 |
| POST `/uploads/channels` | `{name,handle}`; name 1–80 chars, handle 3–30 lowercase URL-safe chars | `201 {data:{id,name,handle}}` | 400, 403, 409, 429 |
| POST `/uploads/sessions` | `{channelId,filename,size,contentType,title,description}`; owned channel UUID, 1–240 filename, positive integer bytes <= `UPLOAD_MAX_BYTES`, MP4/WEBM/MOV extension must match declared type, title 1–100, description <=5000 | `201 {data:{sessionId,videoId,status,partSize,partCount,expiresAt}}` | 400, 403, 429, 503 |
| GET `/uploads/sessions/{sessionId}` | UUID path | `200 {data:{sessionId,videoId,status,expectedSize,partSize,partCount,expiresAt,parts:[{partNumber,etag,size,checksumSha256}],fingerprints:[{partNumber,sha256}]}}` | 401, 404 (also masks other owners), 429, 503 |
| POST `/uploads/sessions/{sessionId}/parts` | `{partNumber,sha256}`; integer from 1 to expected count (max 10,000), lowercase 64-character SHA-256 hex | `200 {data:{partNumber,url,expiresIn,checksumSha256}}`; URL binds the checksum and is short-lived | 400, 401, 404, 409 (different file part), 429, 503 |
| POST `/uploads/sessions/{sessionId}/complete` | `{parts:[{partNumber,etag}]}`; exact complete set, unique and ordered by storage reconciliation | `200 {data:{sessionId,videoId,status:"UPLOADED_QUARANTINED",size}}` | 400, 401, 404, 409, 429, 503 |
| DELETE `/uploads/sessions/{sessionId}` | none | `200 {data:{sessionId,videoId,status:"CANCELLED"}}`; idempotent for cancelled sessions | 401, 404, 409, 429, 503 |
| GET `/uploads/drafts` | none | `200 {data:[{id,title,description,status,visibility,createdAt,updatedAt,upload}]}`; scoped to signed-in owner | 401, 429, 503 |
| PATCH `/uploads/drafts/{videoId}` | `{title?,description?}`; at least one field, title 1–100, description <=5000 | `200 {data:{id,title,description,status,visibility,updatedAt}}` | 400, 401, 404, 403, 429 |

Before requesting each URL, the browser computes SHA-256 for that part. The API stores one immutable fingerprint per session and part, and the signed request binds that SHA-256 as `x-amz-checksum-sha256`; object storage verifies the bytes against it. A same-size replacement file therefore cannot silently resume already-uploaded parts. Completion checks storage's checksums, part list, ETags and sizes, then verifies the completed object's `HEAD` size. Status progresses through `UPLOADING` to `UPLOADED_QUARANTINED`, or `FAILED`/`CANCELLED`. An upload is not playable, scanned, transcribed, or published.
