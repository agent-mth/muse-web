# bd198 — When Bangladesh Went Silent + the Watchtower

Live: https://bd198.vercel.app

198 is the number of Bangladeshi IPv4 prefixes the global routing system
could still see at the darkest hour of July 2024 (RIPE NCC RIS
measurements), down from about 6,595 two hours earlier.

## The Watchtower (run it yourself)

Pure Python standard library, no API key. Data: RIPEstat public API.

```bash
python3 watchtower.py now
python3 watchtower.py asn AS24389
python3 watchtower.py history --start 2024-07-15 --end 2024-07-28
python3 watchtower.py check --quiet-if-normal
```

- `now` — latest Bangladesh routing snapshot, saved with source URL and SHA-256
- `asn` — holder, announced space, RIS visibility for any ASN
- `history` — JSON + CSV evidence export for a date range
- `check` — compares latest routing visibility with a stored baseline;
  exit 0 normal, exit 2 on warning/critical drop

The same live check also runs in your browser at https://bd198.vercel.app
(the Watchtower section), directly against RIPEstat.

Honest limits: RIPE RIS measures routing visibility, not every person's
connectivity, traffic volume, or cause. API failures produce an explicit
error, never a false verdict.

Note: `index.html` is the site source; the film itself is served from
Vercel in parts and is not stored in this repository.

## GitHub Action

`bd198-watchtower.yml` in this folder is a ready GitHub Actions workflow:
manual runs from the Actions tab (with optional ASN input), plus a check
every 6 hours that fails — and notifies the repo owner — on a
warning/critical routing drop, saving evidence as an artifact.

It must live at `.github/workflows/bd198-watchtower.yml` to run. The
Muse GitHub App does not have workflows permission, so the repo owner
needs to add it there once (copy this file, or use the prefilled link M
provided in chat).

## Moved (December 2026)

The public site is now **https://bd-july24.vercel.app** (source in
`../bd-july24/`); bd198.vercel.app redirects there. This folder keeps
`watchtower.py` at its original path so the scheduled GitHub Action
continues to work unchanged.
