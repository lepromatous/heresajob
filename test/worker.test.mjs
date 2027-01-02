import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, { elsewhere } from '../server/worker.js';
import { hash } from '../server/people.js';

function legacyDb() {
  const s = new DatabaseSync(':memory:');
  s.exec(`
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
    INSERT INTO helpers VALUES ('1111111111111111', 'hash', 'ok', 'Tim', 'Pfizer', 'Lead', 'English', 'chat', 'Happy to help', 'a@b.test', 3, 1700000000000, '', 0, 'en');
  `);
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

// Simulates proud-hill-a52b: shares the same D1 DB, ignores town/region on writes, and omits them from responses.
function fakeFirstHome(db, calls) {
  return {
    async fetch(req) {
      const what = new URL(req.url).pathname.split('/api/')[1] ?? '';
      calls.push(what);
      const x = await req.json();
      const json = (o, status = 200) =>
        new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

      if (what === 'join') {
        if (x.trap) return json({ id: 'deadbeefdeadbeef', key: '0'.repeat(32), mails: true });
        if (!x.name) return json({ no: 'name' }, 400);
        const id = '2222222222222222';
        const key = 'a'.repeat(32);
        // Legacy 14-column INSERT (no town/region), matching proud-hill-a52b.
        await db
          .prepare(
            "INSERT INTO helpers (id, key, status, name, emp, role, langs, offers, about, contact, weekly, made, alert, lang) VALUES (?1, ?2, 'pending', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
          )
          .bind(
            id,
            await hash(key),
            x.name,
            x.emp,
            x.role,
            x.langs || 'English',
            x.offers.join(','),
            x.about || '',
            x.contact,
            3,
            Date.now(),
            x.alert || '',
            x.lang || 'en',
          )
          .run();
        return json({ id, key, mails: true });
      }

      if (what === 'edit') {
        const r = await db.prepare('SELECT * FROM helpers WHERE id = ?1').bind(x.id).first();
        if (!r || x.key !== 'a'.repeat(32)) return json({ no: 'gone' }, 404);
        await db
          .prepare('UPDATE helpers SET langs = ?1, weekly = ?2 WHERE id = ?3')
          .bind(x.langs || r.langs, x.weekly || r.weekly, r.id)
          .run();
        return json({
          me: {
            id: r.id,
            name: r.name,
            emp: r.emp,
            role: r.role,
            langs: x.langs || r.langs,
            offers: r.offers.split(','),
            about: r.about,
            status: r.status,
            contact: r.contact,
            weekly: x.weekly || r.weekly,
          },
          notes: [],
          mails: true,
        });
      }

      if (what === 'answer') {
        const r = await db.prepare('SELECT * FROM helpers WHERE id = ?1').bind(x.id).first();
        return json({ me: { id: r.id, name: r.name, emp: r.emp }, notes: [], mails: true });
      }

      if (what === 'review/set') {
        await db.prepare('UPDATE helpers SET status = ?1 WHERE id = ?2').bind(x.to, x.id).run();
        const { results } = await db.prepare('SELECT id, name, emp, status FROM helpers ORDER BY made DESC').all();
        return json({ all: results, reports: [], mails: true });
      }

      if (what === 'send' || what === 'tell' || what === 'report') return json({ ok: 1, mails: true });
      return json({ no: 'gone' }, 404);
    },
  };
}

test('other addresses go to the city’s own, and nothing else does', () => {
  const home = 'denver.heresajob.com';
  for (const host of ['heresajob.com', 'www.heresajob.com', 'www.denver.heresajob.com'])
    assert.ok(elsewhere(host, home), host);
  for (const host of [
    home,
    'boulder.heresajob.com',
    'heresajob.someone.workers.dev',
    'timothywiemken.com',
    'localhost',
  ])
    assert.ok(!elsewhere(host, home), host);
  assert.ok(elsewhere('www.example.org', 'example.org'));
  assert.ok(!elsewhere('example.org', 'example.org'));
});

test('People falls back to FIRST_HOME when PEOPLE is absent, and runs natively with RESEND_KEY', async () => {
  const from = name => ({ fetch: async () => new Response(name) });
  const ask = (url, env) =>
    worker.fetch(new Request(url, { method: 'POST' }), { ASSETS: from('file'), ...env }).then(r => r.text());
  const FIRST_HOME = from('first home');
  const settings = (await import('../public/community/settings.js')).default;
  assert.equal(await ask(`${settings.address}api/list`, { FIRST_HOME }), 'first home');
  assert.match(await ask(`${settings.address}api/list`, { FIRST_HOME, RESEND_KEY: 'x' }), /gone/);
  assert.match(await ask(`${settings.address}api/list`, {}), /gone/);
  assert.equal(await (await worker.fetch(new Request(settings.address), { ASSETS: from('file') })).text(), 'file');
});

test('hybrid mode without RESEND_KEY serves town/region natively from D1 while delegating mail routes to FIRST_HOME', async () => {
  const db = legacyDb();
  const calls = [];
  const FIRST_HOME = fakeFirstHome(db, calls);
  const env = { ASSETS: { fetch: async () => new Response('ok') }, PEOPLE: db, FIRST_HOME };
  const post = (path, body, host = 'cosprings.heresajob.com') =>
    worker
      .fetch(
        new Request(`https://${host}/api/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: `https://${host}` },
          body: JSON.stringify(body),
        }),
        env,
      )
      .then(async r => ({ status: r.status, body: await r.json() }));

  // 1. /api/list runs natively on heresajob (zero FIRST_HOME calls), migrates D1, returns town/region & mails: true.
  const listed0 = await post('list', {});
  assert.equal(listed0.status, 200);
  assert.deepEqual(calls, []);
  assert.equal(listed0.body.mails, true);
  assert.equal(listed0.body.people.length, 1);
  assert.equal(listed0.body.people[0].name, 'Tim');
  assert.equal(listed0.body.people[0].town, '');
  assert.equal(listed0.body.people[0].region, '');

  // 2. /api/join delegates to FIRST_HOME (Resend emails) and persists validated town/region on the created row.
  const joined = await post('join', {
    name: 'Elena',
    emp: 'Colorado College',
    role: 'Coordinator',
    langs: 'English, Spanish',
    offers: ['chat', 'refer'],
    about: 'Happy to chat',
    contact: 'elena@example.org',
    alert: 'elena@example.org',
    adult: true,
    town: 'Colorado Springs',
    region: 'cos',
  });
  assert.equal(joined.status, 200);
  assert.deepEqual(calls, ['join']);
  assert.equal(joined.body.id, '2222222222222222');

  // Honeypot trap and failed validation do not touch D1.
  const trapped = await post('join', { trap: 'bot', town: 'Denver', region: 'metro' });
  assert.equal(trapped.status, 200);
  const badJoin = await post('join', { name: '', town: 'Denver', region: 'metro' });
  assert.equal(badJoin.status, 400);

  // 3. /api/review/set delegates to FIRST_HOME and enriches data.all with town/region from D1.
  const approved = await post('review/set', { id: joined.body.id, to: 'ok' });
  assert.equal(approved.status, 200);
  const elenaReview = approved.body.all.find(h => h.id === joined.body.id);
  assert.equal(elenaReview.town, 'Colorado Springs');
  assert.equal(elenaReview.region, 'cos');

  // 4. /api/list now returns both Tim and Elena with Elena's town/region (still without calling FIRST_HOME).
  const callsBeforeList = calls.length;
  const listed1 = await post('list', {});
  assert.equal(calls.length, callsBeforeList);
  const elena = listed1.body.people.find(p => p.id === joined.body.id);
  assert.equal(elena.town, 'Colorado Springs');
  assert.equal(elena.region, 'cos');

  // 5. /api/mine runs natively and returns Elena's town/region.
  const mine = await post('mine', { id: joined.body.id, key: joined.body.key });
  assert.equal(calls.length, callsBeforeList);
  assert.equal(mine.body.me.town, 'Colorado Springs');
  assert.equal(mine.body.me.region, 'cos');
  assert.equal(mine.body.mails, true);

  // 6. Unauthorized /api/edit fails via FIRST_HOME and does not overwrite town/region.
  const badEdit = await post('edit', { id: joined.body.id, key: 'b'.repeat(32), town: 'Denver', region: 'metro' });
  assert.equal(badEdit.status, 404);
  assert.equal((await post('mine', { id: joined.body.id, key: joined.body.key })).body.me.town, 'Colorado Springs');

  // 7. Authorized /api/edit without town/region preserves existing location and returns it on me.
  const editKeep = await post('edit', { id: joined.body.id, key: joined.body.key, weekly: 5 });
  assert.equal(editKeep.status, 200);
  assert.equal(editKeep.body.me.town, 'Colorado Springs');
  assert.equal(editKeep.body.me.region, 'cos');

  // 8. Authorized /api/edit with new town/region updates D1 and returns updated location.
  const editMove = await post('edit', {
    id: joined.body.id,
    key: joined.body.key,
    weekly: 5,
    town: 'Pueblo',
    region: 'pueblo',
  });
  assert.equal(editMove.status, 200);
  assert.equal(editMove.body.me.town, 'Pueblo');
  assert.equal(editMove.body.me.region, 'pueblo');
  assert.equal((await post('list', {})).body.people.find(p => p.id === joined.body.id).town, 'Pueblo');

  // 9. /api/answer enriches me.town/region; /api/send passes through to FIRST_HOME.
  const ans = await post('answer', { id: joined.body.id, key: joined.body.key });
  assert.equal(ans.body.me.town, 'Pueblo');
  assert.equal(ans.body.me.region, 'pueblo');
  const sent = await post('send', { to: joined.body.id });
  assert.equal(sent.body.ok, 1);
  assert.equal(calls.at(-1), 'send');

  // 10. With RESEND_KEY present, heresajob handles join/edit/list natively without touching FIRST_HOME.
  const nativeCallsBefore = calls.length;
  const nativeJoin = await worker
    .fetch(
      new Request('https://fortcollins.heresajob.com/api/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://fortcollins.heresajob.com' },
        body: JSON.stringify({
          name: 'Sam',
          emp: 'CSU',
          role: 'Engineer',
          langs: 'English',
          offers: ['chat'],
          about: 'Glad to help',
          contact: 'sam@example.org',
          adult: true,
          town: 'Fort Collins',
          region: 'noco',
        }),
      }),
      { ...env, RESEND_KEY: 're_native_test' },
    )
    .then(r => r.json());
  assert.ok(nativeJoin.id && nativeJoin.key);
  assert.equal(calls.length, nativeCallsBefore);
  const samRow = db.raw.prepare('SELECT town, region FROM helpers WHERE id = ?').get(nativeJoin.id);
  assert.deepEqual({ ...samRow }, { town: 'Fort Collins', region: 'noco' });
});
