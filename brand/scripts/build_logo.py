"""Gera os SVG do logótipo Clipy (símbolo, wordmark, lockups, ícones, construção).

O símbolo é um clipe a sério: proporções de um clipe Gem (arame fino,
comprimento ≈ 3,6 × largura, duas voltas numa ponta e uma na outra, a
perna interior acaba a meio). Há duas versões:
  - "real": arame metálico com brilho e sombra (ícone de app, hero, site)
  - "plana": um só traço, para tamanhos pequenos e uma cor

Uso: python brand/scripts/build_logo.py   (requer fonttools, brotli)
"""
import math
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

# ── Geometria do clipe (eixo do arame) ───────────────────────────────────
# x: perna exterior esquerda -42 · interior esquerda -27 · interior direita 27
#    · exterior direita 42 (15 de eixo a eixo = arame 8 + folga 7)
# y: centro das voltas de cima em 0, volta de baixo em 250
WIRE = 8.0
CLIP_PATH = (
    "M -27 190 L -27 0 A 27 27 0 0 1 27 0 L 27 250 "
    "A 34.5 34.5 0 0 1 -42 250 L -42 0 A 42 42 0 0 1 42 0 L 42 165"
)
# caixa do arame: x -46..46, y -46..288.5
CX, CY = 0.0, 121.25
H = 334.5
W = 92.0

# olhos: a espreitar dentro da volta interior
EYES = [(-14.5, 26, 9, 17), (5.5, 26, 9, 17)]


