// Saving a copy to a file, and loading it back.
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.document ??= {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  documentElement: {},
};
globalThis.location ??= { hash: '', origin: '', pathname: '/' };
const { combine, copyBox, copyName, copyStrip, isEmpty, markOf, readCopy, writeCopy } = await import('../public/copy.js');
const { app, emptySaved } = await import('../public/state.js');

const person = (name, jobs = {}, more = {}) => {
  const x = { ...emptySaved(), lang: 'en', jobs, ...more };
  x.me = { ...x.me, name, ...more.me };
  return x;
};
const job = (title, more) => ({ job: { id: title, title }, ...more });

test('everything comes back in an empty browser', () => {
  const mine = person(
    'Ana',
    { a: job('Cook', { applied: '2026-12-01' }) },
    { lang: 'es', kinds: ['food'], town: 'Aurora' },
  );
  mine.me.ans = { auth: 'yes' };
  mine.me.work = [{ title: 'Cook', emp: 'Diner', did: ['Fed 200 people a day'] }];
  const { saved, keys } = readCopy(
    writeCopy(mine, { mine: { id: 'x', key: 'k' }, sent: [{ id: 'n', key: 'm' }], boss: 'secret' }),
  );
  assert.deepEqual(keys, { mine: { id: 'x', key: 'k' }, sent: [{ id: 'n', key: 'm' }] });
  const now = combine(saved, emptySaved());
  assert.deepEqual(now.jobs, mine.jobs);
  assert.deepEqual([now.lang, now.town, now.me.name, now.me.ans.auth], ['es', 'Aurora', 'Ana', 'yes']);
  assert.equal(now.me.work[0].title, 'Cook');
  assert.equal(now.copied.mark, markOf(now), 'nothing has changed since that copy');
  assert.equal(now.people, undefined);
});

test('the reviewer’s key never goes in the file', () => {
  assert.doesNotMatch(writeCopy(person('Ana'), { boss: 'secret', pass: 'hidden' }), /secret|hidden/);
});

test('loading adds to what’s here and loses no job or step', () => {
  const copy = person('Ana', { a: job('Cook', { saved: '2026-12-01' }), b: job('Nurse') });
  const here = person('', { a: job('Cook', { applied: '2026-12-20' }), c: job('Driver') }, { town: 'Golden' });
  here.me.ans = { start: 'Monday' };
  const now = combine(copy, here);
  assert.deepEqual(Object.keys(now.jobs).sort(), ['a', 'b', 'c']);
  assert.equal(now.jobs.a.saved, '2026-12-01');
  assert.equal(now.jobs.a.applied, '2026-12-20');
  assert.deepEqual([now.town, now.me.name, now.me.ans.start], ['Golden', 'Ana', 'Monday']);
  assert.notEqual(now.copied?.mark, markOf(now));
  // A copy with no resume leaves the one here alone.
  assert.equal(combine(person(''), person('Ben')).me.name, 'Ben');
  // Neither side was changed, so Undo can go back.
  assert.deepEqual(Object.keys(here.jobs), ['a', 'c']);
});

test('an old copy still opens, and other files are refused', () => {
  const old = readCopy(JSON.stringify({ lang: 'en', jobs: {}, kinds: ['nope'], me: { name: 'Ana', work: [] } }));
  assert.deepEqual([old.saved.me.name, old.saved.kinds, old.keys], ['Ana', [], { sent: [] }]);
  for (const bad of ['', 'hello', '[]', '{}', 'null', '{"me":{},"jobs":{}}', '{"me":{"work":[]},"jobs":[]}'])
    assert.throws(() => readCopy(bad), bad);
});

test('a change is noticed, moving around the resume builder isn’t', () => {
  const x = person('Ana');
  const before = markOf(x);
  x.me.step = 'finish';
  assert.equal(markOf(x), before);
  x.jobs.a = job('Cook');
  assert.notEqual(markOf(x), before);
  assert.equal(isEmpty(emptySaved()), true);
  assert.equal(isEmpty(x), false);
  assert.match(copyName('json'), /^[a-z0-9-]+-\d{4}-\d\d-\d\d\.json$/);
});

test('download is visible before restore, even on a first visit, in both languages', () => {
  const before = app.saved;
  try {
    for (const lang of ['en', 'es']) {
      app.saved = person('', {}, { lang });
      for (const render of [copyStrip, copyBox, () => copyBox(true)]) {
        const first = render();
        assert.match(first, /data-a="backup" disabled/);
        assert.match(first, /data-a="openCopy">/);
        assert.match(first, lang === 'es' ? /Descargar copia.*Restaurar copia/s : /Download backup.*Restore backup/s);
      }
      app.saved.me.name = 'Ana';
      assert.match(copyStrip(), /data-a="backup">/);
      app.saved = person('', { a: job('Cook', { pick: 1 }) }, { lang });
      assert.match(copyBox(true), /data-a="backup">/);
      assert.match(copyBox(true), lang === 'es' ? /Descargas/ : /Downloads/);
    }
  } finally {
    app.saved = before;
  }
});
