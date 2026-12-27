
const tg = window.Telegram?.WebApp;
function applyAppTheme(theme) {
  const th = theme === 'paper' ? 'paper' : 'studio';
  document.documentElement.setAttribute('data-theme', th);
  try { localStorage.setItem('tw_theme', th); } catch (e) {}
  const bgHex = th === 'paper' ? '#ebe4d6' : '#111110';
  try {
    if (tg) {
      tg.setHeaderColor && tg.setHeaderColor(bgHex);
      tg.setBackgroundColor && tg.setBackgroundColor(bgHex);
      tg.setBottomBarColor && tg.setBottomBarColor(bgHex);
    }
  } catch (e) {}
  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    const label = th === 'paper' ? 'Включить тёмную тему (Студия)' : 'Включить светлую тему (Бумага)';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
}
try { if (tg) { tg.ready(); tg.expand(); } } catch (e) {}
let initTheme = 'studio';
try { if (localStorage.getItem('tw_theme') === 'paper') initTheme = 'paper'; } catch (e) {}
applyAppTheme(initTheme);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>'"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const uid = (tg?.initDataUnsafe?.user?.id ? String(tg.initDataUnsafe.user.id) : '') || params.get('uid') || 'guest';
if (tg?.initDataUnsafe?.user?.first_name) $('userSub').textContent = tg.initDataUnsafe.user.first_name;

// Гибридный мост: на GitHub Pages подключаемся к живому Bot.py через ?api=... (или сохранённый адрес)
const IS_STATIC_HOST = location.hostname.endsWith('.github.io') || location.hostname === 'github.io' || params.get('mode') === 'static';
function normalizeApiBase(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (/^https?:\/\/[^/\s]+/i.test(s)) return s;
  return '';
}
let API_BASE = '';
(() => {
  const fromQuery = normalizeApiBase(params.get('api'));
  if (fromQuery) {
    API_BASE = fromQuery;
    try { localStorage.setItem('tw_api_base', fromQuery); } catch (e) {}
  } else if (IS_STATIC_HOST) {
    try { API_BASE = normalizeApiBase(localStorage.getItem('tw_api_base')); } catch (e) {}
  }
})();
const isStaticWithoutBackend = () => IS_STATIC_HOST && !API_BASE;
const apiUrl = path => (API_BASE ? API_BASE + path : path);
const assetUrl = path => {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  if (path.startsWith('/') && API_BASE) return API_BASE + path;
  return path;
};
let isBackendOffline = false;
let isLibLoading = false;
function setOfflineUI(offline, customDesc) {
  isBackendOffline = Boolean(offline);
  const banner = $('offlineBanner');
  if (!banner) return;
  banner.classList.toggle('hidden', !isBackendOffline);
  const desc = $('offlineBannerDesc');
  if (desc && customDesc) desc.textContent = customDesc;
}
function formatFetchErr(err, timeoutMs) {
  if (!err) return 'нет ответа';
  if (err.name === 'AbortError') return 'таймаут ' + Math.round((timeoutMs || 15000) / 1000) + 'с';
  return String(err.message || err).slice(0, 60);
}
function apiHostLabel() {
  if (!API_BASE) return location.host;
  try { return new URL(API_BASE).host; } catch (e) { return API_BASE; }
}
function fetchWithTimeout(url, opts = {}, ms = 15000) {
  if (opts.signal) return fetch(url, opts);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}
function openBackendSheet() {
  const b = $('sbox');
  if (!b) return;
  $('sheet').classList.remove('hidden');
  b.innerHTML = '<div class="sbox-hdr"><h3>Подключение к боту</h3></div>' +
    '<p class="hint" style="margin:0 0 10px">Вставь HTTPS-адрес туннеля из консоли <b>Bot.py</b>. При выключенном ПК приложение останется в офлайн-режиме.</p>' +
    '<div style="margin:0 0 14px"><input id="apiBaseInp" type="url" value="' + esc(API_BASE) + '" placeholder="https://example.trycloudflare.com" style="width:100%;padding:11px 14px;background:var(--surface-hover);border:1px solid var(--border-focus);border-radius:12px;color:var(--text-main);font-size:14px;outline:none;"></div>';
  const saveBtn = document.createElement('button');
  saveBtn.innerHTML = '<span>Сохранить и подключить</span>';
  saveBtn.style.fontWeight = '700';
  saveBtn.style.color = 'var(--brand)';
  saveBtn.onclick = () => {
    const raw = $('apiBaseInp')?.value || '';
    const cleaned = normalizeApiBase(raw);
    if (raw.trim() && !cleaned) {
      showToast('Нужен адрес вида https://...');
      return;
    }
    API_BASE = cleaned;
    try {
      if (cleaned) localStorage.setItem('tw_api_base', cleaned);
      else localStorage.removeItem('tw_api_base');
    } catch (e) {}
    closeSheet();
    haptic();
    load();
  };
  b.appendChild(saveBtn);
  const cancelBtn = document.createElement('button');
  cancelBtn.innerHTML = '<span>Отмена</span>';
  cancelBtn.onclick = closeSheet;
  b.appendChild(cancelBtn);
  setTimeout(() => $('apiBaseInp')?.focus(), 60);
}

let customCovers = [];
let customFxPresets = [];
let toastTimer = null;
function showToast(msg) {
  const el = $('twToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

let lastSavedSec = -1;
function savePlayerState() {
  try {
    const t = queue[cur];
    const data = {
      trackId: t ? t.id : '',
      timeSec: Math.floor(audio.currentTime || 0),
      libFilter,
      speed: fxState.speed,
      bass: fxState.bass,
      reverb: fxState.reverb
    };
    localStorage.setItem('tw_state_' + (uid || 'def'), JSON.stringify(data));
  } catch (e) {}
}
let isLoop = false;
let loopTouched = false;
let selectMode = false;
const selectedTrackIds = new Set();
let currentTab = 'library';
let libFilter = 'all'; // all, cuts, full
let viewingPlaylistKey = null;

// Нарезка трека
let trimmingTrack = null;
let trimStartSec = 0;
let trimEndSec = 15;
let trimPreviewing = false;
let trimTimer = null;

const NAMES = { fav_all: 'Все треки', tiktok_cuts: 'Отрезки TikTok', full_tracks: 'Полные версии' };
let audio = document.getElementById('playerAudio') || new Audio();
audio.id = 'playerAudio';
audio.preload = 'auto';
audio.playsInline = true;
audio.crossOrigin = 'anonymous';
if (!audio.parentNode && document.body) document.body.appendChild(audio);
let playlists = {}, taste = {}, queue = [], cur = -1, drag = false, mode = 'both';
let reqSeq = 0, loading = false;
let recsLoaded = false;

const fmt = s => { s = Math.floor(Number(s) || 0); return s > 0 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '0:00'; };
const fmtMinSec = s => {
  s = Math.max(0, Number(s) || 0);
  let m = Math.floor(s / 60);
  let rem = s - m * 60;
  if (rem >= 59.95) {
    m += 1;
    rem = 0;
  }
  const remStr = rem.toFixed(1);
  return m + ':' + (rem < 10 ? '0' : '') + remStr;
};
const clean = t => { t = t || ''; return t.endsWith(' (Cut)') ? t.slice(0, -6) : t; };
const isCut = t => String(t?.id || '').startsWith('cut_') || (t?.badge || '').includes('Cut') || (t?.badge || '').includes('с');
function pluralize(n, forms) {
  const abs = Math.abs(Number(n) || 0) % 100;
  const n1 = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}
const fmtTracksCount = n => n + ' ' + pluralize(n, ['трек', 'трека', 'треков']);
const CLOSE_SVG = '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
const SCISSORS_SVG = '<svg viewBox="0 0 24 24"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3h-3z"/></svg>';
const turl = f => apiUrl('/downloads/' + encodeURIComponent(f));
const haptic = () => { try { tg?.HapticFeedback?.impactOccurred('light'); } catch (e) {} };
const dur = () => (audio.duration > 0 && isFinite(audio.duration)) ? audio.duration : (Number(queue[cur]?.duration) || 0);
const tgInitData = tg?.initData || '';
const apiHeaders = () => ({ 'Content-Type': 'application/json', ...(tgInitData ? { 'X-Telegram-Init-Data': tgInitData } : {}) });
const api = (u, body, extraOpts = {}) => {
  if (isStaticWithoutBackend()) {
    showToast('Бот на ПК не подключён');
    return Promise.reject(new Error('offline'));
  }
  return fetch(apiUrl(u), { method: 'POST', headers: apiHeaders(), body: JSON.stringify({ uid, ...body }), ...extraOpts })
    .then(r => { if (r.ok && isBackendOffline) setOfflineUI(false); return r; });
};

const I = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zM20 6v12L9.5 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16 6h2v12h-2zM4 6v12l10.5-6z"/></svg>',
  loop: '<svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>'
};

// =================================================================
// КЭШ И ПРЕДЗАГРУЗКА
// =================================================================
const memCache = new Map();
const MAX_CACHE = 5;
let objUrl = null;

function setSrcBlob(b) {
  if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch (e) {} }
  objUrl = URL.createObjectURL(b);
  audio.src = objUrl;
}

async function fetchBlob(f) {
  const hit = memCache.get(f);
  if (hit) return hit;
  const p = fetchWithTimeout(turl(f), { cache: 'force-cache' }, 20000)
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
    .then(b => {
      if (!b || b.size < 1000) throw new Error('empty');
      memCache.set(f, b);
      while (memCache.size > MAX_CACHE) {
        const oldest = memCache.keys().next().value;
        if (oldest === f) break;
        memCache.delete(oldest);
      }
      return b;
    })
    .catch(e => { memCache.delete(f); throw e; });
  memCache.set(f, p);
  return p;
}

const DEFAULT_PLACEHOLDER_COVER = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="%23181816"/><circle cx="150" cy="150" r="70" fill="%2322211e" stroke="%2333322d" stroke-width="2"/><circle cx="150" cy="150" r="24" fill="%23111110"/><path d="M144 132v26.5a14 14 0 1 0 8 12.5V142h20v-10h-28z" fill="%23d41c4e"/></svg>';

window.covErr = function(img) {
  img.onerror = null;
  if (customCovers && customCovers.length > 0) {
    img.src = customCovers[0];
  } else {
    img.src = DEFAULT_PLACEHOLDER_COVER;
  }
};

function getTrackCover(t) {
  if (t && t.cover_url && t.cover_url.trim()) {
    if (!t.cover_url.includes('unsplash.com') && !t.cover_url.includes('cover_')) {
      return isStaticWithoutBackend() && t.cover_url.startsWith('/') ? DEFAULT_PLACEHOLDER_COVER : assetUrl(t.cover_url);
    }
  }
  if (customCovers && customCovers.length > 0) {
    const seed = String(t?.id || t?.title || 'art');
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
    const picked = customCovers[Math.abs(h) % customCovers.length];
    return isStaticWithoutBackend() && picked.startsWith('/') ? DEFAULT_PLACEHOLDER_COVER : assetUrl(picked);
  }
  return DEFAULT_PLACEHOLDER_COVER;
}

function updateMediaSession(t, cv) {
  if (!('mediaSession' in navigator)) return;
  const ti = clean(t.title), ar = t.artist || 'TokWave';
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: ti,
      artist: ar,
      album: 'TokWave',
      artwork: [
        { src: cv, sizes: '96x96', type: 'image/jpeg' },
        { src: cv, sizes: '256x256', type: 'image/jpeg' },
        { src: cv, sizes: '512x512', type: 'image/jpeg' }
      ]
    });
    navigator.mediaSession.setActionHandler('play', () => audio.play());
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => { if (queue.length) play((cur + 1) % queue.length); });
    navigator.mediaSession.setActionHandler('seekto', details => {
      if (details.seekTime !== undefined && dur() > 0) audio.currentTime = details.seekTime;
    });
  } catch (e) {}
}

function updateSliderProgress(pct) {
  const sk = $('seekSlider');
  if (!sk) return;
  const p = Math.max(0, Math.min(100, pct));
  sk.style.setProperty('--val', p + '%');
  if (!drag) sk.value = String(Math.round(p * 10));
}

let isSwitchingTrack = false;
let trackTransitionTimer = null;

function triggerTrackTransition(dir) {
  const cw = $('fullCoverWrap');
  const mb = document.querySelector('.player-meta-box');
  if (!cw) return;
  const cls = dir === 'prev' ? 'track-glide-prev' : 'track-glide-next';
  cw.classList.remove('track-glide-next', 'track-glide-prev');
  if (mb) mb.classList.remove('track-glide-next', 'track-glide-prev');
  void cw.offsetWidth; // force reflow
  cw.classList.add(cls);
  if (mb) mb.classList.add(cls);
  clearTimeout(trackTransitionTimer);
  trackTransitionTimer = setTimeout(() => {
    cw.classList.remove('track-glide-next', 'track-glide-prev');
    if (mb) mb.classList.remove('track-glide-next', 'track-glide-prev');
  }, 270);
}

async function play(idx, dir = null) {
  if (idx < 0 || idx >= queue.length) return;
  const wasPlaying = !audio.paused;
  if (dir) triggerTrackTransition(dir);
  cur = idx;
  const t = queue[idx], id = ++reqSeq;
  isSwitchingTrack = true;
  audio.pause();
  loading = true;
  ui(wasPlaying);
  renderAllTrackLists();
  $('npArtist').textContent = 'Подключение…';

  try {
    updateSliderProgress(0);
    $('curTime').textContent = '0:00';
    $('totTime').textContent = fmt(t.duration);

    resumeAudioContextIfNeeded();
    
    // Мгновенный старт, если трек уже лежит в предзагруженном кэше (Blob)
    const cachedBlob = memCache.get(t.local_file);
    if (cachedBlob && cachedBlob instanceof Blob) {
      setSrcBlob(cachedBlob);
    } else {
      const streamUrl = turl(t.local_file);
      if (!audio.src || !audio.src.endsWith(encodeURIComponent(t.local_file))) {
        audio.src = streamUrl;
      }
    }
    applyLiveFxToAudio();
    await audio.play();
    if (isBackendOffline) setOfflineUI(false);
    haptic();
    $('npArtist').textContent = t.artist || '';
  } catch (e) {
    if (id !== reqSeq) return;
    try {
      // Резервный надежный путь: если стрим на телефоне завис/заблокирован, быстро качаем blob и играем
      $('npArtist').textContent = 'Буферизация…';
      const b = await fetchBlob(t.local_file);
      if (id !== reqSeq) return;
      setSrcBlob(b);
      applyLiveFxToAudio();
      await audio.play();
      if (isBackendOffline) setOfflineUI(false);
      $('npArtist').textContent = t.artist || '';
    } catch (e2) {
      if (id !== reqSeq) return;
      const errTxt = formatFetchErr(e2, 20000);
      $('npArtist').textContent = (isStaticWithoutBackend() || isBackendOffline) ? ('Нет связи: ' + errTxt) : 'Нажми Play для старта';
      if (isStaticWithoutBackend() || isBackendOffline) showToast('Аудио не загрузилось (' + errTxt + ')');
    }
  } finally {
    if (id === reqSeq) {
      loading = false;
      isSwitchingTrack = false;
    }
  }
  ui();
  renderAllTrackLists();
}

