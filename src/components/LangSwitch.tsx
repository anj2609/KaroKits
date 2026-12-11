import { createContext, useContext } from "react";
import { AnimatePresence, motion } from "motion/react";
import { langInfo } from "../lib/i18n";
import { Glyph } from "./Glyph";

/** The app's languages, so any screen can show a switch. Empty when the app speaks one language. */
export interface LangState {
  langs: string[];
  lang: string;
  set: (code: string) => void;
  /** open the language sheet */
  open: () => void;
}
export const LangCtx = createContext<LangState>({ langs: [], lang: "en", set: () => undefined, open: () => undefined });
export const useLang = () => useContext(LangCtx);

/** Header button: a globe and the current language. Shown only when the app speaks more than one. */
export function LangButton() {
  const l = useLang();
  if (l.langs.length < 2) return null;
  return (
    <button className="dv-langbtn" data-no-translate onClick={(e) => (e.stopPropagation(), l.open())} aria-label={`Language: ${langInfo(l.lang).name}`}>
      <Glyph e="🌐" always />
      <span>{l.lang.split("-")[0].toUpperCase()}</span>
    </button>
  );
}

/** A "Language" row for profile / account screens */
export function LangRow() {
  const l = useLang();
  if (l.langs.length < 2) return null;
  return (
    <button className="dv-langrow" data-no-translate onClick={(e) => (e.stopPropagation(), l.open())}>
      <span className="dv-langrow-ic"><Glyph e="🌐" always /></span>
      <span className="dv-langrow-t">
        <b>Language</b>
        <small>{l.langs.length} languages available</small>
      </span>
      <em>{langInfo(l.lang).native}</em>
      <span className="dv-langrow-chev">›</span>
    </button>
  );
}

/** The picker: a bottom sheet listing every language by its own name */
export function LangSheet({ open, first, onClose }: { open: boolean; first?: boolean; onClose: () => void }) {
  const l = useLang();
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="lg-back" data-no-translate initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className="lg-sheet"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "tween", ease: [0.32, 0.72, 0, 1], duration: 0.3 }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="lg-grab" />
            <div className="lg-head">
              <span className="lg-globe"><Glyph e="🌐" always /></span>
              <div>
                <b>{first ? "Choose your language" : "Language"}</b>
                <small>{first ? "You can change it any time from the 🌐 button at the top" : "This app speaks " + l.langs.length + " languages"}</small>
              </div>
            </div>
            <div className="lg-list">
              {l.langs.map((c) => {
                const info = langInfo(c);
                return (
                  <button key={c} className={c === l.lang ? "is-on" : ""} lang={c} onClick={() => (l.set(c), onClose())}>
                    <span>
                      <b>{info.native}</b>
                      {info.native !== info.name && <small>{info.name}</small>}
                    </span>
                    {c === l.lang && <i>✓</i>}
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
