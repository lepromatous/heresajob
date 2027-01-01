// Cloudflare runs this only for the addresses under "run_worker_first" in wrangler.jsonc. Every other page is a plain file.
import settings from '../public/community/settings.js';
import { SITES, SITE_BY_HOST, siteFor, siteOrigin } from '../public/community/sites.js';
import { people, tidy } from './people.js';
import { readSettings } from './tables.js';

const HOME = new URL(settings.address).hostname;
const SHORT_OG =
  'Find work near you. Browse local and remote jobs, save your favorites and apply on your own terms. Free to search, no account or résumé needed.';
const escXml = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Is this another address for the same site? With denver.example.org as the site, that's example.org and www.example.org. */
export const elsewhere = (host, home = HOME) => {
  const h = String(host ?? '').toLowerCase();
  const base = String(home ?? '').toLowerCase();
  return h !== base && (h === `www.${base}` || base.endsWith(`.${h.replace(/^www\./, '')}`));
};

/** If the request hit www.<city-subdomain>, return the canonical city host; otherwise null. */
export const canonicalCityHost = host => {
  const h = String(host ?? '').toLowerCase();
  if (!h.startsWith('www.')) return null;
  const bare = h.slice(4);
  return SITE_BY_HOST[bare] ? bare : null;
};

/** Rewrite index.html SEO/canonical/OG head tags for the active city subdomain. */
export async function rewritePage(response, site) {
  const type = response.headers.get('content-type') ?? '';
  if (type && !/text\/html/i.test(type)) return response;
  const origin = siteOrigin(site);
  const title = site.title[0];
  const alt = `${settings.name} · Find work near you. ${site.area[0]} Jobs`;
  const headers = new Headers(response.headers);
  headers.set('vary', 'Host');

  if (typeof HTMLRewriter === 'function') {
    const rewritten = new HTMLRewriter()
      .on('title', {
        element(el) {
          el.setInnerContent(title);
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute('content', site.description);
        },
      })
      .on('link[rel="canonical"]', {
        element(el) {
          el.setAttribute('href', origin);
        },
      })
      .on('meta[property="og:title"]', {
        element(el) {
          el.setAttribute('content', title);
        },
      })
      .on('meta[property="og:description"]', {
        element(el) {
          el.setAttribute('content', SHORT_OG);
        },
      })
      .on('meta[property="og:url"]', {
        element(el) {
          el.setAttribute('content', origin);
        },
      })
      .on('meta[property="og:image"]', {
        element(el) {
          el.setAttribute('content', `${origin}community/share.png?v=3`);
        },
      })
      .on('meta[property="og:image:alt"]', {
        element(el) {
          el.setAttribute('content', alt);
        },
      })
      .on('head', {
        element(el) {
          el.append(`<meta name="site-id" content="${escXml(site.id)}">`, { html: true });
        },
      })
      .transform(new Response(response.body, { status: response.status, headers }));
    return rewritten;
  }

  // Fallback for Node unit tests where Cloudflare's HTMLRewriter global isn't present.
  let html = await response.text();
  if (!/<head\b/i.test(html)) return new Response(html, { status: response.status, headers });
  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escXml(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${escXml(site.description)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/i, `<link rel="canonical" href="${escXml(origin)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${escXml(title)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/i, `<meta property="og:url" content="${escXml(origin)}">`)
    .replace(
      /<meta property="og:image" content="[^"]*">/i,
      `<meta property="og:image" content="${escXml(origin)}community/share.png?v=3">`,
    )
    .replace(
      /<meta property="og:image:alt" content="[^"]*">/i,
      `<meta property="og:image:alt" content="${escXml(alt)}">`,
    )
    .replace(/<\/head>/i, `<meta name="site-id" content="${escXml(site.id)}">\n</head>`);
  return new Response(html, { status: response.status, headers });
}

export const robotsTxt = site =>
  new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteOrigin(site)}sitemap.xml\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8', vary: 'Host' },
  });

export const sitemapXml = site => {
  const urls = site.main ? SITES.map(siteOrigin) : [siteOrigin(site)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(u => `  <url><loc>${escXml(u)}</loc><changefreq>daily</changefreq></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, {
    headers: { 'content-type': 'application/xml; charset=utf-8', vary: 'Host' },
  });
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = (request.headers.get('host') || url.hostname).replace(/:\d+$/, '').toLowerCase();
    const bare = canonicalCityHost(host);
    if (bare) {
      url.hostname = bare;
      return Response.redirect(url.href, 302);
    }
    if (elsewhere(host)) {
      url.hostname = HOME;
      return Response.redirect(url.href, 302); // not permanent, so example.org can become a list of cities one day
    }
    const site = siteFor({ hostname: host, search: url.search });
    if (url.pathname === '/robots.txt') return robotsTxt(site);
    if (url.pathname === '/sitemap.xml') return sitemapXml(site);
    if (!url.pathname.includes('/api/')) {
      const response = await env.ASSETS.fetch(request);
      return url.pathname === '/' || url.pathname === '/index.html' ? rewritePage(response, site) : response;
    }
    // The site's first home still has the key that sends email. It answers until RESEND_KEY is added here.
    if (env.FIRST_HOME && !env.RESEND_KEY) return env.FIRST_HOME.fetch(request);
    return people(request, env, ctx);
  },
  // Once a day: delete notes and reports older than 30 days.
  async scheduled(event, env) {
    await readSettings(env.PEOPLE); // makes the tables if nobody has visited yet
    await tidy(env.PEOPLE);
  },
};
