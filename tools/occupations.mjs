// `npm run occupations`: builds the resume builder's bigger list of jobs from the U.S. Department of Labor's database.
// The workflow "Update the occupation list" puts the original files in jobs/occupations/source. Run this after it.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { resumeLine } from './verbs.mjs';

const FROM = new URL('../occupations/source/', import.meta.url);
const TO = new URL('../public/resume/national/', import.meta.url);
const read = name =>
  gunzipSync(readFileSync(new URL(name + '.gz', FROM)))
    .toString()
    .replace(/\r/g, '');
const CODE = 'O*NET-SOC Code';

export function rows(text) {
  const out = [];
  for (const [line] of text.matchAll(/(?:"(?:[^"]|"")*"|[^"\n])+/g))
    out.push([...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => m[1]?.replaceAll('""', '"') ?? m[2]));
  const [head, ...rest] = out;
  return rest.map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}
const table = name => rows(read(name + '.csv'));
const group = (list, key) => Map.groupBy(list, x => x[key]);

const tasks = table('task_statements');
const importance = new Map(table('importance').map(x => [x[CODE] + x['Task ID'], +x['Data Value']]));
const verbs = new Set(tasks.map(x => x.Task.split(/[ ,]/)[0].toLowerCase()).filter(w => !/[^p]ly$/.test(w))); // prettier-ignore
const zones = new Map(table('job_zones').map(x => [x[CODE], x['Job Zone']]));
const software = group(table('software_skills'), CODE);
const spanish = new Map(read('spanish_occupation_data_translations.txt').split('\n').slice(1).map(x => x.split('\t')).map(x => [x[0], x[2]])); // prettier-ignore
const plainName = s =>
  s
    .replace(/ software$/i, '')
    .replace(/ ([A-Z]{2,5})$/, (all, short) => (/^[A-Z][a-z]+ [A-Z]/.test(s) ? ` (${short})` : all))
    .trim();

const jobs = new Map(); // code: { t, zone, did, skills }
for (const [code, list] of group(tasks, CODE)) {
  const seen = {};
  const did = list
    .map(x => ({ ...x, weight: (importance.get(code + x['Task ID']) ?? 3) + (x['Task Type'] === 'Core' ? 1 : 0) }))
    .sort((a, b) => b.weight - a.weight)
    .map(x => resumeLine(x.Task, verbs))
    .filter(x => x && (seen[x.now.split(' ')[0]] = (seen[x.now.split(' ')[0]] ?? 0) + 1) < 3)
    .slice(0, 12)
    .map(x => (x.now === x.then ? [x.now] : [x.now, x.then]));
  if (did.length < 4) continue;
  const used = (software.get(code) ?? [])
    .filter(x => x['Hot Technology'] === 'Y' || x['In Demand'] === 'Y')
    .sort((a, b) => (b['In Demand'] === 'Y') - (a['In Demand'] === 'Y'));
  jobs.set(code, {
    t: [list[0].Title, spanish.get(code) ?? list[0].Title],
    zone: +(zones.get(code) ?? 0),
    did,
    skills: [...new Set(used.map(x => plainName(x['Workplace Example'])))].slice(0, 10),
  });
}

// Titles people really use. Short lists load first; the rest only for people using the site in English.
const clean = s => s.replace(/\s*\([^)]*\)$/, '').trim();
const common = new Map();
const more = new Map();
const add = (map, code, name) => map.set(code, (map.get(code) ?? new Set()).add(name));
for (const x of table('sample_of_reported_titles')) if (jobs.has(x[CODE])) add(common, x[CODE], clean(x['Reported Job Title'])); // prettier-ignore
const codesOf = new Map();
for (const x of table('job_titles')) {
  const [code, name] = [x[CODE], clean(x['Job Title'])];
  if (!jobs.has(code)) continue;
  codesOf.set(name.toLowerCase(), [...(codesOf.get(name.toLowerCase()) ?? []), code]);
  if (name.length <= 28 && name.split(' ').length < 4 && !common.get(code)?.has(name)) add(more, code, name);
}
for (const [code, names] of common) for (const n of names) codesOf.set(n.toLowerCase(), [code, ...(codesOf.get(n.toLowerCase()) ?? [])]); // prettier-ignore
// The Spanish titles use an older numbering, so each is matched through its English twin.
const es = new Map();
for (const [, , , en, name] of read('spanish_lay_title_translations.txt')
  .split('\n')
  .slice(1)
  .map(x => x.split('\t'))) {
  const code = codesOf.get(clean(en ?? '').toLowerCase())?.[0];
  if (code && name && name.trim().length <= 28 && en.length <= 28) add(es, code, `${name.trim()}=${clean(en)}`);
}
const list = map => [...map].map(([code, names]) => `${code}|${[...names].join(';')}`).join('\n') + '\n';

rmSync(TO, { recursive: true, force: true });
mkdirSync(TO, { recursive: true });
const save = (name, text) => writeFileSync(new URL(name, TO), text);
save('titles.txt', list(common));
save('titles-more.txt', list(more));
save('titles-es.txt', list(es));
for (const [field, codes] of Map.groupBy(jobs.keys(), code => code.slice(0, 2)))
  save(`${field}.json`, JSON.stringify(Object.fromEntries(codes.map(code => [code, jobs.get(code)]))));
const version = readFileSync(new URL('version.txt', FROM), 'utf8').trim().replace('_', '.');
save(
  'LICENSE.txt',
  `The files in this folder include information from the O*NET ${version} Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license (https://creativecommons.org/licenses/by/4.0/). O*NET® is a trademark of USDOL/ETA. The information was shortened, reworded and rearranged for this site. USDOL/ETA has not approved, endorsed, or tested these changes.\n`,
);
console.log(`${jobs.size} occupations, ${[...common.values(), ...more.values()].reduce((n, x) => n + x.size, 0)} titles, ${[...es.values()].reduce((n, x) => n + x.size, 0)} in Spanish`); // prettier-ignore
