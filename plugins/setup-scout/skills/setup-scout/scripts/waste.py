#!/usr/bin/env python3
"""Waste measurement: transcripts -> categories with $, tokens, calls, time.
Usage: python -I waste.py [--days N] [--root DIR] [--json]
Read-only. Prices are assumed list prices ($/MTok in/out/cache-read/cache-write)."""
import json, sys, os, glob, re, time, argparse, collections
from datetime import datetime

P = {"opus": (5, 25, .5, 6.25), "sonnet": (3, 15, .3, 3.75), "haiku": (1, 5, .1, 1.25)}
POLL = re.compile(r"^\s*(gh (run|pr|issue) (view|list|checks|watch)|git (status|log|diff|fetch)|sleep\b|ls\b|cat\b|tail\b|head\b|echo\b)")
GAP_S = 1800

def fam(m):
    m = (m or "").lower()
    return next((k for k in P if k in m), "sonnet")

def cost(u, f):
    i, o, cr, cw = P[f]
    return (u.get("input_tokens", 0) * i + u.get("output_tokens", 0) * o
            + u.get("cache_read_input_tokens", 0) * cr
            + u.get("cache_creation_input_tokens", 0) * cw) / 1e6

def main():
    a = argparse.ArgumentParser()
    a.add_argument("--days", type=int, default=3)
    a.add_argument("--root", default=os.path.expanduser("~/.claude/projects"))
    a.add_argument("--json", action="store_true")
    a = a.parse_args()
    since = time.time() - a.days * 86400
    cat = collections.defaultdict(lambda: {"usd": 0.0, "calls": 0, "tokens": 0, "saving_usd": 0.0})
    seen, sessions = set(), {}
    reads = collections.Counter()
    for fp in glob.glob(os.path.join(a.root, "**", "*.jsonl"), recursive=True):
        if os.path.getmtime(fp) < since:
            continue
        sid = os.path.basename(fp)[:-6]
        last_ts = None
        for line in open(fp, encoding="utf-8", errors="replace"):
            try:
                d = json.loads(line)
            except Exception:
                continue
            ts = d.get("timestamp")
            if ts:
                try:
                    t = datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
                except Exception:
                    t = None
                if t and last_ts and t - last_ts > GAP_S:
                    c = cat["idle gaps >30 min (seconds, not $)"]
                    c["calls"] += 1; c["tokens"] += int(t - last_ts)
                if t:
                    last_ts = t
            m = d.get("message") or {}
            if d.get("type") != "assistant" or not m.get("usage"):
                continue
            mid = m.get("id") or d.get("uuid")
            if mid in seen:
                continue
            seen.add(mid)
            f = fam(m.get("model"))
            u = m["usage"]
            c_ = cost(u, f)
            tok = sum(u.get(k, 0) for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
            s = sessions.setdefault(sid, {"usd": 0.0, "calls": 0})
            s["usd"] += c_; s["calls"] += 1
            tools = [b for b in (m.get("content") or []) if isinstance(b, dict) and b.get("type") == "tool_use"]
            names = [b.get("name", "") for b in tools]
            cmds = [(b.get("input") or {}).get("command", "") for b in tools if b.get("name") in ("Bash", "PowerShell")]
            label = None
            if f == "opus" and tools and cmds and all(POLL.match(c) for c in cmds):
                label = "Opus doing mechanical polling/lookup Bash"
            elif f != "haiku" and cmds and all(POLL.match(c) for c in cmds):
                label = "Sonnet/Opus polling or lookup Bash (Haiku-able)"
            elif any(n == "Read" for n in names):
                for b in tools:
                    if b.get("name") == "Read":
                        reads[(sid, (b.get("input") or {}).get("file_path"))] += 1
            elif any("ci_wait" in n or n.endswith("wait_workers") or n.endswith("__workers") for n in names):
                label = "worker/CI checkups"
            if label:
                x = cat[label]; x["usd"] += c_; x["calls"] += 1; x["tokens"] += tok
                x["saving_usd"] += c_ - cost(u, "haiku")
            if f == "opus":
                x = cat["all Opus lines (context)"]; x["usd"] += c_; x["calls"] += 1; x["tokens"] += tok
                x["saving_usd"] += c_ - cost(u, "sonnet")
    rep = sum(n - 1 for n in reads.values() if n > 1)
    cat["repeated Read of same file in a session (calls)"]["calls"] = rep
    out = {"days": a.days, "sessions": len(sessions), "total_usd": round(sum(s["usd"] for s in sessions.values()), 2),
           "categories": {k: {kk: round(vv, 2) for kk, vv in v.items()} for k, v in cat.items()},
           "top_sessions": sorted(((k, round(v["usd"], 2), v["calls"]) for k, v in sessions.items()), key=lambda z: -z[1])[:10]}
    if a.json:
        print(json.dumps(out, indent=1)); return
    print(f"{out['sessions']} sessions, ${out['total_usd']} in {a.days} days")
    for k, v in sorted(out["categories"].items(), key=lambda z: -z[1]["usd"]):
        print(f"{k}: ${v['usd']} calls={v['calls']} tokens={v['tokens']} saving_if_cheaper=${v['saving_usd']}")
    for s in out["top_sessions"]:
        print("top", *s)

main()
