import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Search and saved jobs work without an assistant in either language', async t => {
  const elements = {};
  const getElementById = id =>
    (elements[id] ??= {
      classList: { toggle() {} },
      setAttribute() {},
      querySelector() {
        return null;
      },
    });
  globalThis.document = { getElementById, documentElement: {} };
  globalThis.location = { hash: '#home' };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.location;
  });
  const oldStore = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  let full = false;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => data.get(key) ?? null,
      setItem(key, value) {
        if (full) throw new Error('Storage full');
        data.set(key, value);
      },
    },
  });
  t.after(() => {
    if (oldStore) Object.defineProperty(globalThis, 'localStorage', oldStore);
    else delete globalThis.localStorage;
  });
  const { app, save } = await import('../public/state.js');
  const { addToList, markStep } = await import('../public/cards.js');
  const { show } = await import('../public/router.js');
  const { slug } = await import('../public/format.js');
  const job = JSON.parse(readFileSync(new URL('fixtures/jobs.json', import.meta.url)))[0];
  app.jobs = [job];
  const view = hash => {
    location.hash = '#' + hash;
    show();
    return elements.main.innerHTML;
  };
  for (const lang of ['en', 'es']) {
    app.saved.lang = lang;
    app.saved.jobs = {};
    app.saved.step = 'go'; // An earlier visit left the person halfway through the optional assistant.
    const home = view('home');
    assert.match(elements.h1.textContent, lang === 'en' ? /Find work near you/ : /Encuentre trabajo/);
    assert.match(elements.trust.textContent, lang === 'en' ? /No account/ : /sin cuenta/);
    assert.match(elements.nav.innerHTML, /href="#applying"/);
    assert.doesNotMatch(home + view('apply'), /\b(AI|IA)\b|data-a="upload"|id="packet"/);
    assert.match(elements.fitlink.innerHTML, lang === 'en' ? /fit my resume/ : /mi currículum/);
    const emptyList = view('apply');
    // On a new phone, show both actions but never offer to download an empty file.
    for (const page of [emptyList, view('climb'), home]) {
      assert.match(page.split('<details')[0], /data-a="openCopy"/);
      assert.match(page.split('<details')[0], /data-a="backup" disabled/);
    }
    view('home');
    addToList(job.id);
    full = true;
    save();
    assert.equal(elements['save-warning'].hidden, false);
    assert.match(elements['save-warning'].innerHTML, /data-a="backup"/);
    assert.match(elements.bar.innerHTML, lang === 'en' ? /Only in this tab/ : /Solo en esta pestaña/);
    full = false;
    save();
    assert.equal(elements['save-warning'].hidden, true);
    const fresh = await import(`../public/state.js?reopen=${lang}`);
    assert.equal(fresh.app.saved.jobs[job.id].pick, 1);
    const list = view('apply');
    assert.ok(list.includes(job.url.replaceAll('&', '&amp;')));
    const only = lang === 'en' ? /only in this browser/ : /solo en este navegador/;
    const progress = view('climb');
    for (const page of [list, progress]) {
      const inView = page.split('<details')[0];
      assert.match(inView, only);
      assert.match(inView, /data-a="backup">/);
      assert.match(inView, /data-a="openCopy"/);
    }
    assert.ok(progress.indexOf('id="copy"') < progress.indexOf('data-a="wipe"'));
    assert.match(view('home'), /data-a="backup">/);
    view('jobs');
    assert.match(elements.bar.innerHTML, /data-a="backup">/);
    assert.match(list, /data-s="applied"/);
    assert.doesNotMatch(list, /data-a="to"|id="packet"|data-a="upload"/);
    const help = view('applying');
    // The way to the scam page is wherever someone might be about to answer one.
    for (const page of [help, list, view('home'), view('job-' + slug(job.id)), elements.foot.innerHTML])
      assert.match(page, /href="#scams"/);
    assert.match(help, /href="#history"/);
    assert.match(help, /<details[^>]*data-acc="assistant"[^>]*>[^]*href="#assistant"/);
    assert.doesNotMatch(help, /<details[^>]+open/);
    assert.match(view('assistant'), /id="packet"/);
    assert.equal(app.saved.step, 'go');
    markStep(job.id, 'applied');
    assert.doesNotMatch(view('apply'), /data-s="applied"/);
    assert.ok(app.saved.jobs[job.id].applied);
  }
});

test('the scam page says the same in both languages', async () => {
  const { HELP_WORDS } = await import('../public/help-words.js');
  for (const k of ['sc_signs', 'sc_check', 'sc_did']) {
    const [en, es] = HELP_WORDS[k];
    assert.equal(en.length, es.length, k);
    assert.ok(
      [...en, ...es].every(x => x.length === 2 && x.every(Boolean)),
      k,
    );
  }
});
