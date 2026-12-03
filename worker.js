// Cloudflare Worker del dashboard. Devuelve JSON con CORS abierto, para que la página lo pueda leer.
//
// 1. Noticias (sin parámetros): junta los medios de FEEDS.
//    Respuesta: { "items": [ { source, label?, title, summary, published, link }, ... ] }
//    Se guarda en caché 15 minutos para no cargar a los medios.
//
// 2. Fotos familiares (?icloud=TOKEN&kind=ck|ss&n=8): fotos al azar de un álbum compartido de iCloud con link público.
//    TOKEN es el código del link del álbum. Hay dos formatos, con dos servicios distintos de Apple:
//      kind=ck  https://photos.icloud.com/shared/album/TOKEN   (álbumes nuevos, CloudKit)
//      kind=ss  https://www.icloud.com/sharedalbum/#TOKEN      (álbumes viejos, "sharedstreams")
//    El link no se guarda acá ni en GitHub: lo guarda el teléfono y lo manda en cada pedido.
//    Respuesta: { name, count, photos: [ { url, width, height, caption, by, date }, ... ] }
//    En CloudKit los links de Apple vencen a los 15 minutos, así que cada foto apunta a este mismo worker
//    (?icloud=TOKEN&kind=ck&img=...&m=...), que pide un link nuevo en el momento y devuelve la imagen.

// label (opcional) reemplaza a NEWS_LABEL de la página para ese medio; '' = sin etiqueta
const FEEDS = [
  { source: 'CiberCuba', url: 'https://www.cibercuba.com/rss.xml' },
  { source: '14ymedio', url: 'https://www.14ymedio.com/rss' },
  { source: 'Diario de Cuba', url: 'https://diariodecuba.com/rss.xml' },
  { source: 'NL Times', label: '', url: 'https://nltimes.nl/rssfeed2', tz: 'Europe/Amsterdam' }
];
// tz (opcional): zona horaria de las fechas del feed cuando no la traen (NL Times pone "3 December 2026 - 21:10")
const PER_SOURCE = 6;        // noticias por medio
const MAX_AGE_HOURS = 72;    // se descartan noticias más viejas que esto
const CACHE_SECONDS = 900;   // 15 minutos
const UA = 'Mozilla/5.0 (compatible; CocinaDashboard/1.0)';
const VERSION = 8;            // subir este número al cambiar el código: descarta la caché anterior

