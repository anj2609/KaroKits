import { motion } from "motion/react";
import type { AppTheme } from "../catalog/types";
import { RADIUS, defaultIcon, patternUrl, type IconStyle } from "../lib/icons";

/** A designed app icon tile. Pass a style, or a glyph + theme for the default look. */
export function AppIcon({ style, glyph, theme, size = 56, animateKey, className }: { style?: IconStyle; glyph?: string; theme?: AppTheme; size?: number; animateKey?: string; className?: string }) {
  const s = style ?? defaultIcon(glyph ?? "✨", theme ?? { primary: "#6D4AFF", accent: "#FF5FA2", mode: "light", font: "jakarta", radius: 16 });
  const pat = patternUrl(s.pattern);
  return (
    <motion.span
      key={animateKey}
      className={`app-icon-tile ${className ?? ""}`}
      initial={animateKey ? { scale: 0.6, rotate: -12 } : false}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 16 }}
      style={{
        width: size,
        height: size,
        borderRadius: RADIUS[s.shape],
        background: `${pat ? `${pat}, ` : ""}linear-gradient(${s.angle}deg, ${s.c1}, ${s.c2})`,
        fontSize: s.mode === "monogram" ? size * (s.glyph.length > 1 ? 0.38 : 0.48) : size * 0.5,
      }}
    >
      <span className={s.mode === "monogram" ? "app-icon-mono" : ""}>{s.glyph}</span>
    </motion.span>
  );
}
