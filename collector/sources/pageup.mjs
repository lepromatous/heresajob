// PageUp RSS job feeds (used by Colorado Community College System, Colorado College, and many universities).
// One public RSS feed per employer contains full descriptions, pay ranges, closing dates and campus locations.
import { get, tag, decode, feedDay, robotsAllows } from '../lib.mjs';
import { metro, town, stateOf, HOME } from '../../public/places.js';
import { read } from '../rules.mjs';
import { shape, tidy } from '../job.mjs';

const dayOf = raw => {
  if (!raw) return null;
  const iso = feedDay(raw);
  if (iso) return iso;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

// PageUp often lists multiple campuses comma-separated ("Fort Collins,Longmont,Westminster").
function pickTown(loc, fallback) {
  for (const part of String(loc ?? '').split(/[;,]/)) {
    const piece = part.trim();
    if (!piece) continue;
    const hit = metro(piece) || town(piece, null);
    if (hit && hit !== HOME) return hit;
  }
  if (loc && /\bremote\b/i.test(loc)) return HOME;
  return fallback ?? null;
}

export function fromPageUp(xml, emp) {
  const jobs = [];
  const seen = new Set();
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const title = tidy(tag(item, 'title'));
    const url = tag(item, 'link') || tag(item, 'guid');
    if (!title || !url) continue;
    const rawId = tag(item, 'job:refNo') || url.match(/\/job\/(\d+)/)?.[1];
    if (!rawId) continue;
    const src = `pu-${emp.key ?? emp.id}`;
    const id = `${src}-${rawId}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const rawLoc = tag(item, 'job:location');
    const where = pickTown(rawLoc, emp.town ?? null);
    if (!where) continue;

    const layer = tag(item, 'job:businessLayer1');
    const org = emp.byLayer && layer && !/^system office$/i.test(layer) ? layer : emp.name;
    const workType = tag(item, 'job:workType');
    const category = tag(item, 'job:category');
    const bodyHtml = decode(tag(item, 'job:description') || tag(item, 'description'));
    const { plain, ...rest } = read({ title, html: bodyHtml, given: workType, extra: category });
    const locLabel =
      where === HOME
        ? 'Remote'
        : [emp.byLayer && layer ? layer : '', rawLoc || `${where}, ${stateOf(where)}`].filter(Boolean).join(' — ');

    jobs.push(
      shape({
        ...rest,
        id,
        src,
        emp: org,
        title,
        url,
        loc: locLabel,
        town: where,
        field: emp.field ?? null,
        posted: dayOf(tag(item, 'pubDate')),
        closes: dayOf(tag(item, 'job:closingDate')),
      }),
    );
  }
  return jobs;
}

export async function pageup(emp, { ask = get } = {}) {
  const feedUrl = emp.url ?? `https://careers.pageuppeople.com/${emp.id}/cw/en-us/rss`;
  const { origin, pathname } = new URL(feedUrl);
  const robots = await ask(`${origin}/robots.txt`).catch(e => {
    if (e.status === 404) return '';
    throw e;
  });
  if (!robotsAllows(robots, pathname)) throw new Error('its robots.txt says to stay out');
  return fromPageUp(await ask(feedUrl, { timeout: 30000 }), emp);
}
