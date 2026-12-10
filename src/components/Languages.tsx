import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { CatalogApp } from "../catalog/types";
import { aiApi, type AiSource } from "../lib/ai";
import { LANGS, addLanguage, codeForName, langInfo, languagesOf, progressOf, removeLanguage, withLanguages } from "../lib/i18n";
import type { Project } from "../lib/project";
import { translateProject, type TranslateProgress } from "../lib/translate";
import { toast } from "./ui";

type Update = (fn: (p: Project) => Project, meta?: { screen?: string; bump?: boolean; coalesce?: boolean }) => void;

const QUICK = ["hi", "bn", "mr", "ta", "te", "gu", "kn", "ml", "pa", "ur", "ar", "es"];

/**
 * Studio → Words & languages: which languages the app speaks, which one it opens in,
 * and translating it with Claude (or by hand, by tapping text in the preview).
 */
export function LanguagesPanel({ app, project, update, previewLang, setPreviewLang }: { app: CatalogApp; project: Project; update: Update; previewLang: string; setPreviewLang: (code: string) => void }) {
  const L = languagesOf(project);
  const [ai, setAi] = useState<AiSource | "offline" | "checking">("checking");
  const [busy, setBusy] = useState<TranslateProgress | null>(null);
  const [adding, setAdding] = useState("");
  useEffect(() => {
    aiApi.status().then((s) => setAi(s.source), () => setAi("offline"));
  }, []);
  const canTranslate = ai === "vault" || ai === "env" || ai === "cli";

  const progress = useMemo(() => Object.fromEntries(L.list.filter((c) => c !== "en").map((c) => [c, progressOf(app, project, c)])), [app, project, L.list]);

  const translate = async (code: string) => {
    if (busy) return;
    setPreviewLang(code);
    try {
      const n = await translateProject(app, project, code, (fn) => update(fn, { coalesce: true }), setBusy);
      toast("🌐", n ? `${langInfo(code).name} is ready` : `${langInfo(code).name} is up to date`, n ? `${n} texts translated by Claude. Tap any of them in the preview to change it.` : undefined);
    } catch (e) {
      toast("⚠️", `Couldn't translate into ${langInfo(code).name}`, (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const add = (code: string, asMain = false) => {
    if (!code) return;
    if (L.list.includes(code)) {
      if (asMain) update((p) => addLanguage(p, code, true));
      setPreviewLang(code);
      return;
    }
    update((p) => addLanguage(p, code, asMain), { bump: true });
    setAdding("");
    setPreviewLang(code);
    if (canTranslate) setTimeout(() => translate(code), 0);
  };
  const addTyped = () => {
    const code = codeForName(adding);
    if (!code) return;
    add(code);
  };

  const others = LANGS.filter((l) => !L.list.includes(l.code));
  const only = L.list.length === 1;

  return (
    <div className="langs">
      <div className="row-between">
        <h4 className="label">Languages</h4>
        <span className={`lang-ai ${canTranslate ? "is-on" : ""}`}>{canTranslate ? "✨ Claude translates" : ai === "checking" ? "…" : "✍️ Type translations yourself"}</span>
      </div>
      <p className="muted small langs-intro">
        Your app can speak several languages. It opens in the first one, and people can switch inside the app. Everything gets translated: your words, tab names, buttons and checkout.
      </p>

      <div className="lang-list">
        <AnimatePresence initial={false}>
          {L.list.map((code, i) => {
            const info = langInfo(code);
            const pr = progress[code];
            const pct = pr ? Math.round((pr.done / Math.max(1, pr.total)) * 100) : 100;
            const working = busy?.lang === code;
            return (
              <motion.div key={code} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12 }} className={`lang-row ${previewLang === code ? "is-on" : ""}`}>
                <button className="lang-name" onClick={() => setPreviewLang(code)} title="Show the preview in this language">
                  <b>{info.native}</b>
                  {info.native !== info.name && <small>{info.name}</small>}
                  {i === 0 && <span className="lang-main">Opens in</span>}
                </button>
                <div className="lang-state">
                  {code === "en" ? (
                    <small className="muted">Your words</small>
                  ) : working ? (
                    <small className="muted">Translating… {busy!.done}/{busy!.total}</small>
                  ) : pr && pr.stale > 0 ? (
                    <small className="muted">{pr.done ? `${pr.stale} new words` : "Not translated yet"}</small>
                  ) : (
                    <small className="lang-ok">✓ Translated</small>
                  )}
                  {code !== "en" && (
                    <span className="lang-bar">
                      <i style={{ width: `${working ? Math.round((busy!.done / Math.max(1, busy!.total)) * 100) : pct}%` }} />
                    </span>
                  )}
                </div>
                <div className="lang-actions">
                  {code !== "en" && pr && pr.stale > 0 && canTranslate && (
                    <button className="btn btn-brand btn-sm" disabled={!!busy} onClick={() => translate(code)}>
                      {working ? "…" : pr.done ? "Translate new" : "Translate"}
                    </button>
                  )}
                  {i > 0 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => update((p) => addLanguage(p, code, true))} title="The app opens in this language">
                      Make main
                    </button>
                  )}
                  {!only && (
                    <button
                      className="x"
                      title={`Remove ${info.name}`}
                      onClick={() => {
                        update((p) => removeLanguage(p, code), { bump: true });
                        if (previewLang === code) setPreviewLang(L.list.find((c) => c !== code) ?? "en");
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {!canTranslate && L.list.some((c) => c !== "en") && ai !== "checking" && (
        <p className="tool-note">
          {ai === "offline" ? "Start the local server (npm run server) and connect Claude" : "Connect Claude (✨ Ask for any change → Connect Claude)"} to translate everything in one go. Or pick a language above and tap any text in the preview to type its translation.
        </p>
      )}

      <h4 className="label">Add a language</h4>
      <div className="name-chips">
        {QUICK.filter((c) => !L.list.includes(c)).slice(0, 8).map((c) => (
          <button key={c} className="chip" onClick={() => add(c)}>
            + {langInfo(c).native}
          </button>
        ))}
        {!L.list.includes("en") && (
          <button className="chip" onClick={() => add("en")}>
            + English
          </button>
        )}
      </div>
      <div className="lang-add">
        <input
          className="input"
          list="lang-options"
          placeholder="Any language: Bhojpuri, Japanese, Swahili…"
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addTyped()}
        />
        <datalist id="lang-options">
          {others.map((l) => (
            <option key={l.code} value={l.name}>
              {l.native}
            </option>
          ))}
        </datalist>
        <button className="btn btn-dark btn-sm" disabled={!adding.trim()} onClick={addTyped}>
          Add
        </button>
      </div>
      {L.list.length > 1 && (
        <label className="lang-only">
          <input
            type="checkbox"
            checked={!L.list.includes("en")}
            onChange={(e) =>
              update(
                (p) =>
                  e.target.checked
                    ? withLanguages(p, (l) => ({ ...l, list: l.list.filter((c) => c !== "en").length ? l.list.filter((c) => c !== "en") : l.list }))
                    : addLanguage(p, "en"),
                { bump: true },
              )
            }
          />
          No English: the app only speaks the languages above
        </label>
      )}
    </div>
  );
}

/** Language pills over the preview: see the app in each of its languages */
export function PreviewLangs({ project, lang, onChange }: { project: Project; lang: string; onChange: (code: string) => void }) {
  const list = languagesOf(project).list;
  if (list.length < 2) return null;
  return (
    <div className="preview-langs" role="tablist" aria-label="Preview language">
      <span aria-hidden>🌐</span>
      {list.map((c) => (
        <button key={c} role="tab" aria-selected={c === lang} className={c === lang ? "is-on" : ""} onClick={() => onChange(c)}>
          {langInfo(c).native}
        </button>
      ))}
    </div>
  );
}
