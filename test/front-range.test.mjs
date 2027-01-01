import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { SITES, REGIONS, siteFor, regionOfTown, siteOrigin } from '../public/community/sites.js';
import worker, { elsewhere, canonicalCityHost } from '../server/worker.js';
import { people } from '../server/people.js';
import { readSettings } from '../server/tables.js';
import { letter } from '../server/mail.js';
import { fromPageUp, pageup } from '../collector/sources/pageup.mjs';
import { published } from '../collector/sources/published.mjs';
import { usajobs } from '../collector/sources/usajobs.mjs';
import { search } from '../public/find.js';
import { arrange, narrow } from '../public/filters.js';
import { shape } from '../collector/job.mjs';
import { corridorMap, regionCounts } from '../public/corridor-map.js';

const baseHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

// Small D1 adapter over Node's built-in SQLite (same pattern as test/people.test.mjs).
function fakeDb() {
  const s = new DatabaseSync(':memory:');
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    first: async () => s.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...args) }),
    run: async () => s.prepare(sql).run(...args),
  });
  return {
    raw: s,
    prepare: sql => wrap(sql),
    batch: async list => Promise.all(list.map(q => q.all().catch(() => q.run()))),
  };
}

test('sites.js resolves all 5 Front Range subdomains, local overrides, and corridor regions', () => {
  assert.equal(SITES.length, 5);
  assert.equal(REGIONS.length, 5);
  for (const s of SITES) {
    assert.equal(siteFor({ hostname: s.host }).id, s.id);
    assert.equal(siteFor({ hostname: `${s.id}.localhost` }).id, s.id);
    assert.equal(siteFor({ hostname: 'localhost', search: `?site=${s.id}` }).id, s.id);
    assert.equal(s.defaultRadius, 25);
  }
  // Production hostnames ignore ?site= query override.
  assert.equal(siteFor({ hostname: 'boulder.heresajob.com', search: '?site=pueblo' }).id, 'boulder');
  assert.equal(regionOfTown('Denver'), 'metro');
  assert.equal(regionOfTown('Boulder'), 'boulder');
  assert.equal(regionOfTown('Fort Collins'), 'noco');
  assert.equal(regionOfTown('Greeley'), 'noco');
  assert.equal(regionOfTown('Colorado Springs'), 'cos');
  assert.equal(regionOfTown('Fort Carson'), 'cos');
  assert.equal(regionOfTown('Pueblo'), 'pueblo');
  assert.equal(regionOfTown('Pueblo West'), 'pueblo');
  assert.equal(regionOfTown('Douglas County'), 'metro');
});

