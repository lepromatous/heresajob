# The Denver site

Notes for whoever runs [denver.heresajob.com](https://denver.heresajob.com/). Other communities can delete this file.

## How it runs

- **Every change is made here.** A push to `main` puts it online in about a minute, through the Cloudflare Worker named `heresajob`.
- `heresajob.com` and `www.heresajob.com` go to `denver.heresajob.com`. When there's a second city, they can become a list of cities. See `server/worker.js`.
- The database is `switchback-people`, from the site's first name. The name isn't shown anywhere, and renaming it would mean moving everything in it.
- The reviewer's key is in the database's `settings` table.
- To close People without a new version, set `open` to `no` in that same table.

## The move from the first address

The site began as Switchback, at timothywiemken.com/switchback. That address now forwards here, private links included. A browser keeps saved lists and resumes under the address they were saved at, so the old page packs them up and `public/moved/` unpacks them here. The old copy is deleted only after the new one is saved.

## Keeping it at $0

- GitHub: this repository is public, so collecting has no limit. If it's ever made private, the limit is 2,000 free minutes a month, and the worst possible month is about 1,980.
- Cloudflare: the free plan allows 100,000 requests a day that run code. Opening the site uses one, and so does each thing done in People. Job searches, resumes and everything else use none.
- Resend: the free plan stops at 100 emails a day. The site stops itself at 90.
- No paid artificial intelligence is used anywhere.

## Good to know

- `history/last-run.txt` holds the log of the latest run. `history/closed.csv` gets a line whenever a posting disappears: employer, kind of work and days open. Postings still open are in `history/seen.json`.
- UCHealth, HCA Healthcare (HealthONE), Children’s Hospital Colorado, Boulder Community Health, National Jewish Health and other metro healthcare systems refresh once per Denver day through [Waypoint’s public API](https://jobs.waypointrecruit.com/developers). The collector checks the employer and application address, keeps local openings in all occupations, and links directly to each hospital’s posting. If the feed fails, the existing retention rules keep the previous listings temporarily. The National Labor Exchange is still available for additional searches.
- Kroger (King Soopers), Home Depot, Lowe's, FlexJobs and Built In Colorado tell collectors to stay out, so the site links to those instead.
- In `employers.json`, `"many": true` marks an employer that hires in many states, `"multi": true` one that posts a job in several cities at once, `"home": true` keeps its nationwide jobs too, and `"field"` (`bio`, `tech`, `space`, `legal`) also lists every job there under that kind of work.
- `public/helpers.js` has the price, links and steps for each AI app, checked December 25, 2026.
