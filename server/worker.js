// Cloudflare runs this only for the addresses under "run_worker_first" in wrangler.jsonc. Every other page is a plain file.
import settings from '../public/community/settings.js';
import { SITES, SITE_BY_HOST, siteFor, siteOrigin } from '../public/community/sites.js';
import { people, placeOf, tidy } from './people.js';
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

// Routes that send email through Resend when alert/reviewer email is set.
// When RESEND_KEY lives only on FIRST_HOME, delegate only these routes while keeping D1 town/region synced here.
const MAIL_ROUTES = new Set(['join', 'edit', 'answer', 'send', 'tell', 'report', 'review/set', 'review/mail']);

const jsonLike = (res, data) => {
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  return new Response(JSON.stringify(data), { status: res.status, headers });
};

async function readPlace(db, id) {
  const row = await db.prepare('SELECT town, region FROM helpers WHERE id = ?1').bind(id).first();
  return { town: row?.town ?? '', region: row?.region ?? '' };
}

async function viaFirstHome(request, env, what) {
  if (
    what === 'send' ||
    what === 'tell' ||
    what === 'report' ||
    request.method !== 'POST' ||
    +request.headers.get('content-length') > 12000
  )
    return env.FIRST_HOME.fetch(request);

  if (what === 'join' || what === 'edit') {
    const raw = await request.text();
    let x = null;
    try {
      x = JSON.parse(raw);
    } catch {
      /* let FIRST_HOME return its standard 400 response */
    }
    await readSettings(env.PEOPLE);
    const forwarded = new Request(request.url, { method: request.method, headers: request.headers, body: raw });
    const res = await env.FIRST_HOME.fetch(forwarded);
    if (!res.ok) return res;
    let data;
    try {
      data = await res.clone().json();
    } catch {
      return res;
    }
    if (what === 'join' && data?.id && x && typeof x === 'object' && !x.trap) {
      const { town, region } = placeOf(x);
      await env.PEOPLE.prepare('UPDATE helpers SET town = ?1, region = ?2 WHERE id = ?3')
        .bind(town, region, data.id)
        .run();
      return jsonLike(res, data);
    }
    if (what === 'edit' && data?.me?.id) {
      if (x && typeof x === 'object' && (x.town !== undefined || x.region !== undefined)) {
        const { town, region } = placeOf(x);
        await env.PEOPLE.prepare('UPDATE helpers SET town = ?1, region = ?2 WHERE id = ?3')
          .bind(town, region, data.me.id)
          .run();
        data.me = { ...data.me, town, region };
      } else {
        data.me = { ...data.me, ...(await readPlace(env.PEOPLE, data.me.id)) };
      }
      return jsonLike(res, data);
    }
    return jsonLike(res, data);
  }

  const res = await env.FIRST_HOME.fetch(request);
  if (!res.ok) return res;
  let data;
  try {
    data = await res.clone().json();
  } catch {
    return res;
  }
  await readSettings(env.PEOPLE);
  if (what === 'answer' && data?.me?.id) {
    data.me = { ...data.me, ...(await readPlace(env.PEOPLE, data.me.id)) };
  } else if ((what === 'review/set' || what === 'review/mail') && Array.isArray(data?.all) && data.all.length) {
    const { results } = await env.PEOPLE.prepare('SELECT id, town, region FROM helpers').all();
    const places = new Map(results.map(r => [r.id, { town: r.town ?? '', region: r.region ?? '' }]));
    data.all = data.all.map(h => ({ ...h, ...(places.get(h.id) ?? { town: '', region: '' }) }));
  }
  return jsonLike(res, data);
}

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
    // The site's first home holds RESEND_KEY. Delegate only mail-sending routes there while serving D1 location fields here.
    if (env.FIRST_HOME && !env.RESEND_KEY) {
      if (!env.PEOPLE) return env.FIRST_HOME.fetch(request);
      const what = url.pathname.split('/api/')[1] ?? '';
      return MAIL_ROUTES.has(what) ? viaFirstHome(request, env, what) : people(request, env, ctx);
    }
    return people(request, env, ctx);
  },
  // Once a day: delete notes and reports older than 30 days.
  async scheduled(event, env) {
    await readSettings(env.PEOPLE); // makes the tables if nobody has visited yet
    await tidy(env.PEOPLE);
  },
};