function prevTrack() {
  if (!queue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  triggerTrackTransition('prev');
  play((cur - 1 + queue.length) % queue.length, 'prev');
}

function ui(wasPlaying = false) {
  const t = queue[cur];
  if (!t) return;
  $('bar').classList.remove('hidden');
  const ti = clean(t.title), ar = t.artist || '';
  const cv = getTrackCover(t);

  $('npTitle').textContent = ti;
  $('fTitle').textContent = ti;
  $('fArtist').textContent = ar;
  if (!loading) $('npArtist').textContent = ar;

  const plNameEl = $('playerTopPlaylistName');
  if (plNameEl) {
    plNameEl.textContent = viewingPlaylistKey ? (NAMES[viewingPlaylistKey] || playlists[viewingPlaylistKey]?.name || 'Плейлист') : 'Медиатека';
  }

  const npCov = $('npCover');
  if (npCov) { npCov.src = cv; npCov.onerror = () => window.covErr(npCov); }
  const fCov = $('fCover');
  if (fCov) {
    fCov.src = cv;
    fCov.onerror = () => window.covErr(fCov);
    const applyGlow = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 4; c.height = 4;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(fCov, 0, 0, 4, 4);
        const p = ctx.getImageData(2, 2, 1, 1).data;
        const clr = 'rgba(' + p[0] + ', ' + p[1] + ', ' + p[2] + ', 0.45)';
        $('fullCoverWrap')?.style.setProperty('--cover-glow', clr);
      } catch (e) {
        $('fullCoverWrap')?.style.setProperty('--cover-glow', 'rgba(255, 51, 92, 0.35)');
      }
    };
    if (fCov.complete && fCov.naturalWidth) applyGlow();
    else fCov.onload = applyGlow;
  }
  const bgBlur = $('fullBgBlur');
  if (bgBlur) { bgBlur.style.backgroundImage = 'url("' + encodeURI(cv).replace(/["()\\]/g, "") + '")'; }

  // Синхронизируем открытое окно DJ Эффектов, если трек переключился в фоне
  const fxMod = $('fxModal');
  if (fxMod && !fxMod.classList.contains('hidden')) {
    fxTargetTrack = t;
    const fxTit = $('fxTitle'), fxArt = $('fxArtist'), fxCov = $('fxCoverImg'), fxBdg = $('fxTypeBadge');
    if (fxTit) fxTit.textContent = ti;
    if (fxArt) fxArt.textContent = ar;
    if (fxCov) { fxCov.onerror = () => window.covErr(fxCov); fxCov.src = cv; }
    if (fxBdg) fxBdg.textContent = isCut(t) ? 'Отрезок' : 'Полный трек';
  }

  updateMediaSession(t, cv);

  const isPlaying = (!audio.paused && !loading) || (isSwitchingTrack && wasPlaying);
  document.body.classList.toggle('is-playing', isPlaying);

  const ic = isPlaying ? I.pause : I.play;
  $('barPlay').innerHTML = ic; $('playPauseBtn').innerHTML = ic;
  document.body.classList.toggle('busy', loading);

  // Оценки трека
  const isLiked = (taste.liked || []).includes(t.id);
  const isDisliked = (taste.disliked || []).includes(t.id);
  const likeBtn = $('rateLikeBtn'), disBtn = $('rateDislikeBtn');
  if (likeBtn) likeBtn.classList.toggle('on', isLiked);
  if (disBtn) disBtn.classList.toggle('on', isDisliked);

  const lb = $('loopBtn');
  if (lb) {
    lb.innerHTML = I.loop;
    lb.classList.toggle('on', isLoop);
    lb.onclick = () => {
      isLoop = !isLoop;
      loopTouched = true;
      lb.classList.toggle('on', isLoop);
      haptic();
    };
  }

  const all = playlists.fav_all?.tracks || [];
  let p = t.paired_id ? all.find(x => x.id === t.paired_id) : null;
  if (!p) {
    // Ищем парный трек и в обратную сторону (с полной версии на короткий отрезок или наоборот)
    const tClean = clean(t.title).toLowerCase();
    p = all.find(x => x.id !== t.id && (
      x.paired_id === t.id ||
      (isCut(x) !== isCut(t) && clean(x.title).toLowerCase() === tClean)
    ));
  }
  const pb = $('pairBtn');
  if (p) {
    pb.classList.remove('hidden');
    pb.innerHTML = isCut(p)
      ? '<svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64z"/></svg><span>Включить отрезок (' + fmt(p.duration) + ')</span>'
      : '<svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg><span>Включить полную песню (' + fmt(p.duration) + ')</span>';
    pb.onclick = () => {
      const i = queue.findIndex(x => x.id === p.id);
      if (i >= 0) play(i);
      else { queue.splice(cur + 1, 0, p); play(cur + 1); }
    };
  } else if (isCut(t)) {
    pb.classList.remove('hidden');
    const isFetchingThis = Boolean(window._fullFetchAbort && window._fullFetchCutId === t.id);
    pb.innerHTML = isFetchingThis
      ? '<svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg><span>Отменить поиск</span>'
      : '<svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg><span>Найти полную версию</span>';
    pb.classList.toggle('on', isFetchingThis);
    pb.onclick = async () => {
      haptic();
      if (window._fullFetchAbort && window._fullFetchCutId === t.id) {
        try { window._fullFetchAbort.abort(); } catch (e) {}
        window._fullFetchAbort = null;
        window._fullFetchCutId = null;
        pb.classList.remove('on');
        pb.innerHTML = '<span>Найти полную версию</span>';
        showToast('Поиск полной версии отменён');
        return;
      }
      if (window._fullFetchAbort) {
        try { window._fullFetchAbort.abort(); } catch (e) {}
      }
      const ctrl = new AbortController();
      window._fullFetchAbort = ctrl;
      window._fullFetchCutId = t.id;
      pb.classList.add('on');
      pb.innerHTML = '<span>Ищу полную версию…</span>';
      try {
        const r = await api('/api/fetch_full_track', { cut_id: t.id }, { signal: ctrl.signal });
        const res = await r.json();
        if (ctrl.signal.aborted) return;
        window._fullFetchAbort = null;
        window._fullFetchCutId = null;
        pb.classList.remove('on');
        if (res.ok && res.full_track) {
          pb.innerHTML = '<span>Включить полную песню</span>';
          await load();
          const freshAll = playlists.fav_all?.tracks || [];
          const newFull = freshAll.find(x => x.id === res.full_track.id);
          if (newFull) { queue.splice(cur + 1, 0, newFull); play(cur + 1); }
        } else {
          pb.innerHTML = '<span>Песня не найдена</span>';
          setTimeout(() => { if (!window._fullFetchAbort) pb.innerHTML = '<span>Найти полную версию</span>'; }, 2200);
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        window._fullFetchAbort = null;
        window._fullFetchCutId = null;
        pb.classList.remove('on');
        pb.innerHTML = '<span>Найти полную версию</span>';
      }
    };
  } else {
    pb.classList.add('hidden');
  }

  const tb = $('trimOpenBtn');
  if (tb) {
    tb.onclick = () => openTrimModal(t);
  }

  const fxb = $('fxOpenBtn');
  if (fxb) {
    const hasActiveFx = (Math.abs(fxState.speed - 1.0) > 0.01) || (fxState.bass > 0) || (fxState.reverb > 0);
    fxb.classList.toggle('active', hasActiveFx);
    $('fxActiveDot')?.classList.toggle('hidden', !hasActiveFx);
    fxb.onclick = () => openFxModal(t);
  }

  const qb = $('queueOpenBtn');
  if (qb) {
    qb.onclick = openQueueSheet;
  }

  const fxPlayBtn = $('fxTogglePlayBtn');
  if (fxPlayBtn) {
    fxPlayBtn.innerHTML = isPlaying
      ? '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg><span>Пауза</span>'
      : '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M8 5v14l11-7z"/></svg><span>Слушать</span>';
  }
}

// ОЧЕРЕДЬ ВОСПРОИЗВЕДЕНИЯ (UP NEXT QUEUE SHEET)
function openQueueSheet() {
  haptic();
  const b = $('sbox');
  if (!b) return;
  $('sheet').classList.remove('hidden');

  if (!queue || !queue.length) {
    b.innerHTML = '<div class="queue-sheet-wrap">' +
      '<div class="queue-sheet-hdr">' +
      '<div class="queue-sheet-title">Очередь воспроизведения</div>' +
      '<button type="button" class="queue-sheet-close" aria-label="Закрыть">' + CLOSE_SVG + '</button>' +
      '</div>' +
      '<p class="empty" style="padding:28px 0">Очередь пуста</p>' +
      '</div>';
    b.querySelector('.queue-sheet-close')?.addEventListener('click', closeSheet);
    return;
  }

  const itemsHtml = queue.map((t, idx) => {
    const isPlaying = (idx === cur);
    const cutBadge = isCut(t) ? '<span class="badge-tag" style="margin-left:6px;padding:1px 5px;font-size:9px">Cut</span>' : '';
    const activeCls = isPlaying ? 'active' : '';
    const numOrPlaying = isPlaying
      ? '<span class="queue-playing-icon"><svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:currentColor"><path d="M8 5v14l11-7z"/></svg></span>'
      : '<span class="queue-num">' + (idx + 1) + '</span>';

    return '<div class="queue-item ' + activeCls + '" data-idx="' + idx + '">' +
      '<div class="queue-item-idx">' + numOrPlaying + '</div>' +
      '<img class="queue-item-cover" src="' + esc(getTrackCover(t)) + '" alt="" onerror="window.covErr(this)">' +
      '<div class="queue-item-info">' +
      '<div class="queue-item-title">' + esc(clean(t.title)) + '</div>' +
      '<div class="queue-item-sub">' +
      '<span>' + esc(t.artist || 'TikTok') + '</span>' + cutBadge +
      '</div>' +
      '</div>' +
      '<div class="queue-item-dur">' + fmt(t.duration) + '</div>' +
      '</div>';
  }).join('');

  b.innerHTML = '<div class="queue-sheet-wrap">' +
    '<div class="queue-sheet-hdr">' +
    '<div class="queue-sheet-title">' +
    '<span>Очередь</span>' +
    '<span class="queue-sheet-count">' + fmtTracksCount(queue.length) + '</span>' +
    '</div>' +
    '<button type="button" class="queue-sheet-close" aria-label="Закрыть">' + CLOSE_SVG + '</button>' +
    '</div>' +
    '<div class="queue-sheet-list" id="queueSheetList">' +
    itemsHtml +
    '</div>' +
    '</div>';
  b.querySelector('.queue-sheet-close')?.addEventListener('click', closeSheet);

  setTimeout(() => {
    const list = $('queueSheetList');
    const activeEl = list ? list.querySelector('.queue-item.active') : null;
    if (activeEl && list) {
      const offsetTop = activeEl.offsetTop - list.offsetTop;
      list.scrollTop = Math.max(0, offsetTop - 60);
    }
  }, 40);

  b.querySelectorAll('.queue-item').forEach(el => {
    el.onclick = () => {
      const idx = Number(el.dataset.idx);
      if (!isNaN(idx) && idx >= 0 && idx < queue.length) {
        haptic();
        play(idx);
        closeSheet();
      }
    };
  });
}

// =================================================================
// СИСТЕМА ОЦЕНОК И РЕКОМЕНДАЦИЙ (STAGE 2)
// =================================================================
$('rateLikeBtn').onclick = async () => {
  const t = queue[cur];
  if (!t) return;
  haptic();
  taste.liked = taste.liked || [];
  taste.disliked = taste.disliked || [];
  if (taste.liked.includes(t.id)) {
    taste.liked = taste.liked.filter(x => x !== t.id);
    $('rateLikeBtn').classList.remove('on');
    updateFilterPillCounts(); if (libFilter === 'liked') renderAllTrackLists();
    try {
      await api('/api/rate_track', { track_id: t.id, rating: 'unlike' });
      loadRecommendations();
    } catch (e) {}
  } else {
    taste.liked.push(t.id);
    taste.disliked = taste.disliked.filter(x => x !== t.id);
    $('rateLikeBtn').classList.add('on');
    $('rateDislikeBtn').classList.remove('on');
    updateFilterPillCounts(); if (libFilter === 'liked') renderAllTrackLists();
    try {
      await api('/api/rate_track', { track_id: t.id, rating: 'like' });
      loadRecommendations();
    } catch (e) {}
  }
};

$('rateDislikeBtn').onclick = async () => {
  const t = queue[cur];
  if (!t) return;
  haptic();
  taste.liked = taste.liked || [];
  taste.disliked = taste.disliked || [];
  if (taste.disliked.includes(t.id)) {
    // Повторное нажатие снимает дизлайк
    taste.disliked = taste.disliked.filter(x => x !== t.id);
    $('rateDislikeBtn').classList.remove('on');
    try { await api('/api/rate_track', { track_id: t.id, rating: 'undislike' }); } catch (e) {}
    return;
  }
  taste.liked = taste.liked.filter(x => x !== t.id);
  taste.disliked.push(t.id);
  $('rateDislikeBtn').classList.add('on');
  $('rateLikeBtn').classList.remove('on');
  try { await api('/api/rate_track', { track_id: t.id, rating: 'dislike' }); } catch (e) {}
  if (queue.length > 1) {
    play((cur + 1) % queue.length);
  }
};

async function loadRecommendations() {
  if (isStaticWithoutBackend()) return;
  try {
    const r = await fetchWithTimeout(apiUrl('/api/recommendations?uid=' + encodeURIComponent(uid) + '&t=' + Date.now()), { headers: tgInitData ? { 'X-Telegram-Init-Data': tgInitData } : {} }, 6000);
    const d = await r.json();
    const recs = d.recommendations || [];
    const noLikes = Boolean(d.no_likes);
    const sec = $('recsSection');
    const box = $('recsScroll');
    if (!sec || !box) return;

    if (noLikes) {
      sec.classList.remove('hidden');
      box.innerHTML = '<div class="recs-empty">Отметь понравившиеся треки сердечком в плеере — здесь появится персональная подборка.</div>';
      return;
    }

    if (!recs.length) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    box.innerHTML = '';

    recs.forEach(rec => {
      const card = document.createElement('div');
      card.className = 'rec-card';
      const origReason = rec.reason || 'Для тебя';
      card.innerHTML = '<div class="rec-cover-wrap">' +
        '<img class="rec-card-cover" src="' + esc(rec.cover_url) + '" alt="Cover" loading="lazy" onerror="window.covErr(this)">' +
        '<div class="rec-overlay"><div class="spin"></div></div>' +
        '</div>' +
        '<div class="rec-card-title">' + esc(rec.title) + '</div>' +
        '<div class="rec-card-artist">' + esc(rec.artist) + '</div>' +
        '<span class="rec-card-tag">' + esc(origReason) + '</span>';

      let recAbort = null;
      card.onclick = async () => {
        const tagEl = card.querySelector('.rec-card-tag');
        // Повторное нажатие на карточку во время скачивания отменяет загрузку!
        if (card.classList.contains('loading') && recAbort) {
          try { recAbort.abort(); } catch (e) {}
          recAbort = null;
          card.classList.remove('loading');
          if (tagEl) tagEl.textContent = origReason;
          haptic();
          showToast('Загрузка отменена');
          return;
        }
        haptic();
        const ctrl = new AbortController();
        recAbort = ctrl;
        card.classList.add('loading');
        if (tagEl) tagEl.textContent = 'Отменить…';
        try {
          const res = await api('/api/miniapp_search_song', { query: rec.artist + ' ' + rec.title }, { signal: ctrl.signal });
          const data = await res.json();
          if (ctrl.signal.aborted) return;
          if (data.ok && data.track) {
            if (tagEl) tagEl.textContent = 'Добавлено';
            await load();
            const freshAll = playlists.fav_all?.tracks || [];
            const idx = freshAll.findIndex(x => x.id === data.track.id);
            if (idx >= 0) {
              queue = [...freshAll];
              play(idx);
            }
          } else {
            if (tagEl) tagEl.textContent = 'Не найдено';
            setTimeout(() => { if (tagEl) tagEl.textContent = origReason; }, 2000);
          }
        } catch (e) {
          if (ctrl.signal.aborted) return;
          if (tagEl) tagEl.textContent = 'Ошибка сети';
          setTimeout(() => { if (tagEl) tagEl.textContent = origReason; }, 2000);
        } finally {
          if (recAbort === ctrl) {
            recAbort = null;
            card.classList.remove('loading');
          }
        }
      };
      box.appendChild(card);
    });
  } catch (e) {}
}

$('refreshRecsBtn').onclick = () => {
  haptic();
  loadRecommendations();
};

// =================================================================
// ЕДИНОЕ МЕНЮ НАРЕЗКИ И ПРОДЛЕНИЯ (М:СС.д + ШАГ 0.5 С + ЖИВАЯ ПЕРЕМОТКА)
// =================================================================
let trimmingSourceCutId = '';
let liveScrubDragging = false;
let trimEndTouched = false;
let prevStartBeforeMark = null;
let prevEndBeforeMark = null;
const previewAudio = new Audio();
previewAudio.preload = 'auto';
let previewFile = '';
let previewSeq = 0;
const PREVIEW_PLAY_HTML = '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M8 5v14l11-7z"/></svg><span>Слушать кусок</span>';
const PREVIEW_STOP_HTML = '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg><span>Остановить</span>';

function getTrimTotalDur() {
  if (previewAudio.duration > 0 && isFinite(previewAudio.duration)) return previewAudio.duration;
  return Number(trimmingTrack?.duration) || 180;
}

function updateLiveSeekUI(curSec) {
  const totalDur = getTrimTotalDur();
  const c = Math.max(0, Math.min(totalDur, Number(curSec) || 0));
  const txt = $('trimLiveCurText');
  if (txt) txt.textContent = trimPreviewing ? ('▶ ' + fmt(c)) : '';
  const playhead = $('trimVisualPlayhead');
  if (playhead && totalDur > 0) {
    const pct = Math.max(0, Math.min(100, (c / totalDur) * 100));
    playhead.style.left = pct.toFixed(1) + '%';
  }
}

function ensurePreviewAudioLoaded(file) {
  if (!file) return;
  if (previewFile !== file) {
    previewFile = file;
    previewAudio.src = turl(file);
    previewAudio.load();
  }
}

function openTrimModal(track) {
  try { tg?.enableClosingConfirmation?.(); } catch (e) {}
  stopTrimPreview();
  trimmingSourceCutId = '';
  const targetTrack = track || queue[cur];
  if (!targetTrack) return;

  const hintBox = $('extendHintBox');
  const st = $('trimStatus');
  if (st) st.classList.add('hidden');
  if (hintBox) hintBox.classList.add('hidden');
  $('trimModal').classList.remove('hidden');
  haptic();

  trimEndTouched = false;
  prevStartBeforeMark = null;
  prevEndBeforeMark = null;

  trimmingTrack = targetTrack;
  ensurePreviewAudioLoaded(targetTrack.local_file);
  $('trimTitle').textContent = clean(targetTrack.title);
  $('trimArtist').textContent = targetTrack.artist || '';
  const covEl = $('trimCoverImg');
  if (covEl) { covEl.onerror = () => window.covErr(covEl); covEl.src = getTrackCover(targetTrack); }
  const badgeEl = $('trimTypeBadge');
  if (badgeEl) badgeEl.textContent = isCut(targetTrack) ? 'Отрезок' : 'Полный трек';

  const totalDur = Number(targetTrack.duration) || 180;
  trimStartSec = (typeof targetTrack.trim_start === 'number' && targetTrack.trim_start >= 0 && targetTrack.trim_start < totalDur)
    ? Number(targetTrack.trim_start)
    : 0;
  trimEndSec = (typeof targetTrack.trim_end === 'number' && targetTrack.trim_end > trimStartSec && targetTrack.trim_end <= totalDur)
    ? Number(targetTrack.trim_end)
    : totalDur;

  updateTrimUI(totalDur);
  updateLiveSeekUI(trimStartSec);
}

function updateTrimUI(totalDur) {
  totalDur = totalDur || getTrimTotalDur();
  const startRatio = Math.max(0, Math.min(1, trimStartSec / totalDur));
  const endRatio = Math.max(0, Math.min(1, trimEndSec / totalDur));

  const sSlider = $('trimStartSlider');
  const eSlider = $('trimEndSlider');
  if (sSlider) {
    sSlider.value = String(Math.round(startRatio * 1000));
    sSlider.style.setProperty('--val', (startRatio * 100).toFixed(1) + '%');
  }
  if (eSlider) {
    eSlider.value = String(Math.round(endRatio * 1000));
    eSlider.style.setProperty('--val', (endRatio * 100).toFixed(1) + '%');
  }

  $('trimStartText').textContent = fmt(trimStartSec);
  $('trimEndText').textContent = fmt(trimEndSec);
  // Отображаем время на линиях в минутах и секундах песни (М:СС.д)
  $('trimStartSecVal').textContent = fmtMinSec(trimStartSec);
  $('trimEndSecVal').textContent = fmtMinSec(trimEndSec);

  const len = Math.max(0.5, Math.round((trimEndSec - trimStartSec) * 10) / 10);
  $('trimDurBadge').textContent = (Number.isInteger(len) ? len : len.toFixed(1)) + ' сек';

  const visActive = $('trimVisualActive');
  if (visActive) {
    const leftPct = (startRatio * 100).toFixed(1);
    const widthPct = Math.max(1, (endRatio - startRatio) * 100).toFixed(1);
    visActive.style.left = leftPct + '%';
    visActive.style.width = widthPct + '%';
  }
}

function stopTrimPreview() {
  previewSeq++;
  if (trimTimer) { clearInterval(trimTimer); trimTimer = null; }
  try { previewAudio.pause(); } catch (e) {}
  trimPreviewing = false;
  const pb = $('trimPreviewBtn');
  if (pb) pb.innerHTML = PREVIEW_PLAY_HTML;
}

function startTrimPreview(customStartSec) {
  if (!trimmingTrack) return;
  if (trimTimer) { clearInterval(trimTimer); trimTimer = null; }
  if (!audio.paused) audio.pause();
  const seq = ++previewSeq;
  const file = trimmingTrack.local_file;
  const startAt = (typeof customStartSec === 'number') ? customStartSec : trimStartSec;
  trimPreviewing = true;
  $('trimPreviewBtn').innerHTML = PREVIEW_STOP_HTML;

  const go = () => {
    if (seq !== previewSeq) return;
    try { previewAudio.currentTime = startAt; } catch (e) {}
    updateLiveSeekUI(startAt);
    previewAudio.play().catch(() => { if (seq === previewSeq) stopTrimPreview(); });
  };
  if (previewFile !== file) {
    previewFile = file;
    previewAudio.src = turl(file);
    previewAudio.addEventListener('loadedmetadata', go, { once: true });
  } else if (previewAudio.readyState >= 1) {
    go();
  } else {
    previewAudio.addEventListener('loadedmetadata', go, { once: true });
  }

  trimTimer = setInterval(() => {
    if (!liveScrubDragging) {
      updateLiveSeekUI(previewAudio.currentTime || 0);
    }
    if (previewAudio.currentTime >= trimEndSec || previewAudio.ended) {
      try { previewAudio.currentTime = trimStartSec; } catch (e) {}
    }
  }, 80);
}

previewAudio.addEventListener('loadedmetadata', () => {
  if (!$('trimModal').classList.contains('hidden')) {
    const d = getTrimTotalDur();
    if (!trimEndTouched && d > 0) {
      trimEndSec = d;
    }
    updateTrimUI(d);
    updateLiveSeekUI(previewAudio.currentTime || trimStartSec || 0);
  }
});

previewAudio.addEventListener('timeupdate', () => {
  if (!liveScrubDragging && !$('trimModal').classList.contains('hidden')) {
    updateLiveSeekUI(previewAudio.currentTime || 0);
  }
});

previewAudio.addEventListener('error', () => {
  if (!trimPreviewing) return;
  stopTrimPreview();
  previewFile = '';
  const st = $('trimStatus');
  if (st) { st.classList.remove('hidden'); st.textContent = 'Не удалось загрузить трек для прослушивания'; }
});

const closeTrimModal = () => {
  try { tg?.disableClosingConfirmation?.(); } catch (e) {}
  stopTrimPreview();
  $('trimModal').classList.add('hidden');
  haptic();
};
$('trimCloseBtn').onclick = closeTrimModal;
$('trimCancelBtn').onclick = closeTrimModal;

// Кнопка быстрой фиксации Конца на текущем моменте прослушивания (повторное нажатие возвращает конец обратно)
$('markEndHereBtn').onclick = () => {
  const totalDur = getTrimTotalDur();
  const curSec = previewAudio.currentTime || 0;
  const target = (curSec > trimStartSec + 0.5) ? Math.min(totalDur, curSec) : totalDur;
  if (prevEndBeforeMark !== null && Math.abs(trimEndSec - target) < 0.3) {
    trimEndSec = Math.max(trimStartSec + 0.5, prevEndBeforeMark);
    prevEndBeforeMark = null;
  } else {
    prevEndBeforeMark = trimEndSec;
    trimEndSec = target;
    trimEndTouched = true;
  }
  haptic();
  updateTrimUI(totalDur);
};

// Кнопки точной подстройки по полсекунды (-0.5с и +0.5с) для Старта и Конца
function nudgeStart(delta) {
  const totalDur = getTrimTotalDur();
  trimStartSec = Math.round(Math.max(0, Math.min(trimStartSec + delta, trimEndSec - 0.5)) * 10) / 10;
  haptic();
  updateTrimUI(totalDur);
  updateLiveSeekUI(trimStartSec);
  if (trimPreviewing && previewAudio.readyState >= 1) {
    try { previewAudio.currentTime = trimStartSec; } catch (err) {}
  }
}

function nudgeEnd(delta) {
  trimEndTouched = true;
  const totalDur = getTrimTotalDur();
  trimEndSec = Math.round(Math.max(trimStartSec + 0.5, Math.min(totalDur, trimEndSec + delta)) * 10) / 10;
  haptic();
  updateTrimUI(totalDur);
  const previewEndSpot = Math.max(trimStartSec, trimEndSec - 2.5);
  updateLiveSeekUI(previewEndSpot);
  if (trimPreviewing && previewAudio.readyState >= 1) {
    try { previewAudio.currentTime = previewEndSpot; } catch (err) {}
  }
}

$('startMinusHalfBtn').onclick = () => nudgeStart(-0.5);
$('startPlusHalfBtn').onclick = () => nudgeStart(0.5);
$('endMinusHalfBtn').onclick = () => nudgeEnd(-0.5);
$('endPlusHalfBtn').onclick = () => nudgeEnd(0.5);

document.querySelectorAll('.quick-chip').forEach(b => {
  b.onclick = () => {
    if (!trimmingTrack) return;
    const durAttr = b.getAttribute('data-dur');
    const total = getTrimTotalDur();
    if (durAttr === 'max') {
      trimStartSec = 0;
      trimEndSec = total;
    } else {
      const dur = Number(durAttr) || 15;
      trimEndSec = Math.min(total, trimStartSec + dur);
      if (trimEndSec - trimStartSec < dur && trimStartSec > 0) {
        trimStartSec = Math.max(0, trimEndSec - dur);
      }
    }
    updateTrimUI(total);
    haptic();
    startTrimPreview(trimStartSec);
  };
});

$('trimStartSlider').oninput = e => {
  const totalDur = getTrimTotalDur();
  const val = (Number(e.target.value) / 1000) * totalDur;
  trimStartSec = Math.min(val, trimEndSec - 0.5);
  updateTrimUI(totalDur);
  if (previewAudio.readyState >= 1) {
    try { previewAudio.currentTime = trimStartSec; } catch (err) {}
  }
};
$('trimStartSlider').onchange = () => {
  if (!trimPreviewing) {
    startTrimPreview(trimStartSec);
  } else if (previewAudio.readyState >= 1) {
    try { previewAudio.currentTime = trimStartSec; } catch (err) {}
  }
};

$('trimEndSlider').oninput = e => {
  trimEndTouched = true;
  const totalDur = getTrimTotalDur();
  const val = (Number(e.target.value) / 1000) * totalDur;
  trimEndSec = Math.max(val, trimStartSec + 0.5);
  updateTrimUI(totalDur);
  const previewEndSpot = Math.max(trimStartSec, trimEndSec - 3.0);
  updateLiveSeekUI(previewEndSpot);
  if (trimPreviewing && previewAudio.readyState >= 1) {
    try { previewAudio.currentTime = previewEndSpot; } catch (err) {}
  }
};

// Предпрослушивание выбранного куска
$('trimPreviewBtn').onclick = () => {
  if (!trimmingTrack) return;
  haptic();
  if (trimPreviewing) stopTrimPreview();
  else startTrimPreview();
};

let trimFadeEdges = true;
const fadeRowEl = $('fadeToggleRow');
if (fadeRowEl) {
  fadeRowEl.onclick = () => {
    trimFadeEdges = !trimFadeEdges;
    fadeRowEl.classList.toggle('on', trimFadeEdges);
    haptic();
  };
}

// =================================================================
// ЖИВАЯ СТУДИЯ ЭФФЕКТОВ В РЕАЛЬНОМ ВРЕМЕНИ (СКОРОСТЬ / БАС / ЭХО)
// =================================================================
const fxState = { speed: 1.0, bass: 0, reverb: 0 };
let fxTargetTrack = null;
let audioCtx = null;
let bassFilterNode = null;
let dryGainNode = null;
let wetGainNode = null;
let delayNode = null;
let feedbackGainNode = null;
let masterCompressorNode = null;

function resumeAudioContextIfNeeded() {
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

['touchstart', 'touchend', 'click', 'keydown'].forEach(ev => {
  document.addEventListener(ev, () => {
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }, { passive: true });
});

function initWebAudioGraph() {
  if (audioCtx) {
    resumeAudioContextIfNeeded();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    const srcNode = audioCtx.createMediaElementSource(audio);

    bassFilterNode = audioCtx.createBiquadFilter();
    bassFilterNode.type = 'lowshelf';
    bassFilterNode.frequency.value = 110;
    bassFilterNode.gain.value = fxState.bass;

    // Мягкая авто-компенсация входного гейна при сильном басе + студийный лимитер от хрипа (anti-clipping)
    dryGainNode = audioCtx.createGain();
    dryGainNode.gain.value = Math.max(0.72, 1.0 - (fxState.bass / 12) * 0.22);

    wetGainNode = audioCtx.createGain();
    wetGainNode.gain.value = (fxState.reverb / 100) * 0.52;

    delayNode = audioCtx.createDelay(1.0);
    delayNode.delayTime.value = 0.085;

    const dampFilter = audioCtx.createBiquadFilter();
    dampFilter.type = 'lowpass';
    dampFilter.frequency.value = 2600;

    feedbackGainNode = audioCtx.createGain();
    feedbackGainNode.gain.value = Math.min(0.65, (fxState.reverb / 100) * 0.6);

    masterCompressorNode = audioCtx.createDynamicsCompressor();
    masterCompressorNode.threshold.value = -3.0;
    masterCompressorNode.knee.value = 6.0;
    masterCompressorNode.ratio.value = 12.0;
    masterCompressorNode.attack.value = 0.003;
    masterCompressorNode.release.value = 0.15;

    srcNode.connect(bassFilterNode);
    bassFilterNode.connect(dryGainNode);
    dryGainNode.connect(masterCompressorNode);

    // Линия эха/реверба с обратной связью через общий мастер-лимитер
    bassFilterNode.connect(delayNode);
    delayNode.connect(dampFilter);
    dampFilter.connect(wetGainNode);
    wetGainNode.connect(masterCompressorNode);
    dampFilter.connect(feedbackGainNode);
    feedbackGainNode.connect(delayNode);

    masterCompressorNode.connect(audioCtx.destination);
  } catch (e) {
    // Если браузер не дал создать WebAudio граф, скорость/тон всё равно работают нативно через audio.playbackRate
  }
}

function applyLiveFxToAudio() {
  try {
    if ('preservesPitch' in audio) audio.preservesPitch = false;
    else if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = false;
    else if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = false;
    audio.playbackRate = fxState.speed;
  } catch (e) {}

  if (fxState.bass > 0 || fxState.reverb > 0) {
    initWebAudioGraph();
  }
  resumeAudioContextIfNeeded();
  if (bassFilterNode && audioCtx) {
    bassFilterNode.gain.setTargetAtTime(fxState.bass, audioCtx.currentTime, 0.03);
  }
  if (dryGainNode && audioCtx) {
    const compGain = Math.max(0.72, 1.0 - (fxState.bass / 12) * 0.22);
    dryGainNode.gain.setTargetAtTime(compGain, audioCtx.currentTime, 0.03);
  }
  if (wetGainNode && feedbackGainNode && audioCtx) {
    const revNorm = fxState.reverb / 100;
    wetGainNode.gain.setTargetAtTime(revNorm * 0.52, audioCtx.currentTime, 0.03);
    feedbackGainNode.gain.setTargetAtTime(Math.min(0.68, revNorm * 0.62), audioCtx.currentTime, 0.03);
  }
}

function updateFxUI() {
  const spSlider = $('fxSpeedSlider');
  const bsSlider = $('fxBassSlider');
  const rvSlider = $('fxReverbSlider');

  const spPct = ((fxState.speed - 0.70) / 0.70) * 100;
  const bsPct = (fxState.bass / 12) * 100;
  const rvPct = (fxState.reverb / 80) * 100;

  if (spSlider) {
    spSlider.value = String(Math.round(fxState.speed * 100));
    spSlider.style.setProperty('--val', Math.max(0, Math.min(100, spPct)).toFixed(1) + '%');
  }
  if (bsSlider) {
    bsSlider.value = String(Math.round(fxState.bass));
    bsSlider.style.setProperty('--val', Math.max(0, Math.min(100, bsPct)).toFixed(1) + '%');
  }
  if (rvSlider) {
    rvSlider.value = String(Math.round(fxState.reverb));
    rvSlider.style.setProperty('--val', Math.max(0, Math.min(100, rvPct)).toFixed(1) + '%');
  }

  $('fxSpeedVal').textContent = fxState.speed.toFixed(2) + 'x';
  $('fxBassVal').textContent = (fxState.bass > 0 ? '+' : '') + Math.round(fxState.bass) + ' дБ';
  $('fxReverbVal').textContent = Math.round(fxState.reverb) + '%';

  // Подсвечиваем активный пресет, если параметры совпадают
  const presets = {
    normal: [1.0, 0, 0],
    sped: [1.18, 0, 0],
    slow: [0.84, 2, 40],
    bass: [1.0, 10, 0],
    nightcore: [1.28, 3, 15]
  };
  document.querySelectorAll('#fxPresetsRow .fx-preset-btn').forEach(btn => {
    const p = presets[btn.dataset.preset];
    const match = p && Math.abs(fxState.speed - p[0]) < 0.015 && Math.round(fxState.bass) === p[1] && Math.round(fxState.reverb) === p[2];
    btn.classList.toggle('on', Boolean(match));
  });

  renderCustomFxPresets();

  const fxb = $('fxOpenBtn');
  if (fxb) {
    const hasActiveFx = (Math.abs(fxState.speed - 1.0) > 0.01) || (fxState.bass > 0) || (fxState.reverb > 0);
    fxb.classList.toggle('active', hasActiveFx);
    $('fxActiveDot')?.classList.toggle('hidden', !hasActiveFx);
  }
}

function openFxModal(track) {
  try { tg?.enableClosingConfirmation?.(); } catch (e) {}
  fxTargetTrack = track || queue[cur];
  if (!fxTargetTrack) return;
  $('fxTitle').textContent = clean(fxTargetTrack.title);
  $('fxArtist').textContent = fxTargetTrack.artist || '';
  const covEl = $('fxCoverImg');
  if (covEl) { covEl.onerror = () => window.covErr(covEl); covEl.src = getTrackCover(fxTargetTrack); }
  const badgeEl = $('fxTypeBadge');
  if (badgeEl) badgeEl.textContent = isCut(fxTargetTrack) ? 'Отрезок' : 'Полный трек';
  $('fxStatus').classList.add('hidden');
  updateFxUI();
  $('fxModal').classList.remove('hidden');
  haptic();

  // Если этот трек ещё не запущен в плеере — поставим его текущим
  const curTrack = queue[cur];
  if (!curTrack || curTrack.id !== fxTargetTrack.id) {
    const all = getLibraryTracks();
    const idx = all.findIndex(x => x.id === fxTargetTrack.id);
    if (idx >= 0) {
      queue = [...all];
      play(idx);
    }
  }
}

const closeFxModal = () => {
  try { tg?.disableClosingConfirmation?.(); } catch (e) {}
  $('fxModal').classList.add('hidden');
  haptic();
};
$('fxCloseBtn').onclick = closeFxModal;
$('fxCancelBtn').onclick = closeFxModal;

function renderCustomFxPresets() {
  const row = $('fxCustomPresetsRow');
  if (!row) return;
  row.innerHTML = '';
  if (!customFxPresets || !customFxPresets.length) {
    row.classList.add('hidden');
    return;
  }
  row.classList.remove('hidden');
  customFxPresets.forEach(cp => {
    const sp = Number(cp.speed) || 1.0;
    const bs = Number(cp.bass_db) || 0;
    const rv = Number(cp.reverb_pct) || 0;
    const isMatch = Math.abs(fxState.speed - sp) < 0.015 && Math.round(fxState.bass) === Math.round(bs) && Math.round(fxState.reverb) === Math.round(rv);

    const wrap = document.createElement('div');
    wrap.className = 'fx-preset-chip-wrap' + (isMatch ? ' on' : '');

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'fx-preset-chip-main';
    mainBtn.textContent = (cp.name || 'Пресет');
    mainBtn.onclick = () => {
      if (isMatch) {
        fxState.speed = 1.0; fxState.bass = 0; fxState.reverb = 0;
      } else {
        fxState.speed = sp; fxState.bass = bs; fxState.reverb = rv;
      }
      haptic();
      applyLiveFxToAudio();
      updateFxUI();
      if (audio.paused && queue.length) audio.play().catch(() => {});
    };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'fx-preset-chip-del';
    delBtn.textContent = '×';
    delBtn.title = 'Удалить пресет';
    delBtn.onclick = async e => {
      e.stopPropagation();
      haptic();
      customFxPresets = customFxPresets.filter(x => x.id !== cp.id);
      renderCustomFxPresets();
      try { await api('/api/delete_fx_preset', { preset_id: cp.id }); } catch (err) {}
    };

    wrap.appendChild(mainBtn);
    wrap.appendChild(delBtn);
    row.appendChild(wrap);
  });
}

$('fxShowSavePresetBtn').onclick = () => {
  const box = $('fxSavePresetBox');
  if (!box) return;
  const hidden = box.classList.toggle('hidden');
  haptic();
  if (!hidden) {
    const defName = fxState.speed.toFixed(2) + 'x' + (fxState.bass > 0 ? ' +' + fxState.bass + 'дБ' : '') + (fxState.reverb > 0 ? ' Эхо ' + fxState.reverb + '%' : '');
    const inp = $('fxPresetNameInp');
    if (inp) {
      inp.value = defName;
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
    }
  }
};

$('fxConfirmSavePresetBtn').onclick = async () => {
  const inp = $('fxPresetNameInp');
  const rawName = (inp?.value || '').trim();
  const defName = fxState.speed.toFixed(2) + 'x' + (fxState.bass > 0 ? ' +' + fxState.bass + 'дБ' : '');
  const name = rawName || defName;
  haptic();
  $('fxSavePresetBox')?.classList.add('hidden');
  try {
    const r = await api('/api/save_fx_preset', {
      name,
      speed: fxState.speed,
      bass_db: fxState.bass,
      reverb_pct: fxState.reverb
    });
    const d = await r.json();
    if (d.ok && d.preset) {
      customFxPresets.push(d.preset);
      updateFxUI();
      showToast('Пресет «' + name + '» сохранён');
    }
  } catch (e) {}
};

$('fxResetBtn').onclick = () => {
  fxState.speed = 1.0;
  fxState.bass = 0;
  fxState.reverb = 0;
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};

document.querySelectorAll('#fxPresetsRow .fx-preset-btn').forEach(btn => {
  btn.onclick = () => {
    const code = btn.dataset.preset;
    // Повторное нажатие на активный пресет отменяет его и возвращает к оригиналу
    if (code !== 'normal' && btn.classList.contains('on')) {
      fxState.speed = 1.0; fxState.bass = 0; fxState.reverb = 0;
    } else if (code === 'normal') { fxState.speed = 1.0; fxState.bass = 0; fxState.reverb = 0; }
    else if (code === 'sped') { fxState.speed = 1.18; fxState.bass = 0; fxState.reverb = 0; }
    else if (code === 'slow') { fxState.speed = 0.84; fxState.bass = 2; fxState.reverb = 40; }
    else if (code === 'bass') { fxState.speed = 1.0; fxState.bass = 10; fxState.reverb = 0; }
    else if (code === 'nightcore') { fxState.speed = 1.28; fxState.bass = 3; fxState.reverb = 15; }
    haptic();
    applyLiveFxToAudio();
    updateFxUI();
    if (audio.paused && queue.length) audio.play().catch(() => {});
  };
});

$('fxSpeedSlider').oninput = e => {
  fxState.speed = Number(e.target.value) / 100;
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxSpeedMinusBtn').onclick = () => {
  fxState.speed = Math.round(Math.max(0.70, fxState.speed - 0.05) * 100) / 100;
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxSpeedPlusBtn').onclick = () => {
  fxState.speed = Math.round(Math.min(1.40, fxState.speed + 0.05) * 100) / 100;
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};

$('fxBassSlider').oninput = e => {
  fxState.bass = Number(e.target.value);
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxBassMinusBtn').onclick = () => {
  fxState.bass = Math.max(0, fxState.bass - 1);
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxBassPlusBtn').onclick = () => {
  fxState.bass = Math.min(12, fxState.bass + 1);
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};

$('fxReverbSlider').oninput = e => {
  fxState.reverb = Number(e.target.value);
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxReverbMinusBtn').onclick = () => {
  fxState.reverb = Math.max(0, fxState.reverb - 10);
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};
$('fxReverbPlusBtn').onclick = () => {
  fxState.reverb = Math.min(80, fxState.reverb + 10);
  haptic();
  applyLiveFxToAudio();
  updateFxUI();
};

$('fxTogglePlayBtn').onclick = () => {
  haptic();
  if (!queue.length && fxTargetTrack) {
    queue = [fxTargetTrack];
    play(0);
    return;
  }
  audio.paused ? audio.play() : audio.pause();
};

$('fxSaveBtn').onclick = async () => {
  const t = fxTargetTrack || queue[cur];
  if (!t) return;
  const st = $('fxStatus');
  st.classList.remove('hidden');
  if (Math.abs(fxState.speed - 1.0) < 0.01 && fxState.bass === 0 && fxState.reverb === 0) {
    st.textContent = 'Подвинь ползунки или выбери пресет, чтобы сохранить новую версию';
    return;
  }
  st.textContent = 'Обрабатываю и сохраняю трек…';
  $('fxSaveBtn').disabled = true;
  haptic();
  try {
    const r = await api('/api/custom_fx_track', {
      track_id: t.id,
      speed: fxState.speed,
      bass_db: fxState.bass,
      reverb_pct: fxState.reverb
    });
    const d = await r.json();
    if (r.ok && d.ok && d.fx_track) {
      st.textContent = 'Сохранено в медиатеку';
      // Сбрасываем живые фильтры на 1.0x, чтобы сохранённый трек не ускорялся дважды
      fxState.speed = 1.0;
      fxState.bass = 0;
      fxState.reverb = 0;
      applyLiveFxToAudio();
      updateFxUI();
      await load();
      setTimeout(() => {
        $('fxModal').classList.add('hidden');
        const freshAll = playlists.fav_all?.tracks || [];
        const idx = freshAll.findIndex(x => x.id === d.fx_track.id);
        if (idx >= 0) {
          queue = [...freshAll];
          play(idx);
        }
      }, 500);
    } else {
      st.textContent = 'Не удалось сохранить: ' + (d.error || 'ошибка сервера');
    }
  } catch (e) {
    st.textContent = 'Ошибка соединения с сервером';
  } finally {
    $('fxSaveBtn').disabled = false;
  }
};

// Сохранение нарезанного фрагмента через API
$('trimSaveBtn').onclick = async () => {
  if (!trimmingTrack) return;
  stopTrimPreview();
  const st = $('trimStatus');
  st.classList.remove('hidden');
  st.textContent = 'Сохраняю фрагмент…';
  $('trimSaveBtn').disabled = true;
  haptic();

  try {
    const r = await api('/api/trim_track', {
      track_id: trimmingTrack.id,
      source_cut_id: trimmingSourceCutId,
      start_sec: trimStartSec,
      end_sec: trimEndSec,
      fade_edges: trimFadeEdges
    });
    const d = await r.json();
    if (r.ok && d.ok && d.cut_track) {
      st.textContent = 'Фрагмент сохранён в медиатеку';
      await load();
      setTimeout(() => {
        $('trimModal').classList.add('hidden');
        const freshAll = playlists.fav_all?.tracks || [];
        const idx = freshAll.findIndex(x => x.id === d.cut_track.id);
        if (idx >= 0) {
          queue = [...freshAll];
          play(idx);
        }
      }, 600);
    } else {
      st.textContent = 'Не удалось обрезать: ' + (d.error || 'ошибка сервера');
    }
  } catch (e) {
    st.textContent = 'Ошибка соединения с сервером';
  } finally {
    $('trimSaveBtn').disabled = false;
  }
};

// =================================================================
// ВКЛАДКИ И НАВИГАЦИЯ
// =================================================================
function switchTab(tab) {
  currentTab = tab;
  haptic();
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('viewLibrary').classList.toggle('hidden', tab !== 'library');
  $('viewSearch').classList.toggle('hidden', tab !== 'search');
  $('viewPlaylists').classList.toggle('hidden', tab !== 'playlists');

  if (tab === 'library') renderLibrary();
  else if (tab === 'playlists') renderPlaylistsView();
  else if (tab === 'search') {
    setTimeout(() => $('searchInput')?.focus(), 50);
  }
}

document.querySelectorAll('.bottom-nav .nav-tab').forEach(b => {
  b.onclick = () => switchTab(b.dataset.tab);
});

// =================================================================
// ОТРИСОВКА СПИСКОВ ТРЕКОВ
// =================================================================
function getLibraryTracks() {
  const all = playlists.fav_all?.tracks || [];
  if (libFilter === 'cuts') return all.filter(isCut);
  if (libFilter === 'full') return all.filter(t => !isCut(t));
  if (libFilter === 'liked') {
    const likedSet = new Set(taste.liked || []);
    return all.filter(t => likedSet.has(t.id));
  }
  return all;
}

function renderTrackListInto(boxId, list) {
  const box = $(boxId);
  if (!box) return;
  box.innerHTML = '';
  if (!list.length) {
    if (boxId === 'tracksList' && (isStaticWithoutBackend() || isBackendOffline)) {
      box.innerHTML = '<p class="empty">' + (isStaticWithoutBackend()
        ? 'Подключи запущенный бот через кнопку в Telegram — здесь появится твоя медиатека.'
        : 'Бот на ПК сейчас офлайн. Включи его и нажми «Проверить связь» выше.') + '</p>';
    } else if (boxId === 'tracksList' && isLibLoading && !(playlists.fav_all?.tracks || []).length) {
      box.innerHTML = '<p class="empty">Загружаю медиатеку…</p>';
    } else {
      box.innerHTML = '<p class="empty">Здесь пока пусто.</p>';
    }
    return;
  }
  const a = queue[cur];
  list.forEach((t, i) => {
    const isSelected = selectedTrackIds.has(t.id);
    const on = a && a.id === t.id;
    const isPlaying = on && !audio.paused && !loading;
    const isLoadingThis = on && loading;
    const r = document.createElement('div');
    r.className = 'row' + (on ? ' on' : '') + (isSelected ? ' selected' : '');
    const cv = getTrackCover(t);

    const overlayContent = isLoadingThis
      ? '<div class="spin"></div>'
      : isPlaying
        ? '<div class="eq-bars"><div class="eq-bar"></div><div class="eq-bar"></div><div class="eq-bar"></div></div>'
        : I.play;

    const badgeHtml = isCut(t) ? '<span class="badge-tag">' + esc(t.badge || 'Отрезок') + '</span>' : '';
    const chkHtml = selectMode
      ? '<div class="chk-box' + (isSelected ? ' checked' : '') + '"><svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></div>'
      : '';

    r.innerHTML = chkHtml +
      '<div class="rp">' +
      '<img src="' + esc(cv) + '" alt="Cover" loading="lazy" onerror="window.covErr(this)">' +
      '<div class="rp-overlay">' + overlayContent + '</div>' +
      '</div>' +
      '<div class="rm">' +
      '<span class="rm-title">' + esc(clean(t.title)) + '</span>' +
      '<div class="rm-sub"><span>' + esc(t.artist) + ' · ' + fmt(t.duration) + '</span>' + badgeHtml + '</div>' +
      '</div>' +
      (!selectMode ? '<button class="ic">' + I.more + '</button>' : '');

    let pressTimer = null;
    let didLongPress = false;
    const startTrackPress = () => {
      didLongPress = false;
      if (selectMode) return;
      pressTimer = setTimeout(() => {
        didLongPress = true;
        window._ignoreClickUntil = Date.now() + 450;
        toggleSelectMode(true);
        selectedTrackIds.add(t.id);
        updateBatchUI();
        renderAllTrackLists();
        haptic();
      }, 400);
    };
    const cancelTrackPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };
    r.addEventListener('touchstart', startTrackPress, { passive: true });
    r.addEventListener('touchend', cancelTrackPress, { passive: true });
    r.addEventListener('touchmove', cancelTrackPress, { passive: true });
    r.addEventListener('mousedown', startTrackPress);
    r.addEventListener('mouseup', cancelTrackPress);
    r.addEventListener('mouseleave', cancelTrackPress);

    r.onclick = e => {
      if (window._ignoreClickUntil && Date.now() < window._ignoreClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (didLongPress) {
        didLongPress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (selectMode) {
        if (selectedTrackIds.has(t.id)) selectedTrackIds.delete(t.id);
        else selectedTrackIds.add(t.id);
        haptic();
        updateBatchUI();
        renderAllTrackLists();
        return;
      }
      if (e.target.closest('.ic')) return;
      if (on) { audio.paused ? audio.play() : audio.pause(); return; }
      queue = [...list];
      play(i);
    };
    const moreBtn = r.querySelector('.ic');
    if (moreBtn) moreBtn.onclick = () => sheet(t);
    box.appendChild(r);
  });
}

function updateFilterPillCounts() {
  const all = playlists.fav_all?.tracks || [];
  const likedSet = new Set(taste.liked || []);
  const counts = {
    all: all.length,
    cuts: all.filter(isCut).length,
    full: all.filter(t => !isCut(t)).length,
    liked: all.filter(t => likedSet.has(t.id)).length
  };
  const labels = { all: 'Все', cuts: 'Отрезки', full: 'Полные', liked: 'Любимые' };
  document.querySelectorAll('#libFilters .pill').forEach(b => {
    const f = b.dataset.filter;
    if (!labels[f]) return;
    const cnt = counts[f] || 0;
    b.innerHTML = '<span>' + labels[f] + '</span>' + (cnt > 0 ? '<span class="pill-cnt">' + cnt + '</span>' : '');
  });
}

function renderLibrary() {
  updateFilterPillCounts();
  const tracks = getLibraryTracks();
  const selBtn = $('libSelectModeBtn');
  if (selBtn) {
    selBtn.style.display = (tracks.length > 0 || selectMode) ? '' : 'none';
    selBtn.textContent = selectMode ? 'Готово' : 'Выбрать';
  }
  renderTrackListInto('tracksList', tracks);
}
const libSelBtn = $('libSelectModeBtn');
if (libSelBtn) libSelBtn.onclick = () => toggleSelectMode();
const themeToggleBtn = $('themeToggleBtn');
if (themeToggleBtn) {
  themeToggleBtn.onclick = () => {
    const curTheme = document.documentElement.getAttribute('data-theme') === 'paper' ? 'paper' : 'studio';
    const nextTheme = curTheme === 'paper' ? 'studio' : 'paper';
    applyAppTheme(nextTheme);
    haptic();
    showToast(nextTheme === 'paper' ? 'Тема: Журнальная бумага' : 'Тема: Аналоговая студия');
  };
}

function renderAllTrackLists() {
  if (currentTab === 'library') renderLibrary();
  else if (currentTab === 'playlists' && viewingPlaylistKey) renderPlaylistDetail();
  else if (currentTab === 'search') renderSearchResults();
}

document.querySelectorAll('#libFilters .pill').forEach(b => {
  b.onclick = () => {
    libFilter = b.dataset.filter;
    document.querySelectorAll('#libFilters .pill').forEach(x => x.classList.toggle('on', x === b));
    haptic();
    savePlayerState();
    renderLibrary();
  };
});

// =================================================================
// ПЛЕЙЛИСТЫ И МУЛЬТИВЫБОР
// =================================================================
let plSelectMode = false;
const selectedPlaylistKeys = new Set();

function togglePlSelectMode(enable) {
  plSelectMode = enable !== undefined ? enable : !plSelectMode;
  const pb = $('plBatchBar');
  const btn = $('plSelectModeBtn');
  if (!plSelectMode) {
    selectedPlaylistKeys.clear();
    if (pb) pb.classList.add('hidden');
    if (btn) btn.textContent = 'Выбрать';
    if (queue[cur]) $('bar')?.classList.remove('hidden');
  } else {
    if (pb) pb.classList.remove('hidden');
    if (btn) btn.textContent = 'Отмена';
    $('bar')?.classList.add('hidden');
    updatePlBatchUI();
  }
  haptic();
  syncTgBackButton();
  renderPlaylistsView();
}

function getCustomPlaylistKeys() {
  return Object.keys(playlists).filter(k => !NAMES[k]);
}

function updatePlBatchUI() {
  const count = selectedPlaylistKeys.size;
  const bc = $('plBatchCount');
  if (bc) bc.textContent = 'Выбрано: ' + count;
  const customKeys = getCustomPlaylistKeys();
  const allSelected = customKeys.length > 0 && customKeys.every(k => selectedPlaylistKeys.has(k));
  const ab = $('plBatchAllBtn');
  if (ab) ab.textContent = allSelected ? 'Снять все' : 'Выбрать все';
  const delBtn = $('plBatchDeleteBtn');
  if (delBtn) delBtn.disabled = (count === 0);
}

const plSelectBtn = $('plSelectModeBtn');
if (plSelectBtn) plSelectBtn.onclick = () => togglePlSelectMode();
const plCancelBtn = $('plBatchCancelBtn');
if (plCancelBtn) plCancelBtn.onclick = () => togglePlSelectMode(false);
const plAllBtn = $('plBatchAllBtn');
if (plAllBtn) {
  plAllBtn.onclick = () => {
    const customKeys = getCustomPlaylistKeys();
    const allSelected = customKeys.length > 0 && customKeys.every(k => selectedPlaylistKeys.has(k));
    if (allSelected) customKeys.forEach(k => selectedPlaylistKeys.delete(k));
    else customKeys.forEach(k => selectedPlaylistKeys.add(k));
    haptic();
    updatePlBatchUI();
    renderPlaylistsView();
  };
}
const plDelBtn = $('plBatchDeleteBtn');
if (plDelBtn) {
  plDelBtn.onclick = async () => {
    const count = selectedPlaylistKeys.size;
    if (!count) return;
    haptic();
    const keys = Array.from(selectedPlaylistKeys);
    keys.forEach(k => {
      delete playlists[k];
      if (viewingPlaylistKey === k) viewingPlaylistKey = null;
    });
    togglePlSelectMode(false);
    renderPlaylistsView();
    showToast('Удаление плейлистов...');
    try {
      const r = await api('/api/delete_playlist', { pl_ids: keys });
      const res = await r.json();
      if (res.ok) {
        showToast('Плейлисты удалены: ' + count);
      } else {
        showToast(res.error || 'Ошибка удаления');
      }
    } catch (e) {
      showToast('Ошибка связи с сервером');
    }
    await load();
  };
}

function renderPlaylistsView() {
  if (viewingPlaylistKey) {
    $('playlistsOverview').classList.add('hidden');
    $('playlistDetail').classList.remove('hidden');
    renderPlaylistDetail();
    return;
  }
  $('playlistsOverview').classList.remove('hidden');
  $('playlistDetail').classList.add('hidden');

  // 1. Обновляем счетчики в системных хабах
  const favCount = playlists.fav_all?.tracks?.length || 0;
  const cutCount = playlists.tiktok_cuts?.tracks?.length || 0;
  const fullCount = playlists.full_tracks?.tracks?.length || 0;

  const mFav = $('hubMetaFavAll');
  if (mFav) mFav.textContent = fmtTracksCount(favCount) + ' · Вся медиатека';
  const mCut = $('hubMetaTiktokCuts');
  if (mCut) mCut.textContent = cutCount + ' ' + pluralize(cutCount, ['нарезка', 'нарезки', 'нарезок']);
  const mFull = $('hubMetaFullTracks');
  if (mFull) mFull.textContent = fullCount + ' ' + pluralize(fullCount, ['полная версия', 'полные версии', 'полных версий']);

  // Клики по системным хабам (переход в коллекцию)
  const hFav = $('hubFavAll');
  if (hFav) hFav.onclick = () => { viewingPlaylistKey = 'fav_all'; haptic(); renderPlaylistsView(); };
  const hCut = $('hubTiktokCuts');
  if (hCut) hCut.onclick = () => { viewingPlaylistKey = 'tiktok_cuts'; haptic(); renderPlaylistsView(); };
  const hFull = $('hubFullTracks');
  if (hFull) hFull.onclick = () => { viewingPlaylistKey = 'full_tracks'; haptic(); renderPlaylistsView(); };

  // 2. Пользовательские плейлисты
  const customKeys = getCustomPlaylistKeys();
  const badge = $('customPlBadge');
  if (badge) badge.textContent = customKeys.length;

  const plSelectModeBtn = $('plSelectModeBtn');
  if (plSelectModeBtn) {
    plSelectModeBtn.style.display = customKeys.length > 0 ? '' : 'none';
    plSelectModeBtn.textContent = plSelectMode ? 'Готово' : 'Выбрать';
  }

  const emptyBox = $('customPlaylistsEmpty');
  const grid = $('playlistsGrid');

  if (customKeys.length === 0) {
    if (emptyBox) emptyBox.classList.remove('hidden');
    if (grid) { grid.classList.add('hidden'); grid.innerHTML = ''; }
    if (plSelectMode) togglePlSelectMode(false);
    return;
  }

  if (emptyBox) emptyBox.classList.add('hidden');
  if (grid) {
    grid.classList.remove('hidden');
    grid.innerHTML = '';
  }

  customKeys.forEach(k => {
    const pl = playlists[k] || { name: 'Плейлист', tracks: [] };
    const tracks = pl.tracks || [];
    const isSelected = selectedPlaylistKeys.has(k);

    let coverHtml = '';
    if (tracks.length >= 4) {
      const c1 = getTrackCover(tracks[0]) || (customCovers[0] || DEFAULT_PLACEHOLDER_COVER);
      const c2 = getTrackCover(tracks[1]) || (customCovers[1] || DEFAULT_PLACEHOLDER_COVER);
      const c3 = getTrackCover(tracks[2]) || (customCovers[2] || DEFAULT_PLACEHOLDER_COVER);
      const c4 = getTrackCover(tracks[3]) || (customCovers[3] || DEFAULT_PLACEHOLDER_COVER);
      coverHtml = '<div class="pl-cover-box pl-mosaic-4">' +
        '<img class="pl-mosaic-img" src="' + esc(c1) + '" alt="" loading="lazy" onerror="window.covErr(this)">' +
        '<img class="pl-mosaic-img" src="' + esc(c2) + '" alt="" loading="lazy" onerror="window.covErr(this)">' +
        '<img class="pl-mosaic-img" src="' + esc(c3) + '" alt="" loading="lazy" onerror="window.covErr(this)">' +
        '<img class="pl-mosaic-img" src="' + esc(c4) + '" alt="" loading="lazy" onerror="window.covErr(this)">' +
        '</div>';
    } else if (tracks.length > 0) {
      const firstCov = getTrackCover(tracks[0]) || (customCovers[0] || DEFAULT_PLACEHOLDER_COVER);
      coverHtml = '<div class="pl-cover-box"><img class="pl-card-cover" src="' + esc(firstCov) + '" alt="" loading="lazy" onerror="window.covErr(this)"></div>';
    } else {
      coverHtml = '<div class="pl-cover-box pl-empty-box"><svg viewBox="0 0 24 24"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg></div>';
    }

    let chkHtml = '';
    if (plSelectMode) {
      chkHtml = '<div class="pl-chk"><div class="chk-box ' + (isSelected ? 'checked' : '') + '">' +
        '<svg viewBox="0 0 24 24"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg>' +
        '</div></div>';
    }

    const card = document.createElement('div');
    card.className = 'pl-card' + (isSelected ? ' selected' : '');
    card.innerHTML = chkHtml + coverHtml +
      '<div class="pl-card-footer">' +
        '<div class="pl-card-info">' +
          '<div class="pl-card-title">' + esc(pl.name) + '</div>' +
          '<div class="pl-card-count">' + fmtTracksCount(tracks.length) + '</div>' +
        '</div>' +
        (!plSelectMode ? '<button type="button" class="pl-card-menu-btn" title="Опции">' +
          '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>' +
        '</button>' : '') +
      '</div>';

    // Кнопка меню ••• на карточке
    const menuBtn = card.querySelector('.pl-card-menu-btn');
    if (menuBtn) {
      menuBtn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        haptic();
        openPlaylistOptionsMenu(k);
      };
    }

    // Долгое нажатие (long-press) для входа в мультивыбор
    let pressTimer = null;
    let didLongPress = false;
    const startPlPress = () => {
      didLongPress = false;
      if (plSelectMode) return;
      pressTimer = setTimeout(() => {
        didLongPress = true;
        window._ignoreClickUntil = Date.now() + 450;
        togglePlSelectMode(true);
        selectedPlaylistKeys.add(k);
        haptic();
        updatePlBatchUI();
        renderPlaylistsView();
      }, 400);
    };
    const cancelPlPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };
    card.addEventListener('touchstart', startPlPress, { passive: true });
    card.addEventListener('touchend', cancelPlPress, { passive: true });
    card.addEventListener('touchmove', cancelPlPress, { passive: true });
    card.addEventListener('mousedown', startPlPress);
    card.addEventListener('mouseup', cancelPlPress);
    card.addEventListener('mouseleave', cancelPlPress);

    card.onclick = e => {
      if (window._ignoreClickUntil && Date.now() < window._ignoreClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (didLongPress) {
        didLongPress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (plSelectMode) {
        if (selectedPlaylistKeys.has(k)) selectedPlaylistKeys.delete(k);
        else selectedPlaylistKeys.add(k);
        haptic();
        updatePlBatchUI();
        renderPlaylistsView();
        return;
      }
      viewingPlaylistKey = k;
      haptic();
      renderPlaylistsView();
    };

    grid.appendChild(card);
  });
}

function renderPlaylistDetail() {
  const pl = playlists[viewingPlaylistKey];
  if (!pl) { viewingPlaylistKey = null; renderPlaylistsView(); return; }
  const isSys = Boolean(NAMES[viewingPlaylistKey]);
  const title = NAMES[viewingPlaylistKey] || pl.name;
  const tracks = pl.tracks || [];

  $('plDetailTitle').textContent = title;

  // Расчет общей длительности плейлиста
  const totalSec = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  let durStr = '';
  if (totalSec > 0) {
    if (totalSec < 60) {
      durStr = ' · ' + Math.round(totalSec) + ' сек';
    } else {
      const mins = Math.floor(totalSec / 60);
      durStr = ' · ' + (mins >= 60 ? Math.floor(mins / 60) + ' ч ' + (mins % 60) + ' мин' : mins + ' мин');
    }
  }
  $('plDetailCount').textContent = fmtTracksCount(tracks.length) + durStr;

  // Отрисовка центрального артворка в деталях
  const heroCov = $('plDetailHeroCover');
  if (heroCov) {
    heroCov.className = 'pl-detail-cover';
    if (viewingPlaylistKey === 'fav_all') {
      heroCov.classList.add('sys-hero-fav');
      heroCov.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>';
    } else if (viewingPlaylistKey === 'tiktok_cuts') {
      heroCov.classList.add('sys-hero-cut');
      heroCov.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm0 12c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3h-3z"/></svg>';
    } else if (viewingPlaylistKey === 'full_tracks') {
      heroCov.classList.add('sys-hero-full');
      heroCov.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 14.5c-2.49 0-4.5-2.01-4.5-4.5S9.51 7.5 12 7.5s4.5 2.01 4.5 4.5-2.01 4.5-4.5 4.5zm0-5.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z"/></svg>';
    } else if (tracks.length > 0) {
      const c = getTrackCover(tracks[0]) || (customCovers[0] || DEFAULT_PLACEHOLDER_COVER);
      heroCov.innerHTML = '<img src="' + esc(c) + '" alt="" onerror="window.covErr(this)">';
    } else {
      heroCov.classList.add('pl-empty-box');
      heroCov.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>';
    }
  }

  // Отрисовка списка треков
  renderTrackListInto('plTracksList', tracks);

  // Кнопки управления
  $('plPlayAllBtn').onclick = () => {
    if (!tracks.length) {
      showToast('В этом плейлисте пока нет треков');
      return;
    }
    queue = [...tracks];
    play(0);
  };
  $('plShuffleBtn').onclick = () => {
    if (!tracks.length) {
      showToast('В этом плейлисте пока нет треков');
      return;
    }
    const v = [...tracks];
    for (let i = v.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [v[i], v[j]] = [v[j], v[i]];
    }
    queue = v;
    play(0);
  };

  // Кнопка меню опций плейлиста в шапке
  $('plOptionsBtn').onclick = () => {
    haptic();
    if (isSys) {
      const b = $('sbox');
      $('sheet').classList.remove('hidden');
      b.innerHTML = '<div class="sbox-hdr"><h3>' + esc(title) + '</h3></div>' +
        '<p style="color:var(--text-muted);font-size:13px;margin:10px 0 16px;">Системная коллекция автоматически наполняется твоими треками.</p>';
      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = 'Закрыть';
      cancelBtn.onclick = closeSheet;
      b.appendChild(cancelBtn);
      return;
    }
    openPlaylistOptionsMenu(viewingPlaylistKey);
  };
}

// Меню опций плейлиста (Переименовать, Удалить)
function openPlaylistOptionsMenu(key) {
  const pl = playlists[key];
  if (!pl) return;
  const b = $('sbox');
  $('sheet').classList.remove('hidden');
  b.innerHTML = '<div class="sbox-hdr"><h3>' + esc(pl.name) + '</h3></div>';

  const add = (txt, fn, cls, iconSvg) => {
    const x = document.createElement('button');
    x.innerHTML = (iconSvg || '') + '<span>' + esc(txt) + '</span>';
    if (cls) x.className = cls;
    x.onclick = fn;
    b.appendChild(x);
  };

  // 1. Переименовать
  add('Переименовать плейлист', () => {
    closeSheet();
    openRenamePlaylistDialog(key);
  }, '', '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>');

  // 2. Удалить
  add('Удалить плейлист', async () => {
    closeSheet();
    delete playlists[key];
    if (viewingPlaylistKey === key) viewingPlaylistKey = null;
    renderPlaylistsView();
    haptic();
    showToast('Удаление плейлиста...');
    try {
      const r = await api('/api/delete_playlist', { pl_id: key });
      const res = await r.json();
      if (res.ok) showToast('Плейлист удален');
      else showToast(res.error || 'Ошибка удаления');
    } catch (e) {
      showToast('Ошибка связи с сервером');
    }
    await load();
  }, 'danger', '<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>');

  // 3. Отмена
  add('Отмена', closeSheet, '', '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>');
}

// Диалог переименования
function openRenamePlaylistDialog(key) {
  const pl = playlists[key];
  if (!pl) return;
  const b = $('sbox');
  $('sheet').classList.remove('hidden');
  b.innerHTML = '<div class="sbox-hdr"><h3>Переименовать плейлист</h3></div>' +
    '<div style="margin:12px 0 16px"><input id="renamePlInput" type="text" value="' + esc(pl.name) + '" autofocus style="width:100%;padding:11px 14px;background:var(--surface-hover);border:1px solid var(--border-focus);border-radius:12px;color:var(--text-main);font-size:15px;outline:none;"></div>';

  const btn = document.createElement('button');
  btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg><span>Сохранить</span>';
  btn.style.fontWeight = '700';
  btn.style.color = 'var(--brand)';
  btn.onclick = async () => {
    const n = $('renamePlInput')?.value.trim();
    if (!n || n === pl.name) { closeSheet(); return; }
    closeSheet();
    haptic();
    pl.name = n;
    renderPlaylistsView();
    showToast('Сохранение...');
    try {
      const r = await api('/api/rename_playlist', { pl_id: key, name: n });
      const res = await r.json();
      if (res.ok) showToast('Плейлист переименован');
      else showToast(res.error || 'Ошибка');
    } catch (e) {
      showToast('Ошибка связи');
    }
    await load();
  };
  b.appendChild(btn);

  const cancelBtn = document.createElement('button');
  cancelBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg><span>Отмена</span>';
  cancelBtn.onclick = closeSheet;
  b.appendChild(cancelBtn);

  setTimeout(() => {
    const inp = $('renamePlInput');
    if (inp) { inp.focus(); inp.select(); }
  }, 60);
}

// Диалог создания плейлиста
function openCreatePlaylistDialog() {
  const b = $('sbox');
  $('sheet').classList.remove('hidden');
  b.innerHTML = '<div class="sbox-hdr"><h3>Новый плейлист</h3></div>' +
    '<div style="margin:12px 0 16px"><input id="newPlInput" type="text" placeholder="Название (например: В авто, Phonk, Chill)" autofocus style="width:100%;padding:11px 14px;background:var(--surface-hover);border:1px solid var(--border-focus);border-radius:12px;color:var(--text-main);font-size:15px;outline:none;"></div>';

  const btn = document.createElement('button');
  btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg><span>Создать</span>';
  btn.style.fontWeight = '700';
  btn.style.color = 'var(--brand)';
  btn.onclick = async () => {
    const n = $('newPlInput')?.value.trim();
    if (!n) return;
    closeSheet();
    haptic();
    try {
      const r = await api('/api/create_playlist', { name: n });
      const res = await r.json();
      await load();
      if (res.pl_id) {
        viewingPlaylistKey = res.pl_id;
        renderPlaylistsView();
      }
    } catch (e) {
      showToast('Ошибка создания плейлиста');
    }
  };
  b.appendChild(btn);

  const cancelBtn = document.createElement('button');
  cancelBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg><span>Отмена</span>';
  cancelBtn.onclick = closeSheet;
  b.appendChild(cancelBtn);

  setTimeout(() => $('newPlInput')?.focus(), 60);
}

$('plBackBtn').onclick = () => {
  viewingPlaylistKey = null;
  haptic();
  syncTgBackButton();
  renderPlaylistsView();
};

const cPlBtn = $('createPlBtn');
if (cPlBtn) cPlBtn.onclick = openCreatePlaylistDialog;

// =================================================================
// ПОИСК И ОНЛАЙН СКАЧИВАНИЕ (SMART UNIFIED SEARCH)
// =================================================================
function isTikTokUrl(str) {
  if (!str) return false;
  return /tiktok\.com/i.test(str) || /^https?:\/\/(vm|vt|www)\.tiktok\.com/i.test(str);
}

function renderSearchResults() {
  const raw = ($('searchInput')?.value || '').trim();
  const q = raw.toLowerCase();
  const clr = $('searchClearBtn');
  const pasteBtn = $('searchPasteBtn');
  const ttCard = $('tiktokImportCard');
  const emptyHint = $('searchEmptyHint');
  const prompt = $('onlineSearchPrompt');
  const label = $('onlineQueryLabel');
  const sec = $('searchResultsSection');

  if (clr) clr.classList.toggle('hidden', !raw);
  if (pasteBtn) pasteBtn.classList.toggle('hidden', !!raw);

  // Синхронизируем скрытый инпут для полной совместимости
  const ttInp = $('ttUrlInput');
  if (ttInp) ttInp.value = raw;

  // 1. Сценарий: Пользователь вставил ссылку на TikTok
  if (isTikTokUrl(raw)) {
    if (ttCard) ttCard.classList.remove('hidden');
    if (emptyHint) emptyHint.classList.add('hidden');
    if (prompt) prompt.classList.add('hidden');
    if (sec) sec.classList.add('hidden');
    return;
  }

  // Не TikTok ссылка - прячем карточку TikTok
  if (ttCard) ttCard.classList.add('hidden');

  // 2. Сценарий: Текстовый поиск (поиск по названию / артисту)
  if (q.length >= 2) {
    if (emptyHint) emptyHint.classList.add('hidden');
    if (label) label.textContent = raw;
    if (prompt) prompt.classList.remove('hidden');

    const all = playlists.fav_all?.tracks || [];
    const matches = all.filter(t => ((t.title || '') + ' ' + (t.artist || '')).toLowerCase().includes(q));
    if (sec) sec.classList.toggle('hidden', !matches.length);
    renderTrackListInto('searchResultsList', matches);
  } else {
    // 3. Сценарий: Поле пустое или меньше 2 символов
    if (prompt) prompt.classList.add('hidden');
    if (sec) sec.classList.add('hidden');
    if (emptyHint) emptyHint.classList.remove('hidden');
  }
}

$('searchInput').oninput = renderSearchResults;
$('searchClearBtn').onclick = () => {
  $('searchInput').value = '';
  if ($('ttUrlInput')) $('ttUrlInput').value = '';
  const ttStatus = $('ttStatusText');
  if (ttStatus) ttStatus.classList.add('hidden');
  renderSearchResults();
  haptic();
};

const searchPasteBtn = $('searchPasteBtn');
if (searchPasteBtn) {
  searchPasteBtn.onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        $('searchInput').value = text.trim();
        renderSearchResults();
        haptic();
      }
    } catch (e) {
      showToast('Вставь ссылку вручную в поле');
    }
  };
}

let onlineSearchAbort = null;
$('onlineSearchBtn').onclick = async () => {
  const st = $('onlineStatus');
  if (onlineSearchAbort) {
    try { onlineSearchAbort.abort(); } catch (e) {}
    onlineSearchAbort = null;
    if (st) st.textContent = 'Загрузка отменена';
    haptic();
    return;
  }
  const q = ($('searchInput')?.value || '').trim();
  if (!q) return;
  if (st) {
    st.classList.remove('hidden');
    st.textContent = 'Поиск и загрузка… (нажми ещё раз для отмены)';
  }
  const ctrl = new AbortController();
  onlineSearchAbort = ctrl;
  haptic();
  try {
    const r = await api('/api/miniapp_search_song', { query: q }, { signal: ctrl.signal });
    const d = await r.json();
    if (ctrl.signal.aborted) return;
    if (r.ok && d.ok && d.track) {
      if (st) st.textContent = 'Добавлено: ' + (d.track.artist || '') + ' — ' + (d.track.title || '');
      await load();
      const freshAll = playlists.fav_all?.tracks || [];
      const newIdx = freshAll.findIndex(x => x.id === d.track.id);
      if (newIdx >= 0) {
        queue = [...freshAll];
        play(newIdx);
      }
    } else {
      if (st) st.textContent = d.error || 'Не удалось найти песню. Попробуй уточнить исполнителя.';
    }
  } catch (e) {
    if (ctrl.signal.aborted) return;
    if (st) st.textContent = 'Ошибка соединения с сервером';
  } finally {
    if (onlineSearchAbort === ctrl) onlineSearchAbort = null;
  }
};

let ttAddAbort = null;
$('addBtn').onclick = async () => {
  const url = ($('searchInput')?.value || $('ttUrlInput')?.value || '').trim();
  const st = $('ttStatusText'), btn = $('addBtn');
  if (ttAddAbort) {
    try { ttAddAbort.abort(); } catch (e) {}
    ttAddAbort = null;
    btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg><span>Скачать звук</span>';
    st.textContent = 'Загрузка отменена';
    haptic();
    return;
  }
  st.classList.remove('hidden');
  if (!url) { st.textContent = 'Вставь ссылку на ролик TikTok'; return; }
  st.textContent = 'Загружаю трек…';
  btn.innerHTML = '<span>Отменить загрузку</span>';
  const ctrl = new AbortController();
  ttAddAbort = ctrl;
  haptic();
  try {
    const r = await api('/api/miniapp_add_tiktok', { url, mode }, { signal: ctrl.signal });
    const d = await r.json();
    if (ctrl.signal.aborted) return;
    if (r.ok && d.ok) {
      $('searchInput').value = '';
      if ($('ttUrlInput')) $('ttUrlInput').value = '';
      renderSearchResults();
      st.textContent = 'Добавлено: ' + (d.title || '');
      showToast('Звук успешно добавлен в медиатеку');
      await load();
    } else {
      st.textContent = d.error || 'Не получилось скачать. Проверь ссылку и попробуй ещё раз.';
    }
  } catch (e) {
    if (ctrl.signal.aborted) return;
    st.textContent = 'Нет связи с сервером';
  } finally {
    if (ttAddAbort === ctrl) {
      ttAddAbort = null;
      btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg><span>Скачать звук</span>';
    }
  }
};

document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll('#modeSeg button').forEach(x => x.classList.toggle('on', x === b));
  haptic();
});

