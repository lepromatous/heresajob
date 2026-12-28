// Stapply's CC0 Workday snapshot index and field definitions:
// https://data.stapply.ai/sources/workday and https://data.stapply.ai/schema
// fetched_at is when the publisher saw this posting, not the file's publication date.
import { zstdDecompressSync } from 'node:zlib';
import { UA, addDays, daysBetween, localDay } from '../lib.mjs';
import { shape, tidy, nearby } from '../job.mjs';
import { read } from '../rules.mjs';
import { abroad } from '../../public/places.js';
import { applicationLink, boardTown, spotOf } from './workday.mjs';
import { retained } from '../alternates.mjs';

const url = 'https://storage.stapply.ai/jobs/v1/workday/jobs.parquet';
const columns = ['url', 'title', 'location', 'posted_at', 'requisition_id', 'fetched_at',
  'application_deadline', 'employment_type', 'is_stale'];
const MiB = 1024 * 1024;

// Fetch only the selected columns, one row group at a time. Ignore a partial download, including
// if a new version replaces this file in the middle of the read.
export async function rangeFile(request, signal) {
  const headers = { 'user-agent': UA };
  const head = await request(url, { method: 'HEAD', headers, signal });
  const byteLength = Number(head.headers.get('content-length'));
  const version = head.headers.get('etag') || head.headers.get('last-modified');
  if (!head.ok || !Number.isSafeInteger(byteLength) || byteLength < 12 || !version)
    throw new Error('missing Stapply file metadata');
  let remaining = 110 * MiB, calls = 0;
  return {
    byteLength,
    async slice(start, end = byteLength) {
      if (start < 0 || end > byteLength || end <= start || (remaining -= end - start) < 0 || ++calls > 500)
        throw new Error('Stapply range limit');
      const response = await request(url, { signal, headers: { ...headers, range: 'bytes=' + start + '-' + (end - 1) } });
      if (response.status !== 206 || (response.headers.get('etag') || response.headers.get('last-modified')) !== version ||
          response.headers.get('content-range') !== 'bytes ' + start + '-' + (end - 1) + '/' + byteLength) {
        await response.body?.cancel();
        throw new Error('Stapply file changed or range unavailable');
      }
      const data = await response.arrayBuffer();
      if (data.byteLength !== end - start) throw new Error('incomplete Stapply range');
      return data;
    },
  };
}

function datePart(value) {
  const date = value?.match?.(/^(\d{4}-\d\d-\d\d)(?:T|$)/)?.[1];
  return date && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date ? date : null;
}

function localPlace(e, location, url) {
  const spots = (location || '').split(/\s*[|;]\s*/).filter(Boolean);
  if (!e.many) {
    const loc = spots[0] || e.town;
    return { loc, town: boardTown(e, loc) };
  }
  if (!spots.length || spots.every(s => /^\d+ locations?$/i.test(s))) {
    try { spots.push(spotOf(url)); } catch { return; }
  }
  for (const loc of spots) {
    if (!loc || abroad(loc)) continue;
    const at = nearby(loc, e);
    if (at) return { town: at, loc };
  }
}

