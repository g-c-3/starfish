#!/usr/bin/env python3
# contrast-check.py — WCAG contrast of the theme's text pairs in src/css/style.css, light and dark (Decision 624).
# Body text needs 4.5:1. Pairs: text, muted, brand and danger text on bg, surface and surface-2; button text on both gradient stops;
# text on a brand fill; each capture type's ink colour on bg, surface and surface-2 and on its own tint (14 and 16 percent, and 24 percent
# in the dark theme). Usage: python3 contrast-check.py [style.css]. Exit 1 on any pair below 4.5.
import re, sys

PATH = sys.argv[1] if len(sys.argv) > 1 else "src/css/style.css"
lines = open(PATH, encoding="utf-8").read().split("\n")


def block(sel):
    i = next(n for n, l in enumerate(lines) if l.startswith(sel))
    out = []
    while True:
        out.append(lines[i])
        if "}" in lines[i] and len(out) > 0 and (i > 0): break
        i += 1
    return "\n".join(out)


def tokens(b): return {k: v.strip() for k, v in re.findall(r"--([\w-]+)\s*:\s*([^;]+);", b)}


light = tokens(block(":root {"))
dark = {**light, **tokens(block(':root[data-theme="dark"] {'))}


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def lum(c):
    f = lambda v: v / 255 / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4
    r, g, b = map(f, c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a, b):
    la, lb = sorted((lum(rgb(a)), lum(rgb(b))), reverse=True)
    return (la + 0.05) / (lb + 0.05)


bad = 0
for name, T in (("light", light), ("dark", dark)):
    pairs = [(t, b) for b in ("bg", "surface", "surface-2") for t in ("fg", "muted", "brand-ink", "danger-ink")]
    pairs += [("brand-fg", "btn-1"), ("brand-fg", "btn-2"), ("on-brand", "brand")]
    for t, b in pairs:
        if t not in T or b not in T:
            print(f"{name}: token missing for {t} on {b}"); bad += 1; continue
        r = ratio(T[t], T[b])
        if r < 4.5:
            bad += 1
            print(f"FAIL {name}: {t} {T[t]} on {b} {T[b]} = {r:.2f}")
def rgb_any(v):
    v = v.strip()
    return rgb(v) if v.startswith("#") else tuple(float(x) for x in v.split(","))


def mix(fg, bg, a): return tuple(fg[i] * a + bg[i] * (1 - a) for i in range(3))


def ratio_rgb(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


for name, T, alphas in (("light", light, (0.14, 0.16)), ("dark", dark, (0.14, 0.16, 0.24))):
    for t in ("note", "voice", "image", "pdf", "reminder", "location", "money", "file", "explorer"):
        ink, tint = rgb_any(T[f"ink-{t}"]), rgb_any(T[f"type-{t}-rgb"])
        for b in ("bg", "surface", "surface-2"):
            bgc = rgb_any(T[b])
            cases = [("plain", bgc)] + [(f"tint {int(a * 100)}%", mix(tint, bgc, a)) for a in alphas]
            for label, under in cases:
                r = ratio_rgb(ink, under)
                if r < 4.5:
                    bad += 1
                    print(f"FAIL {name}: ink-{t} {T[f'ink-{t}']} on {b} {label} = {r:.2f}")
print("contrast: all pairs pass" if not bad else f"contrast: {bad} below 4.5")
sys.exit(1 if bad else 0)