test('worker.js rewrites per-city SEO tags, sitemaps, robots.txt, and redirects cleanly', async () => {
  assert.equal(elsewhere('heresajob.com'), true);
  assert.equal(elsewhere('www.heresajob.com'), true);
  assert.equal(elsewhere('cosprings.heresajob.com'), false);
  assert.equal(canonicalCityHost('www.pueblo.heresajob.com'), 'pueblo.heresajob.com');
  assert.equal(canonicalCityHost('pueblo.heresajob.com'), null);

  const env = {
    ASSETS: {
      fetch: async () => new Response(baseHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    },
  };

  for (const s of SITES) {
    const res = await worker.fetch(new Request(`https://${s.host}/`), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('vary'), 'Host');
    const html = await res.text();
    assert.ok(html.includes(`<title>${s.title[0].replace(/&/g, '&amp;')}</title>`), s.id);
    assert.ok(html.includes(`<link rel="canonical" href="${siteOrigin(s)}">`), s.id);
    assert.ok(html.includes(`<meta property="og:url" content="${siteOrigin(s)}">`), s.id);
    assert.ok(html.includes(`<meta name="site-id" content="${s.id}">`), s.id);

    const robots = await (await worker.fetch(new Request(`https://${s.host}/robots.txt`), env)).text();
    assert.ok(robots.includes(`Sitemap: ${siteOrigin(s)}sitemap.xml`));

    const sitemap = await (await worker.fetch(new Request(`https://${s.host}/sitemap.xml`), env)).text();
    assert.ok(sitemap.includes(`<loc>${siteOrigin(s)}</loc>`));
    if (s.main) assert.ok(sitemap.includes('https://pueblo.heresajob.com/'));
  }

  // www.<city> redirects to canonical city host.
  const redir = await worker.fetch(new Request('https://www.fortcollins.heresajob.com/'), env);
  assert.equal(redir.status, 302);
  assert.equal(redir.headers.get('location'), 'https://fortcollins.heresajob.com/');
});

test('pageup.mjs parses RSS descriptions, pay, closing dates, and multi-campus locations', async () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:job="http://pageuppeople.com">
  <channel>
    <item>
      <title>Nursing Instructor</title>
      <link>https://careers.pageuppeople.com/1234/cw/en-us/job/493100</link>
      <pubDate>Tue, 29 Dec 2026 23:40:00 Z</pubDate>
      <job:refNo>493100</job:refNo>
      <job:location>Fort Collins,Longmont,Westminster</job:location>
      <job:workType>Full Time</job:workType>
      <job:businessLayer1>Front Range Community College</job:businessLayer1>
      <job:closingDate>Thu, 21 Jan 2027 06:55:00 GMT</job:closingDate>
      <job:description>&lt;p&gt;Salary Range: $68,000 - $76,000 per year. Teach nursing students.&lt;/p&gt;</job:description>
    </item>
    <item>
      <title>Campus Facilities Technician</title>
      <link>https://careers.pageuppeople.com/1234/cw/en-us/job/493101</link>
      <pubDate>Mon, 28 Dec 2026 18:00:00 Z</pubDate>
      <job:refNo>493101</job:refNo>
      <job:location>Pueblo</job:location>
      <job:workType>Full Time</job:workType>
      <job:businessLayer1>Pueblo Community College</job:businessLayer1>
      <job:description>&lt;p&gt;Hourly pay: $24.50 - $28.00 / hour.&lt;/p&gt;</job:description>
    </item>
    <item>
      <title>Western Slope Advisor</title>
      <link>https://careers.pageuppeople.com/1234/cw/en-us/job/493102</link>
      <job:refNo>493102</job:refNo>
      <job:location>Grand Junction</job:location>
      <job:description>&lt;p&gt;Out of Front Range.&lt;/p&gt;</job:description>
    </item>
  </channel></rss>`;

  const emp = { key: 'cccs', id: '1234', name: 'Colorado Community College System', byLayer: true };
  const parsed = fromPageUp(rss, emp);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, 'pu-cccs-493100');
  assert.equal(parsed[0].town, 'Fort Collins');
  assert.equal(parsed[0].emp, 'Front Range Community College');
  assert.equal(parsed[0].closes, '2027-01-21');
  assert.deepEqual(parsed[0].pay, { min: 68000, max: 76000, per: 'year' });
  assert.equal(parsed[1].town, 'Pueblo');
  assert.equal(parsed[1].emp, 'Pueblo Community College');
  assert.deepEqual(parsed[1].pay, { min: 24.5, max: 28, per: 'hour' });

  // Single-institution employers without byLayer keep their employer name rather than department names.
  const single = fromPageUp(rss, { key: 'cc', id: '1179', name: 'Colorado College' });
  assert.equal(single[0].emp, 'Colorado College');

  const fetched = await pageup(emp, {
    ask: async u => (u.endsWith('/robots.txt') ? 'User-agent: *\nDisallow: /admin' : rss),
  });
  assert.equal(fetched.length, 2);
});

test('published.mjs accepts slug-only /jobs/<slug> URLs when employer.all is true (DU fix)', async () => {
  const sitemap = `<urlset>
    <url><loc>https://jobs.du.edu/jobs/lifeguard-denver-co-colorado-united-states</loc></url>
    <url><loc>https://jobs.du.edu/jobs/search</loc></url>
  </urlset>`;
  const pageHtml = `<script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting',
    title: 'Lifeguard',
    description: '<p>Keep swimmers safe. $20 - $22 per hour.</p>',
    jobLocation: { address: { addressLocality: 'Denver', addressRegion: 'CO', addressCountry: 'US' } },
  })}</script>`;
  const jobs = await published(
    { key: 'du', name: 'University of Denver', list: 'https://jobs.du.edu/sitemap.xml', all: true },
    [],
    {
      wait: 0,
      ask: async u =>
        u.endsWith('/robots.txt') ? 'User-agent: *\nAllow: /' : u.endsWith('sitemap.xml') ? sitemap : pageHtml,
    },
  );
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'Lifeguard');
  assert.equal(jobs[0].town, 'Denver');
});

test('usajobs.mjs statewide mode captures Front Range military & federal hubs while excluding Western Slope', async () => {
  const seenUrls = [];
  const makeItem = (id, title, loc) => ({
    MatchedObjectDescriptor: {
      PositionID: id,
      PositionTitle: title,
      OrganizationName: 'Department of the Air Force',
      PositionURI: `https://www.usajobs.gov/job/${id}`,
      PositionLocation: [{ LocationName: loc }],
      ApplicationCloseDate: '2027-06-01',
      PublicationStartDate: '2026-12-20',
      PositionRemuneration: [{ MinimumRange: '72000', MaximumRange: '94000', Description: 'Per Year' }],
      PositionSchedule: [{ Name: 'Full-time' }],
      UserArea: { Details: { JobSummary: 'Support base operations.' } },
    },
  });
  const jobs = await usajobs(
    { place: 'Colorado', statewide: true },
    { USAJOBS_KEY: 'k', USAJOBS_EMAIL: 'a@b.test' },
    async url => {
      seenUrls.push(url);
      const isRemote = url.includes('RemoteIndicator=True');
      return JSON.stringify({
        SearchResult: {
          SearchResultCount: isRemote ? 0 : 4,
          SearchResultCountAll: isRemote ? 0 : 4,
          UserArea: { NumberOfPages: '1' },
          SearchResultItems: isRemote
            ? []
            : [
                makeItem('1', 'IT Specialist', 'Peterson SFB, Colorado'),
                makeItem('2', 'Registered Nurse', 'Fort Carson, Colorado'),
                makeItem('3', 'Hydrologist', 'Pueblo, Colorado'),
                makeItem('4', 'Park Ranger', 'Grand Junction, Colorado'),
              ],
        },
      });
    },
  );
  assert.ok(seenUrls[0].includes('LocationName=Colorado'));
  assert.ok(!seenUrls[0].includes('Radius='));
  assert.deepEqual(
    jobs.map(j => j.town),
    ['Peterson Space Force Base', 'Fort Carson', 'Pueblo'],
  );
});

