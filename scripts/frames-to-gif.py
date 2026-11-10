"""Junta fotogramas PNG num GIF leve (paleta partilhada, em loop)."""
import sys
from pathlib import Path

from PIL import Image

src, out, width = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
frames = [Image.open(p).convert("RGB") for p in sorted(src.glob("f*.png"))]
h = round(frames[0].height * width / frames[0].width)
frames = [f.resize((width, h), Image.LANCZOS) for f in frames]
pal = frames[len(frames) // 2].quantize(colors=128, method=Image.MEDIANCUT)
q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
out.parent.mkdir(parents=True, exist_ok=True)
q[0].save(out, save_all=True, append_images=q[1:], duration=70, loop=0, optimize=True, disposal=1)
print(out, f"{out.stat().st_size // 1024} KB")