// =================================================================
// MULTI-SELECT
// =================================================================
function toggleSelectMode(enable) {
  selectMode = enable !== undefined ? enable : !selectMode;
  const bb = $('batchBar');
  if (!selectMode) {
    selectedTrackIds.clear();
    document.body.classList.remove('select-mode');
    if (bb) bb.classList.add('hidden');
    if (queue[cur]) $('bar')?.classList.remove('hidden');
  } else {
    document.body.classList.add('select-mode');
    if (bb) bb.classList.remove('hidden');
    $('bar')?.classList.add('hidden');
    updateBatchUI();
  }
  haptic();
  renderAllTrackLists();
}

function updateBatchUI() {
  const count = selectedTrackIds.size;
  const bc = $('batchCount');
  if (bc) bc.textContent = 'Выбрано: ' + count;
  const list = getLibraryTracks();
  const allSelected = list.length > 0 && list.every(t => selectedTrackIds.has(t.id));
  const ab = $('batchAllBtn');
  if (ab) ab.textContent = allSelected ? 'Снять все' : 'Выбрать все';
  const disabled = count === 0;
  const bf = $('batchFolderBtn'), bd = $('batchDeleteBtn');
  if (bf) bf.disabled = disabled;
  if (bd) bd.disabled = disabled;
}

