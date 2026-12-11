# July 2024 — When Bangladesh Went Silent

Live: https://bd-july24.vercel.app

A public page about Bangladesh's July 2024 internet shutdown, told through
RIPE NCC's own routing measurements:

- **The film** — 96 seconds, one light per Bangladeshi IPv4 prefix RIPE RIS
  could see, hour by hour (247 hourly rows, 15–28 July 2024), holding four
  seconds of true silence at the darkest measured hour: 198 prefixes,
  18 July 2024, 16:00 UTC.
- **The live map** — Bangladesh now, fetched in the browser from RIPEstat,
  with a one-tap comparison to 18 July 2024.
- **The story** — a sourced timeline from the June 2024 quota ruling to
  5 August 2024, with the human toll shown as contested (UN Human Rights
  Office: as many as 1,400 killed; other counts differ).
- **The Watchtower** — `../bd198/watchtower.py`, also run every six hours
  by the GitHub Action in this repository.

Honest limits: RIPE RIS measures routing visibility, not people, traffic,
or causes. Light positions are illustrative; counts and timestamps are
measured. The lights are routes, not people.

Note: `index.html` is the site source. The film and poster are served from
Vercel and are not stored in this repository. The earlier address,
bd198.vercel.app, now redirects here; `bd198/watchtower.py` keeps its path
so the scheduled Action keeps working.
