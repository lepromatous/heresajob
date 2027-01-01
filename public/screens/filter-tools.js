// The Sort and Filters controls, plus the Front Range location bar and compact corridor map.
import { kindNames } from '../cards.js';
import { REGIONS, REGION_BY_ID, SITES, regionLabel, regionOfTown } from '../community/sites.js';
import { corridorMap, regionCounts } from '../corridor-map.js';
import { inUse } from '../filters.js';
import { esc, langIndex, number, t } from '../format.js';
import { TOWNS as PLACES, remote } from '../places.js';
import { app, defaultRadius } from '../state.js';

// "Best match" means nothing without a search or a resume, so then employers take turns.
const hasBest = filters => filters === app.fitFilters || !!filters.q;
export const sortNow = filters => (filters.sort === 'best' && !hasBest(filters) ? 'mix' : filters.sort);

/** "55 jobs", and a note when a filter leaves out postings that don't say. */
export const howMany = (n, filters, more = '') => {
  const leavesOut = inUse(filters).some(x => ['pay', 'hours', 'shift', 'school', 'posted', 'noexp'].includes(x));
  return (n === 1 ? t('found1') : t('found', { n: number(n) })) + more + (leavesOut ? '. ' + t('payHidden') : '');
};

// What each choice is called, in its menu and on the button that removes it.
const schoolName = v => (v === 'none' ? t('f_nodip') : t('f_schoolN', { x: t('f_' + v) }));
const postedName = v => (+v === 1 ? t('f_p1') : t('f_pN', { n: v }));
const shiftName = v => t(v === 'eve' ? 'f_eve' : 'sh_' + v);
const choiceName = (name, v, filters) =>
  ({
    region: () => regionLabel(v, langIndex()) || v,
    kind: () => t('k_' + v),
    emp: () => v,
    dist: () => t('f_of', { x: t('f_mi', { n: v }), y: filters.town || app.site.city }),
    pay: () => t('f_payMin', { n: v }),
    hours: () => t('h_' + v),
    shift: () => shiftName(v),
    school: () => schoolName(v),
    posted: () => postedName(v),
    noexp: () => t('c_noexp'),
    soon: () => t('w_close'),
  })[name]();

// A menu for one filter. Each choice says how many jobs it would leave; choices that would leave none aren't offered.
const menu = (name, chosen, label, choices, all = 'f_all') => {
  const now = String(chosen);
  const options = choices.filter(([v, , n]) => n || String(v) === now);
  if (!options.length) return '';
  return /* HTML */ `<label for="f-${name}"
    >${esc(label)}<select id="f-${name}" data-f="${name}">
      <option value="">${esc(t(all))}</option>
      ${options.map(([v, text, n]) => /* HTML */ `<option value="${esc(v)}" ${String(v) === now ? 'selected' : ''}>${esc(text)}${String(v) === now ? '' : ` (${number(n)})`}</option>`).join('')}
    </select></label
  >`;
};

const townMenu = (town, label, any) => {
  const towns = Object.keys(PLACES).sort();
  return /* HTML */ `<label for="f-town"
    >${esc(label)}<select id="f-town" data-f="town">
      <option value="">${esc(any)}</option>
      ${towns.map(x => /* HTML */ `<option ${x === town ? 'selected' : ''}>${esc(x)}</option>`).join('')}
    </select></label
  >`;
};

/** Compact location anchor bar, Craigslist-style "Include nearby areas" toggle, corridor SVG map & region chips. */
export function locationStrip(filters, jobs) {
  if (SITES.length < 2 || !REGIONS.length) return '';
  const anchorTown = filters.town || app.site.city;
  const anchorRegion = regionOfTown(anchorTown) || app.site.region;
  const activeRegion = filters.region || '';
  const dist = String(filters.dist || '');
  const baseDist = defaultRadius();
  const nearbyOn = !activeRegion && (!dist || +dist > +baseDist);
  const counts = regionCounts(jobs);
  const remoteCount = jobs.filter(remote).length;
  const i = langIndex();

  const statusText = activeRegion
    ? regionLabel(activeRegion, i)
    : dist
      ? t('loc_around', { n: dist, p: anchorTown })
      : t('loc_all');

  const radii = [
    ['10', t('loc_mi', { n: 10 })],
    ['25', t('loc_mi', { n: 25 })],
    ['50', t('loc_mi', { n: 50 })],
    ['', t('loc_all')],
  ];

  return /* HTML */ `<div class="locbar" aria-label="${esc(t('loc_corridor'))}">
    <div class="locbar-top">
      <span class="loc-anchor"
        ><svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 22s-7-7-7-12a7 7 0 1 1 14 0c0 5-7 12-7 12z" />
          <circle cx="12" cy="10" r="2.5" /></svg
        ><b>${esc(statusText)}</b></span
      >
      <button
        class="chip nearby-btn"
        data-a="nearby"
        aria-pressed="${nearbyOn}"
      >
        ${esc(t('loc_nearby'))}
      </button>
      <div class="radii" role="group" aria-label="${esc(t('f_dist'))}">
        ${radii
          .map(
            ([val, label]) =>
              /* HTML */ `<button
                class="rad"
                data-a="radius"
                data-k="${val}"
                aria-pressed="${!activeRegion && dist === val}"
              >
                ${esc(label)}
              </button>`,
          )
          .join('')}
      </div>
      <button
        class="chip map-toggle"
        data-a="maptoggle"
        aria-expanded="${!!app.mapOpen}"
        aria-controls="corridor-map"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6zm6-2v14m6-12v14" /></svg
        >${esc(t(app.mapOpen ? 'loc_mapHide' : 'loc_map'))}
      </button>
    </div>
    ${corridorMap({
      jobs,
      activeRegion,
      anchorRegion,
      dist,
      expanded: app.mapOpen,
    })}
    <div class="regchips" role="group" aria-label="${esc(t('f_region'))}">
      ${REGIONS.map(
        r =>
          /* HTML */ `<button
            class="chip reg"
            data-a="region"
            data-k="${r.id}"
            aria-pressed="${activeRegion === r.id}"
          >
            ${esc(i ? r.es : r.en)} <i>${number(counts[r.id] ?? 0)}</i>
          </button>`,
      ).join('')}<button
        class="chip reg"
        data-a="where"
        data-k="${filters.where === 'home' ? 'all' : 'home'}"
        aria-pressed="${filters.where === 'home'}"
      >
        ${esc(t('fw_home'))} <i>${number(remoteCount)}</i>
      </button>
    </div>
  </div>`;
}

