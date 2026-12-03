// Cloudflare Worker: junta las noticias de CiberCuba, 14ymedio y Diario de Cuba
// y las devuelve como JSON con CORS abierto, para que el dashboard las pueda leer.
//
// Respuesta: { "items": [ { source, title, summary, published, link }, ... ] }
// Se guarda en caché 15 minutos para no cargar a los medios.

const FEEDS = [
  { source: 'CiberCuba', url: 'https://www.cibercuba.com/rss.xml' },
  { source: '14ymedio', url: 'https://www.14ymedio.com/rss' },
  { source: 'Diario de Cuba', url: 'https://diariodecuba.com/rss.xml' }
];
const PER_SOURCE = 6;        // noticias por medio
const MAX_AGE_HOURS = 72;    // se descartan noticias más viejas que esto
const CACHE_SECONDS = 900;   // 15 minutos
const UA = 'Mozilla/5.0 (compatible; CocinaDashboard/1.0)';
const VERSION = 3;            // subir este número al cambiar el código: descarta la caché anterior

export default {
  async fetch(request, env, ctx) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_SECONDS}`
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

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
