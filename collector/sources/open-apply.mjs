// MIT-licensed public dataset, see open-apply.LICENSE. One daily file covers all employers.
// The publisher may carry a board for up to five days. Never treat a snapshot as a live check.
import { zstdDecompressSync } from 'node:zlib';
import { UA, addDays, daysBetween } from '../lib.mjs';
import { shape, tidy, nearby } from '../job.mjs';
import { read } from '../rules.mjs';
import { town } from '../../public/places.js';
import { applicationLink, spotOf } from './workday.mjs';

const base = 'https://huggingface.co/datasets/edwarddgao/open-apply-jobs/resolve/main/data/';
const limit = 48 * 1024 * 1024;

export async function snapshot(employers, today, stop) {
  const { parquetReadObjects } = await import('hyparquet');
  const utc = new Date().toISOString().slice(0, 10);
  for (const date of [utc, addDays(utc, -1)]) {
    if (Date.now() + 25000 > stop) break;
    const res = await fetch(base + 'date=' + date + '/source=workday/part-0.parquet', {
      headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000),
    });
    if (res.status === 404) continue;
    if (!res.ok || +res.headers.get('content-length') > limit) throw new Error('snapshot unavailable: ' + res.status);
    const chunks = [];
    let bytes = 0;
    for await (const chunk of res.body) {
      if ((bytes += chunk.length) > limit) throw new Error('snapshot size limit');
      chunks.push(chunk);
    }
    const rows = await parquetReadObjects({
      file: Buffer.concat(chunks).buffer,
      columns: ['source_slug', 'title', 'apply_url', 'locations', 'posted_at'],
      compressors: { ZSTD: data => zstdDecompressSync(data, { maxOutputLength: limit }) },
    });
    return indexJobs(rows, employers, date, today);
  }
  throw new Error('no recent snapshot');
}

export function indexJobs(rows, employers, date, today) {
  const age = daysBetween(date, today);
  if (!Number.isFinite(age) || age < -1 || age > 1) throw new Error('old or invalid snapshot');
  const boards = new Map(), result = new Map();
  for (const e of employers) {
    const prefix = e.host.split('.').slice(0, 2).join('/');
    for (const site of e.sites) boards.set(prefix + '/' + site.toLowerCase(), { e, site });
  }
  for (const row of rows) {
    const board = boards.get(row.source_slug);
    if (!board || !row.title || typeof row.title !== 'string') continue;
    const { e, site } = board;
    const u = URL.parse(row.apply_url);
    if (!u || u.host !== e.host) continue;
    const parts = u.pathname.replace(/^\/en-US\//, '/').split('/');
    if (parts[1]?.toLowerCase() !== site.toLowerCase()) continue;
    parts[1] = site;
    u.pathname = parts.join('/');
    const req = parts.at(-1).match(/_([A-Z]{0,5}-?\d+)(?:-\d+)?$/)?.[1];
    const url = applicationLink(u.href, e, req);
    if (!url) continue;
    let spot;
    try { spot = spotOf(url); } catch { continue; }
    const places = [...(Array.isArray(row.locations) ? row.locations : []), spot].filter(p => p && typeof p === 'string');
    const loc = e.many ? places.find(p => nearby(p, e)) : places[0] || e.town;
    if (!loc) continue;
    const at = e.many ? nearby(loc, e) : town(loc, e.town);
    const title = tidy(row.title);
    if (!at || !title) continue;
    const posted = /^\d{4}-\d\d-\d\d$/.test(row.posted_at) ? row.posted_at : null;
    if (posted && (!Number.isFinite(daysBetween(posted, date)) || posted > date || posted > today)) continue;
    const floor = addDays(date, -5);
    const { plain, ...facts } = read({ title, html: '' });
    const job = shape({ ...facts, id: e.id + '-' + req, src: e.id, emp: e.name, title, url,
      loc, town: at, field: e.field ?? null, posted, full: false, snapshot: date,
      lastConfirmed: posted && posted > floor ? posted : floor });
    if (!result.has(e.id)) result.set(e.id, new Map());
    result.get(e.id).set(job.id, job);
  }
  return result;
}

// A missing row says nothing about closure. Keep newer direct evidence and explicit deadlines.
export function addSnapshot(kept, old, day, rows, today) {
  const jobs = new Map(kept.map(j => [j.id, j]));
  const prior = new Map(old.map(j => [j.id, j]));
  let updated = 0;
  for (const row of rows?.values() ?? []) {
    const job = prior.get(row.id);
    if (job?.closes && job.closes < today) continue;
    if (job && (job.lastConfirmed ?? day) >= row.lastConfirmed) continue;
    jobs.set(row.id, job ? { ...job, lastConfirmed: row.lastConfirmed, snapshot: row.snapshot } : row);
    updated++;
  }
  return { jobs: [...jobs.values()], updated };
}