/** The box of filters. `results` comes from narrow(), and `shown` is how many jobs are left. */
export const filterBox = (filters, results, shown) => {
  const counted = (name, values, call) => values.map(v => [v, call(v), results.count(name, v)]);
  const flag = (name, text) => {
    const n = results.count(name, true);
    return n || filters[name]
      ? /* HTML */ `<button class="chip" data-a="flag" data-k="${name}" aria-pressed="${!!filters[name]}">
          ${esc(t(text))} <i>${number(n)}</i>
        </button>`
      : '';
  };
  return /* HTML */ `<div class="filters" id="filterbox">
    <div class="grid">
      ${menu(
        'pay',
        filters.pay,
        t('f_pay'),
        counted('pay', [18, 20, 25, 30, 40, 60], n => t('f_payN', { n })),
        'f_payAny',
      )}
      ${menu(
        'hours',
        filters.hours,
        t('f_hours'),
        counted('hours', ['full', 'part', 'temp'], v => t('h_' + v)),
        'f_anyHours',
      )}
      ${menu('shift', filters.shift, t('f_shift'), counted('shift', ['day', 'eve', 'weekend'], shiftName), 'f_anyShift')}
      ${menu('school', filters.school, t('f_school'), counted('school', ['none', 'hs', 'assoc', 'bach'], schoolName))}
      ${menu('posted', filters.posted, t('f_posted'), counted('posted', [1, 3, 7, 14], postedName), 'f_anyTime')}
      ${menu(
        'kind',
        filters.kind,
        t('f_kind'),
        counted('kind', kindNames(), v => t('k_' + v)),
        'all',
      )}
      ${menu(
        'emp',
        filters.emp,
        t('f_emp'),
        results
          .employers()
          .slice(0, 100)
          .map(([name, n]) => [name, name, n]),
      )}
      ${
        REGIONS.length
          ? menu(
              'region',
              filters.region,
              t('f_region'),
              counted(
                'region',
                REGIONS.map(r => r.id),
                id => regionLabel(id, langIndex()),
              ),
              'loc_all',
            )
          : ''
      }
      ${filters.sort === 'near' && !filters.town ? '' : townMenu(filters.town, t('f_town'), t('f_any'))}
      ${
        filters.town
          ? menu(
              'dist',
              filters.dist,
              t('f_dist'),
              counted('dist', [10, 25, 50], n => t('f_mi', { n })),
              'loc_all',
            )
          : ''
      }
    </div>
    <div class="kinds">${flag('noexp', 'c_noexp')}${flag('soon', 'w_close')}</div>
    <div class="row">
      <button class="btn" data-a="results">
        ${esc(t(shown > 1 ? 'f_show' : shown ? 'f_show1' : 'f_show0', { n: number(shown) }))}
      </button>
      ${inUse(filters).length ? /* HTML */ `<button class="btn line" data-a="clear">${esc(t('clear'))}</button>` : ''}
    </div>
  </div>`;
};

/** Sort and Filters, always in view above the results, then a button to take off each filter in use. */
export const toolRow = filters => {
  const used = inUse(filters);
  const sorts = [hasBest(filters) ? 'best' : 'mix', 'new', 'pay', 'close', 'near'];
  return /* HTML */ `<div class="tools" id="tools">
      <button class="chip" data-a="filters" aria-expanded="${filters.open}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M6 12h12M10 18h4" /></svg
        >${esc(t('filters'))}${used.length ? /* HTML */ ` <b>${used.length}</b>` : ''}
      </button>
      <label class="sortby" for="f-sort"
        ><span>${esc(t('f_sort'))}</span
        ><select id="f-sort" data-f="sort">
          ${sorts.map(x => /* HTML */ `<option value="${x}" ${x === sortNow(filters) ? 'selected' : ''}>${esc(t('s_' + x))}</option>`).join('')}
        </select></label
      >
    </div>
    ${filters.sort === 'near' && !filters.town ? /* HTML */ `<div class="fromtown">${townMenu(filters.town, t('f_from'), t('f_pick'))}</div>` : ''}
    ${
      used.length && !filters.open
        ? /* HTML */ `<div class="kinds used">
            ${used
              .map(name => {
                const text = choiceName(name, filters[name], filters);
                return /* HTML */ `<button
                  class="chip"
                  data-a="unfilter"
                  data-k="${name}"
                  aria-label="${esc(`${t('f_remove')}: ${text}`)}"
                >
                  ${esc(text)} <i aria-hidden="true">✕</i>
                </button>`;
              })
              .join('')}
          </div>`
        : ''
    }`;
};

export { REGION_BY_ID };
