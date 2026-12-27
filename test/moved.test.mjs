import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, together, unpack } from '../public/moved/pack.js';

test('what people saved survives the trip from the old address, accents and size included', async () => {
  const saved = {
    lang: 'es',
    me: { name: 'José Núñez 🙂', resume: 'Limpieza ~ 50% más rápido. '.repeat(4000) },
    jobs: { 'a-1': { saved: '2026-12-27', job: { title: 'Nurse #2 & más' } } },
  };
  const text = await pack({ saved, people: { boss: 'x' } });
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual(await unpack(text), { saved, people: { boss: 'x' } });
  await assert.rejects(unpack('not-anything'));
});

test('nothing already on the new site is lost', () => {
  const came = { lang: 'es', me: { name: 'Ana', work: [] }, jobs: { a: { saved: 1 }, b: { saved: 1 } } };
  assert.deepEqual(together(came, null), came);
  const fresh = together(came, { lang: 'en', me: { name: '', work: [] }, jobs: { b: { applied: 2 } } });
  assert.equal(fresh.me.name, 'Ana');
  assert.deepEqual(fresh.jobs, { a: { saved: 1 }, b: { applied: 2 } });
  assert.equal(together(came, { me: { name: 'Bea' }, jobs: {} }).me.name, 'Bea');
});
