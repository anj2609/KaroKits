import { useState } from "react";

/**
 * A kit photo (a story cover, a logo). Loads lazily; if it can't load, it renders nothing,
 * so the block's icon or cover art shows instead.
 */
export function Pic({ src, alt = "", className }: { src?: string; alt?: string; className?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return <img className={`pic ${className ?? ""}`} src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(true)} />;
}

/** Whether an item carries a usable photo */
export const hasPic = (x: { image?: string } | undefined) => !!x?.image && /^https:\/\//.test(x.image);
