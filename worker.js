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
const CACHE_SECONDS = 900;   // 15 minutos
const UA = 'Mozilla/5.0 (compatible; CocinaDashboard/1.0)';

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
    const cacheKey = new Request(new URL('/news-cache-v1', request.url).toString());
    const hit = await cache.match(cacheKey);
    if (hit) return new Response(hit.body, { headers: cors });

    const lists = await Promise.all(FEEDS.map(f => readFeed(f).catch(() => [])));

    // Intercalar medios (uno de cada uno) para que roten variados
    const items = [];
    for (let i = 0; i < PER_SOURCE; i++) for (const l of lists) if (l[i]) items.push(l[i]);

    const body = JSON.stringify({ updated: new Date().toISOString(), items });
    const res = new Response(body, { headers: cors });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  }
};

async function readFeed(feed) {
  const r = await fetch(feed.url, { headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml, text/xml' } });
  if (!r.ok) return [];
  const xml = await r.text();
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const out = [];
  for (const b of blocks.slice(0, PER_SOURCE)) {
    const title = clean(tag(b, 'title'));
    const link = clean(tag(b, 'link'));
    const date = clean(tag(b, 'pubDate')) || clean(tag(b, 'dc:date'));
    let summary = clean(tag(b, 'description')) || clean(tag(b, 'content:encoded'));
    if (!summary && link) summary = await metaDescription(link); // CiberCuba no trae resumen en el RSS
    out.push({
      source: feed.source,
      title,
      summary: trim(summary, 320),
      published: date ? new Date(date).toISOString() : null,
      link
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
