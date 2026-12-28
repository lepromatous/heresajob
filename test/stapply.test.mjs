import test from 'node:test';
import assert from 'node:assert/strict';
import { stapplyIndex, mergeBoard, rangeFile } from '../collector/sources/stapply.mjs';
import { boardDay } from '../collector/lib.mjs';
import { retained } from '../collector/alternates.mjs';

const today = '2026-12-27';
const now = Date.parse(today + 'T22:00:00Z');
const employer = { id: 'co', host: 'co.wd1.myworkdayjobs.com', name: 'Co', sites: ['External'], many: true };
const row = { url: 'https://co.wd1.myworkdayjobs.com/external/job/Boston/Sales_REQ_84531-1',
  title: 'Sales', location: 'Boston, MA | Lone Tree, CO', employment_type: 'PART_TIME',
  posted_at: '2026-12-14T00:00:00Z', fetched_at: '2026-12-27T05:00:00Z', requisition_id: 'REQ_84531' };
const boardFor = (rows, e = employer) => {
  const { boards, accept } = stapplyIndex([e], today, now);
  rows.forEach(accept);
  return boards.get(e.id);
};

test('match employer and requisition, select local secondary city and keep original local check day', () => {
  const board = boardFor([row, row, { ...row, location: 'Denver, NC', requisition_id: 'REQ_22222',
    url: row.url.replace('84531','22222') }]);
  assert.equal(board.screened, 3);
  assert.equal(board.jobs.size, 1);
  const job = board.jobs.get('co-REQ_84531');
  assert.equal(job.url, row.url.replace('/external/', '/External/'));
  assert.equal(job.town, 'Lone Tree');
  assert.equal(job.lastConfirmed, '2026-12-26');
  assert.equal(job.hours, 'part');
  assert.equal(job.full, false);
});

test('reject stale, future and unverified postings, unapproved sites and incorrect job links', () => {
  const invalid = [{ is_stale: true }, { fetched_at: '2026-12-25T21:59:59Z' }, { fetched_at: 'n/a' },
    { fetched_at: '2026-12-27T22:01:00Z' }, { posted_at: '2026-12-28' }, { requisition_id: 'REQ_8453' },
    { url: row.url.replace('co.wd1','other.wd1') }, { url: row.url.replace('external','internal') },
    { url: row.url.replace('https:', 'http:') }, { url: row.url.replace('://','://user@') }];
  for (const override of invalid) assert.equal(boardFor([{ ...row, ...override }]), undefined);
  const away = boardFor([{ ...row, location: 'Boston, MA' }]);
  assert.equal(away.screened, 1);
  assert.equal(away.jobs.size, 0);
});

test('district assignments use exact campus names, with a county fallback for changing sites', () => {
  const e = { ...employer, many: false, area: 'Douglas County', campuses: { 'Highlands Ranch': ['Golden Ridge Elementary'] } };
  for (const [location, expected] of [['Golden Ridge Elementary', 'Highlands Ranch'], ['Variable Location Employee', 'Douglas County']]) {
    const b = boardFor([{ ...row, location, requisition_id: 'Req-00083734', url: row.url.replace('REQ_84531', 'Req-00083734') }], e);
    assert.equal(b.jobs.get('co-Req-00083734').town, expected);
  }
});

test('keep details, retire expired roles and leave missing listings on their own 14 day clocks', () => {
  const old = [{ id: 'co-REQ_84531', snapshot: '2026-12-23', pay: 20, full: true }, { id: 'other' }];
  const b = boardFor([{ ...row, application_deadline: '2027-01-02T00:00:00Z' }]);
  const result = mergeBoard(b, old, '2026-12-23', today);
  assert.equal(result.confirmed, 1);
  assert.equal(result.jobs[0].pay, 20);
  assert.equal(result.jobs[0].snapshot, undefined);
  assert.equal(result.jobs[0].closes, '2027-01-01');
  assert.equal(result.jobs[1].lastConfirmed, '2026-12-23');
  assert.equal(retained(result.jobs, today, '2027-01-07').length, 0);
  const ended = boardFor([{ ...row, application_deadline: today }]);
  assert.deepEqual(mergeBoard(ended, old, '2026-12-23', today).jobs.map(j => j.id), ['other']);
  assert.equal(mergeBoard(ended, old, today, today).jobs.length, 2);
  assert.equal(mergeBoard(b, [{ ...old[0], closes: '2026-12-26' }], today, today).jobs.length, 0);
});

test('limit reads to the same snapshot, rejecting whole-file responses and truncated data', async () => {
  const options = { headers: { etag: 'file1', 'content-length': '32' } };
  const make = (status, etag, size) => rangeFile(async (url, init) => init.method === 'HEAD'
    ? new Response(null, options) : new Response(new Uint8Array(size), { status,
      headers: { etag, 'content-range': 'bytes 2-9/32' } }));
  assert.equal((await (await make(206, 'file1', 8)).slice(2, 10)).byteLength, 8);
  for (const args of [[206,'file2',8], [200,'file1',32], [206,'file1',7]])
    await assert.rejects((await make(...args)).slice(2, 10), /range/);
  assert.equal(boardDay(Date.parse('2026-12-27T18:59:00Z')), '2026-12-26');
  assert.equal(boardDay(Date.parse('2026-12-27T19:00:00Z')), today);
});
