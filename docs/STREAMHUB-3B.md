# StreamHub Phase 3B: demo watch page

Choose a card from `/streamhub` to open `/watch?video=<demo-id>`. The demo catalog contains fictional metadata only. The page can play a video chosen from the user's device; the file is not uploaded or saved by the application. Playback and supported formats depend on the browser. Reloading or navigating away releases the temporary object URL.

The local player exposes native video controls, play/pause, seeking, mute, speed, theater mode, fullscreen, and keyboard shortcuts. The related list is fictional. Subscriptions and comments are explicitly unavailable. Streaming, HLS, captions upload, an actual video catalog, and cross-device playback have not been implemented in this phase.

```text
app/watch/page.tsx                Watch route
app/watch/watch.css               Scoped responsive watch styling
components/streamhub/watch.tsx    Watch page and local player
tests/streamhub-watch.test.tsx    Demo and local-file selection test
```

Setup: `npm ci`. Run: `npm run dev`. Build: `npm run build`. Typecheck: `npx tsc --noEmit`. Tests: `node --import tsx --test tests/*.test.ts tests/*.test.tsx`. Targeted lint: `npx eslint components/streamhub app/streamhub app/watch lib/streamhub tests/streamhub*.ts tests/streamhub*.tsx`. No environment variables were added.
