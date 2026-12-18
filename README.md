# tarek-episodes

صفحة حلقات الدكتور طارق الغورى: https://tarek-episodes.surge.sh

Static page listing every public video from both YouTube channels
(أصل الترند and طارق الغورى), long videos and Shorts.

## How it updates itself

`.github/workflows/update.yml` runs every 6 hours and on demand:

1. `yt-dlp` lists both channels' Videos and Shorts tabs (public videos only).
2. `scripts/build.mjs` merges that into `data/videos.json`: new videos are
   added, removed ones are dropped, existing cards keep their thumbnail and
   crop.
3. If the list changed, the page is published to Surge with the
   `SURGE_TOKEN` repository secret, then the new list is committed.

Run it by hand: Actions → Update episodes page → Run workflow.

## Files

- `index.html`, `assets/`, `data/videos.json`, `icons/`, `manifest.webmanifest`,
  `sw.js` — the published page (service worker caches it for offline use).
- `scripts/build.mjs` — rebuilds `data/videos.json`.
- `.github/workflows/update.yml` — the scheduled job.

The channels are only read; nothing is ever uploaded to YouTube from here.
