// Public employer pages that publish their own searchable list alongside a Workday application link.
import { get, sleep, text, decode, robotsAllows } from '../lib.mjs';
import { shape, tidy } from '../job.mjs';
import { read } from '../rules.mjs';
import { TOWNS, stateOf, town } from '../../public/places.js';
import settings from '../../public/community/settings.js';
import { applicationLink } from './workday.mjs';
import { fromPage } from './published.mjs';

const towns = new Map(Object.keys(TOWNS).map(t => [t.toLowerCase(), t]));
const localTown = (city, state) => {
  const code = settings.states.find(s => s.code === state || s.name === state)?.code;
  if (!code) return null;
  const name = towns.get(city?.trim().toLowerCase()) ?? (city ? town(`${city.trim()}, ${code}`, null) : null);
  return name && code === stateOf(name) ? name : null;
};

async function reader(root, ask, stop, wait) {
  const robots = await ask(root + '/robots.txt').catch(e => {
    if (e.status === 404) return '';
    throw e;
  });
  let next = 0;
  return async url => {
    const u = new URL(url);
    if (u.origin !== root || !robotsAllows(robots, u.pathname)) throw new Error('outside allowed career pages');
    const pause = Math.max(0, next - Date.now());
    if (Date.now() + pause + 12000 >= stop) throw new Error('career page time limit');
    if (pause) await sleep(pause);
    next = Date.now() + wait;
    return ask(url, { tries: 1, timeout: 12000 });
  };
}

// Read just the JSON array embedded in the search results. Nested lists and quoted brackets are common.
function searchRows(html) {
  const m = /"totalHits":(\d+),"data":\{"jobs":\[/.exec(html);
  if (!m) throw new Error('no employer search results');
  return { total: +m[1], rows: arrayAt(html, m.index + m[0].length - 1) };
}

function arrayAt(html, start) {
  let quoted = false, depth = 0;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted && c === '\\') i++;
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === '[') depth++;
    else if (!quoted && c === ']' && --depth === 0)
      return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error('incomplete employer results');
}

function localJob(row, employer) {
  const id = String(row.jobId ?? '').trim();
  const base = employer.careers ?? employer.search;
  const url = employer.host
    ? applicationLink(row.applyUrl, employer, id)
    : /^[A-Za-z0-9][A-Za-z0-9_-]{1,50}$/.test(id) && base
      ? new URL('job/' + encodeURIComponent(id), base).href
      : null;
  const title = tidy(row.title ?? '');
  if (!url || !title) return;
  let town = localTown(row.city, row.state);
  for (const spot of row.multi_location_array ?? []) {
    if (town) break;
    const parts = (spot.location ?? '').split(/,\s*/);
    const prefixed = parts[0].match(/^([A-Z]{2})-(.+)$/);
    if (prefixed) town = localTown(prefixed[2], prefixed[1]);
    for (let i = 1; i < parts.length && !town; i++)
      town = localTown(parts[i - 1], parts[i].replace(/\s+\d{5}.*$/, ''));
  }
  if (!town) return;
  const src = employer.id ?? 'pl-' + employer.key;
  const { plain, ...facts } = read({ title, given: row.type, html: row.descriptionTeaser ?? '' });
  return shape({ ...facts, id: src + '-' + id, src, emp: employer.name,
    title, url, town, loc: town + ', ' + stateOf(town), field: employer.field ?? null,
    posted: row.postedDate?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null, full: false });
}

export async function careerJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const load = await reader(new URL(employer.careers).origin, ask, stop, wait);
  const url = employer.careers + 'search-results?keywords=' + encodeURIComponent(settings.states[0].name);
  const jobs = new Map(), seen = new Set();
  let offset = 0, expected;
  for (let page = 0; page < 35; page++) {
    const { total, rows } = searchRows(await load(url + (offset ? '&from=' + offset : '')));
    expected ??= total;
    if (total > expected * 2 || total > 1500) throw new Error('employer dropped the state filter');
    const count = seen.size;
    for (const row of rows) {
      seen.add(row.jobId);
      const job = localJob(row, employer);
      if (job) jobs.set(job.id, job);
    }
    offset += rows.length;
    if (offset >= total) return [...jobs.values()];
    if (seen.size === count) throw new Error('repeated career search page');
  }
  throw new Error('too many career search pages');
}