export default {
  async fetch(request, env, ctx) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_SECONDS}`
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const params = new URL(request.url).searchParams;
    if (params.has('icloud')) {
      const headers = { ...cors, 'Cache-Control': 'no-store' };
      const token = params.get('icloud') || '';
      if (!/^[A-Za-z0-9_-]{10,60}$/.test(token)) return new Response(JSON.stringify({ error: 'link no válido' }), { status: 400, headers });
      const kind = params.get('kind') || (/^[AB][0-9A-Za-z]{14}$/.test(token) ? 'ss' : 'ck');
      const n = Math.min(20, Math.max(1, parseInt(params.get('n'), 10) || 8));
      try {
        if (kind === 'ck' && params.has('img')) return await ckImage(token, params.get('img'), params.get('m') || '');
        const data = kind === 'ck' ? await ckPhotos(token, n, request.url) : await icloudPhotos(token, n);
        return new Response(JSON.stringify(data), { headers });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e.message || e) }), { status: 502, headers });
      }
    }

    // ?debug muestra qué devuelve cada medio (para ver por qué alguno no aparece)
    if (params.has('debug')) {
      const report = await Promise.all(FEEDS.map(async feed => {
        try {
          const f = await fetchFeed(feed), items = parseFeed(f.xml, feed.tz);
          return { source: feed.source, status: f.status, tries: f.tries.join(', '), url: f.url, type: f.type, bytes: f.xml.length, items: items.length,
            recent: items.filter(it => it.title && it.time >= Date.now() - MAX_AGE_HOURS * 3600000).length,
            first: items[0] ? { title: items[0].title, date: items[0].date, link: items[0].link } : null,
            start: items.length ? undefined : f.xml.slice(0, 600) };
        } catch (e) { return { source: feed.source, error: String(e.message || e) }; }
      }));
      return new Response(JSON.stringify(report, null, 1), { headers: { ...cors, 'Cache-Control': 'no-store' } });
    }

    const cache = caches.default;
    const cacheKey = new Request(new URL('/news-cache-v' + VERSION, request.url).toString());
    const fresh = new URL(request.url).searchParams.has('fresh');   // ?fresh salta la caché (para probar)
    const hit = fresh ? null : await cache.match(cacheKey);
    if (hit) return new Response(hit.body, { headers: cors });

    const lists = await Promise.all(FEEDS.map(f => readFeed(f).catch(() => [])));

    // Intercalar medios (uno de cada uno) para que roten variados
    const items = [];
    for (let i = 0; i < PER_SOURCE; i++) for (const l of lists) if (l[i]) items.push(l[i]);

    const body = JSON.stringify({ version: VERSION, updated: new Date().toISOString(), items });
    const res = new Response(body, { headers: cors });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  }
};

/* ---------- Álbumes compartidos nuevos (CloudKit) ----------
   API no documentada que usa la página pública del álbum en photos.icloud.com (la misma que leen
   github.com/DeltaEchoFour/ha-icloud-shared-album y github.com/dmellok/tesserae-widget-apple-album):
   records/resolve da un permiso anónimo de 20 min, records/query lista las fotos y records/lookup da links nuevos. */
const CK_DB = '/database/1/com.apple.photos.cloud/production/';
const CK_HEADERS = { 'Origin': 'https://www.icloud.com', 'Referer': 'https://www.icloud.com/',
  'Content-Type': 'text/plain', 'Accept': 'application/json', 'User-Agent': UA };
// Versiones de cada foto en orden de preferencia: la del CPLAsset trae las ediciones (recortes); la "Med" es un JPEG de ~2000 px.
// Algunas "JPEGFull" y los originales pueden ser HEIC, que Chrome en Android no muestra: solo se aceptan JPEG y PNG.
const CK_RENDITIONS = [['asset', 'resJPEGMed'], ['asset', 'resJPEGFull'], ['master', 'resJPEGMed'], ['master', 'resOriginal'],
  ['asset', 'resJPEGThumb'], ['master', 'resJPEGThumb']];
const CK_IMAGE_TYPES = ['public.jpeg', 'public.png'];
const ckv = (rec, k) => { const f = rec && rec.fields && rec.fields[k]; return f ? f.value : undefined; };

async function ckAccess(token) {
  const r = await fetch(`https://ckdatabasews.icloud.com${CK_DB}public/records/resolve?ckjsBuildVersion=2626&shortGUID=${token}`,
    { method: 'POST', headers: CK_HEADERS, body: JSON.stringify({ shortGUIDs: [{ value: token }] }) });
  if (!r.ok) throw new Error(r.status === 404 ? 'álbum no encontrado' : 'iCloud respondió ' + r.status);
  const res = ((await r.json()).results || [])[0];
  if (!res || !res.zoneID) throw new Error('álbum no encontrado');
  const a = res.anonymousPublicAccess || {};
  const partition = String(a.databasePartition || '').replace(/\/$/, '');
  if (!a.token || !/^https:\/\/[a-z0-9-]+\.icloud\.com(:443)?$/i.test(partition)) throw new Error('el álbum no tiene el link público activado');
  const title = ckv(res.share, 'cloudkit.title');
  return { zone: res.zoneID, partition, auth: a.token, title: typeof title === 'string' ? title.trim() : '' };
}
async function ckCall(token, access, op, body) {
  const q = new URLSearchParams({ remapEnums: 'true', sharing_url_key: token, publicAccessAuthToken: access.auth });
  const r = await fetch(`${access.partition}${CK_DB}shared/${op}?${q}`,
    { method: 'POST', headers: CK_HEADERS, body: JSON.stringify({ ...body, zoneID: access.zone }) });
  if (!r.ok) throw new Error(`iCloud respondió ${r.status} (${op})`);
  return r.json();
}
function ckRendition(asset, master) {
  for (const [on, prefix] of CK_RENDITIONS) {
    const rec = on === 'asset' ? asset : master;
    const res = ckv(rec, prefix + 'Res');
    if (!res || !res.downloadURL) continue;
    const type = ckv(rec, prefix + 'FileType');
    if (type ? !CK_IMAGE_TYPES.includes(type) : prefix === 'resOriginal') continue;
    let w = +ckv(rec, prefix + 'Width') || 0, h = +ckv(rec, prefix + 'Height') || 0;
    if (prefix === 'resOriginal' && (+ckv(master, 'originalOrientation') || 1) >= 5) [w, h] = [h, w];   // el original guarda la rotación aparte
    return { url: String(res.downloadURL).replace('${f}', 'photo.jpg'), width: w, height: h };
  }
  return null;
}
const isCkVideo = master => /movie|video|mpeg-4|3gpp|avi/i.test(String(ckv(master, 'itemType') || ''));
function decodeB64(s) {
  try { return new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0))).trim(); } catch (e) { return ''; }
}

