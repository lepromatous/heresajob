// A public career page may cover only part of an employer's hiring. It can confirm individual
// postings, but it cannot tell us when the other postings closed.
import { daysBetween, sleep } from './lib.mjs';
import { boardJobs, careerJobs, featuredJobs, targetJobs, storeJobs, stateJobs, iqviaJobs, aceJobs, boozJobs } from './sources/employer-pages.mjs';
import { hospitalJobs } from './sources/hospitals.mjs';

export function retained(old, day, today, days = 14) {
  return old.filter(j => {
    const seen = j.lastConfirmed ?? day;
    return seen && daysBetween(seen, today) <= days && !(j.closes && j.closes < today);
  });
}

export function supplement(old, day, today, lists) {
  const kept = new Map(retained(old, day, today).map(j => [j.id, { ...j, lastConfirmed: j.lastConfirmed ?? day }]));
  const confirmed = new Set();
  for (const job of lists.flat()) {
    if (confirmed.has(job.id)) continue;
    const prior = kept.get(job.id);
    // Keep pay, requirements and dates from a detailed posting when the feed supplies only a title.
    const merged = prior?.full && !job.full
      ? { ...prior, title: job.title, town: job.town, url: job.url, posted: job.posted ?? prior.posted }
      : { ...job };
    delete merged.lastConfirmed;
    delete merged.snapshot;
    kept.set(job.id, merged);
    confirmed.add(job.id);
  }
  return { jobs: [...kept.values()], confirmed: confirmed.size };
}

const ALTERNATE_KEYS = [
  'stores',
  'statePage',
  'booz',
  'ace',
  'iqvia',
  'featured',
  'board',
  'careers',
  'targetState',
  'waypoint',
];
export const hasAlternate = e => !!e && ALTERNATE_KEYS.some(k => e[k]);

export function runAlternate(e, { oldBy, today, stop, queue = fn => fn() }) {
  const feeds = [];
  const start = async (name, load) => {
    try {
      const jobs = await load();
      if (jobs.length) return { name, jobs };
    } catch (error) {
      console.warn('Alternate feed', e.name, name, error.message);
    }
  };
  if (e.stores) feeds.push(start('careers', () => storeJobs(e, { stop })));
  if (e.statePage) feeds.push(start('careers', () => stateJobs(e, { stop })));
  if (e.booz) feeds.push(start('careers', () => boozJobs(e, oldBy(e.id), { stop })));
  if (e.ace) feeds.push(start('careers', () => aceJobs(e, { stop })));
  if (e.iqvia) feeds.push(start('careers', () => iqviaJobs(e, { stop })));
  if (e.featured) feeds.push(start('careers', () => featuredJobs(e, { stop })));
  if (e.board) feeds.push(start('careers', () => boardJobs(e, { stop })));
  if (e.careers) feeds.push(start('careers', () => careerJobs(e, { stop })));
  if (e.targetState) feeds.push(start('careers', () => targetJobs(e, oldBy(e.id), { stop })));
  if (e.waypoint) {
    feeds.push(
      queue(async () => {
        if (Date.now() + 15000 >= stop) return;
        const result = await start('Waypoint', () => hospitalJobs(e, { stop, today }));
        await sleep(1100);
        return result;
      }),
    );
  }
  return feeds.length ? Promise.all(feeds).then(results => results.filter(Boolean)) : null;
}

// Start independent sources in parallel with Workday. Serialize all Waypoint queries behind
// the daily hospital imports, which share the same 60 requests/minute allowance.
export function alternateFeeds(employers, { hospitals, last, oldBy, today, stop, queue }) {
  const pending = new Map();
  let chain = hospitals;
  const enqueue = queue ?? (fn => (chain = chain.then(fn)));
  for (const e of employers) {
    const was = last(e.id);
    if ((!was?.problem && !was?.backup) || was.attempted === today || (was.backup && was.day === today)) continue;
    const loaded = runAlternate(e, { oldBy, today, stop, queue: enqueue });
    if (loaded) pending.set(e.id, loaded);
  }
  return pending;
}
