# StreamHub frontend demo

The StreamHub routes use fictional local data. Search, watch history, likes, comments, subscriptions, and Watch Later are browser-local demo interactions and are not connected to accounts or a server. The sample clip is a 12-second synthetic test pattern and tone generated for this project with FFmpeg; all fictional cards play this same clip. Its captions describe the synthetic audio and visual signal. User-selected local video is never uploaded and does not have a supplied caption track.

Search dates and view counts are fictional and parsed from relative demo labels. Video type is the only supported result type. Channel subscriber counts and social links are unavailable. Video sort uses the provided relative dates and displayed demo counts, not actual analytics.

The player is a normal HTML video with native and supplemental controls. No HLS, adaptive quality, catalog delivery, real subscriptions, or real comments are provided. Browser playback and responsive rendering must be checked in a browser; passing DOM tests alone does not establish those properties.

Run from this checkout: `npm install`, `npm run dev`, `npx tsc --noEmit`, `npm run lint`, and `node --import tsx --test tests/*.test.ts tests/*.test.tsx`.

## Shorts demo
The vertical 360×640 test-pattern clip and tone were generated for this project with FFmpeg. All three fictional Shorts use the same original synthetic clip; the English caption file describes it. No external music or creator videos are included. Shorts comments and reactions use a separate local key; subscriptions reuse the existing local demo subscription map. Playback and mobile behavior require browser verification. The 60-second limit is not enforced by this UI.

## Upload and Studio demo
The five-step upload screen checks only the browser-declared video type and size (MP4, WebM, MOV; 200 MB maximum) and optional image type and size (JPEG/PNG; 5 MB maximum). It never transmits or persists files. Draft metadata is saved in `streamhub-demo-drafts` on the current browser only; the file must be reselected on reload or edit. Visibility and scheduled date are labels, not actual publishing or scheduled jobs. Checks are not run. Studio metrics and chart are explicitly fictional, local comments are read from the existing demo storage, and no real account or moderation service is connected.