$('batchCancelBtn').onclick = () => toggleSelectMode(false);

$('batchAllBtn').onclick = () => {
  const list = getLibraryTracks();
  const allSelected = list.length > 0 && list.every(t => selectedTrackIds.has(t.id));
  if (allSelected) list.forEach(t => selectedTrackIds.delete(t.id));
  else list.forEach(t => selectedTrackIds.add(t.id));
  haptic();
  updateBatchUI();
  renderAllTrackLists();
};

function syncQueueAfterDelete(deletedIdsSet) {
  const curTrack = queue[cur];
  const wasPlayingDeleted = curTrack && deletedIdsSet.has(curTrack.id);
  queue = queue.filter(x => !deletedIdsSet.has(x.id));
  if (!queue.length) {
    audio.pause();
    audio.src = '';
    cur = -1;
    $('bar')?.classList.add('hidden');
    $('full')?.classList.add('hidden');
  } else if (wasPlayingDeleted) {
    cur = Math.min(cur, queue.length - 1);
    audio.pause();
    audio.src = turl(queue[cur].local_file);
    ui();
  } else if (curTrack) {
    cur = queue.findIndex(x => x.id === curTrack.id);
    ui();
  }
}

$('batchDeleteBtn').onclick = async () => {
  const count = selectedTrackIds.size;
  if (!count) return;
  haptic();
  const ids = Array.from(selectedTrackIds);
  const delSet = new Set(ids);
  if (playlists.fav_all) {
    playlists.fav_all.tracks = playlists.fav_all.tracks.filter(x => !delSet.has(x.id));
  }
  syncQueueAfterDelete(delSet);
  toggleSelectMode(false);
  renderAllTrackLists();
  await api('/api/delete_track', { pl_key: 'fav_all', track_ids: ids });
  await load();
};

