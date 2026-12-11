#!/usr/bin/env python3
"""Bangladesh Watchtower — a small, keyless routing observatory.

Data: RIPE NCC RIPEstat public Data API (RIS observations). No paid keys,
no scraping, no private data. Timestamps are as returned by RIPEstat (UTC).
RIPEstat sometimes averages adjacent observations, so counts can end in .5;
this tool preserves those values rather than rounding evidence away.

Examples:
  python3 tool/watchtower.py now
  python3 tool/watchtower.py asn AS24389
  python3 tool/watchtower.py history --start 2024-07-15 --end 2024-07-28
  python3 tool/watchtower.py check --quiet-if-normal
"""
import argparse, csv, datetime as dt, hashlib, json, statistics, sys
import urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
BASE = "https://stat.ripe.net/data"

def now_utc():
    return dt.datetime.now(dt.timezone.utc)

def fetch(endpoint, **params):
    url = f"{BASE}/{endpoint}/data.json?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "bangladesh-watchtower/1.0 (personal research; RIPEstat public API)"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
    except (urllib.error.URLError, TimeoutError) as e:
        raise SystemExit(f"ERROR: could not reach RIPEstat ({e}).\nURL: {url}\nNo verdict was produced; this is an API/network failure, not evidence about Bangladesh.")
    try:
        doc = json.loads(raw)
    except json.JSONDecodeError:
        raise SystemExit(f"ERROR: RIPEstat returned non-JSON.\nURL: {url}")
    if doc.get("status") != "ok":
        raise SystemExit(f"ERROR: RIPEstat status={doc.get('status')!r} messages={doc.get('messages')}\nURL: {url}")
    return url, raw, doc

def rows_from(doc):
    rows = []
    for s in doc.get("data", {}).get("stats", []):
        t = (s.get("timeline") or [{}])[0]
        rows.append({
            "starttime_utc": t.get("starttime"), "endtime_utc": t.get("endtime"),
            "v4_prefixes_ris": s.get("v4_prefixes_ris"),
            "v6_prefixes_ris": s.get("v6_prefixes_ris"),
            "asns_ris": s.get("asns_ris"), "asns_stats": s.get("asns_stats"),
        })
    return [r for r in rows if r["starttime_utc"] and r["v4_prefixes_ris"] is not None]

def country_series(start, end, resource="BD"):
    url, raw, doc = fetch("country-resource-stats", resource=resource, starttime=start, endtime=end)
    rows = rows_from(doc)
    if not rows:
        raise SystemExit(f"ERROR: RIPEstat returned no rows for {resource} {start}..{end}.\nURL: {url}")
    return url, raw, doc, rows

def recent(days=7):
    end = now_utc(); start = end - dt.timedelta(days=days)
    fmt = "%Y-%m-%dT%H:00:00"
    return country_series(start.strftime(fmt), end.strftime(fmt))

def fmt_n(x):
    return f"{x:,.1f}".rstrip("0").rstrip(".") if isinstance(x, (int, float)) else str(x)

def save_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n")
    return path

def cmd_now(args):
    url, raw, doc, rows = recent(7)
    r = rows[-1]; retrieved = now_utc().isoformat()
    snap = {"retrieved_at_utc": retrieved, "source_url": url, "source": "RIPEstat country-resource-stats (RIS)",
            "resolution": doc["data"].get("resolution"), "latest": r,
            "sha256_of_api_response": hashlib.sha256(raw).hexdigest()}
    p = save_json(DATA / "snapshots" / f"bd-{r['starttime_utc'].replace(':','')}.json", snap)
    print("BANGLADESH — LATEST ROUTING SNAPSHOT (RIPEstat / RIS)")
    print(f"Observed:        {r['starttime_utc']} UTC  (API lag is normal; this is the latest returned row)")
    print(f"IPv4 prefixes:   {fmt_n(r['v4_prefixes_ris'])}")
    print(f"IPv6 prefixes:   {fmt_n(r['v6_prefixes_ris'])}")
    print(f"ASNs seen (RIS): {fmt_n(r['asns_ris'])}")
    print(f"Retrieved:       {retrieved}")
    print(f"Source:          {url}")
    print(f"Saved:           {p}")
    return 0

def cmd_asn(args):
    asn = args.asn.upper()
    if not asn.startswith("AS"): asn = "AS" + asn
    u1, raw1, ov = fetch("as-overview", resource=asn)
    u2, raw2, rs = fetch("routing-status", resource=asn)
    o, d = ov["data"], rs["data"]
    out = {"retrieved_at_utc": now_utc().isoformat(), "asn": asn,
           "source_urls": [u1, u2], "as_overview": o, "routing_status": d,
           "sha256": {u1: hashlib.sha256(raw1).hexdigest(), u2: hashlib.sha256(raw2).hexdigest()}}
    p = save_json(DATA / "snapshots" / f"{asn}-{now_utc().strftime('%Y%m%dT%H%M%SZ')}.json", out)
    print(f"{asn} — {o.get('holder','holder not returned')}")
    print(f"Announced:       {o.get('announced')}")
    sp = d.get("announced_space", {})
    print(f"IPv4 prefixes:   {sp.get('v4',{}).get('prefixes')}  ({fmt_n(sp.get('v4',{}).get('ips'))} IPs)")
    print(f"IPv6 prefixes:   {sp.get('v6',{}).get('prefixes')}")
    v = d.get("visibility", {})
    print(f"RIS visibility:  v4 {v.get('v4',{}).get('ris_peers_seeing')}/{v.get('v4',{}).get('total_ris_peers')} peers · v6 {v.get('v6',{}).get('ris_peers_seeing')}/{v.get('v6',{}).get('total_ris_peers')} peers")
    print(f"Neighbours:      {d.get('observed_neighbours')}   Query time: {d.get('query_time')} UTC")
    print(f"Last seen:       {d.get('last_seen')}")
    print(f"Sources:         {u1}\n                 {u2}")
    print(f"Saved:           {p}")
    return 0

