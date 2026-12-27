// Turns a duty from the national list, written like an order ("Clean and test parts."), into a resume line in both tenses.
import { past } from '../public/resume/library.js';

const tidy = task =>
  task
    .replace(/\s+/g, ' ')
    .replace(/\s*\((?:e\.g|i\.e|such as|including)[^)]*\)/gi, '')
    .replace(/\.$/, '')
    .replace(
      /,? (?:such as|including|e\.g\.,?|as (?:needed|required|necessary|appropriate)|according to (?:established |standard )?procedures)\b[^]*$/i,
      '',
    )
    .trim();

/** `verbs` is every word a duty starts with. Returns { now, then }, or null when the line is too long or too odd. */
export function resumeLine(task, verbs, most = 118) {
  let s = tidy(task);
  // "when situations, such as rough air, come up" has more to say after the examples
  if (/such as|including/.test(task) && /\b(when|if|that|which|while)\b[^,]*$/.test(s) && !/such as|including/.test(s)) return null; // prettier-ignore
  // "lectures on topics such as..." says nothing once the examples are cut
  if (s.length < task.length - 1 && /\b(topics|duties|procedures|tasks|activities|items|factors|information|areas|methods|things|materials|equipment|services|issues|types|subjects|functions|records|data|conditions|problems|products|sources|systems|tools|forms|devices|situations|levels|characteristics|programs|agencies)$/.test(s)) return null; // prettier-ignore
  if (/[;:]|\bsuch \w+( \w+)? as\b|\bgreen\b|\bother duties\b|\bworkers\b.*\bworkers\b/i.test(s)) return null;
  // "Install, test, or repair" lists choices. A resume says what someone did, and people only tap what's true.
  const chain = s.match(/^((?:[A-Za-z-]+, )*[A-Za-z-]+,? )(or|and) ([a-z-]+)\b/);
  let open = 1; // how many words at the start are verbs in a row
  if (chain) {
    const words = (chain[1] + chain[3]).match(/[A-Za-z-]+/g);
    if (words.every(w => verbs.has(w.toLowerCase()))) {
      open = words.length;
      if (chain[2] === 'or') s = chain[1] + 'and ' + chain[3] + s.slice(chain[0].length);
    }
  }
  if (s.length > most || s.length < 28) return null;
  const parts = s.split(/([A-Za-z][A-Za-z'-]*)/); // words sit at the odd places
  const word = i => parts[i * 2 + 1];
  const count = (parts.length - 1) / 2;
  const then = [...parts];
  let from = 0;
  let purpose = false; // past "to clean", the verbs that follow belong to it
  let seen = 0;
  for (let i = 0; i < count; i++) {
    const w = word(i);
    const low = w.toLowerCase();
    if (low === 'and' || low === 'or') continue;
    if (seen < open) {
      seen++;
      then[i * 2 + 1] = past(w);
      continue;
    }
    if (/^(to|that|who|which|whether|if|when|how|can|will|may|must|should|by)$/.test(low)) {
      if (low !== 'to' || verbs.has(word(i + 1)?.toLowerCase())) [purpose, from] = [true, i];
      continue;
    }
    const extra = MORE.has(low);
    if ((!verbs.has(low) && !extra) || w !== low) continue;
    // Another verb of the same person: "..., and record the results"
    const joined = /^(and|or)$/.test(word(i - 1)) || /,\s*$/.test(parts[i * 2]);
    if (!joined) continue;
    if (purpose) {
      // "to check quality and notify staff" is fine as it is. Further from its "to", the verb may be the person's own.
      if (i - from > 5) return null;
      continue;
    }
    const next = word(i + 1) ?? '';
    const object = /^(the|a|an|their|its|all|any|new|them|it|with|for|on|to|out|up|down)$/.test(next) || /[^s]s$/.test(next); // prettier-ignore
    // When it could be a thing or an action, or part of a longer list of actions, leave the line out.
    if (extra || !object || NOUNS.has(low)) return null;
    then[i * 2 + 1] = past(w);
  }
  return { now: s, then: then.join('') };
}
// More verbs that turn up after "and" or "or". A line where one would need changing is left out.
const MORE = new Set(
  'account achieve adopt appeal assure attract broil cease certify counteract crochet decalcify decrypt defend deploy detail discover dissect divest drop edge evict float incubate interrogate invite launch minimize mitigate motivate petition pin prosecute prove pursue qualify readjust recapture reevaluate refinance refresh rehabilitate rehearse renegotiate reorder reroute restart rescale roast safeguard satisfy stage strain strengthen stuff tack twist uncouple understand undock vibrate wait wax withhold'.split(
    ' ',
  ),
);
// Words that are as often a thing as an action, so "and test results" isn't changed by mistake.
const NOUNS = new Set(
  'test record report plan schedule order program project process review design study research work service supply file cut form cover sample exercise position measure place set show support transport treat label market model grade guide guard hand drill feed finish fire frame groom heat land light load log machine map mark mold monitor network offer paint pattern permit photograph plant plate press price print pump purchase question reel release repair rent request result sand saw score seal search shape ship sign sketch sort space staff stain stock store strip tape taste tie tool trace track train transfer travel trim turn use view visit water weld wire audit budget call care check claim comfort comment contract control copy cure damage display document draft dress dye estimate exhibit experiment focus glue graph grease groups interview issue lay lead level line mail inventory document program function function signal market group input structure alert rule catch waste power cost credit fuel'.split(
    ' ',
  ),
);
