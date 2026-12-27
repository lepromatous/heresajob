// Turning the Department of Labor's list into resume lines, and the files that come out of it.
import test from 'node:test';
import a from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resumeLine } from '../tools/verbs.mjs';

const verbs = new Set(
  'direct coordinate monitor administer record maintain clean test pick answer explain prepare'.split(' '),
);
const then = s => resumeLine(s, verbs)?.then;

test('duties become plain lines in both tenses', () => {
  a.equal(then('Direct or coordinate activities of nurses and other medical staff.'), 'Directed and coordinated activities of nurses and other medical staff');
  a.equal(then('Administer medications to patients, and explain their effects.'), 'Administered medications to patients, and explained their effects');
  a.equal(then('Maintain records to monitor costs and prepare reports for managers.'), 'Maintained records to monitor costs and prepare reports for managers', 'what follows "to" stays as it is');
}); // prettier-ignore

test('lines that could come out wrong are left out', () => {
  a.equal(then('Pick up and drop off students at regular stops.'), undefined);
  a.equal(then('Clean and store samples and record test results.'), undefined, 'record: a thing or an action?');
  a.equal(then('Prepare lectures on topics such as chemistry.'), undefined);
});

test('every title leads to a job with duties', () => {
  const at = new URL('../public/resume/national/', import.meta.url);
  const read = name => readFileSync(new URL(name, at), 'utf8');
  const jobs = Object.assign({}, ...readdirSync(at).filter(x => /^\d\d\.json$/.test(x)).map(x => JSON.parse(read(x)))); // prettier-ignore
  a.ok(Object.keys(jobs).length > 850);
  for (const job of Object.values(jobs)) {
    a.ok(job.did.length > 3 && job.t.length === 2);
    for (const line of job.did) a.ok(line[0].length <= 118 && !/such as|\.$/.test(line[0]), line[0]);
  }
  for (const file of ['titles.txt', 'titles-more.txt', 'titles-es.txt'])
    for (const line of read(file).trim().split('\n')) a.ok(jobs[line.split('|')[0]], line.slice(0, 60));
  a.match(read('LICENSE.txt'), /CC BY 4\.0/);
});