// Target lists every store on its Colorado page. Only open new local postings, to get their permanent IDs.
export async function targetJobs(employer, old, { ask = get, stop = Infinity, wait = 1000 } = {}) {
  const root = 'https://corporate.target.com';
  const load = await reader(root, ask, stop, wait);
  const html = await load(root + '/careers/job-search/states/' + employer.targetState);
  const known = new Map(old.filter(j => j.url.startsWith(root + '/jobs/')).map(j => [j.url, j]));
  const jobs = new Map(), pages = new Map();
  for (const [, block] of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const path = block.match(/href="(\/jobs\/[^"]+)"/)?.[1];
    const address = text(block.split(/<a\b/i)[0]).trim();
    const m = address.match(/,\s*([^,]+),\s*([A-Z]{2})\s+\d{5}/);
    const town = m && localTown(m[1], m[2]);
    if (town && path) pages.set(root + decode(path), { town, address });
  }
  for (const [url, place] of pages) {
    const cached = known.get(url);
    if (cached) jobs.set(cached.id, cached);
    else if (Date.now() + wait + 12000 < stop) {
      let page;
      try { page = await load(url); }
      catch (e) {
        if (e.status === 404 || e.status === 410) continue;
        if (jobs.size) break;
        throw e;
      }
      const id = page.match(/"identifier"\s*:\s*"(R\d+)"/)?.[1];
      const job = id && fromPage(page, url, employer, place.town);
      if (job && job.town === place.town) {
        job.id = employer.id + '-' + id;
        job.src = employer.id;
        job.loc = place.address;
        jobs.set(job.id, job);
      }
    }
  }
  return [...jobs.values()];
}

// Public Eightfold career boards expose the employer's requisition and all offered locations.
export async function boardJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const { origin, domain } = employer.board;
  const load = await reader(origin, ask, stop, wait);
  const jobs = new Map(), seen = new Set();
  let start = 0;
  for (let page = 0; page < 55; page++) {
    const query = new URLSearchParams({ domain, location: settings.states[0].name, start });
    let response;
    try {
      response = await load(origin + '/api/pcsx/search?' + query);
    } catch (error) {
      if (error.status !== 429 || !jobs.size) throw error;
      console.warn(employer.name, 'public board rate limit, retaining only confirmed rows from this pass');
      break;
    }
    const { positions, count } = JSON.parse(response).data;
    if (!Array.isArray(positions) || !Number.isSafeInteger(count) || count < 0) throw new Error('invalid board page');
    const previous = seen.size;
    for (const row of positions) {
      seen.add(row.id);
      if (!Number.isSafeInteger(row.id) || row.positionUrl !== '/careers/job/' + row.id ||
          !/^[A-Z0-9-]{3,28}$/.test(row.displayJobId ?? '') || !row.name?.trim()) continue;
      const town = (row.standardizedLocations ?? []).map(s => localTown(...s.split(/,\s*/))).find(Boolean);
      if (!town) continue;
      const title = tidy(row.name);
      const { plain, ...facts } = read({ title });
      const id = employer.id + '-' + row.displayJobId;
      jobs.set(id, shape({ ...facts, id, title, emp: employer.name, src: employer.id,
        url: origin + row.positionUrl, town, loc: town + ', ' + stateOf(town), field: employer.field ?? null,
        posted: row.postedTs > 0 ? new Date(row.postedTs * 1000).toISOString().slice(0, 10) : null, full: false }));
    }
    start += positions.length;
    if (start >= count) return [...jobs.values()];
    if (seen.size === previous) throw new Error('repeated career board page');
  }
  return [...jobs.values()];
}

// A featured-jobs table can confirm its own rows, never the employer's entire inventory.
export async function featuredJobs(employer, { ask = get, stop = Infinity } = {}) {
  const load = await reader(new URL(employer.featured).origin, ask, stop, 0);
  const html = await load(employer.featured);
  const jobs = [];
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const [title, , place] = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => text(m[1]).trim());
    const town = place && localTown(...place.split(/,\s*/));
    const link = row.match(/href="([^"]+)"/i)?.[1];
    const id = link?.match(/_(R\d+)(?:-\d+)?$/)?.[1];
    const url = id && applicationLink(link, employer, id);
    if (!title || !town || !url) continue;
    const { plain, ...facts } = read({ title });
    jobs.push(shape({ ...facts, id: employer.id + '-' + id, src: employer.id, emp: employer.name,
      title, url, town, loc: place, full: false }));
  }
  return jobs;
}

