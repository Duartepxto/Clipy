"""Gera os SVG do logótipo Clipy (símbolo, wordmark, lockups, ícone).

Uso: python brand/scripts/build_logo.py
Requer: fonttools, brotli
"""
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "logo"
ICONS = ROOT / "icons"

CREAM = "#f2ede3"
CLIP = "#f1e7d0"
EYE = "#fff8ea"
INK = "#0f0e0c"
AMBER = "#ffb04d"

# ── Símbolo ──────────────────────────────────────────────────────────────
# O mesmo clipe do motor de partículas (Agent.dc.html, forma "clip"):
# três curvas em U, perna interior curta, olhos dentro da curva interior.
CLIP_PATH = (
    "M -20 28 L -20 -40 A 20 20 0 0 1 20 -40 L 20 50 "
    "A 25 25 0 0 1 -30 50 L -30 -50 A 34 34 0 0 1 38 -50 L 38 26"
)
STROKE = 13
# caixa do traço: x -36.5..44.5, y -90.5..81.5 → centro (4, -4.5)
CX, CY = 4, -4.5


def mark_group(color=CLIP, eye=EYE, scale=1.0, tx=0.0, ty=0.0, eyes=True):
    eyes_svg = ""
    if eyes:
        eyes_svg = (
            f'<rect x="-10" y="-47" width="7" height="12.5" rx="3.5" fill="{eye}"/>'
            f'<rect x="3" y="-47" width="7" height="12.5" rx="3.5" fill="{eye}"/>'
        )
    return (
        f'<g transform="translate({tx} {ty}) scale({scale}) translate({-CX} {-CY})">'
        f'<path d="{CLIP_PATH}" fill="none" stroke="{color}" stroke-width="{STROKE}" '
        f'stroke-linecap="round" stroke-linejoin="round"/>{eyes_svg}</g>'
    )


def svg(w, h, body, title):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'
    )


# ── Wordmark ─────────────────────────────────────────────────────────────
def wordmark_paths(text="clipy", weight=720, size=100.0):
    font = TTFont(ROOT / "fonts" / "BricolageGrotesque-latin.woff2")
    font = instantiateVariableFont(font, {"wght": weight, "opsz": 96})
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font["head"].unitsPerEm
    s = size / upm
    hmtx = font["hmtx"]
    x = 0.0
    parts = []
    tracking = -0.02 * upm
    for ch in text:
        name = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        gs[name].draw(TransformPen(pen, (s, 0, 0, -s, x * s, 0)))
        parts.append(pen.getCommands())
        x += hmtx[name][0] + tracking
    width = (x - tracking) * s
    asc = font["OS/2"].sTypoAscender * s
    xh = font["OS/2"].sxHeight * s
    desc = -font["OS/2"].sTypoDescender * s
    return " ".join(parts), width, asc, xh, desc


def main():
    OUT.mkdir(exist_ok=True)
    ICONS.mkdir(exist_ok=True)
    wm, ww, asc, xh, desc = wordmark_paths()

    # Símbolo isolado (claro e escuro)
    for name, col, eye in (("clipy-mark", CLIP, EYE), ("clipy-mark-ink", INK, INK)):
        body = mark_group(col, eye, scale=1.0, tx=100, ty=100)
        (OUT / f"{name}.svg").write_text(svg(200, 200, body, "Clipy"), encoding="utf-8")

    # Wordmark isolado
    pad = 4
    h = asc + desc + pad * 2
    for name, col in (("clipy-wordmark", CREAM), ("clipy-wordmark-ink", INK)):
        body = f'<path transform="translate({pad} {asc + pad})" d="{wm}" fill="{col}"/>'
        (OUT / f"{name}.svg").write_text(svg(round(ww + pad * 2), round(h), body, "Clipy"), encoding="utf-8")

    # Lockup horizontal: símbolo com a altura das ascendentes + 'clipy'
    mark_h = 172  # altura do traço do clipe
    ms = (asc * 1.12) / mark_h
    mw = 81 * ms
    gap = 22
    W = mw + gap + ww + pad * 2
    H = asc + desc + pad * 2
    base = asc + pad
    for name, col, mcol, eye in (
        ("clipy-lockup", CREAM, CLIP, EYE),
        ("clipy-lockup-ink", INK, INK, "#ffffff"),
    ):
        body = mark_group(mcol, eye, scale=ms, tx=pad + mw / 2, ty=base - asc * 0.52)
        body += f'<path transform="translate({pad + mw + gap} {base})" d="{wm}" fill="{col}"/>'
        (OUT / f"{name}.svg").write_text(svg(round(W), round(H), body, "Clipy"), encoding="utf-8")

    # Ícone de app: quadrado arredondado escuro, brilho âmbar, clipe ao centro
    icon = (
        '<defs>'
        '<radialGradient id="g" cx="50%" cy="58%" r="60%">'
        f'<stop offset="0" stop-color="{AMBER}" stop-opacity=".28"/>'
        f'<stop offset=".55" stop-color="{AMBER}" stop-opacity=".05"/>'
        f'<stop offset="1" stop-color="{AMBER}" stop-opacity="0"/></radialGradient>'
        '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#1d1c17"/><stop offset="1" stop-color="#0f0e0c"/></linearGradient>'
        '</defs>'
        '<rect x="0" y="0" width="1024" height="1024" rx="230" fill="url(#b)"/>'
        '<rect x="0" y="0" width="1024" height="1024" rx="230" fill="url(#g)"/>'
        '<rect x="6" y="6" width="1012" height="1012" rx="224" fill="none" stroke="#ffffff" stroke-opacity=".07" stroke-width="4"/>'
        '<ellipse cx="512" cy="872" rx="190" ry="26" fill="#000" opacity=".45"/>'
        + mark_group(CLIP, EYE, scale=3.9, tx=512, ty=505)
    )
    (ICONS / "clipy-icon.svg").write_text(svg(1024, 1024, icon, "Clipy"), encoding="utf-8")

    # Favicon simplificado (sem olhos, traço mais grosso para 16–32 px)
    fav = (
        f'<rect width="64" height="64" rx="14" fill="{INK}"/>'
        f'<g transform="translate(32 32) scale(.29) translate({-CX} {-CY})">'
        f'<path d="{CLIP_PATH}" fill="none" stroke="{CLIP}" stroke-width="18" stroke-linecap="round"/></g>'
    )
    (ICONS / "favicon.svg").write_text(svg(64, 64, fav, "Clipy"), encoding="utf-8")
    print("ok", round(ww), round(asc), round(xh), round(desc))


if __name__ == "__main__":
    main()
