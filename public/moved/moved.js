// This site used to be at timothywiemken.com/switchback. A browser keeps what people save under the address they saved it
// at, so that page packs it up and sends it here once. It travels after the # in the address, which is never sent to a server.
import { unpack, together } from './pack.js';
import { STORE } from '../state.js';

const PEOPLE_STORE = 'people1'; // the same as in people/state.js
// Only that page may hand anything over. A link someone made up can't.
const from = document.referrer && new URL(document.referrer);
const invited = /^(www\.)?timothywiemken\.com$/.test(from?.hostname);
const read = name => {
  try {
    return JSON.parse(localStorage.getItem(name));
  } catch {
    return null;
  }
};

const [packed, page = ''] = location.hash.slice(1).split('~');
history.replaceState(null, '', location.pathname); // so it isn't kept in the browser's history
let kept = false;
try {
  if (!invited) throw new Error('not from the old address');
  const { saved, people } = await unpack(packed);
  if (saved) localStorage.setItem(STORE, JSON.stringify(together(saved, read(STORE))));
  if (people) localStorage.setItem(PEOPLE_STORE, JSON.stringify({ ...people, ...read(PEOPLE_STORE) }));
  kept = true;
} catch {
  // Nothing readable came along, or this browser saves nothing. The old address still has it.
}
// The old address deletes its copy only after this one is saved.
location.replace(kept ? `${from.origin}/switchback/#arrived~${page}` : `../${page && `#${page}`}`);