def eyes_svg(color):
    return "".join(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{w / 2}" fill="{color}"/>' for x, y, w, h in EYES)


def expressive_eyes(look=(1.6, 1.2)):
    """Olhos de personagem: ovais brancos com pupila a olhar para o lado.
    Sem sobrancelhas — a expressão vem só do olhar."""
    out = ""
    for cx in (-9.5, 9.5):
        cy = 36
        out += f'<ellipse cx="{cx + 0.6}" cy="{cy + 1.4}" rx="8.4" ry="11.4" fill="#000" fill-opacity=".35"/>'
        out += f'<ellipse cx="{cx}" cy="{cy}" rx="8" ry="11" fill="#fbf8f1" stroke="#8f939a" stroke-width=".8"/>'
        out += f'<circle cx="{cx + 2.2 + look[0]}" cy="{cy + 2 + look[1]}" r="4.2" fill="#15130f"/>'
        out += f'<circle cx="{cx + 3.6 + look[0]}" cy="{cy + 0.4 + look[1]}" r="1.3" fill="#fff"/>'
    return out


def flat_clip(color=CLIP, eye=EYE, scale=1.0, tx=0.0, ty=0.0, wire=WIRE + 1.5, eyes=True, rot=0.0):
    """Versão plana: um traço de cor única."""
    return (
        f'<g transform="translate({tx} {ty}) rotate({rot}) scale({scale}) translate({-CX} {-CY})">'
        f'<path d="{CLIP_PATH}" fill="none" stroke="{color}" stroke-width="{wire}" stroke-linecap="round" stroke-linejoin="round"/>'
        f'{eyes_svg(eye) if eyes else ""}</g>'
    )


# ── Clipe em partículas (o mesmo motor visual da app) ─────────────────────
GEOM = [  # eixo do arame: ('line', p0, p1) | ('arc', centro, raio, a0, a1)
    ("line", (-27, 190), (-27, 0)),
    ("arc", (0, 0), 27, math.pi, 2 * math.pi),
    ("line", (27, 0), (27, 250)),
    ("arc", (-7.5, 250), 34.5, 0, math.pi),
    ("line", (-42, 250), (-42, 0)),
    ("arc", (0, 0), 42, math.pi, 2 * math.pi),
    ("line", (42, 0), (42, 165)),
]
LIGHT = (-0.5, -0.6, 0.62)
STEEL_DARK, STEEL_LIGHT = (92, 95, 101), (255, 253, 248)


def _norm(v):
    m = math.sqrt(sum(a * a for a in v))
    return tuple(a / m for a in v)


def particle_clip(scale=1.0, tx=0.0, ty=0.0, rot=0.0, eyes=True, dust=True, dot=1.7, seed=7, look=(1.6, 1.2)):
    """Clipe Gem feito de partículas: um tubo de pontos iluminados de cima
    à esquerda, pontos soltos a desfazer-se nas bordas, olhos em pontos."""
    import random
    rnd = random.Random(seed)
    L = _norm(LIGHT)
    Hh = _norm((L[0], L[1], L[2] + 1))
    r = WIRE / 2
    pts = []  # (x, y, z, brilho)
    for seg in GEOM:
        if seg[0] == "line":
            (x0, y0), (x1, y1) = seg[1], seg[2]
            n = int(math.hypot(x1 - x0, y1 - y0) / 1.9)
            samples = [((x0 + (x1 - x0) * i / n), (y0 + (y1 - y0) * i / n), (x1 - x0), (y1 - y0)) for i in range(n)]
        else:
            (cx, cy), rad, a0, a1 = seg[1], seg[2], seg[3], seg[4]
            n = int(abs(a1 - a0) * rad / 1.9)
            samples = []
            for i in range(n):
                a = a0 + (a1 - a0) * i / n
                samples.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad, -math.sin(a) * (a1 - a0), math.cos(a) * (a1 - a0)))
        for j, (x, y, dx, dy) in enumerate(samples):
            m = math.hypot(dx, dy) or 1
            tx_, ty_ = dx / m, dy / m
            nx, ny = -ty_, tx_
            for k in range(9):
                a = k / 9 * 2 * math.pi + j * 2.39996
                c, s = math.cos(a), math.sin(a)
                N = (nx * c, ny * c, s)
                lit = max(0.0, N[0] * L[0] + N[1] * L[1] + N[2] * L[2])
                spec = max(0.0, N[0] * Hh[0] + N[1] * Hh[1] + N[2] * Hh[2]) ** 22
                rim = (1 - abs(N[2])) ** 3
                b = 0.2 + 0.68 * lit + 0.8 * spec + 0.25 * rim
                px, py, pz = x + nx * r * c, y + ny * r * c, r * s
                if rnd.random() > 0.8:  # algumas partículas soltam-se do arame
                    w = r * (0.4 + rnd.random() * 1.1)
                    px += (rnd.random() - 0.5) * 2 * w + nx * c * w
                    py += (rnd.random() - 0.5) * 2 * w + ny * c * w
                    b *= 0.6
                pts.append((px, py, pz, b))
    pts.sort(key=lambda p: p[2])
    levels = 7
    groups = [[] for _ in range(levels)]
    for px, py, pz, b in pts:
        if pz < -r * 0.55:
            continue  # parte de trás do arame, tapada
        lv = max(0, min(levels - 1, int(b * levels)))
        s = dot * (0.8 + 0.25 * (pz / r + 1) / 2)
        groups[lv].append(f"M{px - s / 2:.1f} {py - s / 2:.1f}h{s:.2f}v{s:.2f}h{-s:.2f}z")
    body = ""
    for lv, g in enumerate(groups):
        if not g:
            continue
        t = lv / (levels - 1)
        col = tuple(round(STEEL_DARK[i] + (STEEL_LIGHT[i] - STEEL_DARK[i]) * t) for i in range(3))
        body += f'<path fill="rgb{col}" d="{"".join(g)}"/>'
    if dust:
        d = []
        for _ in range(70):
            a = rnd.random() * 2 * math.pi
            rr = 60 + rnd.random() * 70
            x, y = math.cos(a) * rr * 0.75, CY + math.sin(a) * rr * 1.9
            s = 0.8 + rnd.random() * 1.8
            d.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{s:.1f}" height="{s:.1f}" fill="#f1e7d0" fill-opacity="{0.08 + rnd.random() * 0.35:.2f}"/>')
        body = "".join(d) + body
    if eyes:
        step = 1.55
        sclera, pupil, shine = [], [], []
        for ex in (-9.5, 9.5):
            ey = 36
            gy = -12.0
            while gy <= 12:
                gx = -9.0
                while gx <= 9:
                    if (gx / 8.2) ** 2 + (gy / 11.2) ** 2 <= 1:
                        X, Y = ex + gx, ey + gy
                        dpx, dpy = X - (ex + 2.2 + look[0]), Y - (ey + 2 + look[1])
                        dsh = math.hypot(X - (ex + 3.6 + look[0]), Y - (ey + 0.4 + look[1]))
                        cell = f"M{X - 0.65:.1f} {Y - 0.65:.1f}h1.3v1.3h-1.3z"
                        if dsh < 1.5:
                            shine.append(cell)
                        elif math.hypot(dpx, dpy) < 4.4:
                            pupil.append(cell)
                        else:
                            sclera.append(cell)
                    gx += step
                gy += step
        body += f'<path fill="#fbf8f1" d="{"".join(sclera)}"/><path fill="#15130f" d="{"".join(pupil)}"/><path fill="#fff" d="{"".join(shine)}"/>'
    return f'<g transform="translate({tx} {ty}) rotate({rot}) scale({scale}) translate({-CX} {-CY})">{body}</g>'


