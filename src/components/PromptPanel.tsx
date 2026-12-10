import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { CatalogApp } from "../catalog/types";
import { aiApi, aiContext, applyAi, type AiSource } from "../lib/ai";
import { importId, withImport, type Project } from "../lib/project";
import { interpretPrompt, promptIdeas, type PickGroup, type PickOption } from "../lib/prompt";
import { ApiError } from "../lib/publishApi";
import { toast } from "./ui";

type Update = (fn: (p: Project) => Project, meta?: { screen?: string; bump?: boolean }) => void;

interface Turn {
  id: number;
  ask: string;
  changes: string[];
  missed: string[];
  picks: PickGroup[];
  suggest?: string[];
  /** Claude's own words, when Claude answered */
  reply?: string;
  /** who answered: Claude, or the built-in rules (no key, or the server isn't running) */
  by?: "ai" | "local";
  /** why the built-in rules answered instead of Claude */
  note?: string;
  /** chosen option per pick group (importId), so the client can swap between options */
  chosen: Record<number, string | undefined>;
  /** the app before this turn, for Undo */
  before: Project;
}

const keyFor = (id: string) => `karokits.prompt.${id}`;

/**
 * Prompt to change, next to picking: type what you want in plain words. Clear changes are
 * applied at once; for anything new the app doesn't have, screens from other templates are
 * offered as cards to pick, and the preview jumps to the one you choose.
 */