$('batchFolderBtn').onclick = () => {
  const count = selectedTrackIds.size;
  if (!count) return;
  haptic();
  const b = $('sbox');
  $('sheet').classList.remove('hidden');
  b.innerHTML = '<h3>Папка для ' + fmtTracksCount(count) + '</h3>';
  const add = (txt, fn, cls) => { const x = document.createElement('button'); x.textContent = txt; if (cls) x.className = cls; x.onclick = fn; b.appendChild(x); };

  add('Новый плейлист…', () => {
    b.innerHTML = '<h3>Новая папка</h3>' +
      '<div style="margin:12px 0 16px"><input id="batchNewFolderInp" type="text" placeholder="Название папки" autofocus style="width:100%;padding:10px 14px;background:var(--surface-hover);border:1px solid var(--border);border-radius:12px;color:var(--text-main)"></div>';
    const createBtn = document.createElement('button');
    createBtn.textContent = 'Создать и переместить';
    createBtn.style.fontWeight = '700';
    createBtn.style.color = 'var(--brand)';
    createBtn.onclick = async () => {
      const name = $('batchNewFolderInp')?.value.trim();
      if (!name) return;
      const ids = Array.from(selectedTrackIds);
      closeSheet();
      toggleSelectMode(false);
      haptic();
      await api('/api/copy_to_playlist', { new_pl_name: name, track_ids: ids });
      await load();
    };
    b.appendChild(createBtn);
    add('Отмена', closeSheet);
    setTimeout(() => $('batchNewFolderInp')?.focus(), 50);
  });

  Object.keys(playlists).filter(k => !NAMES[k]).forEach(k => {
    add(playlists[k].name, async () => {
      const ids = Array.from(selectedTrackIds);
      closeSheet();
      toggleSelectMode(false);
      haptic();
      await api('/api/copy_to_playlist', { target_pl: k, track_ids: ids });
      await load();
      showToast('Треки добавлены в «' + playlists[k].name + '»');
    });
  });

  add('Отмена', closeSheet);
};