def real_clip(uid: str, scale=1.0, tx=0.0, ty=0.0, rot=0.0, eyes=True, shadow=True):
    """Versão real: arame de aço com luz de cima à esquerda."""
    w = WIRE
    off = w * 0.16
    defs = (
        f'<linearGradient id="steel{uid}" gradientUnits="userSpaceOnUse" x1="-46" y1="-46" x2="46" y2="288">'
        '<stop offset="0" stop-color="#fbf8f1"/><stop offset=".22" stop-color="#cfd1d3"/>'
        '<stop offset=".48" stop-color="#f3f0ea"/><stop offset=".72" stop-color="#9ea2a7"/>'
        '<stop offset="1" stop-color="#e6e2da"/></linearGradient>'
        f'<filter id="blur{uid}" x="-30%" y="-10%" width="160%" height="130%"><feGaussianBlur stdDeviation="{w * 0.9}"/></filter>'
    )
    p = CLIP_PATH
    body = ""
    if shadow:
        body += (f'<path d="{p}" transform="translate({w * 0.9} {w * 1.6})" fill="none" stroke="#000" stroke-opacity=".55" '
                 f'stroke-width="{w}" stroke-linecap="round" filter="url(#blur{uid})"/>')
    body += (
        f'<path d="{p}" fill="none" stroke="#6f737a" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="{p}" fill="none" stroke="url(#steel{uid})" stroke-width="{w * 0.82}" stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="{p}" transform="translate({off} {off})" fill="none" stroke="#4a4e55" stroke-opacity=".38" stroke-width="{w * 0.28}" stroke-linecap="round"/>'
        f'<path d="{p}" transform="translate({-off} {-off})" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="{w * 0.2}" stroke-linecap="round"/>'
    )
    if eyes:
        body += expressive_eyes()
    return defs, f'<g transform="translate({tx} {ty}) rotate({rot}) scale({scale}) translate({-CX} {-CY})">{body}</g>'


def squircle(size: float, inset: float, n: float = 5.0) -> str:
    """Superelipse (|x|^n + |y|^n = 1), a forma dos ícones de app modernos."""
    c, r = size / 2, size / 2 - inset
    pts = []
    for i in range(360):
        t = 2 * math.pi * i / 360
        ct, st = math.cos(t), math.sin(t)
        pts.append((c + r * math.copysign(abs(ct) ** (2 / n), ct), c + r * math.copysign(abs(st) ** (2 / n), st)))
    return "M " + " L ".join(f"{x:.2f} {y:.2f}" for x, y in pts) + " Z"


