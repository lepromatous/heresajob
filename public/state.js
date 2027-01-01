import { SITES, currentSite } from './community/sites.js';
import { update } from './resume/model.js';

// The app's memory: what the person typed (saved on their own device) and what's on the screen now.

// only real web links, whatever a feed says
export const dayOf = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');

// The name the saved copy goes by in the browser. Changing it would make everyone's saved list disappear.
export const STORE = 'saved1';

// What a person's own information looks like before they type anything.
export const emptySaved = () => ({
  lang: null, // 'en' or 'es'
  kinds: [], // kinds of work they chose
  town: '',
  jobs: {}, // job id: { job, pick, saved, applied, ... } where each step holds its date
  me: {
    name: '',
    phone: '',
    email: '',
    town: '',
    langs: '',
    link: '',
    head: '', // the job they want
    sum: '',
    work: [], // the shapes of these are in resume/model.js
    schools: [],
    cards: [], // licenses and certificates
    skills: [],
    more: [],
    look: 'plain',
    step: 'you', // where they are in the resume builder
    building: false,
    use: '', // 'built' or 'file': which resume they worked on last
    resume: '', // the words of a file they uploaded
    have: [], // licenses that postings ask for, found among their cards
    when: [],
    ans: {},
    each: true,
    file: '',
  },
  extra: 0,
  helper: 'muse', // the AI app they chose
  step: 'list', // where they are on "My list"
  asked: false, // have they answered the usual questions?
  copied: null, // { day, mark } of the last copy they saved to a file; see copy.js
});

/** A saved copy, brought up to date. Copies from before the builder changed don't have `schools`. */
export const readOld = (me, empty) => {
  const x = update({ ...empty, ...me, schools: me?.schools, cards: me?.cards, skills: me?.skills });
  delete x.school;
  return x;
};

const readSaved = () => {
  const empty = emptySaved();
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORE));
  } catch {
    // A private window: the site works, it just doesn't remember.
  }
  const all = saved ? { ...empty, ...saved, me: { ...empty.me, ...saved.me } } : empty;
  all.me = saved ? readOld(saved.me, empty.me) : empty.me;
  all.lang ||= (navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
  return all;
};

const guessDevice = () => {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1)) return 'iphone';
  return /Android/.test(userAgent) ? 'android' : 'pc';
};

// Everything the pages share. `saved` is kept in the browser; the rest lasts until the page closes.
export const app = {
  saved: readSaved(),
  saveFailed: false,
  site: currentSite(),

  jobs: [], // today's list
  status: {}, // when it was collected, and from where
  vocabulary: new Set(), // every word in the list, for fixing typos in a search
  names: [], // employers and towns
  today: dayOf(),

  screen: '', // the page being shown
  filters: {}, // for search results
  fitFilters: {}, // for the jobs that fit the resume
  shown: 25, // how many search results are on the page
  searchCache: null, // the last search, so changing a filter doesn't repeat it
  matchCache: null, // jobs that fit the resume, worked out once per page
  matchesShown: 6,
  allKinds: false,
  mapOpen: false, // mobile map toggle state (desktop always shows corridor strip)
  question: 0, // which of the usual questions is being asked
  device: guessDevice(),
  listMessage: '',
  checkResult: '',
  resumeFile: null,
  resumeOpen: false,
  library: null, // the jobs the resume builder knows, once loaded
  editJob: null, // which past job is being edited
  titles: null, // job titles from the national list, in the person's language
  titlesFor: null,
  bigJobs: {}, // jobs opened from the national list, by their code
  resultFor: null, // the line someone is adding a result to
  ideas: {}, // past job: the kind of work whose ideas they chose to see
  canShare: !!globalThis.navigator?.canShare?.({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] }),
  // Phones pass along text files, but not .json.
  canShareCopy: !!globalThis.navigator?.canShare?.({ files: [new File(['{}'], 'x.txt', { type: 'text/plain' })] }),
  copyMessage: null, // says what happened when they loaded a saved copy
  beforeCopy: null, // what was here before that, for Undo
  contacts: null, // a LinkedIn list they opened, never saved
  confirmErase: 0,
};

// Some edits (like typing a résumé) save without redrawing the page.
export const storageStatus = new EventTarget();
export const save = () => {
  const failed = app.saveFailed;
  try {
    localStorage.setItem(STORE, JSON.stringify(app.saved));
    app.saveFailed = false;
  } catch {
    app.saveFailed = true;
  }
  if (failed !== app.saveFailed) storageStatus.dispatchEvent(new Event('change'));
};

export const defaultRadius = () => String(app.site?.defaultRadius ?? 25);

export const emptyFilters = ({ allFrontRange = false } = {}) => {
  const multi = SITES.length > 1;
  const baseTown = app.saved.town || (multi ? app.site.city : '');
  const dist = allFrontRange || !multi ? '' : app.saved.town ? '' : defaultRadius();
  return {
    q: '',
    where: '', // 'near' or 'home'; the choices below are explained in filters.js
    region: '', // corridor region id ('metro', 'boulder', 'noco', 'cos', 'pueblo')
    kind: '',
    emp: '',
    town: baseTown,
    dist,
    pay: '',
    hours: '',
    shift: '',
    school: '',
    posted: '',
    noexp: false,
    soon: false,
    sort: 'best',
    open: false, // is the box of filters open?
  };
};
app.filters = emptyFilters();
app.fitFilters = emptyFilters();

/** The filters for the list on the page now. */
export const filtersHere = () => (app.screen === 'home' ? app.fitFilters : app.filters);

/** Changes them, and starts the list again from the top. */
export const setFilters = changes => {
  Object.assign(filtersHere(), changes);
  app.shown = 25;
  app.matchesShown = 6;
};
