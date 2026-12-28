// "Keep a copy": what a person saved lives only in their browser. This turns it into a file they keep, and loads it back
// after a private window, a cleared browser or a new device.
import settings from './community/settings.js';
import { byId, download, esc, fold, formatDate, openFolds, t, toast } from './format.js';
import { plain } from './find.js';
import { loadPeople, people, savePeople } from './people/state.js';
import { show } from './router.js';
import { app, emptyFilters, emptySaved, readOld, save } from './state.js';
import { T, WHEN } from './words.js';

/** Is there anything of a resume here? */
export const hasWork = me =>
  [me.name, me.email, me.phone, me.town, me.link, me.langs, me.head, me.sum, me.resume].some(Boolean) ||
  [me.work, me.schools, me.cards, me.skills, me.more].some(x => x?.length);

export const isEmpty = ({ jobs, me }) =>
  !Object.keys(jobs).length && !hasWork(me) && !Object.values(me.ans ?? {}).some(Boolean);

/** A short mark that changes whenever something worth copying does. */
export const markOf = ({ jobs, me, kinds, town }) => {
  let mark = 7;
  for (const c of JSON.stringify([jobs, { ...me, step: '', building: false }, kinds, town]))
    mark = (mark * 31 + c.codePointAt(0)) | 0;
  return mark;
};

// heres-a-job
const NAME = plain(settings.name)
  .replaceAll("'", '')
  .replace(/[^a-z0-9]+/g, '-');
export const copyName = kind => `${NAME}-${app.today}.${kind}`;

/** Everything saved, as text. The reviewer's key stays out: the file may be mailed around. */
export const writeCopy = (saved, keys = {}) => {
  const { mine, sent } = keys;
  return JSON.stringify({ ...saved, people: mine || sent?.length ? { mine, sent } : undefined });
};

/** Reads a saved copy, from this version or an older one. Anything else is an error. */
export function readCopy(text) {
  const x = JSON.parse(text);
  if (!x.me || !x.jobs || Array.isArray(x.jobs) || !Array.isArray(x.me.work)) throw new Error('not a saved copy');
  const empty = emptySaved();
  const { people: keys, ...rest } = x;
  const sent = (Array.isArray(keys?.sent) ? keys.sent : []).filter(y => y?.id && y.key);
  return {
    saved: {
      ...empty,
      ...rest,
      kinds: (x.kinds ?? []).filter(k => T['k_' + k]),
      me: { ...readOld(x.me, empty.me), when: (x.me.when ?? []).filter(k => WHEN[k]) },
    },
    keys: { ...(keys?.mine?.id && keys.mine.key ? { mine: keys.mine } : {}), sent },
  };
}

/** Adds a copy to what's already in this browser. No job is lost, and steps taken on either side are kept. */
export function combine(copy, here) {
  const jobs = { ...copy.jobs };
  for (const [id, x] of Object.entries(here.jobs)) jobs[id] = { ...jobs[id], ...x };
  const all = {
    ...here,
    ...copy,
    jobs,
    kinds: [...new Set([...copy.kinds, ...here.kinds])],
    town: copy.town || here.town,
    me: { ...(hasWork(copy.me) ? copy.me : here.me), ans: { ...here.me.ans, ...copy.me.ans } },
    extra: Math.max(copy.extra || 0, here.extra || 0),
    step: 'list',
  };
  // Loaded into an empty browser, the file and the browser match.
  if (isEmpty(here)) all.copied = { day: copy.copied?.day ?? app.today, mark: markOf(all) };
  return all;
}

const combineKeys = (copy, here) => {
  const sent = [...(here.sent ?? []), ...(copy.sent ?? [])];
  return {
    ...here,
    ...(here.mine || !copy.mine ? {} : { mine: copy.mine }),
    ...(sent.length ? { sent: sent.filter((x, i) => sent.findIndex(y => y.id === x.id) === i).slice(0, 20) } : {}),
  };
};

const what = s =>
  [
    Object.keys(s.jobs).length &&
      t(Object.keys(s.jobs).length === 1 ? 'cpJob1' : 'cpJobs', { n: Object.keys(s.jobs).length }),
    hasWork(s.me) && t('cpCv'),
  ]
    .filter(Boolean)
    .join(` ${t('cpAnd')} `) || t('cpFew');

// These two pages show when the last copy was made.
const showsCopies = () => ['climb', 'apply'].includes(app.screen);

const makeCopy = () => {
  app.saved.copied = { day: app.today, mark: markOf(app.saved) };
  save();
  return writeCopy(app.saved, people.keys);
};