async function ckPhotos(token, n, selfUrl) {
  const access = await ckAccess(token);
  const records = [];
  let marker = null;
  for (let page = 0; page < 25; page++) {   // 200 registros por página (cada foto son 2: CPLAsset + CPLMaster)
    const d = await ckCall(token, access, 'records/query', { query: { recordType: 'CPLAssetAndMasterByAssetDateWithoutHiddenOrDeleted' },
      resultsLimit: 200, ...(marker ? { continuationMarker: marker } : {}) });
    records.push(...(d.records || []));
    marker = d.continuationMarker;
    if (!marker || !(d.records || []).length) break;
  }
  const masters = {};
  for (const r of records) if (r.recordType === 'CPLMaster') masters[r.recordName] = r;
  const photos = [];
  for (const a of records) {
    if (a.recordType !== 'CPLAsset') continue;
    const ref = ckv(a, 'masterRef'), master = ref && masters[ref.recordName];
    if (!master || isCkVideo(master)) continue;
    const rend = ckRendition(a, master);
    if (!rend) continue;
    const ms = ckv(a, 'assetDate') || ckv(master, 'originalCreationDate');
    photos.push({ asset: a.recordName, master: master.recordName, width: rend.width, height: rend.height,
      caption: ckv(a, 'captionEnc') ? decodeB64(ckv(a, 'captionEnc')) : '', date: ms ? new Date(+ms).toISOString() : '' });
  }
  for (let i = photos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [photos[i], photos[j]] = [photos[j], photos[i]]; }
  const self = new URL(selfUrl);
  return {
    name: access.title,
    count: photos.length,
    photos: photos.slice(0, n).map(p => {
      const u = new URL(self.origin + self.pathname);
      u.search = new URLSearchParams({ icloud: token, kind: 'ck', img: p.asset, m: p.master }).toString();
      return { url: u.toString(), width: p.width, height: p.height, caption: p.caption, by: '', date: p.date };
    })
  };
}