// State pages on TalentBrew link to employer-hosted postings. Match each to its public requisition.
export async function stateJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const root = new URL(employer.statePage).origin;
  const load = await reader(root, ask, stop, wait);
  const html = await load(employer.statePage);
  const links = new Set([...html.matchAll(/href="(\/en\/job\/[\w/-]+)"/g)].map(m => root + m[1]));
  const jobs = new Map();
  for (const url of [...links].slice(0, 30)) {
    let page;
    try { page = await load(url); }
    catch (e) {
      if ([404, 410].includes(e.status)) continue;
      if (jobs.size) break;
      throw e;
    }
    const apply = page.match(/href="(https:\/\/[^"]+?\.myworkdayjobs\.com\/[^"]+?\/apply)"/)?.[1];
    const id = apply?.match(/_(R-?\d+)(?:-\d+)?\/apply$/)?.[1];
    const job = id && applicationLink(apply, employer, id) && fromPage(page, url, employer);
    if (job) jobs.set(id, { ...job, src: employer.id, id: employer.id + '-' + id });
  }
  return [...jobs.values()];
}

// Paradox embeds the same list that store applicants see. Keep the state filter on every page.
// Link to the posting on the employer's own site, never a chatbot or an application form.
export async function storeJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const root = new URL(employer.stores).origin;
  const load = await reader(root, ask, stop, wait);
  const query = new URLSearchParams({ 'filter[state][0]': settings.states[0].name });
  const jobs = new Map(), seen = new Set();
  let count = 0;
  for (let page = 1; page <= 30; page++) {
    const html = await load(root + '/jobs' + (page === 1 ? '' : '/page/' + page) + '?' + query);
    const m = /"totalJob":(\d+),[^{}]{0,120}"jobs":\[/.exec(html);
    if (!m || +m[1] > 300) throw new Error('missing or unfiltered store results');
    const rows = arrayAt(html, m.index + m[0].length - 1);
    const n = seen.size;
    for (const row of rows) {
      const { requisitionID: req, originalURL: path, locations, uniqueID } = row;
      seen.add(uniqueID);
      if (!/^[\w-]{3,50}$/.test(req ?? '') || !/^[\w-]+\/job\/[\w-]+$/.test(path ?? '') ||
          ![uniqueID, row.reference, req].includes(path.split('/').pop()) ||
          String(row.isInternal) === 'true' || !row.title?.trim()) continue;
      const place = locations?.find(p => localTown(p.city, p.stateAbbr));
      if (!place) continue;
      const town = localTown(place.city, place.stateAbbr);
      const title = tidy(row.title);
      const { plain, ...facts } = read({ title, given: row.employmentType?.[0], html: '' });
      jobs.set(req, shape({ ...facts, id: employer.id + '-' + req, src: employer.id, emp: employer.name,
        title, url: root + '/' + path, town, loc: place.locationText || town + ', ' + stateOf(town), full: false }));
    }
    count += rows.length;
    if (count >= +m[1]) return [...jobs.values()];
    if (seen.size === n) throw new Error('repeated store results');
  }
  throw new Error('store result page limit');
}

