// Rebuilds data/videos.json from the two YouTube channels.
//
// Input: a directory holding yt-dlp flat-playlist dumps, one per tab:
//   trend_videos.json, trend_shorts.json, med_videos.json, med_shorts.json
// Usage: node scripts/build.mjs /tmp/yt
//
// Existing entries keep their exact fields (thumbnail choice, crop, order);
// only new videos are added, changed titles/durations are updated, and videos
// that are no longer public are dropped. Nothing is invented: a video that
// cannot be confirmed in the channel listing is not added.

import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] || '/tmp/yt';
const FILE = 'data/videos.json';

const CHANNELS = {
  trend: {
    name: 'أصل الترند',
    handle: '@AslElTrend',
    id: 'UCLmfxgp-8FNNb-ETRJ98-PQ',
    url: 'https://www.youtube.com/@AslElTrend',
    color: '#D4AF37',
  },
  med: {
    name: 'طارق الغورى',
    handle: '@tarekelghoury-1683',
    id: 'UCpWgdPTsL3AivdTxZ0A2gxg',
    url: 'https://www.youtube.com/@tarekelghoury-1683',
    color: '#6BA6E0',
  },
};

function fail(msg) {
  console.error('ERROR: ' + msg);
  process.exit(1);
}

function loadTab(channel, tab) {
  const file = path.join(DIR, `${channel}_${tab}.json`);
  if (!fs.existsSync(file)) fail(`missing ${file}`);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`cannot parse ${file}: ${e.message}`);
  }
  const entries = Array.isArray(raw.entries) ? raw.entries : [];
  if (entries.length === 0) fail(`${file} has no entries (YouTube may have blocked the listing)`);
  return entries.map((e) => ({
    id: String(e.id || ''),
    title: String(e.title || ''),
    duration: typeof e.duration === 'number' ? Math.round(e.duration) : null,
  }));
}

async function rssDates(channelId) {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (episodes-page)' } });
  if (!res.ok) fail(`RSS ${channelId}: HTTP ${res.status}`);
  const xml = await res.text();
  const dates = new Map();
  const entryRe = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = entryRe.exec(xml)) !== null) {
    const block = m[1];
    const id = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const pub = (block.match(/<published>([^<]+)<\/published>/) || [])[1];
    if (id && pub) dates.set(id, pub.slice(0, 10));
  }
  if (dates.size === 0) fail(`RSS ${channelId}: no entries`);
  return dates;
}

function todayCairo() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function newEntry({ channel, type, id, title, duration, published }) {
  const isShort = type === 'short';
  const thumbName = isShort && channel === 'med' ? 'oar2.jpg' : 'maxresdefault.jpg';
  const fit = isShort && channel === 'med' ? 'top' : 'center';
  return {
    id,
    title,
    channel,
    channel_name: CHANNELS[channel].name,
    type,
    published,
    duration: isShort ? null : duration,
    url: `https://www.youtube.com/watch?v=${id}`,
    thumb: `https://i.ytimg.com/vi/${id}/${thumbName}`,
    fit,
  };
}

async function main() {
  const old = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (!Array.isArray(old.videos)) fail('data/videos.json has no videos array');
  const oldById = new Map(old.videos.map((v) => [v.id, v]));

  const fresh = new Map(); // id -> {channel, type, title, duration}
  for (const channel of ['trend', 'med']) {
    for (const [tab, type] of [['videos', 'video'], ['shorts', 'short']]) {
      for (const e of loadTab(channel, tab)) {
        if (!e.id) continue;
        if (fresh.has(e.id)) continue;
        fresh.set(e.id, { channel, type, title: e.title, duration: e.duration });
      }
    }
  }

  const dates = new Map();
  for (const channel of ['trend', 'med']) {
    for (const [id, d] of await rssDates(CHANNELS[channel].id)) {
      if (!dates.has(id)) dates.set(id, d);
    }
  }

  const videos = [];
  const added = [];
  const dropped = [];
  const updated = [];

  for (const v of old.videos) {
    if (!fresh.has(v.id)) {
      dropped.push(v.id);
      continue;
    }
    const f = fresh.get(v.id);
    const copy = { ...v };
    if (f.title && f.title !== v.title) {
      copy.title = f.title;
      updated.push(`${v.id} title`);
    }
    if (f.type === 'video' && f.duration && f.duration !== v.duration) {
      copy.duration = f.duration;
      updated.push(`${v.id} duration`);
    }
    videos.push(copy);
  }

  for (const [id, f] of fresh) {
    if (oldById.has(id)) continue;
    const published = dates.get(id);
    if (!published) fail(`no publish date for new video ${id} (not in RSS)`);
    const entry = newEntry({
      channel: f.channel,
      type: f.type,
      id,
      title: f.title,
      duration: f.duration,
      published,
    });
    // Newest first: insert before the first older entry.
    let at = videos.findIndex((v) => String(v.published) < published);
    if (at === -1) at = videos.length;
    videos.splice(at, 0, entry);
    added.push(`${id} ${f.type} ${published}`);
  }

  // Keep the file stable between runs: `updated` follows the newest published
  // video, so an unchanged list produces an identical file and nothing gets
  // published for no reason.
  const newest = videos.reduce((max, v) => (String(v.published) > max ? String(v.published) : max), '');
  const out = { ...old, updated: newest || todayCairo(), channels: CHANNELS, videos };

  fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');

  console.log(`total ${videos.length} (trend ${videos.filter((v) => v.channel === 'trend').length}, med ${videos.filter((v) => v.channel === 'med').length})`);
  if (added.length) console.log('added:\n  ' + added.join('\n  '));
  if (dropped.length) console.log('dropped (no longer listed):\n  ' + dropped.join('\n  '));
  if (updated.length) console.log('updated:\n  ' + updated.join('\n  '));
}

main().catch((e) => fail(e.stack || String(e)));
