import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { elsewhere } from '../server/worker.js';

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

test('People is answered here once the email key is, and by the first home until then', async () => {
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
