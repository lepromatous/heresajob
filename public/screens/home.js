// The front page, and the jobs that fit someone's resume.
import { jobCards, kindNames, whereSwitch } from '../cards.js';
import { SITES, REGIONS } from '../community/sites.js';
import settings from '../community/settings.js';
import { copyStrip } from '../copy.js';
import { corridorMap, regionCounts } from '../corridor-map.js';
import { inKind, inUse, narrow, order } from '../filters.js';
import { fit, know } from '../fit.js';
import { esc, formatDate, langIndex, number, section, t } from '../format.js';
import { TOWNS, remote } from '../places.js';
import { gap, miles } from '../score.js';
import { filterBox, howMany, sortNow, toolRow } from './filter-tools.js';
import { hasResume, resumeCard } from './resume.js';
import { HEALTH_KINDS, hospitalLine } from './search.js';
import { scamBox } from './scams.js';
import { app } from '../state.js';

export const matches = () => {
  if (app.matchCache) return app.matchCache;
  const k = know(app.saved.me, app.saved.kinds);
  return (app.matchCache = {
    k,
    list: fit(app.jobs, k, app.today, {
      town: app.saved.town || app.saved.me.town || app.site.city,
      inKind,
      done: j => {
        const x = app.saved.jobs[j.id];
        return !!(x && (x.applied || x.no || x.interview || x.offer));
      },
    }),
  });
};

export const matchedFrom = () => {
  const { k } = matches();
  const said = k.work.map(x => x.said);
  return said.length ? t('fi_from', { x: [...new Set(said)].slice(0, 4).join(', ') }) : t('cv_none');
};

/** The jobs that fit, after the person's filters and in the order they chose. */
export const matchResults = () => {
  const jobs = matches().list.map(x => x.j);
  const place = new Map(jobs.map((j, i) => [j.id, -i])); // best first, as fit.js ranked them
  const results = narrow(jobs, app.fitFilters, app.today);
  results.list.sort(order(sortNow(app.fitFilters), { town: app.fitFilters.town, score: j => place.get(j.id) }));
  return results;
};

const matchList = () => {
  const results = matchResults();
  const { list } = results;
  const { where, open } = app.fitFilters;
  const [all, near, home] = ['', 'near', 'home'].map(x => results.count('where', x));
  const used = inUse(app.fitFilters).length;
  const show = list.slice(0, app.matchesShown);
  const free = show.filter(j => !app.saved.jobs[j.id]?.pick);
  return /* HTML */ `${(near && home) || where ? whereSwitch(where || 'all', all, near, home) : ''}
    ${toolRow(app.fitFilters)} ${open ? filterBox(app.fitFilters, results, list.length) : ''}
    ${used ? /* HTML */ `<p class="lead" role="status">${esc(howMany(list.length, app.fitFilters))}</p>` : ''}
    ${list.length ? jobCards(show) : /* HTML */ `<p class="note">${esc(t('none'))}</p>`}
    <div class="row">
      ${free.length > 1 ? /* HTML */ `<button class="btn" data-a="fitall">${esc(t('fi_all', { n: free.length }))}</button>` : ''}${list.length > show.length ? /* HTML */ `<button class="btn line" data-a="fitmore">${esc(t('fi_more'))}</button>` : ''}${used && !list.length ? /* HTML */ `<button class="btn" data-a="clear">${esc(t('clear'))}</button>` : ''}
    </div>`;
};

export function matchesSection() {
  if (!hasResume()) return '';
  const { k, list } = matches();
  const health = list.slice(0, 12).filter(x => HEALTH_KINDS.has(x.j.cat)).length > 3;
  return /* HTML */ `<section class="band first" id="fit">
    <div class="wrap" id="results">
      <details class="mycv" ${app.resumeOpen ? ' open' : ''}>
        <summary><span>${esc(matchedFrom())}</span> <b>${esc(t('fi_change'))}</b></summary>
        ${app.saved.me.resume.trim() ? resumeCard() : /* HTML */ `<div class="row"><a class="btn line" href="#history">${esc(t('fi_edit'))}</a></div>`}
      </details>
      ${list.length ? matchList() : /* HTML */ `<p class="note">${esc(t('fi_0'))}</p>`}
      ${health ? hospitalLine(k.work.map(x => x.said).find(Boolean) ?? '') : ''}
    </div>
  </section>`;
}