def svg(w, h, body, title, defs=""):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'role="img" aria-label="{title}"><title>{title}</title>{f"<defs>{defs}</defs>" if defs else ""}{body}</svg>\n'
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

    # Símbolo isolado: real, plano claro e plano escuro
    (OUT / "clipy-mark.svg").write_text(svg(200, 200, particle_clip(0.56, 100, 100, dot=1.8), "Clipy"), encoding="utf-8")
    d, b = real_clip("m", scale=0.56, tx=100, ty=100, rot=0)
    (OUT / "clipy-mark-solid.svg").write_text(svg(200, 200, b, "Clipy", d), encoding="utf-8")
    (OUT / "clipy-mark-flat.svg").write_text(svg(200, 200, flat_clip(CLIP, INK, 0.56, 100, 100), "Clipy"), encoding="utf-8")
    (OUT / "clipy-mark-ink.svg").write_text(svg(200, 200, flat_clip(INK, CREAM, 0.56, 100, 100), "Clipy"), encoding="utf-8")

    # Wordmark isolado
    pad = 4
    hgt = asc + desc + pad * 2
    for name, col in (("clipy-wordmark", CREAM), ("clipy-wordmark-ink", INK)):
        body = f'<path transform="translate({pad} {asc + pad})" d="{wm}" fill="{col}"/>'
        (OUT / f"{name}.svg").write_text(svg(round(ww + pad * 2), round(hgt), body, "Clipy"), encoding="utf-8")

    # Lockup: clipe real ligeiramente inclinado + 'clipy'
    ms = (asc + desc * 0.6) / H
    mw = W * ms * 1.25
    gap = 18
    Wl = mw + gap + ww + pad * 2
    Hl = asc + desc + pad * 2
    base = asc + pad
    cx, cy = pad + mw / 2, pad + (asc + desc * 0.6) / 2
    body = particle_clip(ms, cx, cy, rot=-10, dust=False, dot=2.2) + f'<path transform="translate({pad + mw + gap} {base})" d="{wm}" fill="{CREAM}"/>'
    (OUT / "clipy-lockup.svg").write_text(svg(round(Wl), round(Hl), body, "Clipy", d), encoding="utf-8")
    body = flat_clip(INK, "#ffffff", ms, cx, cy, rot=-10) + f'<path transform="translate({pad + mw + gap} {base})" d="{wm}" fill="{INK}"/>'
    (OUT / "clipy-lockup-ink.svg").write_text(svg(round(Wl), round(Hl), body, "Clipy"), encoding="utf-8")

    # Ícones de app em superelipse: o clipe real inclinado sobre a "secretária"
    def app_icon(inset: float, shadow: bool):
        shape = squircle(1024, inset)
        k = (1024 - 2 * inset) / 1024
        clip = particle_clip(2.35 * k, 520, 500, rot=-16, dot=1.6)
        defs = (
            '<radialGradient id="g" cx="50%" cy="45%" r="62%">'
            f'<stop offset="0" stop-color="{AMBER}" stop-opacity=".22"/>'
            f'<stop offset=".6" stop-color="{AMBER}" stop-opacity=".04"/>'
            f'<stop offset="1" stop-color="{AMBER}" stop-opacity="0"/></radialGradient>'
            '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#25221c"/><stop offset="1" stop-color="#0d0c0a"/></linearGradient>'
            '<linearGradient id="hl" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>'
            '<filter id="s" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur stdDeviation="16"/></filter>'
            f'<clipPath id="c"><path d="{shape}"/></clipPath>'
        )
        body = (
            (f'<path d="{shape}" transform="translate(0 14)" fill="#000" opacity=".45" filter="url(#s)"/>' if shadow else '')
            + f'<path d="{shape}" fill="url(#b)"/>'
            + f'<path d="{shape}" fill="url(#g)"/>'
            + f'<g clip-path="url(#c)">{clip}</g>'
            + f'<path d="{shape}" fill="none" stroke="url(#hl)" stroke-width="3"/>'
        )
        return defs, body

    d, b = app_icon(0, False)
    (ICONS / "clipy-icon.svg").write_text(svg(1024, 1024, b, "Clipy", d), encoding="utf-8")
    d, b = app_icon(100, True)
    (ICONS / "clipy-icon-mac.svg").write_text(svg(1024, 1024, b, "Clipy", d), encoding="utf-8")

    # Favicon / tamanhos pequenos: clipe compacto com mais folga entre fios
    small = (
        "M -10 130 L -10 0 A 10 10 0 0 1 10 0 L 10 175 "
        "A 23 23 0 0 1 -36 175 L -36 0 A 36 36 0 0 1 36 0 L 36 120"
    )
    fav = (
        f'<rect width="64" height="64" rx="15" fill="{INK}"/>'
        f'<g transform="translate(32 32.5) rotate(-12) scale(.235) translate(0 -81.5)">'
        f'<path d="{small}" fill="none" stroke="{CLIP}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></g>'
    )
    (ICONS / "favicon.svg").write_text(svg(64, 64, fav, "Clipy"), encoding="utf-8")

    # Desenho de construção
    gl = "".join(f'<line x1="{i}" y1="0" x2="{i}" y2="720" stroke="#1d1c17"/><line x1="0" y1="{i}" x2="720" y2="{i}" stroke="#1d1c17"/>' for i in range(0, 721, 24))
    s = 1.75
    g = (
        f'<g transform="translate(360 360) scale({s}) translate({-CX} {-CY})">'
        f'<path d="{CLIP_PATH}" fill="none" stroke="{CLIP}" stroke-width="{WIRE}" stroke-linecap="round"/>'
        f'<path d="{CLIP_PATH}" fill="none" stroke="{INK}" stroke-width=".6"/>'
        f'<circle cx="0" cy="0" r="27" fill="none" stroke="{AMBER}" stroke-width=".6" stroke-dasharray="2 2"/>'
        f'<circle cx="0" cy="0" r="42" fill="none" stroke="{AMBER}" stroke-width=".6" stroke-dasharray="2 2"/>'
        f'<circle cx="-7.5" cy="250" r="34.5" fill="none" stroke="{AMBER}" stroke-width=".6" stroke-dasharray="2 2"/>'
        f'<rect x="-55" y="-55" width="110" height="352.5" fill="none" stroke="#7db4ff" stroke-width=".6" stroke-dasharray="3 2"/>'
        + eyes_svg(EYE) + '</g>'
    )
    t = (
        f'<g font-family="Geist Mono" font-size="14" fill="#a09a8d">'
        f'<text x="28" y="44" fill="{CREAM}" font-size="16">clipy · construção do símbolo</text>'
        f'<text x="28" y="650" fill="{AMBER}">○ voltas concêntricas r27 · r42 · base r34.5</text>'
        f'<text x="28" y="674">arame 8 · folga 7 · comprimento 3,6 × largura</text>'
        f'<text x="28" y="698" fill="#7db4ff">⬚ margem mínima = 1 olho</text>'
        '</g>'
    )
    (OUT / "clipy-construction.svg").write_text(svg(720, 720, f'<rect width="720" height="720" fill="{INK}"/>' + gl + g + t, "Clipy — construção"), encoding="utf-8")
    print("ok")


if __name__ == "__main__":
    main()
