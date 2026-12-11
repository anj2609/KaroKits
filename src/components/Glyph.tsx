import { createContext, useContext } from "react";
import { iconFor, iconOrDefault } from "../lib/emojiIcons";

/** "line": emoji are drawn as thin line icons (the default). "emoji": the kit's emoji as they are. */
export type GlyphMode = "line" | "emoji";
export const GlyphModeCtx = createContext<GlyphMode>("line");

/**
 * An icon given as an emoji. In line mode it becomes a matching line icon sized to the
 * surrounding font size (1em), so existing CSS that sizes emoji sizes the icon too.
 */
export function Glyph({ e, name, always, stroke = 1.75 }: { e?: string; name?: string; always?: boolean; stroke?: number }) {
  const mode = useContext(GlyphModeCtx);
  if (mode === "emoji" && !always) return <>{e}</>;
  const Ic = always ? iconOrDefault(e, name) : iconFor(e, name);
  if (!Ic) return <>{e}</>;
  return <Ic className="gl" size="1em" strokeWidth={stroke} aria-hidden="true" />;
}

/** The header's profile button: a person outline in line mode, the kit's emoji otherwise */
export function AvatarGlyph({ e }: { e?: string }) {
  const mode = useContext(GlyphModeCtx);
  return mode === "line" ? <Glyph e="👤" always /> : <>{e}</>;
}
