/* Phones and tablets: fetches one film's frame tiles and decodes them here, off the page's main thread,
   so that scrolling the film stays smooth. Each tile is a 1920×1080 WebP holding four frames (2×2).
   The page sends the tiles it needs, nearest first; the decoded tiles go back as ImageBitmaps.
   Every other tile of the film is also fetched in the background and kept compressed (about 250 KB each),
   so scrolling back and forth never waits for the network. On a computer the tiles only stand in while a scene's video is still
   downloading: there the page says `all: false`, and only the tiles it asks for are fetched.
   Each tile's address carries its version stamp: `qs` has the tiles whose stamp differs from `q`.
   Soft sheets (phones, `soft` in init): a few small files with a little picture of every other frame of the whole film.
   They are fetched right after the tile on screen and kept compressed; the page asks for the sheet around the viewer
   (`sneed`) and draws a soft frame wherever the full one has not arrived, so the film never stands still on a slow line. */
let base = "", q = "", qs = {}, all = true, n = 0, tw = 1920, need = [], center = 1, cur = 1, way = 1, alone = false, decoding = false;
let hold = false, told = false;   /* hold: another film is being watched, so the background fetch waits; told: the page knows every tile is in */
const blobs = new Map(), loading = new Map(), failed = new Set();
const name = k => `t${String(k).padStart(3, "0")}.webp`;
let soft = null, sneed = [], scenter = 1, stold = false, sdecoding = false;
const sblobs = new Map(), sloading = new Set(), sfailed = new Set();

function sget(k){
  sloading.add(k);
  fetch(soft.base + `s${String(k).padStart(3, "0")}.webp` + (soft.qs[k] || soft.q))
    .then(r => (r.ok ? r.blob() : null)).catch(() => null)
    .then(b => {
      sloading.delete(k); if (b) sblobs.set(k, b); else sfailed.add(k);
      if (!stold && sblobs.size + sfailed.size >= soft.n){ stold = true; postMessage({ soft: true }); }
      fill(); sdecode();
    });
}
async function sdecode(){
  if (sdecoding) return; sdecoding = true;
  try {
    for (;;){
      const k = sneed.find(x => sblobs.has(x) || sfailed.has(x));
      if (k === undefined) break;
      sneed = sneed.filter(x => x !== k);
      let bm = null;
      if (sblobs.has(k)) try { bm = await createImageBitmap(sblobs.get(k)); } catch (e){ bm = null; }
      if (bm) postMessage({ sk: k, bm }, [bm]); else postMessage({ sk: k, fail: true });
    }
  } finally { sdecoding = false; }
}

function get(k){
  if (blobs.has(k) || loading.has(k)) return;
  const ac = self.AbortController ? new AbortController() : null;
  loading.set(k, ac || true);
  fetch(base + name(k) + (qs[k] || q), ac ? { signal: ac.signal } : {})
    .then(r => (r.ok ? r.blob() : null)).catch(() => null)
    .then(b => {
      if (loading.get(k) !== (ac || true)) return;      /* dropped: no longer needed */
      loading.delete(k); if (b) blobs.set(k, b); else failed.add(k); fill(); decode();
      if (all && !told && blobs.size >= n){ told = true; postMessage({ full: true }); }
    });
}
/* on a computer the viewer can scroll faster than the tiles come in: a tile the viewer has already passed is not fetched to the
   end, and once the viewer has stopped, the tiles no longer asked for make room for the tile on screen */
function drop(){
  if (all) return;
  const room = alone && need.length && !blobs.has(need[0]) && !loading.has(need[0]);
  for (const [k, ac] of loading) if (!need.includes(k) && (room || (k - cur) * way < 0)){ if (ac && ac.abort) ac.abort(); loading.delete(k); }
}

/* the tiles the page needs first, then the rest of the film outward from where the viewer is */
function fill(){
  const queue = need.filter(k => !blobs.has(k) && !loading.has(k) && !failed.has(k));
  if (all && !hold && loading.size < 4){
    const rest = [];
    for (let k = 1; k <= n; k++) if (!blobs.has(k) && !loading.has(k) && !failed.has(k) && !queue.includes(k)) rest.push(k);
    rest.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
    queue.push(...rest);
  }
  /* on a computer, once the viewer has stopped, the tile on screen comes alone when it is missing */
  const lim = !all && alone && need.length && !blobs.has(need[0]) ? 1 : 4;
  const busy = () => loading.size + sloading.size;
  /* the tile on screen, then the soft sheets (nearest the viewer first; they are not held back by `hold`: they are small
     and they are what lets the film move at all), then the other tiles */
  if (soft){
    if (busy() < lim && queue.length && queue[0] === need[0]) get(queue.shift());
    const sq = [];
    for (let k = 1; k <= soft.n; k++) if (!sblobs.has(k) && !sloading.has(k) && !sfailed.has(k)) sq.push(k);
    sq.sort((a, b) => Math.abs(a - scenter) - Math.abs(b - scenter));
    while (busy() < lim && sq.length) sget(sq.shift());
  }
  while (busy() < lim && queue.length) get(queue.shift());
}

async function decode(){
  if (decoding) return; decoding = true;
  try {
    for (;;){
      const k = need.find(x => blobs.has(x) || failed.has(x));
      if (k === undefined) break;
      need = need.filter(x => x !== k);
      if (failed.has(k)){ failed.delete(k); postMessage({ k, fail: true }); continue; }
      const blob = blobs.get(k), th = Math.round(tw * 9 / 16);
      let bm = null;
      try { bm = await createImageBitmap(blob, tw < 1920 ? { resizeWidth: tw, resizeHeight: th, resizeQuality: "high" } : {}); }
      catch (e){ try { bm = await createImageBitmap(blob); } catch (e2){ bm = null; } }
      if (bm) postMessage({ k, bm }, [bm]); else postMessage({ k, fail: true });
    }
  } finally { decoding = false; }
}

self.onmessage = e => {
  const m = e.data || {};
  if (m.init){
    base = m.init.base; q = m.init.q || ""; qs = m.init.qs || {}; all = m.init.all !== false; n = m.init.n; tw = m.init.tw || 1920;
    soft = m.init.soft || null;
    postMessage({ ready: typeof createImageBitmap === "function" && typeof fetch === "function" });
  }
  if (m.kick) fill();        /* a film started before the viewer is near it: its soft sheets now, its tiles when it is free to */
  if (m.tw) tw = m.tw;
  if ("hold" in m){ hold = !!m.hold; if (!hold) fill(); }
  if (m.sneed && soft){ sneed = m.sneed.slice(); if (m.scur) scenter = m.scur; fill(); sdecode(); }
  if (m.need){ need = m.need.slice(); if (need.length) center = need[0]; if (m.cur) { cur = m.cur; way = m.way || 1; } alone = !!m.alone; drop(); fill(); decode(); }
};