// Una foto: link nuevo de Apple (vale 15 min) y se devuelve la imagen; el teléfono la guarda en su caché un día
async function ckImage(token, assetName, masterName) {
  const okName = s => /^[A-Za-z0-9+\/=_-]{1,120}$/.test(s) && !s.includes('//');   // UUID o base64, como los da Apple
  if (!okName(assetName) || (masterName && !okName(masterName))) return new Response('foto no válida', { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
  const access = await ckAccess(token);
  const d = await ckCall(token, access, 'records/lookup', { records: [assetName, masterName].filter(Boolean).map(recordName => ({ recordName })) });
  const found = {};
  for (const r of d.records || []) if (r && !r.serverErrorCode) found[r.recordName] = r;
  const rend = ckRendition(found[assetName], found[masterName]);
  if (!rend) return new Response('la foto ya no está en el álbum', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  if (!/^https:\/\/[a-z0-9-]+\.icloud-content\.com\//i.test(rend.url)) throw new Error('link de imagen inesperado');
  const img = await fetch(rend.url, { headers: { 'User-Agent': UA } });
  if (!img.ok) throw new Error('iCloud respondió ' + img.status + ' al bajar la foto');
  const type = img.headers.get('Content-Type') || '';
  return new Response(img.body, { headers: { 'Content-Type': type.startsWith('image/') ? type : 'image/jpeg',
    'Cache-Control': 'private, max-age=86400', 'Access-Control-Allow-Origin': '*' } });
}

/* ---------- Álbumes compartidos viejos (sharedstreams) ----------
   API no documentada que usa la página pública del álbum (la misma que usa github.com/ghostops/ICloud-Shared-Album) */
const ICLOUD_HEADERS = { 'Origin': 'https://www.icloud.com', 'Referer': 'https://www.icloud.com/sharedalbum/',
  'Content-Type': 'text/plain', 'Accept': '*/*', 'User-Agent': UA };

function icloudBase(token) {   // el servidor del álbum sale de las primeras letras del token
  const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  const b62 = s => [...s].reduce((t, c) => t * 62 + B62.indexOf(c), 0);
  const p = token[0] === 'A' ? b62(token[1]) : b62(token.slice(1, 3));
  return `https://p${String(p).padStart(2, '0')}-sharedstreams.icloud.com/${token}/sharedstreams/`;
}
const icloudPost = (base, path, body) => fetch(base + path, { method: 'POST', headers: ICLOUD_HEADERS, body: JSON.stringify(body) });

async function icloudPhotos(token, n) {
  let base = icloudBase(token);
  let r = await icloudPost(base, 'webstream', { streamCtag: null });
  if (r.status === 330) {   // Apple indica que el álbum está en otro servidor
    const host = (await r.json())['X-Apple-MMe-Host'];
    if (!/^[a-z0-9.-]+\.icloud\.com$/i.test(host || '')) throw new Error('redirección inesperada');
    base = `https://${host}/${token}/sharedstreams/`;
    r = await icloudPost(base, 'webstream', { streamCtag: null });
  }
  if (!r.ok) throw new Error(r.status === 404 ? 'álbum no encontrado o no es público' : 'iCloud respondió ' + r.status);
  const stream = await r.json();

  const photos = (stream.photos || []).filter(p => p.mediaAssetType !== 'video').map(p => {
    const d = pickDerivative(p.derivatives);
    return d && { guid: p.photoGuid, checksum: d.checksum, width: +d.width, height: +d.height,
      caption: p.caption || '', by: p.contributorFirstName || '', date: p.dateCreated || '' };
  }).filter(Boolean);

  // Se eligen n al azar y se piden sus links (máximo 25 por pedido)
  for (let i = photos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [photos[i], photos[j]] = [photos[j], photos[i]]; }
  const pick = photos.slice(0, n);
  const urls = {};
  if (pick.length) {
    const u = await icloudPost(base, 'webasseturls', { photoGuids: pick.map(p => p.guid) });
    if (!u.ok) throw new Error('iCloud respondió ' + u.status + ' al pedir las fotos');
    const items = (await u.json()).items || {};
    for (const k in items) urls[k] = 'https://' + items[k].url_location + items[k].url_path;
  }
  return {
    name: stream.streamName || '',
    count: photos.length,
    photos: pick.filter(p => urls[p.checksum]).map(p => ({ url: urls[p.checksum], width: p.width, height: p.height, caption: p.caption, by: p.by, date: p.date }))
  };
}

// La versión más grande que no pase de ~2600 px (los álbumes compartidos guardan hasta 2048 px; no hace falta el original)
function pickDerivative(derivatives) {
  const list = Object.values(derivatives || {}).filter(d => d && d.checksum && +d.width > 0 && +d.height > 0)
    .sort((a, b) => b.width * b.height - a.width * a.height);
  return list.find(d => Math.max(+d.width, +d.height) <= 2600) || list[list.length - 1];
}

// Baja el feed. El parámetro _ evita que una caché intermedia devuelva una versión vieja;
// si el sitio no lo acepta, se prueba la URL tal cual, y después con encabezados mínimos.
const FEED_TRIES = [
  { name: 'normal', bust: true, headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*', 'Cache-Control': 'no-cache' } },
  { name: 'sin parámetro', bust: false, headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } },
  { name: 'lector RSS', bust: false, headers: { 'User-Agent': 'CocinaDashboard/1.0 (lector RSS personal)', 'Accept': '*/*' } },
  { name: 'sin encabezados', bust: false, headers: {} }
];
async function fetchFeed(feed) {
  const tries = [];
  let r;
  for (const tr of FEED_TRIES) {
    const url = tr.bust ? feed.url + (feed.url.includes('?') ? '&' : '?') + '_=' + Math.floor(Date.now() / 300000) : feed.url;
    r = await fetch(url, { headers: tr.headers });
    tries.push(`${tr.name}: ${r.status}`);
    if (r.ok) break;
  }
  return { status: r.status, url: r.url, type: r.headers.get('Content-Type') || '', tries,
    xml: r.ok ? await r.text() : (await r.text()).slice(0, 2000) };
}

// Fechas: las normales (RFC 822 / ISO) y, si no, "3 December 2026 - 21:10" en la zona horaria del feed
const MONTHS = { jan: 0, ene: 0, feb: 1, mar: 2, mrt: 2, apr: 3, abr: 3, may: 4, mei: 4, jun: 5, jul: 6, aug: 7, ago: 7,
  sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, dic: 11 };
function tzOffset(tz, ms) {   // minutos que la zona está adelantada respecto de UTC en ese momento
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric',
      day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000;
  } catch (e) { return 0; }
}
function parseDate(s, tz) {
  const t = s ? new Date(s).getTime() : NaN;
  if (!isNaN(t)) return t;
  const m = /(\d{1,2})\.?\s+([a-zé]{3})[a-zé]*\.?,?\s+(\d{4})(?:\D+(\d{1,2})[:.](\d{2}))?/i.exec(s || '');
  const mon = m && MONTHS[m[2].toLowerCase()];
  if (mon == null) return NaN;
  const local = Date.UTC(+m[3], mon, +m[1], +(m[4] || 0), +(m[5] || 0));
  return tz ? local - tzOffset(tz, local - tzOffset(tz, local) * 60000) * 60000 : local;
}

// RSS (<item>) o Atom (<entry>)
function parseFeed(xml, tz) {
  const rss = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const blocks = rss.length ? rss : xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map(b => {
    const date = clean(tag(b, 'pubDate')) || clean(tag(b, 'dc:date')) || clean(tag(b, 'published')) || clean(tag(b, 'updated'));
    const t = parseDate(date, tz);
    const href = (b.match(/<link\b[^>]*rel=["']alternate["'][^>]*>/i) || b.match(/<link\b[^>]*href=[^>]*>/i) || [''])[0].match(/href=["']([^"']+)["']/i);
    return {
      title: clean(tag(b, 'title')),
      link: clean(tag(b, 'link')) || (href ? decode(href[1]) : ''),
      summary: clean(tag(b, 'description')) || clean(tag(b, 'summary')) || clean(tag(b, 'content:encoded')) || clean(tag(b, 'content')),
      date, time: isNaN(t) ? 0 : t
    };
  });
}

async function readFeed(feed) {
  const f = await fetchFeed(feed);
  if (f.status < 200 || f.status > 299) return [];
  const minTime = Date.now() - MAX_AGE_HOURS * 3600000;

  // Primero se leen todas, se ordenan por fecha (más nuevas primero) y se descartan las viejas
  const all = parseFeed(f.xml, feed.tz).filter(it => it.title && it.time >= minTime)
    .sort((a, b) => b.time - a.time)
    .slice(0, PER_SOURCE);

  const out = [];
  for (const it of all) {
    if (!it.summary && it.link) it.summary = await metaDescription(it.link); // CiberCuba no trae resumen en el RSS
    out.push({
      source: feed.source,
      ...('label' in feed ? { label: feed.label } : {}),
      title: it.title,
      summary: trim(it.summary, 320),
      published: new Date(it.time).toISOString(),
      link: it.link
    });
  }
  return out;
}

async function metaDescription(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, cf: { cacheTtl: 3600 } });
    if (!r.ok) return '';
    const html = (await r.text()).slice(0, 60000);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]*content=["']([^"']+)["']/i)
           || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:description|description)["']/i);
    return m ? clean(m[1]) : '';
  } catch (e) { return ''; }
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? m[1] : '';
}
function clean(s) {
  // Algunos feeds traen el HTML escapado (&lt;p&gt;): se decodifica, se quitan etiquetas y se decodifica otra vez
  const raw = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decode(decode(raw).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}
function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}
function trim(s, n) {
  if (!s || s.length <= n) return s || '';
  return s.slice(0, s.lastIndexOf(' ', n)) + '…';
}