// =================================================================
// ДЕТАЛИ И ОПЦИИ ТРЕКА
// =================================================================
const closeSheet = () => $('sheet').classList.add('hidden');
const PEN_SVG = '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const CAM_SVG = '<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/><path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/></svg>';

function sheet(t, m, fromFull = false) {
  const b = $('sbox');
  $('sheet').classList.remove('hidden');
  const add = (txt, fn, cls, iconSvg) => {
    const x = document.createElement('button');
    x.innerHTML = (iconSvg || '') + '<span>' + esc(txt) + '</span>';
    if (cls) x.className = cls;
    x.onclick = fn;
    b.appendChild(x);
  };

  if (m === 'folder') {
    b.innerHTML = '<div class="sbox-hdr"><h3>Добавить в плейлист</h3></div>';
    add('Создать новый плейлист', () => {
      b.innerHTML = '<div class="sbox-hdr"><h3>Новый плейлист</h3></div>' +
        '<div style="margin:12px 0 16px"><input id="newPlFromTrackInp" type="text" placeholder="Название плейлиста" autofocus style="width:100%;padding:11px 14px;background:var(--surface-hover);border:1px solid var(--border-focus);border-radius:12px;color:var(--text-main);font-size:15px;outline:none;"></div>';
      const createBtn = document.createElement('button');
      createBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg><span>Создать и добавить</span>';
      createBtn.style.fontWeight = '700';
      createBtn.style.color = 'var(--brand)';
      createBtn.onclick = async () => {
        const name = $('newPlFromTrackInp')?.value.trim();
        if (!name) return;
        closeSheet();
        haptic();
        showToast('Создание плейлиста...');
        await api('/api/copy_to_playlist', { new_pl_name: name, track: t });
        await load();
        showToast('Трек добавлен в «' + name + '»');
      };
      b.appendChild(createBtn);
      add('Назад', () => sheet(t, 'folder'));
      setTimeout(() => $('newPlFromTrackInp')?.focus(), 60);
    }, '', '<svg viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>');

    const customKeys = getCustomPlaylistKeys();
    if (customKeys.length > 0) {
      customKeys.forEach(k => add(playlists[k].name, async () => {
        closeSheet();
        haptic();
        await api('/api/copy_to_playlist', { target_pl: k, track: t });
        await load();
        showToast('Трек добавлен в «' + playlists[k].name + '»');
      }, '', '<svg viewBox="0 0 24 24"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>'));
    }
    add('Назад', () => sheet(t));
  } else if (m === 'edit') {
    let pendingImgB64 = '';
    let pendingPresetCov = '';
    const curCov = getTrackCover(t);

    b.innerHTML = '<div class="sbox-hdr"><h3>Редактирование трека</h3></div>' +
      '<div style="display:flex;align-items:center;gap:14px;margin:12px 0 14px">' +
      '<div id="editCovWrap" class="edit-cover-pick" title="Нажми, чтобы сменить обложку">' +
      '<img id="covPreviewImg" src="' + esc(curCov) + '" alt="" onerror="window.covErr(this)">' +
      '<div class="edit-cover-badge">' + CAM_SVG + '</div>' +
      '</div>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px">' +
      '<div><label class="field-lbl" for="renTitleInp">Название</label>' +
      '<input id="renTitleInp" type="text" placeholder="Название трека" value="' + esc(clean(t.title)) + '" style="width:100%;padding:9px 12px;background:var(--surface-hover);border:1px solid var(--border-focus);border-radius:8px;color:var(--text-main);font-size:13.5px"></div>' +
      '<div><label class="field-lbl" for="renArtistInp">Исполнитель</label>' +
      '<input id="renArtistInp" type="text" placeholder="Исполнитель" value="' + esc(t.artist || '') + '" style="width:100%;padding:9px 12px;background:var(--surface-hover);border:1px solid var(--border);border-radius:8px;color:var(--text-main);font-size:13.5px"></div>' +
      '</div>' +
      '<input id="covFileInput" type="file" accept="image/*" class="hidden">' +
      '</div>';

    const covWrap = $('editCovWrap');
    if (covWrap) covWrap.onclick = () => $('covFileInput')?.click();

    const fileInp = $('covFileInput');
    if (fileInp) {
      fileInp.onchange = e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = ev => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const size = 600;
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            pendingImgB64 = canvas.toDataURL('image/jpeg', 0.88);
            pendingPresetCov = '';
            const prev = $('covPreviewImg');
            if (prev) prev.src = pendingImgB64;
            haptic();
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      };
    }

    if (customCovers && customCovers.length > 0) {
      const stripWrap = document.createElement('div');
      stripWrap.style.cssText = 'padding:8px 0 10px';
      stripWrap.innerHTML = '<div style="font-size:11px;color:var(--text-muted);margin-bottom:6px">Или выбери из папки covers:</div>' +
        '<div id="covPresetStrip" style="display:flex;gap:8px;overflow-x:auto;padding-bottom:2px"></div>';
      b.appendChild(stripWrap);
      const strip = stripWrap.querySelector('#covPresetStrip');
      customCovers.forEach(cUrl => {
        const im = document.createElement('img');
        im.src = cUrl;
        im.style.cssText = 'width:46px;height:46px;border-radius:6px;object-fit:cover;cursor:pointer;flex:none;border:1px solid var(--border)';
        im.onclick = () => {
          pendingPresetCov = cUrl;
          pendingImgB64 = '';
          const prev = $('covPreviewImg');
          if (prev) prev.src = cUrl;
          haptic();
        };
        strip.appendChild(im);
      });
    }

    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Сохранить изменения';
    saveBtn.style.fontWeight = '600';
    saveBtn.onclick = async () => {
      const newTitle = ($('renTitleInp')?.value || '').trim();
      const newArtist = ($('renArtistInp')?.value || '').trim();
      closeSheet();
      haptic();
      showToast('Сохраняю…');
      try {
        if (pendingImgB64 || pendingPresetCov) {
          await api('/api/set_track_cover', {
            track_id: t.id,
            image_b64: pendingImgB64,
            cover_url: pendingPresetCov
          });
        }
        if (newTitle && (newTitle !== clean(t.title) || newArtist !== (t.artist || ''))) {
          await api('/api/rename_track', { track_id: t.id, title: newTitle, artist: newArtist });
        }
        await load();
        ui();
        showToast('Трек обновлён');
      } catch (err) {
        showToast('Ошибка сохранения');
      }
    };
    b.appendChild(saveBtn);
    add(fromFull ? 'Отмена' : 'Назад', () => {
      if (fromFull) closeSheet();
      else sheet(t);
    });
  } else {
    b.innerHTML = '<div class="sbox-hdr"><h3>' + esc(clean(t.title)) + '</h3></div>';

    add('Редактировать трек и обложку', () => sheet(t, 'edit', fromFull), '', PEN_SVG);
    add('Обрезать фрагмент', () => { closeSheet(); openTrimModal(t); }, '', SCISSORS_SVG);
    add('Отправить файлом в Telegram', async () => {
      closeSheet();
      haptic();
      showToast('Отправляю файл в чат…');
      try {
        const r = await api('/api/send_track_to_chat', { track_id: t.id });
        const d = await r.json();
        if (r.ok && d.ok) {
          showToast('Файл отправлен в чат Telegram');
        } else {
          showToast('Не удалось отправить: ' + (d.error || 'ошибка'));
        }
      } catch (e) {
        showToast('Ошибка связи с сервером');
      }
    }, '', '<svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>');
    add('Добавить в плейлист', () => sheet(t, 'folder'), '', '<svg viewBox="0 0 24 24"><path d="M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z"/></svg>');

    const inCustomPlaylist = (currentTab === 'playlists' && viewingPlaylistKey && !NAMES[viewingPlaylistKey]);
    if (inCustomPlaylist) {
      add('Убрать из этого плейлиста', async () => {
        const targetPl = viewingPlaylistKey;
        if (playlists[targetPl]) {
          playlists[targetPl].tracks = (playlists[targetPl].tracks || []).filter(x => x.id !== t.id);
        }
        renderAllTrackLists();
        closeSheet();
        haptic();
        await api('/api/delete_track', { pl_key: targetPl, track_id: t.id });
        await load();
      }, 'danger', '<svg viewBox="0 0 24 24"><path d="M19 13H5v-2h14v2z"/></svg>');
    } else {
      add('Удалить из медиатеки', async () => {
        if (playlists.fav_all) {
          playlists.fav_all.tracks = playlists.fav_all.tracks.filter(x => x.id !== t.id);
        }
        syncQueueAfterDelete(new Set([t.id]));
        renderAllTrackLists();
        closeSheet();
        haptic();
        await api('/api/delete_track', { pl_key: 'fav_all', track_id: t.id });
        await load();
      }, 'danger', '<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>');
    }
    add('Отмена', closeSheet, '', CLOSE_SVG);
  }
}