export const copyActions = {
  backup() {
    const name = copyName('json');
    download(name, makeCopy(), 'application/json');
    toast(t('cpDone', { f: name }), 6000);
    return !showsCopies();
  },
  // A phone can put the file in an email, a message, a drive or its own files.
  sendCopy() {
    const name = copyName('txt'); // phones share text files, but not .json
    const file = new File([makeCopy()], name, { type: 'text/plain' });
    navigator.share({ files: [file], title: name }).catch(e => {
      if (e.name !== 'AbortError') copyActions.backup();
    });
  },
  openCopy() {
    byId('restore').click();
    return 1;
  },
  undoCopy() {
    app.saved = app.beforeCopy.saved;
    people.keys = app.beforeCopy.keys;
    app.beforeCopy = null;
    app.copyMessage = null;
    save();
    savePeople();
    toast(t('cpUndone'));
  },
};

export async function loadCopy(file) {
  app.beforeCopy = null;
  let copy;
  try {
    copy = readCopy(await file.text());
  } catch {
    app.copyMessage = () => t('dataBad');
  }
  if (copy) {
    if (!isEmpty(app.saved)) app.beforeCopy = { saved: app.saved, keys: people.keys };
    app.saved = combine(copy.saved, app.saved);
    app.filters = emptyFilters();
    app.fitFilters = emptyFilters();
    app.resumeFile = app.editJob = null;
    app.copyMessage = () => t('cpIn', { x: what(copy.saved) });
    save();
    if (copy.keys.mine || copy.keys.sent.length) {
      people.keys = combineKeys(copy.keys, people.keys);
      savePeople();
      loadPeople();
    }
  }
  if (!showsCopies()) {
    // My progress shows everything that came back, with the message on top.
    history.pushState(null, '', '#climb');
    app.screen = 'climb';
    openFolds.clear();
  }
  show();
  const box = byId('copy');
  box?.scrollIntoView({ block: 'center' });
}

const button = (action, words, look, disabled = false) =>
  /* HTML */ `<button type="button" class="btn ${look}" data-a="${action}"${disabled ? ' disabled' : ''}>
    ${action === 'backup' ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>' : ''}
    ${esc(t(words))}
  </button>`;

const message = () =>
  app.copyMessage
    ? /* HTML */ `<p class="note first" role="status">
        <b>${esc(app.copyMessage())}</b>
        ${app.beforeCopy ? /* HTML */ `<button type="button" class="star" data-a="undoCopy">${esc(t('cpUndo'))}</button>` : ''}
      </p>`
    : '';

/** When the last copy was made, and whether it's time for another. */
const lastCopy = () => {
  const { copied } = app.saved;
  if (!copied) return t('cpNone');
  const due = copied.mark !== markOf(app.saved);
  return t(due ? 'cpOld' : 'cpDay', { d: formatDate(copied.day) });
};

// A first-time visitor can see where to download, without creating a blank file.
const nothingToSave = () =>
  isEmpty(app.saved) &&
  !app.saved.kinds.length &&
  !app.saved.town &&
  !app.saved.extra &&
  !people.keys.mine &&
  !people.keys.sent?.length;

const buttons = (none, share = false) =>
  /* HTML */ `<div class="row">
    ${button('backup', 'dataSave', 'gold', none)}
    ${button('openCopy', 'dataOpen', 'line')}
    ${share && !none && app.device !== 'pc' && app.canShareCopy ? button('sendCopy', 'cpSend', 'line') : ''}
  </div>`;

/** Home and resume pages. Keep restoring a backup separate from uploading a resume. */
export function copyStrip() {
  const none = nothingToSave();
  return /* HTML */ `<div class="copy strip">
    <div>
      <strong>${esc(t('cpT'))}</strong>
      <p class="small">${esc(t(none ? 'cpFirst' : 'cpBrief'))}</p>
    </div>
    ${buttons(none)}
  </div>`;
}

// Typing the first line of a resume doesn't redraw the page. Leave focus in the field.
export function updateCopyStrip() {
  const control = document.querySelector('.copy.strip [data-a="backup"]');
  if (!control) return;
  const none = nothingToSave();
  if (control.disabled === none) return;
  control.disabled = none;
  control.closest('.strip').querySelector('.small').textContent = t(none ? 'cpFirst' : 'cpBrief');
}

/** My progress and My list, including the first visit on a new device. */
export function copyBox(compact = false) {
  const none = nothingToSave();
  return /* HTML */ `<div class="copy${compact ? ' line' : ''}" id="copy">
    ${message()}
    ${compact ? '' : /* HTML */ `<h2>${esc(t('cpT'))}</h2>`}
    <p>${esc(t(none ? 'cpFirst' : 'cpWhy'))}</p>
    ${buttons(none, true)}
    <p class="small">${none ? '' : `<b>${esc(lastCopy())}</b> `}${esc(t('cpFind'))}</p>
    ${fold(
      'copying',
      t('cpHow'),
      /* HTML */ `<ul class="list">
        ${['cpIs', 'cpTo', 'cpAdds', 'cpKeep'].map(k => /* HTML */ `<li>${esc(t(k))}</li>`).join('')}
      </ul>`,
    )}
  </div>`;
}
