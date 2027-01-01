// Narrows and orders a list of search results. Nothing here touches the page, so test/filters.test.mjs can check it.
import { regionOfTown } from './community/sites.js';
import { HOME, TOWNS, remote } from './places.js';
import { gap, hourly, miles } from './score.js';

// A job belongs to its kind of work and to its employer's field: a biotech plant's forklift job is both.
export const FIELD_KIND = { legal: 'legal', bio: 'science', tech: 'tech', space: 'engineering' };
export const inKind = (job, kind) => job.cat === kind || FIELD_KIND[job.field] === kind;

const SCHOOL = ['none', 'hs', 'assoc', 'bach', 'adv']; // least to most
const SHIFTS = { day: ['day'], eve: ['evening', 'night'], weekend: ['weekend'] };
const HOURS = { full: ['full'], part: ['part', 'oncall'], temp: ['temp'] };

// Each filter: does this job pass when the person chose `value`? A job that doesn't say never passes.
const TESTS = {
  where: (job, value) => remote(job) === (value === 'home'),
  region: (job, value) => !remote(job) && regionOfTown(job.town) === value,
  kind: inKind,
  emp: (job, value) => job.emp === value,
  dist: (job, value, { town }) =>
    !TOWNS[town] || job.town === HOME || (!!TOWNS[job.town] && miles(TOWNS[town], TOWNS[job.town]) <= +value),
  pay: (job, value) => !!job.pay && hourly(job.pay) >= +value,
  hours: (job, value) => HOURS[value].includes(job.hours),
  shift: (job, value) => job.shifts.some(s => SHIFTS[value].includes(s)),
  school: (job, value) => SCHOOL.includes(job.edu) && SCHOOL.indexOf(job.edu) <= SCHOOL.indexOf(value),
  posted: (job, value, _, today) => !!job.posted && gap(job.posted, today) <= +value,
  noexp: job => !!job.entry,
  soon: (job, _, __, today) => !!job.closes && gap(today, job.closes) >= 0 && gap(today, job.closes) <= 7,
};

/** The filters in use, in the order people see them. `where` has its own switch, so it isn't one of them. */
export const inUse = filters => Object.keys(TESTS).filter(name => name !== 'where' && filters[name]);

/**
 * The results that pass every filter, and two ways to count what a choice would leave:
 *   count('hours', 'part')  results if the person chose part time, keeping their other filters
 *   employers()             [name, results] for each employer, biggest first
 */
export function narrow(jobs, filters, today) {
  const active = Object.keys(TESTS).filter(name => filters[name]);
  const list = [];
  const almost = []; // passes everything, or everything but one
  for (const job of jobs) {
    const failed = active.filter(name => !TESTS[name](job, filters[name], filters, today));
    if (!failed.length) list.push(job);
    if (failed.length < 2) almost.push([job, failed[0]]);
  }
  // The results if one filter were taken off.
  const saved = {};
  const without = name =>
    (saved[name] ??= almost.filter(([, failed]) => !failed || failed === name).map(([job]) => job));
  return {
    list,
    count: (name, value) =>
      without(name).filter(job => !value || TESTS[name](job, value, { ...filters, [name]: value }, today)).length,
    employers() {
      const tally = new Map();
      for (const { emp } of without('emp')) tally.set(emp, (tally.get(emp) ?? 0) + 1);
      return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    },
  };
}

// Some feeds don't say when a job was posted. `since` is the day we first saw it, set by dateJobs() below.
const dayOf = job => job.posted ?? job.since;

/** Gives undated jobs the day they first appeared here, except those that were already open when we found their source. */
export function dateJobs(jobs) {
  const began = {};
  for (const { src, first } of jobs) if (first && !(began[src] <= first)) began[src] = first;
  for (const job of jobs) if (!job.posted && job.first > began[job.src]) job.since = job.first;
}

const nearBand = (job, town) => {
  if (!town || !TOWNS[town]) return 0;
  if (!TOWNS[job.town]) return 2;
  const d = miles(TOWNS[town], TOWNS[job.town]);
  return d <= 25 ? 0 : d <= 55 ? 1 : 2;
};

/**
 * Puts results in order. In "best" and "mix", equally good results take turns by employer, so one with hundreds of
 * jobs, or one that doesn't give dates, neither fills the first page nor disappears behind the others.
 */
export function arrange(jobs, sort, options = {}) {
  const list = [...jobs].sort(order(sort, options));
  if (sort !== 'best' && sort !== 'mix') return list;
  const score =
    sort === 'best'
      ? (options.score ?? (() => 0))
      : options.town && TOWNS[options.town]
        ? j => -nearBand(j, options.town)
        : () => 0;
  const counts = new Map();
  const turns = new Map();
  for (const job of list) {
    const key = `${score(job)}|${job.via ?? job.emp}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    turns.set(job, counts.get(key));
  }
  return list.sort((a, b) => score(b) - score(a) || turns.get(a) - turns.get(b)); // equal ones keep their order
}

/** A comparison for Array.sort. `score` says how well each job matches the search. Jobs that don't say come last. */
export function order(sort, { town, score = () => 0 } = {}) {
  const newest = (a, b) =>
    (dayOf(b) ?? '').localeCompare(dayOf(a) ?? '') || !!b.pay - !!a.pay || !!b.closes - !!a.closes;
  const far = job => (TOWNS[town] && TOWNS[job.town] ? miles(TOWNS[town], TOWNS[job.town]) : 9999);
  const first = {
    best: (a, b) => score(b) - score(a),
    mix: (a, b) => nearBand(a, town) - nearBand(b, town),
    new: () => 0,
    pay: (a, b) => (hourly(b.pay) ?? 0) - (hourly(a.pay) ?? 0),
    close: (a, b) => (a.closes ?? '9').localeCompare(b.closes ?? '9'),
    near: (a, b) => far(a) - far(b),
  }[sort];
  return (a, b) => first(a, b) || newest(a, b);
}