export function PromptPanel({ app, project, update, inputRef, screenId, role }: { app: CatalogApp; project: Project; update: Update; inputRef: React.RefObject<HTMLInputElement | null>; screenId?: string; role?: string }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [turns, setTurns] = useState<Turn[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(keyFor(project.id)) ?? "[]") as Turn[];
    } catch {
      return [];
    }
  });
  const [ai, setAi] = useState<AiSource | "offline" | "checking">("checking");
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyText, setKeyText] = useState("");
  const [keyErr, setKeyErr] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    aiApi
      .status()
      .then((r) => setAi(r.source))
      .catch(() => setAi("offline"));
  }, []);

  const saveKey = async () => {
    setKeyErr("");
    try {
      const r = await aiApi.saveKey(keyText);
      setAi(r.source);
      setKeyText("");
      setKeyOpen(false);
      toast("✨", "Claude connected", "Ask for any change now");
    } catch (e) {
      setKeyErr((e as Error).message);
    }
  };
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(keyFor(project.id), JSON.stringify(turns.slice(-12)));
    } catch {
      /* storage full: the conversation just isn't kept */
    }
  }, [turns, project.id]);

  // stays open while you pick; closes on a click outside or Escape
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), inputRef.current?.blur());
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, inputRef]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking]);

  const finish = (a: string, before: Project, res: { project: Project; changes: string[]; picks: Turn["picks"]; missed: string[]; screen?: string; suggest?: string[] }, extra: Partial<Turn>) => {
    const changed = res.changes.some((c) => !c.startsWith("✅") && !c.startsWith("🔒"));
    if (changed) {
      const firstMagic = !before.badges.includes("wizard");
      update(() => (firstMagic ? { ...res.project, badges: [...res.project.badges, "wizard"] } : res.project), { bump: true, screen: res.screen });
      if (firstMagic) setTimeout(() => toast("🧙", "Wizard badge", "You changed your app just by asking"), 400);
    }
    setTurns((t) => [...t, { id: Date.now(), ask: a, changes: res.changes, missed: res.missed, picks: res.picks, suggest: res.suggest, chosen: {}, before, ...extra }]);
    setThinking(false);
  };

  const local = (a: string, before: Project, note?: string) =>
    // a short beat so the reply reads as an answer, not a flicker
    setTimeout(() => finish(a, before, interpretPrompt(a, before, app, { screenId, role }), { by: "local", note }), 420);

  const send = async (ask: string) => {
    const a = ask.trim();
    if (!a || thinking) return;
    setText("");
    setOpen(true);
    setThinking(true);
    const before = project;
    if (ai !== "vault" && ai !== "env" && ai !== "cli") return local(a, before);
    try {
      const history = turns.filter((t) => t.by === "ai").slice(-6).map((t) => ({ ask: t.ask, reply: [t.reply ?? "", ...t.changes].join(" · ") }));
      const answer = await aiApi.ask({ ask: a, app: aiContext(app, before, screenId), history });
      const res = applyAi(answer, before, app);
      finish(a, before, res, { by: "ai", reply: answer.reply });
    } catch (e) {
      const err = e as ApiError;
      if (err.offline) setAi("offline");
      else if (err.status === 401) setAi("none");
      local(a, before, err.offline ? "Claude isn't reachable (the local server isn't running), so I used the basic rules." : `${err.message} I used the basic rules instead.`);
    }
  };

  const pick = (turn: Turn, gi: number, opt: PickOption) => {
    const id = importId(opt);
    const prev = turn.chosen[gi];
    update(
      (p) => {
        let next = p;
        const old = prev ? (p.imports ?? []).find((i) => importId(i) === prev) : undefined;
        if (old) next = withImport(next, old, false);
        if (prev !== id) next = withImport(next, { kitId: opt.kitId, screenId: opt.screenId }, true);
        return next;
      },
      { bump: true, screen: prev === id ? undefined : id },
    );
    setTurns((ts) => ts.map((t) => (t.id === turn.id ? { ...t, chosen: { ...t.chosen, [gi]: prev === id ? undefined : id } } : t)));
    if (prev !== id) toast(opt.screenIcon, `${opt.screenName} added`, `From ${opt.kitName} · it's in your preview now`);
  };

  const undo = (turn: Turn) => {
    update(() => turn.before, { bump: true });
    setTurns((ts) => ts.filter((t) => t.id !== turn.id));
    toast("↩️", "Undone", turn.ask);
  };

  const ideas = promptIdeas(app, project);
  const last = turns[turns.length - 1];

  return (
    <div ref={box} className={`magic prompt ${open ? "is-open" : ""}`}>
      <span className="magic-icon">✨</span>
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Enter" && send(text)}
        placeholder="Ask for any change: “add a rewards screen and make it teal”"
        aria-label="Describe a change to your app"
      />
      {text ? (
        <button className="prompt-send" onClick={() => send(text)} aria-label="Send">
          ↑
        </button>
      ) : (
        <kbd>/</kbd>
      )}
      <AnimatePresence>
        {open && (
          <motion.div className="magic-menu prompt-panel" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
            <div className="prompt-head">
              <b>Change it by asking</b>
              <span className="muted small prompt-sub">Or keep picking. Both work together.</span>
              <button
                className={`prompt-ai ${ai === "vault" || ai === "env" || ai === "cli" ? "is-on" : ""}`}
                onClick={() => ai !== "checking" && setKeyOpen((o) => !o)}
                title={ai === "vault" || ai === "env" || ai === "cli" ? "Claude answers your requests" : "Connect Claude so any request works"}
              >
                {ai === "vault" || ai === "env" || ai === "cli" ? "✨ Claude" : ai === "checking" ? "…" : "Basic · Connect Claude"}
              </button>
              {turns.length > 0 && (
                <button className="prompt-clear" onClick={() => setTurns([])}>
                  Clear
                </button>
              )}
            </div>

            {keyOpen && (
              <div className="prompt-key">
                {ai === "offline" ? (
                  <p className="small">
                    Claude runs through the local server, which isn't running. Start it on this computer with <code>npm run server</code>, then reopen this.
                  </p>
                ) : ai === "env" ? (
                  <p className="small">Claude is connected with the API key set on the server (ANTHROPIC_API_KEY).</p>
                ) : (
                  <>
                    <p className="small">
                      {ai === "vault"
                        ? "Claude is connected. To use a different key, paste it here."
                        : ai === "cli"
                          ? "Claude is connected through Claude Code signed in on this computer. To use an API key instead, paste it here."
                          : "Paste an Anthropic API key to let Claude handle any request."}{" "}
                      It's kept encrypted on
                      this computer's server and never stored in the browser.{" "}
                      <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
                        Get a key
                      </a>
                    </p>
                    <div className="prompt-key-row">
                      <input type="password" autoComplete="off" value={keyText} onChange={(e) => setKeyText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveKey()} placeholder="sk-ant-…" aria-label="Anthropic API key" />
                      <button className="btn btn-brand btn-sm" disabled={!keyText.trim()} onClick={saveKey}>
                        Save
                      </button>
                      {ai === "vault" && (
                        <button className="btn btn-ghost btn-sm" onClick={() => aiApi.forgetKey().then((r) => (setAi(r.source), setKeyOpen(false)))}>
                          Remove key
                        </button>
                      )}
                    </div>
                    {keyErr && <div className="prompt-missed">{keyErr}</div>}
                  </>
                )}
              </div>
            )}

            <div className="prompt-log" ref={log}>
              {turns.length === 0 && (
                <div className="prompt-empty">
                  <span>💬</span>
                  <p>
                    Say what you want in your own words. Colours, names, wording, screens, features: all of it. If your app doesn't have something yet, we'll show you screens from
                    our other templates to pick from.
                  </p>
                </div>
              )}
              {turns.map((t) => (
                <div key={t.id} className="prompt-turn">
                  <div className="prompt-ask">{t.ask}</div>
                  <div className="prompt-reply">
                    {t.reply && <p className="prompt-said">{t.reply}</p>}
                    {t.changes.length > 0 && (
                      <ul className="prompt-changes">
                        {t.changes.map((c, i) => (
                          <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }}>
                            {c}
                          </motion.li>
                        ))}
                      </ul>
                    )}
                    {t.picks.map((g, gi) => (
                      <div key={gi} className="prompt-picks">
                        <div className="small">
                          Your app has no <b>{g.ask}</b> yet. Pick one from our templates:
                        </div>
                        <div className="prompt-options">
                          {g.options.map((o) => {
                            const on = t.chosen[gi] === importId(o);
                            return (
                              <button key={importId(o)} className={`prompt-option ${on ? "is-on" : ""}`} onClick={() => pick(t, gi, o)}>
                                <span className="prompt-option-icon">{o.screenIcon}</span>
                                <b>{o.screenName}</b>
                                <small>from {o.kitName}</small>
                                {o.has.length > 0 && <span className="prompt-has">{o.has.join(" · ")}</span>}
                                <span className="prompt-option-cta">{on ? "✓ Added · tap to remove" : "+ Add this"}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {t.missed.map((m, i) => (
                      <div key={i} className="prompt-missed">
                        🤔 {m}
                      </div>
                    ))}
                    {t.missed.length > 0 && t.by !== "ai" && (
                      <div className="prompt-suggest">
                        <span className="small muted">{t.suggest?.length ? "Closest things I can do:" : "Things I can do:"}</span>
                        {(t.suggest?.length ? t.suggest : ["make the icons realistic", "make the text bigger", "make it look premium", "add a rewards screen"]).map((x) => (
                          <button key={x} className="chip" onClick={() => send(x)}>
                            {x}
                          </button>
                        ))}
                      </div>
                    )}
                    {t.missed.length > 0 && t.by !== "ai" && ai !== "vault" && ai !== "env" && ai !== "cli" && (
                      <button className="prompt-connect" onClick={() => setKeyOpen(true)}>
                        ✨ Connect Claude so requests like this just work
                      </button>
                    )}
                    {t.note && <div className="prompt-note">{t.note}</div>}
                    {!t.reply && !t.changes.length && !t.picks.length && !t.missed.length && <div className="prompt-missed">🤔 Nothing to change there.</div>}
                    {t === last && t.changes.some((c) => !c.startsWith("✅")) && (
                      <button className="prompt-undo" onClick={() => undo(t)}>
                        ↩️ Undo this
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {thinking && (
                <div className="prompt-thinking">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>

            <div className="prompt-ideas">
              <span className="muted small">Try</span>
              {ideas.map((ex) => (
                <button key={ex} className="chip" onClick={() => send(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
