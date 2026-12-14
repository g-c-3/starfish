#!/usr/bin/env python3
# a11y-check.py — static accessibility check of src/index.html (Decision 623): every control has a name (text, aria-label,
# aria-labelledby, title, a wrapping or `for` label, or a placeholder), every aria-labelledby target exists, no id repeats,
# every dialog is named. Controls whose text JavaScript writes are listed in DYNAMIC. Usage: python3 a11y-check.py [index.html]
import collections, re, sys
from html.parser import HTMLParser

PATH = sys.argv[1] if len(sys.argv) > 1 else "src/index.html"
DYNAMIC = {'mf-cur-btn', 'mf-method-btn', 'mf-account-btn', 'mf-link-btn', 'mf-from-btn', 'acct-only', 'lim-cancel-btn', 'lim-save-btn', 'closed-close-btn', 'pick-cancel-btn', 'upc-close-btn', 'aa-cur-btn', 'mset-closed-tile', 'mset-upc-tile', "yesno-extra-btn"}  # text set by script
src = open(PATH, encoding="utf-8").read()


class P(HTMLParser):
    def __init__(s):
        super().__init__()
        s.stack, s.items, s.for_ids, s.ids, s.dialogs = [], [], set(), [], []

    def handle_starttag(s, tag, a):
        a = dict(a)
        if a.get("id"): s.ids.append(a["id"])
        if tag == "label":
            if a.get("for"): s.for_ids.add(a["for"])
            s.stack.append({"tag": "label", "text": "", "a": a, "line": s.getpos()[0], "wrap": True})
        if a.get("role") == "dialog": s.dialogs.append((s.getpos()[0], a))
        interactive = tag in ("button", "a", "select", "textarea", "summary") or a.get("role") in ("button", "switch", "tab", "menuitem") or (tag == "input" and a.get("type") != "hidden")
        if interactive:
            it = {"tag": tag, "text": "", "a": a, "line": s.getpos()[0], "wrap": False}
            s.items.append(it)
            if tag != "input": s.stack.append(it)
            else: it["in_label"] = any(x["tag"] == "label" for x in s.stack)

    def handle_data(s, d):
        for x in s.stack: x["text"] += d

    def handle_endtag(s, tag):
        for i in range(len(s.stack) - 1, -1, -1):
            if s.stack[i]["tag"] == tag:
                done = s.stack[i:]
                del s.stack[i:]
                if tag == "label":
                    for it in s.items:
                        if it["tag"] == "input" and it.get("in_label") and it["line"] >= done[0]["line"] and done[0]["text"].strip(): it["wrapped_text"] = True
                break


p = P()
p.feed(src)
bad = []
for it in p.items:
    a = it["a"]
    named = (it["text"].strip() or a.get("aria-label") or a.get("aria-labelledby") or a.get("title") or a.get("id") in p.for_ids
             or it.get("wrapped_text") or (it["tag"] == "input" and a.get("placeholder")) or a.get("id") in DYNAMIC)
    if not named: bad.append(it)
dups = [k for k, v in collections.Counter(p.ids).items() if v > 1]
missing = [r for m in re.findall(r'aria-labelledby="([^"]+)"', src) for r in m.split() if r not in p.ids]
unnamed_dialogs = [(ln, a.get("id")) for ln, a in p.dialogs if not (a.get("aria-label") or a.get("aria-labelledby"))]
print(f"controls {len(p.items)}, without a name {len(bad)}, repeated ids {len(dups)}, missing labelledby targets {len(missing)}, unnamed dialogs {len(unnamed_dialogs)}")
for it in bad: print("  no name:", it["line"], it["tag"], it["a"].get("id"))
for d in dups: print("  repeated id:", d)
for m in missing: print("  missing target:", m)
for d in unnamed_dialogs: print("  unnamed dialog:", d)
sys.exit(1 if (bad or dups or missing or unnamed_dialogs) else 0)
