import type { AppTheme } from "../catalog/types";
import { defaultIcon, patternUrl, type IconStyle } from "./icons";

/**
 * The store icon (1024×1024 PNG) drawn in the browser from the client's icon choice, so the
 * publishing server needs no OS-specific image tools: it only resizes this (server/png.ts).
 * Full-bleed square: Android and iOS cut their own rounded shapes, and the server removes
 * transparency, which Apple doesn't allow.
 */
export async function drawStoreIcon(style: IconStyle | undefined, glyph: string, theme: AppTheme): Promise<string> {
  const s = style ?? defaultIcon(glyph, theme);
  const N = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d")!;

  // CSS linear-gradient angle: 0deg points up, 90deg right
  const a = ((s.angle - 90) * Math.PI) / 180;
  const half = (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) * (N / 2);
  const g = ctx.createLinearGradient(N / 2 - Math.cos(a) * half, N / 2 - Math.sin(a) * half, N / 2 + Math.cos(a) * half, N / 2 + Math.sin(a) * half);
  g.addColorStop(0, s.c1);
  g.addColorStop(1, s.c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, N, N);

  // the same pattern as the tile, scaled up the way a 64px tile would look
  const url = patternUrl(s.pattern).replace(/^url\("|"\)$/g, "");
  if (url) {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => undefined);
    if (img.naturalWidth) {
      const scale = N / 64;
      const tile = document.createElement("canvas");
      tile.width = tile.height = img.naturalWidth * scale;
      tile.getContext("2d")!.drawImage(img, 0, 0, tile.width, tile.height);
      ctx.fillStyle = ctx.createPattern(tile, "repeat")!;
      ctx.fillRect(0, 0, N, N);
    }
  }

  // the glyph: emoji at half the tile, or the initials in the portal's bold font
  const mono = s.mode === "monogram";
  if (mono) await document.fonts.load(`800 400px "Plus Jakarta Sans"`).catch(() => undefined);
  const size = mono ? N * (s.glyph.length > 1 ? 0.38 : 0.48) : N * 0.5;
  ctx.font = mono
    ? `800 ${size}px "Plus Jakarta Sans", system-ui, sans-serif`
    : `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Segoe UI Symbol", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = N * 0.03;
  ctx.shadowOffsetY = N * 0.018;
  // centre the glyph's actual ink, which differs between emoji fonts (Apple, Segoe, Noto)
  const m = ctx.measureText(s.glyph);
  const ink = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent;
  ctx.fillText(s.glyph, N / 2, N / 2 + (Number.isFinite(ink) ? ink / 2 : size * 0.35));
  return canvas.toDataURL("image/png");
}