test('find.js searches multi-city queries and filters.js supports region filtering & distance-aware mix', () => {
  const jobs = [
    shape({ id: '1', emp: 'UCHealth', title: 'Registered Nurse', town: 'Colorado Springs', loc: 'Colorado Springs, CO' }),
    shape({ id: '2', emp: 'Denver Health', title: 'Registered Nurse', town: 'Denver', loc: 'Denver, CO' }),
    shape({ id: '3', emp: 'Banner Health', title: 'Registered Nurse', town: 'Fort Collins', loc: 'Fort Collins, CO' }),
    shape({ id: '4', emp: 'City of Pueblo', title: 'Equipment Operator', town: 'Pueblo', loc: 'Pueblo, CO' }),
    shape({ id: '5', emp: 'Remote Co', title: 'Registered Nurse', town: 'Work from home', loc: 'Remote - US' }),
  ];

  // Searching with city names narrows properly across all Front Range cities.
  assert.deepEqual(search(jobs, 'nurse colorado springs').list.map(x => x.j.id), ['1']);
  assert.deepEqual(search(jobs, 'nurse denver').list.map(x => x.j.id), ['2']);
  assert.deepEqual(search(jobs, 'nurse fort collins').list.map(x => x.j.id), ['3']);

  // Region filter returns exact local region jobs (excluding remote).
  assert.deepEqual(narrow(jobs, { region: 'cos' }).list.map(j => j.id), ['1']);
  assert.deepEqual(narrow(jobs, { region: 'pueblo' }).list.map(j => j.id), ['4']);

  // Distance-aware mix puts local jobs around Pueblo first while keeping all Front Range jobs reachable.
  const ordered = arrange(jobs, 'mix', { town: 'Pueblo' });
  assert.equal(ordered[0].town, 'Pueblo');

  // Corridor map counts and SVG rendering.
  const counts = regionCounts(jobs);
  assert.deepEqual(counts, { metro: 1, boulder: 0, noco: 1, cos: 1, pueblo: 1 });
  const svg = corridorMap({ jobs, activeRegion: 'cos', anchorRegion: 'cos', dist: '25' });
  assert.ok(svg.includes('data-a="mapregion"'));
  assert.ok(svg.includes('Colorado Springs'));
  assert.ok(svg.includes('Pueblo'));
});

