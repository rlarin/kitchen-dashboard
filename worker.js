// Cloudflare Worker del dashboard. Devuelve JSON con CORS abierto, para que la página lo pueda leer.
//
// 1. Noticias (sin parámetros): junta CiberCuba, 14ymedio y Diario de Cuba.
//    Respuesta: { "items": [ { source, title, summary, published, link }, ... ] }
//    Se guarda en caché 15 minutos para no cargar a los medios.
//
// 2. Fotos familiares (?icloud=TOKEN&n=8): fotos al azar de un álbum compartido de iCloud con "Sitio web público".
//    TOKEN es lo que va después de # en el link del álbum (https://www.icloud.com/sharedalbum/#TOKEN).
//    El link no se guarda acá ni en GitHub: lo guarda el teléfono y lo manda en cada pedido.
//    Respuesta: { name, count, photos: [ { url, width, height, caption, by, date }, ... ] }
//    Los links de las fotos vencen a las pocas horas, por eso se piden pocas cada vez y no se guardan en caché.

const FEEDS = [
  { source: 'CiberCuba', url: 'https://www.cibercuba.com/rss.xml' },
  { source: '14ymedio', url: 'https://www.14ymedio.com/rss' },
  { source: 'Diario de Cuba', url: 'https://diariodecuba.com/rss.xml' }
];
const PER_SOURCE = 6;        // noticias por medio
const MAX_AGE_HOURS = 72;    // se descartan noticias más viejas que esto
const CACHE_SECONDS = 900;   // 15 minutos
const UA = 'Mozilla/5.0 (compatible; CocinaDashboard/1.0)';
const VERSION = 4;            // subir este número al cambiar el código: descarta la caché anterior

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
      if (!/^[A-Za-z0-9]{10,40}$/.test(token)) return new Response(JSON.stringify({ error: 'link no válido' }), { status: 400, headers });
      const n = Math.min(20, Math.max(1, parseInt(params.get('n'), 10) || 8));
      try {
        return new Response(JSON.stringify(await icloudPhotos(token, n)), { headers });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e.message || e) }), { status: 502, headers });
      }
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

/* ---------- Fotos de un álbum compartido de iCloud ----------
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

async function readFeed(feed) {
  // El parámetro _ evita que una caché intermedia devuelva una versión vieja del feed
  const bust = feed.url + (feed.url.includes('?') ? '&' : '?') + '_=' + Math.floor(Date.now() / 300000);
  const r = await fetch(bust, { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml', 'Cache-Control': 'no-cache' } });
  if (!r.ok) return [];
  const xml = await r.text();
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const minTime = Date.now() - MAX_AGE_HOURS * 3600000;

  // Primero se leen todas, se ordenan por fecha (más nuevas primero) y se descartan las viejas
  const all = blocks.map(b => {
    const date = clean(tag(b, 'pubDate')) || clean(tag(b, 'dc:date'));
    const t = date ? new Date(date).getTime() : NaN;
    return {
      title: clean(tag(b, 'title')),
      link: clean(tag(b, 'link')),
      summary: clean(tag(b, 'description')) || clean(tag(b, 'content:encoded')),
      time: isNaN(t) ? 0 : t
    };
  }).filter(it => it.title && it.time >= minTime)
    .sort((a, b) => b.time - a.time)
    .slice(0, PER_SOURCE);

  const out = [];
  for (const it of all) {
    if (!it.summary && it.link) it.summary = await metaDescription(it.link); // CiberCuba no trae resumen en el RSS
    out.push({
      source: feed.source,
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
