/* طارق الغورى — كل الحلقات
   Reads ./data/videos.json and renders the list. No trackers, no external calls
   except the YouTube thumbnails. */

(function () {
  'use strict';

  var grid = document.getElementById('grid');
  var chips = document.getElementById('chips');
  var empty = document.getElementById('empty');
  var listNote = document.getElementById('list-note');
  var DATA_URL = './data/videos.json';
  var eager = /[?&]eager=1/.test(location.search); // used for full-page screenshots

  var state = { filter: 'all', videos: [], channels: {} };

  var dateFmt;
  try {
    dateFmt = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) {
    dateFmt = null;
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d.getTime())) return iso;
    return dateFmt ? dateFmt.format(d) : iso;
  }

  function formatDuration(sec) {
    if (!sec && sec !== 0) return null;
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

  function buildCard(v) {
    var a = el('a', 'card');
    a.href = v.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.dataset.channel = v.channel;
    a.id = v.id;
    a.setAttribute('aria-label', v.title + ' — يفتح على يوتيوب');

    var wrap = el('div', 'thumb-wrap');

    var isShort = v.type === 'short';
    var img = el('img');
    img.src = v.thumb || ('https://i.ytimg.com/vi/' + v.id + '/maxresdefault.jpg');
    // Shorts are vertical frames: crop from the top so the headline stays readable.
    if (v.fit === 'top') img.className = 'fit-top';
    img.alt = '';
    img.loading = eager ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.width = 480;
    img.height = 360;
    img.addEventListener('error', function () {
      var chain = ['maxresdefault', 'hqdefault', 'mqdefault'];
      var step = parseInt(img.dataset.fallback || '0', 10);
      if (step < chain.length) {
        img.dataset.fallback = String(step + 1);
        img.className = '';
        img.src = 'https://i.ytimg.com/vi/' + v.id + '/' + chain[step] + '.jpg';
      }
    });
    wrap.appendChild(img);

    var play = el('span', 'play');
    play.innerHTML = PLAY_SVG;
    wrap.appendChild(play);

    var badgeText = v.type === 'short' ? 'شورت' : formatDuration(v.duration);    if (badgeText) {
      var badge = el('span', 'badge' + (v.type === 'short' ? ' is-short' : ''), badgeText);
      wrap.appendChild(badge);
    }

    var body = el('div', 'card-body');
    body.appendChild(el('h2', 'card-title', v.title));

    var meta = el('div', 'card-meta');
    meta.appendChild(el('span', 'dot'));
    var chName = (state.channels[v.channel] && state.channels[v.channel].name) || v.channel_name || '';
    meta.appendChild(el('span', 'card-channel', chName));
    var dateTxt = formatDate(v.published);
    if (dateTxt) meta.appendChild(el('span', 'card-date', dateTxt));
    body.appendChild(meta);

    a.appendChild(wrap);
    a.appendChild(body);
    return a;
  }

  function visible() {
    if (state.filter === 'all') return state.videos;
    return state.videos.filter(function (v) { return v.channel === state.filter; });
  }

  function render() {
    var list = visible();
    grid.textContent = '';
    var frag = document.createDocumentFragment();
    list.forEach(function (v) { frag.appendChild(buildCard(v)); });
    grid.appendChild(frag);
    grid.setAttribute('aria-busy', 'false');
    empty.hidden = list.length > 0;
    if (listNote) {
      listNote.textContent = state.filter === 'all' ? 'أحدث الأول' : 'أحدث الأول — ' +
        ((state.channels[state.filter] && state.channels[state.filter].name) || '');
    }
  }

  function setCount(id, n) {
    var n2 = document.getElementById(id);
    if (n2) n2.textContent = String(n);
  }

  function updateCounts() {
    setCount('count-all', state.videos.length);
    setCount('count-trend', state.videos.filter(function (v) { return v.channel === 'trend'; }).length);
    setCount('count-med', state.videos.filter(function (v) { return v.channel === 'med'; }).length);
  }

  function onChipClick(ev) {
    var btn = ev.target.closest('.chip');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    Array.prototype.forEach.call(chips.querySelectorAll('.chip'), function (c) {
      c.classList.toggle('is-active', c === btn);
      c.setAttribute('aria-pressed', c === btn ? 'true' : 'false');
    });
    render();
  }

  function setupInstall() {
    var box = document.getElementById('install');
    var ios = document.getElementById('install-ios');
    var android = document.getElementById('install-android');
    var btn = document.getElementById('install-btn');
    if (!box) return;

    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    if (standalone) return;

    var ua = navigator.userAgent || '';
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) ios.hidden = !isIOS;
    if (android) android.hidden = isIOS;
    box.hidden = false;

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      if (isIOS || !btn) return;
      btn.hidden = false;
      btn.addEventListener('click', function () {
        btn.hidden = true;
        e.prompt();
      }, { once: true });
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline support is optional */ });
    });
  }

  function fail() {
    grid.setAttribute('aria-busy', 'false');
    grid.textContent = '';
    empty.hidden = false;
    empty.textContent = 'مش قادر أجيب قائمة الفيديوهات دلوقتي. جرّب تحديث الصفحة.';
  }

  function start(data) {
    state.videos = (data.videos || []).slice().sort(function (a, b) {
      return String(b.published).localeCompare(String(a.published));
    });
    state.channels = data.channels || {};

    // ?c=trend or ?c=med opens the app already filtered.
    var wanted = null;
    try { wanted = new URLSearchParams(location.search).get('c'); } catch (e) { wanted = null; }
    if (wanted && state.channels[wanted]) {
      state.filter = wanted;
      Array.prototype.forEach.call(chips.querySelectorAll('.chip'), function (c) {
        var on = c.dataset.filter === wanted;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    updateCounts();
    render();
    chips.addEventListener('click', onChipClick);
  }

  if (grid) {
    fetch(DATA_URL, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('bad response'); return r.json(); })
      .then(start)
      .catch(fail);
  }

  setupInstall();
  registerSW();
})();