def norm_date(s, end=False):
    return s if "T" in s else s + "T00:00:00"

def cmd_history(args):
    start, end = norm_date(args.start), norm_date(args.end)
    url, raw, doc, rows = country_series(start, end, args.resource.upper())
    retrieved = now_utc().isoformat()
    stem = f"{args.resource.lower()}-{args.start[:10]}_to_{args.end[:10]}"
    evidence = {"retrieved_at_utc": retrieved, "source_url": url,
                "source": "RIPE NCC RIPEstat country-resource-stats (RIS observations)",
                "resource": args.resource.upper(), "requested_start": start, "requested_end": end,
                "resolution": doc["data"].get("resolution"), "row_count": len(rows),
                "sha256_of_api_response": hashlib.sha256(raw).hexdigest(),
                "note": "Counts ending .5 are RIPEstat averages of adjacent observations, preserved as returned.",
                "rows": rows}
    jp = save_json(DATA / f"{stem}.json", evidence)
    cp = DATA / f"{stem}.csv"; cp.parent.mkdir(parents=True, exist_ok=True)
    with cp.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    lo = min(rows, key=lambda r: r["v4_prefixes_ris"]); hi = max(rows, key=lambda r: r["v4_prefixes_ris"])
    print(f"{len(rows)} rows · resolution {doc['data'].get('resolution')} · {rows[0]['starttime_utc']} → {rows[-1]['starttime_utc']} UTC")
    print(f"IPv4 prefixes  high {fmt_n(hi['v4_prefixes_ris'])} at {hi['starttime_utc']} · low {fmt_n(lo['v4_prefixes_ris'])} at {lo['starttime_utc']}")
    print(f"JSON evidence: {jp}\nCSV:           {cp}")
    print(f"Source:        {url}\nSHA-256 (API response): {evidence['sha256_of_api_response']}")
    return 0

def cmd_check(args):
    """Compare latest row with a stored baseline.

    If no baseline exists, one is built from the median of the returned
    rows before the latest day, then stored. Exit 0 normal, 2 anomaly.
    Thresholds are deliberately coarse routing-visibility alarms, not a
    claim that users are online/offline: RIS sees announcements, not people.
    """
    url, raw, doc, rows = recent(14)
    latest = rows[-1]; bp = DATA / "baseline.json"
    if bp.exists() and not args.reset_baseline:
        base = json.loads(bp.read_text())
    else:
        prior = rows[:-24] if len(rows) > 48 else rows[:-1]
        base = {"created_at_utc": now_utc().isoformat(), "source_url": url,
                "method": "median of RIPEstat rows in the 14-day window before the last 24 returned rows",
                "rows_used": len(prior),
                **{k: statistics.median(r[k] for r in prior) for k in ("v4_prefixes_ris","v6_prefixes_ris","asns_ris")}}
        save_json(bp, base)
    changes = {k: (latest[k] / base[k] - 1) * 100 for k in ("v4_prefixes_ris","v6_prefixes_ris","asns_ris")}
    worst = min(changes["v4_prefixes_ris"], changes["asns_ris"])
    verdict = "CRITICAL" if worst <= -30 else "WARNING" if worst <= -10 else "NORMAL"
    record = {"checked_at_utc": now_utc().isoformat(), "verdict": verdict, "latest": latest,
              "baseline": base, "change_percent": changes, "source_url": url}
    save_json(DATA / "last-check.json", record)
    if verdict == "NORMAL" and args.quiet_if_normal:
        return 0
    print(f"{verdict}: Bangladesh routing visibility at {latest['starttime_utc']} UTC — "
          f"IPv4 {fmt_n(latest['v4_prefixes_ris'])} ({changes['v4_prefixes_ris']:+.1f}% vs baseline {fmt_n(base['v4_prefixes_ris'])}), "
          f"ASNs {fmt_n(latest['asns_ris'])} ({changes['asns_ris']:+.1f}%), IPv6 {fmt_n(latest['v6_prefixes_ris'])} ({changes['v6_prefixes_ris']:+.1f}%).")
    if verdict != "NORMAL":
        print("Meaning: far fewer Bangladeshi routes are visible to RIPE RIS than baseline. Confirm with a second source before drawing conclusions about cause or user impact.")
        print(f"Source: {url}")
    return 0 if verdict == "NORMAL" else 2

def main():
    p = argparse.ArgumentParser(description="Bangladesh Watchtower — RIPEstat routing observatory (no keys)")
    s = p.add_subparsers(dest="cmd", required=True)
    s.add_parser("now", help="latest Bangladesh routing snapshot")
    a = s.add_parser("asn", help="holder + routing status for an ASN"); a.add_argument("asn")
    for name in ("history", "replay-data"):
        h = s.add_parser(name, help="export JSON+CSV evidence for a date range")
        h.add_argument("--start", required=True); h.add_argument("--end", required=True); h.add_argument("--resource", default="BD")
    c = s.add_parser("check", help="compare latest vs stored baseline (exit 2 on anomaly)")
    c.add_argument("--quiet-if-normal", action="store_true"); c.add_argument("--reset-baseline", action="store_true")
    args = p.parse_args()
    return {"now": cmd_now, "asn": cmd_asn, "history": cmd_history, "replay-data": cmd_history, "check": cmd_check}[args.cmd](args)

if __name__ == "__main__":
    sys.exit(main())