test('People D1 migration upgrades older 15-column helpers table without losing existing rows', async () => {
  const db = fakeDb();
  // Seed an older 15-column schema identical to production switchback-people before expansion.
  db.raw.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings VALUES ('salt', 'abc123'), ('open', 'yes');
    CREATE TABLE helpers (
      id TEXT PRIMARY KEY, key TEXT NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL, emp TEXT NOT NULL,
      role TEXT NOT NULL, langs TEXT NOT NULL, offers TEXT NOT NULL, about TEXT NOT NULL, contact TEXT NOT NULL,
      weekly INTEGER NOT NULL, made INTEGER NOT NULL,
      alert TEXT NOT NULL DEFAULT '', alert_ok INTEGER NOT NULL DEFAULT 0, lang TEXT NOT NULL DEFAULT 'en');
    CREATE TABLE notes (
      id TEXT PRIMARY KEY, key TEXT NOT NULL, helper TEXT NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL,
      job TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, contact TEXT NOT NULL,
      reply TEXT NOT NULL DEFAULT '', report TEXT NOT NULL DEFAULT '', made INTEGER NOT NULL, answered INTEGER,
      alert TEXT NOT NULL DEFAULT '', alert_ok INTEGER NOT NULL DEFAULT 0, lang TEXT NOT NULL DEFAULT 'en');
    CREATE TABLE limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE links (hash TEXT PRIMARY KEY, ref TEXT NOT NULL, until INTEGER NOT NULL);
    INSERT INTO helpers VALUES ('1111111111111111', 'hash', 'ok', 'Timothy', 'UCHealth', 'Analyst', 'English', 'chat', 'Happy to help', 'a@b.test', 3, 1700000000000, '', 0, 'en');
  `);

  const set = await readSettings(db);
  assert.equal(set.salt, 'abc123');
  const cols = db.raw.prepare('PRAGMA table_info(helpers)').all().map(c => c.name);
  assert.ok(cols.includes('town'));
  assert.ok(cols.includes('region'));

  const env = { PEOPLE: db, REVIEW_KEY: 'secret-review' };
  const post = (path, body, host = 'cosprings.heresajob.com', extra = {}) =>
    people(
      new Request(`https://${host}/api/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...extra },
        body: JSON.stringify(body),
      }),
      env,
    ).then(r => r.json());

  // Existing pre-expansion helper survives intact with default empty town/region.
  const before = await post('list', {});
  assert.equal(before.people.length, 1);
  assert.equal(before.people[0].name, 'Timothy');
  assert.equal(before.people[0].town, '');
  assert.equal(before.people[0].region, '');

  // New helper from Colorado Springs saves town & derived region.
  const joined = await post('join', {
    name: 'Elena',
    emp: 'Colorado College',
    role: 'Coordinator',
    langs: 'English, Spanish',
    offers: ['chat', 'refer'],
    about: 'Happy to chat',
    contact: 'elena@example.org',
    adult: true,
    town: 'Colorado Springs',
    region: 'cos',
  });
  assert.ok(joined.id && joined.key);
  await post('review/set', { id: joined.id, to: 'ok' }, 'cosprings.heresajob.com', { 'x-pass': 'secret-review' });

  const after = await post('list', {});
  const elena = after.people.find(p => p.id === joined.id);
  assert.equal(elena.town, 'Colorado Springs');
  assert.equal(elena.region, 'cos');

  // Edit can update town & region.
  await post('edit', {
    ...joined,
    langs: 'English, Spanish',
    offers: ['chat'],
    contact: 'elena@example.org',
    weekly: 5,
    town: 'Pueblo',
    region: 'pueblo',
  });
  const updated = (await post('list', {})).people.find(p => p.id === joined.id);
  assert.equal(updated.town, 'Pueblo');
  assert.equal(updated.region, 'pueblo');

  // Email letter uses the active city subdomain origin.
  const msg = letter('confirm', 'en', '#okmine-abc', 'https://cosprings.heresajob.com/');
  assert.ok(msg.text.includes('https://cosprings.heresajob.com/#okmine-abc'));
});
