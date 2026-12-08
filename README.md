# StreamHub frontend

This repository contains the StreamHub frontend and fictional demo data. The home page is `/` (and `/streamhub` remains available); demo watch, search, channel, Shorts, upload UI, and Studio routes are included.

## Run locally

Requires Node.js 22.13 or newer.

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run dev -- --port 5173
```

Open `http://localhost:5173/`. The local API proxy uses `STREAMHUB_API_ORIGIN=http://localhost:3001` from `.dev.vars.example`. Keep `.dev.vars` private. The frontend uses the StreamHub API only when that explicit origin is configured; it must never point to the AURORA service.

This frontend uses Vinext with Cloudflare's Vite runtime and is not a static GitHub Pages build. GitHub stores this source; the backend remains a separate Railway service. A deployment for the frontend needs a compatible server/worker host and separately configured environment variables.

## Demo boundaries

The video catalogue, engagement, and analytics are fictional or device-local. Upload requests, when configured, target the StreamHub backend. This repository does not contain backend source, database credentials, or deployment secrets. Transcoding, public playback, and publishing are not implemented here.

## Demo media

`public/demo/streamhub-sample.mp4`, `streamhub-vertical.mp4`, and the VTT caption file are bundled demo assets referenced by the UI.