// =================================================================
// ЗАГРУЗКА ДАННЫХ И КЭШИРОВАНИЕ (STAGE 3: 0.05s INSTANT BOOT)
// =================================================================
function restoreLibraryFromLocalCache() {
  try {
    const raw = localStorage.getItem('tw_lib_cache_' + (uid || 'def'));
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !d.playlists || !d.playlists.fav_all || !(d.playlists.fav_all.tracks || []).length) return false;
    playlists = d.playlists || {};
    taste = d.taste || {};
    customCovers = d.custom_covers || [];
    customFxPresets = d.fx_presets || [];
    renderAllTrackLists();
    if (currentTab === 'playlists') renderPlaylistsView();
    return true;
  } catch (e) {
    return false;
  }
}

async function load() {
  if (isStaticWithoutBackend()) {
    const hasCachedTracks = (playlists.fav_all?.tracks || []).length > 0;
    setOfflineUI(true, hasCachedTracks
      ? 'Бот на ПК не подключён — показана сохранённая копия медиатеки. Нажми «Адрес бота», чтобы подключиться.'
      : 'Интерфейс запущен автономно. Открой плеер через кнопку в боте (когда ПК включён) или укажи адрес бота вручную.');
    if (!hasCachedTracks) {
      const box = $('tracksList');
      if (box) box.innerHTML = '<p class="empty">Подключи запущенный бот через кнопку в Telegram — здесь появится твоя медиатека.</p>';
    }
    return;
  }
  isLibLoading = true;
  if (!(playlists.fav_all?.tracks || []).length && currentTab === 'library') {
    const box = $('tracksList');
    if (box) box.innerHTML = '<p class="empty">Загружаю медиатеку…</p>';
  }
  const timeoutMs = API_BASE ? 15000 : 10000;
  try {
    let r = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        r = await fetchWithTimeout(apiUrl('/api/user_tracks?uid=' + encodeURIComponent(uid) + '&t=' + Date.now()), { headers: tgInitData ? { 'X-Telegram-Init-Data': tgInitData } : {} }, timeoutMs);
        break;
      } catch (err) {
        lastErr = err;
        if (attempt === 0) await new Promise(res => setTimeout(res, 800));
      }
    }
    if (!r) throw lastErr || new Error('Нет ответа');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!d || typeof d !== 'object' || !d.playlists || typeof d.playlists !== 'object' || !Array.isArray(d.playlists.fav_all?.tracks)) {
      throw new Error('Invalid library payload');
    }
    isLibLoading = false;
    setOfflineUI(false);
    playlists = d.playlists || {};
    taste = d.taste || {};
    customCovers = d.custom_covers || [];
    customFxPresets = d.fx_presets || [];

    // Сохраняем свежий слепок библиотеки в локальное хранилище для мгновенного входа в следующий раз
    try {
      localStorage.setItem('tw_lib_cache_' + (uid || 'def'), JSON.stringify(d));
    } catch (e) {}

    if (!window._stateRestored) {
      window._stateRestored = true;
      try {
        const raw = localStorage.getItem('tw_state_' + (uid || 'def'));
        if (raw) {
          const st = JSON.parse(raw);
          if (st.libFilter && ['all', 'cuts', 'full', 'liked'].includes(st.libFilter)) {
            libFilter = st.libFilter;
            document.querySelectorAll('#libFilters .pill').forEach(b => {
              b.classList.toggle('on', b.dataset.filter === libFilter);
            });
          }
          if (typeof st.speed === 'number' && st.speed >= 0.7 && st.speed <= 1.4) fxState.speed = st.speed;
          if (typeof st.bass === 'number' && st.bass >= 0 && st.bass <= 12) fxState.bass = st.bass;
          if (typeof st.reverb === 'number' && st.reverb >= 0 && st.reverb <= 80) fxState.reverb = st.reverb;
          updateFxUI();

          const all = playlists.fav_all?.tracks || [];
          const launchPlayId = params.get('play_id') || '';
          if (launchPlayId && cur === -1) {
            const pIdx = all.findIndex(x => x.id === launchPlayId);
            if (pIdx >= 0) {
              queue = [...all];
              setTimeout(() => play(pIdx), 80);
            }
          }
          if (!launchPlayId && st.trackId && cur === -1) {
            const idx = all.findIndex(x => x.id === st.trackId);
            if (idx >= 0) {
              queue = [...all];
              cur = idx;
              const restoredTrack = queue[cur];
              audio.src = turl(restoredTrack.local_file);
              applyLiveFxToAudio();
              const savedTime = Number(st.timeSec) || 0;
              if (savedTime > 0) {
                audio.addEventListener('loadedmetadata', () => {
                  const total = dur();
                  if (savedTime < total - 1) {
                    try { audio.currentTime = savedTime; } catch (e) {}
                    $('curTime').textContent = fmt(savedTime);
                    updateSliderProgress((savedTime / total) * 100);
                    $('barProg').style.width = ((savedTime / total) * 100) + '%';
                  }
                }, { once: true });
              }
              ui();
            }
          }
        }
      } catch (e) {}
    } else if (cur >= 0 && queue[cur]) {
      // Обновляем метаданные текущего трека в очереди (например, после переименования)
      const all = playlists.fav_all?.tracks || [];
      const fresh = all.find(x => x.id === queue[cur].id);
      if (fresh) queue[cur] = fresh;
    }

    // Проверяем приветственный баннер онбординга
    try {
      const wb = $('welcomeBanner');
      if (wb) {
        const isDismissed = localStorage.getItem('tw_welcomed_' + (uid || 'def')) === '1';
        if (!isDismissed && d.is_starter) {
          wb.classList.remove('hidden');
        } else {
          wb.classList.add('hidden');
        }
      }
    } catch (e) {}

    renderAllTrackLists();
    if (currentTab === 'playlists') renderPlaylistsView();
    if (!recsLoaded) { recsLoaded = true; loadRecommendations(); }
  } catch (e) {
    isLibLoading = false;
    const reason = formatFetchErr(e, timeoutMs);
    const host = apiHostLabel();
    const hasCachedTracks = (playlists.fav_all?.tracks || []).length > 0;
    setOfflineUI(true, hasCachedTracks
      ? ('Нет связи с ' + host + ' (' + reason + '). Показана сохранённая копия.')
      : ('Нет связи с ' + host + ' (' + reason + '). Проверь, запущен ли Bot.py.'));
    if (!hasCachedTracks) {
      const box = $('tracksList');
      if (box) box.innerHTML = '<p class="empty">Нет связи с ' + esc(host) + ' (' + esc(reason) + ').</p>';
    }
  }
}

