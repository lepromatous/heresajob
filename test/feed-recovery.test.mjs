import test from 'node:test';
import assert from 'node:assert/strict';
import { careerJobs, storeJobs, stateJobs, iqviaJobs, aceJobs, boozJobs } from '../collector/sources/employer-pages.mjs';
import { applicationLink } from '../collector/sources/workday.mjs';
import { addSnapshot, indexJobs } from '../collector/sources/open-apply.mjs';
import { retained, supplement } from '../collector/alternates.mjs';

const employer = { id: 'board', name: 'Board', host: 'board.wd1.myworkdayjobs.com', many: true,
  sites: ['External'], stores: 'https://careers.example.com', careers: 'https://careers.example.com/en/' };
const opts = fn => ({ wait: 0, ask: async url => url.endsWith('/robots.txt') ? '' : fn(url) });
const link = 'https://' + employer.host + '/External/job/Denver-CO/Manager_R1023';
const today = '2026-12-27';

test('recruiting links and state-prefixed alternate locations require the configured employer', async () => {
  const url = 'https://wd1.myworkdaysite.com/recruiting/board/External/job/Denver-CO/Manager_R1023/apply';
  assert.equal(applicationLink(url, employer, 'R1023'), link);
  for (const bad of [url.replace('board', 'other'), url.replace('wd1', 'wd2'), url.replace('External', 'Internal')])
    assert.equal(applicationLink(bad, employer, 'R1023'), undefined);
  const row = { title: 'Manager', jobId: 'R1023', applyUrl: url, multi_location_array: [{ location: 'CO-Denver' }] };
  const jobs = await careerJobs(employer, opts(() => JSON.stringify({ totalHits: 1, data: { jobs: [row] } })));
  assert.equal(jobs[0].town, 'Denver');
});

test('store searches retain the state and only link to local public postings on that board', async () => {
  const row = { requisitionID: 'Req-12345', title: 'Clerk [PT]', uniqueID: '123', originalURL: 'clerk/job/123',
    locations: [{ city: 'Longmont', stateAbbr: 'CO' }] };
  const bad = [{ isInternal: true }, { originalURL: '//other.example/job/123' }, { originalURL: 'clerk/job/456' },
    { locations: [{ city: 'Denver', stateAbbr: 'NC' }] }];
  const urls = [];
  const jobs = await storeJobs(employer, opts(url => {
    urls.push(url);
    const jobs = urls.length === 1 ? bad.map((override, i) => ({ ...row, requisitionID: 'R200' + i, ...override })) : [row];
    return JSON.stringify({ totalJob: 5, isLoading: false, jobs });
  }));
  assert.deepEqual(jobs.map(j => [j.id, j.town, j.url]), [['board-Req-12345', 'Longmont', employer.stores + '/clerk/job/123']]);
  assert.equal(urls[1], employer.stores + '/jobs/page/2?filter%5Bstate%5D%5B0%5D=Colorado');
  await assert.rejects(storeJobs(employer, opts(() => '{"totalJob":9,"jobs":[{"uniqueID":"1"}]}')), /repeated/);
});

test('state career pages match a requisition and read structured job details', async () => {
  const jobs = await stateJobs({ ...employer, statePage: employer.stores + '/state' }, opts(url =>
    url.endsWith('/state') ? '<a href="/en/job/denver/sales/123"></a>' :
      '<a href="' + link + '/apply"></a><script type="application/ld+json">' +
      JSON.stringify({ '@type': 'JobPosting', title: 'Sales', jobLocation: {
        address: { addressLocality: 'Denver', addressRegion: 'CO' } } }) + '</script>'));
  assert.deepEqual(jobs.map(j => j.id), ['board-R1023']);
});

test('IQVIA requires a matching public listing and a nearby location', async () => {
  const row = { instance_id: 'R123-1', job_title: 'Researcher', job_req_id: 'R123',
    job_location: { address: { city: 'Boulder', region: 'Colorado' } }, hiring_organization: {}, employment_type: 'Full time' };
  const data = JSON.stringify([row, { ...row, instance_id: 'R777-1', job_req_id: 'R777' }]);
  const jobs = await iqviaJobs(employer, opts(url => url.endsWith('.xml') ?
    '<loc>https://jobs.iqvia.com/en/jobs/R123-1</loc>' : 'self.__next_f.push([1,' + JSON.stringify(data) + '])'));
  assert.deepEqual(jobs.map(j => j.id), ['board-R123']);
});

test('archive links are scoped to the configured board and cannot refresh stale or closed jobs as live', () => {
  const row = { source_slug: 'board/wd1/external', title: 'Clerk', locations: ['Denver, CO'],
    apply_url: link.replace('External', 'external') + '-1' };
  const data = [row, { ...row, apply_url: link.replace('board.', 'fake.').replace('1023','2041') },
    { ...row, apply_url: link.replace('External', 'Unknown').replace('1023','2042') },
    { ...row, apply_url: link.replace('Denver-CO', 'Boston-MA').replace('1023','2043'), locations: ['Boston, MA'] }];
  const rows = indexJobs(data, [employer], today, today).get('board');
  assert.equal(rows.size, 1);
  assert.throws(() => indexJobs(data, [employer], '2026-12-18', today), /old/);
  const hit = rows.get('board-R1023');
  assert.equal(hit.url, link + '-1');
  assert.equal(hit.lastConfirmed, '2026-12-22');
  const newer = { id: hit.id, lastConfirmed: '2026-12-25' };
  assert.equal(addSnapshot([newer], [newer], null, rows, today).updated, 0);
  assert.equal(addSnapshot([], [{ id: hit.id, closes: '2026-12-26' }], null, rows, today).updated, 0);
  const { jobs } = addSnapshot([], [], null, rows, today);
  assert.equal(retained(jobs, today, '2027-01-06').length, 0);
  assert.equal(supplement(jobs, today, today, [[{ id: hit.id }]]).jobs[0].snapshot, undefined);
});

test('store addresses cannot leak from adjacent Ace application links', async () => {
  const jobs = await aceJobs(employer, opts(() => ['Aurora', 'Grand Junction'].map((city, i) =>
    '<a href="/posting/cashier/abc' + i + '">Cashier</a></p><label>Location</label><p>' + city +
    ', Colorado</p><a href="/posting/cashier/abc' + i + '" target="_blank">View</a>').join('')));
  assert.deepEqual(jobs.map(j => j.town), ['Aurora']);
});

test('the contractor directory only looks up nearby roles and reuses known requisitions', async () => {
  let read = 0;
  const options = opts(url => {
    if (url.includes('JobDetail')) { read++; return '<div>R0248161</div>'; }
    return ['Buckley AFB', 'Grand Junction'].map((town, i) =>
      '<a href="https://careers.boozallen.com/jobs/JobDetail?jobId=122' + i + '">Analyst</a>\n' +
      town + ', Colorado, USA\nOnsite\n').join('');
  });
  const jobs = await boozJobs(employer, [], options);
  assert.deepEqual(jobs.map(j => [j.id, j.town]), [['board-R0248161', 'Aurora']]);
  await boozJobs(employer, jobs, options);
  assert.equal(read, 1);
});
