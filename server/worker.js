// Cloudflare runs this only for the addresses under "run_worker_first" in wrangler.jsonc. Every other page is a plain file.
import settings from '../public/community/settings.js';
import { people, tidy } from './people.js';
import { readSettings } from './tables.js';

const HOME = new URL(settings.address).hostname;

/** Is this another address for the same site? With denver.example.org as the site, that's example.org and www.example.org. */
export const elsewhere = (host, home = HOME) =>
  host !== home && (host === `www.${home}` || home.endsWith(`.${host.replace(/^www\./, '')}`));

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (elsewhere(url.hostname)) {
      url.hostname = HOME;
      return Response.redirect(url.href, 302); // not permanent, so example.org can become a list of cities one day
    }
    if (!url.pathname.includes('/api/')) return env.ASSETS.fetch(request);
    // The site's first home still has the key that sends email. It answers until RESEND_KEY is added here.
    if (env.FIRST_HOME && !env.RESEND_KEY) return env.FIRST_HOME.fetch(request);
    return people(request, env, ctx);
  },
  // Once a day: delete notes and reports older than 30 days.
  async scheduled(event, env) {
    await readSettings(env.PEOPLE); // makes the tables if nobody has visited yet
    await tidy(env.PEOPLE);
  },
};