const offlineRetryBtn = $('offlineRetryBtn');
if (offlineRetryBtn) offlineRetryBtn.onclick = () => { haptic(); showToast('Проверяю связь…'); load(); };
const offlineApiBtn = $('offlineApiBtn');
if (offlineApiBtn) offlineApiBtn.onclick = () => { haptic(); openBackendSheet(); };

const wbClose = $('welcomeBannerClose');
if (wbClose) {
  wbClose.onclick = () => {
    const wb = $('welcomeBanner');
    if (wb) wb.classList.add('hidden');
    try { localStorage.setItem('tw_welcomed_' + (uid || 'def'), '1'); } catch (e) {}
    haptic();
  };
}

// ПРЕДЗАГРУЗКА СЛЕДУЮЩЕГО ТРЕКА В ОЧЕРЕДИ
function preloadUpcomingTrack() {
  if (!queue || queue.length < 2 || cur < 0) return;
  const nextIdx = (cur + 1) % queue.length;
  const nextTrack = queue[nextIdx];
  if (nextTrack && nextTrack.local_file) {
    fetchBlob(nextTrack.local_file).catch(() => {});
  }
}

let preloadTimer = null;

// ПЛЕЕР: события аудио
audio.ontimeupdate = () => {
  const d = dur(), c = audio.currentTime || 0;
  const pct = d > 0 ? (c / d) * 100 : 0;
  if (!drag) {
    $('curTime').textContent = fmt(c);
    updateSliderProgress(pct);
  }
  $('totTime').textContent = fmt(d);
  $('barProg').style.width = pct + '%';
  const secInt = Math.floor(c);
  if (secInt !== lastSavedSec && secInt % 3 === 0) {
    lastSavedSec = secInt;
    savePlayerState();
  }
};
audio.onplay = () => {
  ui();
  renderAllTrackLists();
  savePlayerState();
  clearTimeout(preloadTimer);
  preloadTimer = setTimeout(preloadUpcomingTrack, 2200);
};
audio.onpause = () => { ui(); renderAllTrackLists(); savePlayerState(); };
audio.addEventListener('waiting', () => { if (!loading && !audio.paused) $('npArtist').textContent = 'Буферизация…'; });
audio.addEventListener('stalled', () => { if (!loading && !audio.paused) $('npArtist').textContent = 'Буферизация…'; });
audio.addEventListener('playing', () => { const t = queue[cur]; if (t && !loading) $('npArtist').textContent = t.artist || ''; });
audio.addEventListener('error', () => {
  const t = queue[cur];
  if (!t || audio.src.startsWith('blob:')) return;
  fetchBlob(t.local_file)
    .then(b => { setSrcBlob(b); applyLiveFxToAudio(); audio.play().catch(() => {}); })
    .catch(() => { $('npArtist').textContent = 'Не удалось загрузить трек'; });
});
audio.onended = () => {
  if (isLoop) {
    audio.currentTime = 0;
    audio.play();
  } else if (queue.length > 0) {
    play((cur + 1) % queue.length);
  }
};

const sk = $('seekSlider');
sk.addEventListener('input', () => {
  drag = true;
  const p = Number(sk.value) / 10;
  updateSliderProgress(p);
  $('curTime').textContent = fmt((p / 100) * dur());
});
sk.addEventListener('change', () => {
  const d = dur();
  if (d > 0) {
    try { audio.currentTime = (Number(sk.value) / 1000) * d; } catch (e) {}
  }
  drag = false;
});

const toggle = () => {
  if (loading) return;
  resumeAudioContextIfNeeded();
  if (!queue.length) {
    const v = getLibraryTracks();
    if (v.length) { queue = [...v]; play(0); }
    return;
  }
  audio.paused ? audio.play() : audio.pause();
};
$('barPlay').onclick = toggle;
$('playPauseBtn').onclick = toggle;
$('nextBtn').onclick = () => {
  if (queue.length) {
    haptic();
    triggerTrackTransition('next');
    play((cur + 1) % queue.length, 'next');
  }
};
$('prevBtn').onclick = prevTrack;
$('prevBtn').innerHTML = I.prev; $('nextBtn').innerHTML = I.next; $('fullClose').innerHTML = I.down;
$('barPlay').innerHTML = I.play; $('playPauseBtn').innerHTML = I.play;
$('barOpen').onclick = e => {
  if (!e.target.closest('#barPlay') && !e.target.closest('#barNext')) {
    $('full').classList.remove('hidden');
  }
};
const barNextBtn = $('barNext');
if (barNextBtn) {
  barNextBtn.onclick = e => {
    e.stopPropagation();
    haptic();
    if (queue.length) {
      triggerTrackTransition('next');
      play((cur + 1) % queue.length, 'next');
    }
  };
}
$('fullClose').onclick = () => $('full').classList.add('hidden');

const fullOptionsBtn = $('fullOptionsBtn');
if (fullOptionsBtn) {
  fullOptionsBtn.onclick = () => {
    const t = queue[cur];
    if (!t) return;
    haptic();
    sheet(t, null, true);
  };
}
const coverWrap = document.querySelector('.cover-wrapper');
if (coverWrap) {
  let touchStartX = 0, touchStartY = 0, swiped = false, isDragging = false;
  coverWrap.addEventListener('touchstart', e => {
    if (!e.touches || !e.touches[0]) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    swiped = false;
    isDragging = true;
  }, { passive: true });
  coverWrap.addEventListener('touchmove', e => {
    if (!isDragging || !e.touches || !e.touches[0]) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;
    if (Math.abs(dx) > Math.abs(dy) * 1.2 && Math.abs(dx) < 70) {
      coverWrap.style.transform = `translateX(${dx * 0.28}px) scale(0.99)`;
    }
  }, { passive: true });
  coverWrap.addEventListener('touchend', e => {
    isDragging = false;
    coverWrap.style.transform = '';
    if (!e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped = true;
      haptic();
      if (dx < 0 && queue.length) {
        triggerTrackTransition('next');
        play((cur + 1) % queue.length, 'next');
      } else if (dx > 0 && queue.length) {
        triggerTrackTransition('prev');
        prevTrack();
      }
    } else if (dy > 70 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      swiped = true;
      haptic();
      $('full').classList.add('hidden');
    }
  }, { passive: true });
  coverWrap.onclick = () => {
    if (swiped) { swiped = false; return; }
    if (queue.length && !loading) audio.paused ? audio.play() : audio.pause();
  };
}

// Свайп вниз по шапке полного плеера для быстрого сворачивания (без ложных срабатываний при скролле)
const fullEl = $('full');
if (fullEl) {
  let fStartY = 0, fStartX = 0, fStartedAtTop = false;
  fullEl.addEventListener('touchstart', e => {
    if (!e.touches || !e.touches[0] || e.target.closest('input[type=range]')) {
      fStartY = 0;
      return;
    }
    fStartedAtTop = (fullEl.scrollTop <= 2);
    fStartY = e.touches[0].clientY;
    fStartX = e.touches[0].clientX;
  }, { passive: true });
  fullEl.addEventListener('touchend', e => {
    if (!fStartY || !fStartedAtTop || !e.changedTouches || !e.changedTouches[0] || e.target.closest('input[type=range]')) {
      fStartY = 0;
      return;
    }
    const dy = e.changedTouches[0].clientY - fStartY;
    const dx = e.changedTouches[0].clientX - fStartX;
    fStartY = 0;
    if (dy > 85 && Math.abs(dy) > Math.abs(dx) * 1.5 && fullEl.scrollTop <= 2) {
      haptic();
      fullEl.classList.add('hidden');
    }
  }, { passive: true });
}
$('sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };

let isShuffled = false;
$('shuffleBtn').onclick = () => {
  const baseList = [...getLibraryTracks()];
  if (!baseList.length) return;
  haptic();
  const curTrack = queue[cur];
  if (isShuffled) {
    isShuffled = false;
    $('shuffleBtn').classList.remove('on');
    queue = baseList;
    const newIdx = curTrack ? queue.findIndex(x => x.id === curTrack.id) : 0;
    cur = newIdx >= 0 ? newIdx : 0;
    ui();
    renderAllTrackLists();
    showToast('По порядку');
    return;
  }
  isShuffled = true;
  $('shuffleBtn').classList.add('on');
  const rest = curTrack ? baseList.filter(x => x.id !== curTrack.id) : [...baseList];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  if (curTrack) {
    queue = [curTrack, ...rest];
    cur = 0;
    ui();
    renderAllTrackLists();
    showToast('Перемешано');
  } else {
    queue = rest;
    play(0);
  }
};

// Нативная кнопка «Назад» в Telegram Mini App
function syncTgBackButton() {
  const bb = tg?.BackButton;
  if (!bb) return;
  const anyOpen =
    !$('sheet')?.classList.contains('hidden') ||
    !$('fxModal')?.classList.contains('hidden') ||
    !$('trimModal')?.classList.contains('hidden') ||
    !$('full')?.classList.contains('hidden') ||
    selectMode ||
    plSelectMode ||
    Boolean(viewingPlaylistKey);
  try { anyOpen ? bb.show() : bb.hide(); } catch (e) {}
}
if (tg?.BackButton) {
  try {
    tg.BackButton.onClick(() => {
      if (!$('sheet')?.classList.contains('hidden')) { closeSheet(); return; }
      if (!$('fxModal')?.classList.contains('hidden')) { $('fxCloseBtn')?.click(); return; }
      if (!$('trimModal')?.classList.contains('hidden')) { $('trimCloseBtn')?.click(); return; }
      if (!$('full')?.classList.contains('hidden')) { $('full').classList.add('hidden'); return; }
      if (selectMode) { toggleSelectMode(false); return; }
      if (plSelectMode) { togglePlSelectMode(false); return; }
      if (viewingPlaylistKey) { viewingPlaylistKey = null; renderPlaylistsView(); return; }
    });
    const backObs = new MutationObserver(syncTgBackButton);
    ['sheet', 'fxModal', 'trimModal', 'full', 'playlistDetail'].forEach(id => {
      const el = $(id);
      if (el) backObs.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
    backObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } catch (e) {}
}

restoreLibraryFromLocalCache();
load();