// IQVIA's public directory contains a row for each location of a requisition. Check the
// posting against the current sitemap before linking, and count the requisition only once.
export async function iqviaJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const root = 'https://jobs.iqvia.com';
  const load = await reader(root, ask, stop, wait);
  const html = await load(root + '/en/jobs');
  const sitemap = await load(root + '/sitemap.xml');
  const links = new Set([...sitemap.matchAll(/<loc>(https:\/\/jobs\.iqvia\.com\/en\/jobs\/R[\d-]+)<\/loc>/g)].map(m => m[1]));
  const jobs = new Map();
  // Parse quoted JSON chunks as data, without running any script from the site.
  for (const [, quoted] of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    const chunk = JSON.parse(quoted);
    for (const [, raw] of chunk.matchAll(/(\{"instance_id":"R[\d-]+",[^{}]*"job_location":\{"address":\{[^{}]*\}\},"hiring_organization":\{[^{}]*\},[^{}]*\})/g)) {
      const row = JSON.parse(raw);
      const { city, region } = row.job_location.address;
      const town = localTown(city, region);
      const req = row.job_req_id;
      const url = root + '/en/jobs/' + row.instance_id;
      if (!town || !/^R\d+$/.test(req) || !row.instance_id.startsWith(req + '-') || !links.has(url) || !row.job_title) continue;
      const title = tidy(row.job_title);
      const { plain, ...facts } = read({ title, given: row.employment_type, html: '' });
      jobs.set(req, shape({ ...facts, id: employer.id + '-' + req, src: employer.id, emp: employer.name,
        title, url, town, loc: town + ', ' + stateOf(town), field: employer.field, posted: row.date_posted, full: false }));
    }
  }
  return [...jobs.values()];
}

// Ace includes independently owned stores, many with their own public posting IDs.
export async function aceJobs(employer, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const root = 'https://careers.acehardware.com';
  const load = await reader(root, ask, stop, wait);
  const html = await load(root + '/job-search?state=' + encodeURIComponent(settings.states[0].name));
  const jobs = new Map();
  for (const block of html.split(/(?=<a\b[^>]*href="\/posting\/)/i)) {
    const link = block.match(/^<a href="(\/posting\/[\w-]+\/([\w-]+))">([^<]+)<\/a>/);
    const loc = text(block).match(/Location\s+([^,\n]+),\s*([^\n]+)/);
    const town = loc && localTown(loc[1], loc[2]);
    if (!link || !town) continue;
    const title = tidy(decode(link[3]));
    const { plain, ...facts } = read({ title, html: '' });
    jobs.set(link[2], shape({ ...facts, id: employer.id + '-' + link[2], src: employer.id, emp: employer.name,
      title, url: root + link[1], town, loc: town + ', ' + stateOf(town), full: false }));
  }
  return [...jobs.values()];
}

// Booz Allen publishes local results in Avature, with the Workday requisition on each detail page.
export async function boozJobs(employer, old, { ask = get, stop = Infinity, wait = 1100 } = {}) {
  const root = 'https://careers.boozallen.com';
  const load = await reader(root, ask, stop, wait);
  const known = new Map(old.map(j => [j.url, j.id]));
  const pending = new Map(), jobs = new Map(), seen = new Set();
  for (let offset = 0; offset < 200; offset += 20) {
    const url = root + '/jobs/search/' + encodeURIComponent(settings.states[0].name) + '/?jobRecordsPerPage=20&jobOffset=' + offset;
    const html = await load(url);
    const size = seen.size;
    for (const block of html.split(/(?=<a\b[^>]*href="[^"]*JobDetail)/i)) {
      const href = block.match(/^<a\b[^>]*href="(https:\/\/careers\.boozallen\.com\/jobs\/JobDetail\?jobId=\d+)"/)?.[1];
      if (!href) continue;
      seen.add(href);
      const [title, loc] = text(block).split('\n');
      const [city, region] = (loc ?? '').split(', ');
      const town = localTown(city, region) || (city === 'Buckley AFB' && localTown('Aurora', region));
      if (town && title) pending.set(href, { title: tidy(title), loc, town });
    }
    if (seen.size === size || !html.includes('jobOffset=' + (offset + 20) + '"')) break;
  }
  for (const [url, fields] of pending) {
    let id = known.get(url);
    if (!id) {
      let html;
      try { html = await load(url); }
      catch (e) {
        if ([404, 410].includes(e.status)) continue;
        if (jobs.size) break;
        throw e;
      }
      const req = text(html).match(/\bR0\d{6}\b/)?.[0];
      if (!req) continue;
      id = employer.id + '-' + req;
    }
    const { plain, ...facts } = read({ title: fields.title, html: '' });
    jobs.set(id, shape({ ...facts, ...fields, id, src: employer.id, emp: employer.name, url, full: false }));
  }
  return [...jobs.values()];
}