// Workday slugs can differ in capitalization. Use only the configured employer, public
// recruiting site and exact requisition, then restore the canonical case for the link.
export function stapplyIndex(employers, today, now = Date.now()) {
  const dateCache = new Map();
  const byHost = new Map(employers.map(e => [e.host, e]));
  const boards = new Map();
  function accept(row) {
    const e = byHost.get(row.url?.split('/', 3)[2]);
    if (!e || row.is_stale || !row.title?.trim() || !row.requisition_id) return;
    const u = URL.parse(row.url);
    if (!u || u.host !== e.host) return;
    const parts = u.pathname.replace(/^\/en-US\//, '/').split('/');
    const site = e.sites.find(s => s.toLowerCase() === parts[1]?.toLowerCase());
    if (!site) return;
    parts[1] = site;
    u.pathname = parts.join('/');
    const link = applicationLink(u.href, e, row.requisition_id);
    if (!link) return;
    const checked = Date.parse(row.fetched_at);
    if (!Number.isFinite(checked) || checked > now || now - checked > 48 * 3600000) return;
    const minute = Math.floor(checked / 60000);
    if (!dateCache.has(minute)) dateCache.set(minute, localDay(new Date(checked)));
    const day = dateCache.get(minute);
    const posted = datePart(row.posted_at);
    if (posted && posted > today) return;
    const end = datePart(row.application_deadline);
    // Workday takes the job down at the start of the end date.
    const closes = end && addDays(end, -1);
    const id = e.id + '-' + row.requisition_id;
    if (!boards.has(e.id)) boards.set(e.id, { jobs: new Map(), expired: new Map(), screened: 0, day });
    const board = boards.get(e.id);
    board.screened++;
    if (board.day < day) board.day = day;
    if (closes && closes < today) {
      board.expired.set(id, day);
      return;
    }
    const place = localPlace(e, row.location, link);
    if (!place?.town) return;
    if (board.jobs.get(id)?.lastConfirmed >= day) return;
    const title = tidy(row.title);
    const { plain, ...facts } = read({ title, given: row.employment_type?.replaceAll('_', ' '), html: '' });
    board.jobs.set(id, shape({ ...facts, ...place, id, src: e.id, emp: e.name, title, url: link,
      posted, closes, full: false, field: e.field ?? null, contact: e.contact ?? {}, lastConfirmed: day }));
  }
  return { accept, boards };
}

export async function stapply(employers, today, stop) {
  const { parquetMetadataAsync, parquetReadObjects } = await import('hyparquet');
  const signal = AbortSignal.timeout(Math.max(1, Math.min(125000, stop - Date.now())));
  const file = await rangeFile(fetch, signal);
  const metadata = await parquetMetadataAsync(file);
  const compressors = { ZSTD: data => zstdDecompressSync(data, { maxOutputLength: 64 * MiB }) };
  const { accept, boards } = stapplyIndex(employers, today);
  let rowStart = 0;
  for (const group of metadata.row_groups) {
    const rowEnd = rowStart + Number(group.num_rows);
    const rows = await parquetReadObjects({ file, metadata, columns, compressors, rowStart, rowEnd });
    if (rows.length !== rowEnd - rowStart) throw new Error('incomplete Stapply row group');
    for (const row of rows) accept(row);
    rowStart = rowEnd;
  }
  if (!boards.size || rowStart !== Number(metadata.num_rows)) throw new Error('no usable Stapply snapshot');
  return boards;
}

// Absence from this feed never closes a posting. Dates are per row, including retained
// jobs. An archive match cannot replace newer details from the employer.
export function mergeBoard(board, old, day, today) {
  const kept = new Map(retained(old, day, today).map(j => [j.id, { ...j, lastConfirmed: j.lastConfirmed ?? day }]));
  const expired = new Set(old.filter(j => j.closes && j.closes < today).map(j => j.id));
  for (const [id, seen] of board.expired) {
    if (!board.jobs.has(id) && kept.get(id)?.lastConfirmed <= seen) kept.delete(id);
  }
  let confirmed = 0;
  for (const row of board.jobs.values()) {
    if (expired.has(row.id)) continue;
    const prior = kept.get(row.id);
    confirmed++;
    if (prior && prior.lastConfirmed > row.lastConfirmed) continue;
    const merged = prior ? { ...prior, title: row.title, url: row.url, lastConfirmed: row.lastConfirmed,
      posted: row.posted ?? prior.posted, closes: row.closes ?? prior.closes, hours: prior.hours ?? row.hours } : row;
    delete merged.snapshot;
    kept.set(row.id, merged);
  }
  return { jobs: [...kept.values()], confirmed };
}