const localCount = () => {
  const center = TOWNS[app.site?.city];
  const r = app.site?.defaultRadius ?? 25;
  if (!center) return app.jobs.length;
  return app.jobs.filter(j => !remote(j) && TOWNS[j.town] && miles(center, TOWNS[j.town]) <= r).length;
};

export const browseSection = () => {
  const c = kindNames()
    .map(k => [k, app.jobs.filter(j => inKind(j, k)).length])
    .filter(x => x[1]);
  const shortcuts = app.site?.townShortcuts?.length ? app.site.townShortcuts : (settings.townShortcuts ?? []);
  const towns = shortcuts.map(name => [name, app.jobs.filter(j => j.town === name).length]);
  const top = app.allKinds ? c : c.slice(0, 10);
  const a = (go, w, x) =>
    /* HTML */ `<a href="#jobs" data-a="go" data-go="${esc(go)}">${esc(w)} <i>${number(x)}</i></a>`;
  const multi = SITES.length > 1 && REGIONS.length > 0;
  const counts = multi ? regionCounts(app.jobs) : null;
  const i = langIndex();
  const mapBlock = multi
    ? /* HTML */ `<div class="home-corridor">
        <div class="locbar-top">
          <span class="loc-anchor"
            ><svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 22s-7-7-7-12a7 7 0 1 1 14 0c0 5-7 12-7 12z" />
              <circle cx="12" cy="10" r="2.5" /></svg
            ><b>${esc(t('loc_around', { n: app.site.defaultRadius ?? 25, p: app.site.city }))}</b></span
          >
          <a class="chip nearby-btn" href="#jobs" data-a="go" data-go="all">${esc(t('loc_allJobs'))} <i>${number(app.jobs.length)}</i></a>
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
          jobs: app.jobs,
          activeRegion: '',
          anchorRegion: app.site.region,
          dist: String(app.site.defaultRadius ?? 25),
          expanded: app.mapOpen,
        })}
        <div class="regchips">
          ${REGIONS.map(r => a('region:' + r.id, i ? r.es : r.en, counts[r.id] ?? 0)).join('')}
        </div>
      </div>`
    : '';
  return section(
    /* HTML */ `<h2>${esc(t('kinds'))}</h2>
      ${mapBlock}
      <div class="kinds">
        ${multi ? a('local', t('loc_around', { n: app.site.defaultRadius ?? 25, city: app.site.city }), localCount()) : ''}${a('all', multi ? t('loc_all') : t('all'), app.jobs.length)}${a('home', t('fw_home'), app.jobs.filter(remote).length)}${towns.map(([name, n]) => a('town:' + name, name, n)).join('')}${top.map(([k, x]) => a('k:' + k, t('k_' + k), x)).join('')}<button
          class="chip more"
          data-a="kinds"
          aria-expanded="${app.allKinds}"
        >
          ${esc(t(app.allKinds ? 'k_less' : 'k_more'))}
        </button>
      </div>`,
  );
};

export function homeScreen() {
  const old = app.status.day && gap(app.status.day, app.today) > 2;
  const own = matchesSection();
  return (
    (old ? section(/* HTML */ `<p class="note">${esc(t('stale', { d: formatDate(app.status.day) }))}</p>`) : '') +
    /* HTML */ `<div class="wrap">${copyStrip()}</div>` +
    own +
    browseSection() +
    section(scamBox())
  );
}

export const matchedEmployers = () =>
  matches()
    .list.slice(0, 60)
    .map(match => match.j.emp);
