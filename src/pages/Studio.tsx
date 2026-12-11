import { AnimatePresence, motion } from "motion/react";
import { DevConnectButton } from "../components/DevConnect";
import { PromptPanel } from "../components/PromptPanel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getApp } from "../catalog";
import { FitDevice } from "../components/Device";
import { RoleSwitcher } from "../components/Kit";
import { AppIcon } from "../components/AppIcon";
import { PublishStep } from "../components/Publish";
import { Ring, celebrate, toast } from "../components/ui";
import { allScreens, getProject, readiness, resolveScreens, saveProject, useProjects, type Project } from "../lib/project";
import { href } from "../lib/router";
import { autopilot } from "../lib/autopilot";
import { sameTheme } from "../lib/theme";
import { FeaturesStep, IdentityStep, LaunchStep, ScreensStep, StyleStep, WordsStep, type StepProps } from "./StudioSteps";
import { PreviewLangs } from "../components/Languages";
import { languagesOf, putTranslations, sourceStrings } from "../lib/i18n";

/** The undo key as people know it on their computer: ⌘ on a Mac, Ctrl elsewhere */
const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";

const STEPS = [
  { id: "identity", icon: "🏷️", title: "Name & icon", hint: "What should people call it?" },
  { id: "style", icon: "🎨", title: "Look & feel", hint: "Pick a vibe in one tap, then fine-tune if you like." },
  { id: "features", icon: "🧱", title: "Features", hint: "Switch things on and off. Add power-ups. Watch the preview change." },
  { id: "screens", icon: "🗂️", title: "Screens & menu", hint: "Choose what opens first and how people get around." },
  { id: "words", icon: "✍️", title: "Words & languages", hint: "Make every line sound like you, in every language your customers speak." },
  { id: "publish", icon: "📲", title: "Go live", hint: "Pick app stores. We publish it for you: listing, upload and review included." },
  { id: "launch", icon: "🚀", title: "Launch", hint: "One last look, then ship it." },
] as const;

type StepId = (typeof STEPS)[number]["id"];

interface Meta {
  screen?: string;
  bump?: boolean;
  /** Typing and colour dragging: merge quick changes into one undo step */
  coalesce?: boolean;
}

/** Little rewards for trying things, shown once per app */
function newBadges(prev: Project, next: Project, app: NonNullable<ReturnType<typeof getApp>>): [string, string, string, string][] {
  const out: [string, string, string, string][] = [];
  const has = (id: string) => next.badges.includes(id);
  if (!has("stylist") && !sameTheme(next.theme, app.theme)) out.push(["stylist", "🎨", "Stylist badge", "Your app has a look of its own now"]);
  if (!has("power") && next.addons.length > prev.addons.length) out.push(["power", "⚡", "Power-up badge", "You added your first power-up"]);
  if (!has("wordsmith") && Object.keys(next.texts).length >= 3) out.push(["wordsmith", "✍️", "Wordsmith badge", "3 lines rewritten in your voice"]);
  return out;
}

export function Studio({ projectId }: { projectId: string }) {
  const projects = useProjects();
  const project = projects.find((p) => p.id === projectId);
  const app = project ? getApp(project.templateId) : undefined;

  const [stepIndex, setStepIndex] = useState(0);
  const [screen, setScreenState] = useState<string | undefined>();
  const [role, setRole] = useState<string | undefined>(app?.roles?.[0]?.id);
  // which language the preview shows (the app's main language unless the client picks another)
  const [langPick, setPreviewLang] = useState<string>();
  /** Show a screen, switching to its side (Rider, Driver, Admin…) when needed */
  const setScreen = useCallback(
    (id: string) => {
      const cur = getProject(projectId);
      if (app && cur) {
        const owner = allScreens(app, cur).find((x) => x.screen.id === id)?.role;
        if (owner) setRole(owner);
      }
      setScreenState(id);
    },
    [app, projectId],
  );
  const switchRole = (r: string) => {
    setRole(r);
    setScreenState(undefined);
  };
  const [bump, setBump] = useState(0);
  const [editToggle, setEditToggle] = useState(false);
  const history = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const lastPush = useRef(0);
  const [, force] = useState(0);

  const step: StepId = STEPS[stepIndex].id;
  const editable = step === "words" || editToggle;

  const update = useCallback(
    (fn: (p: Project) => Project, meta: Meta = {}) => {
      const current = getProject(projectId);
      if (!current || !app) return;
      let next = fn(current);
      if (next === current) return;
      const now = Date.now();
      if (!meta.coalesce || now - lastPush.current > 700) {
        history.current = [...history.current.slice(-49), current];
        future.current = [];
      }
      lastPush.current = now;
      for (const [id, icon, title, body] of newBadges(current, next, app)) {
        next = { ...next, badges: [...next.badges, id] };
        setTimeout(() => toast(icon, title, body), 350);
      }
      saveProject(next);
      if (meta.screen) setScreen(meta.screen);
      if (meta.bump) setBump((b) => b + 1);
      force((x) => x + 1);
    },
    [projectId, app, setScreen],
  );

  const undo = useCallback(() => {
    const prev = history.current.pop();
    const current = getProject(projectId);
    if (!prev || !current) return;
    future.current.push(current);
    saveProject(prev);
    setBump((b) => b + 1);
    force((x) => x + 1);
    toast("↩️", "Undone");
  }, [projectId]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    const current = getProject(projectId);
    if (!next || !current) return;
    history.current.push(current);
    saveProject(next);
    setBump((b) => b + 1);
    force((x) => x + 1);
  }, [projectId]);

  const goStep = (i: number) => {
    const leaving = STEPS[stepIndex].id;
    if (i > stepIndex) update((p) => (p.done.includes(leaving) ? p : { ...p, done: [...p.done, leaving] }));
    setStepIndex(Math.max(0, Math.min(STEPS.length - 1, i)));
  };

  // keyboard: Cmd/Ctrl+Z undo, Shift for redo, "/" focuses the Magic bar
  const magicRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "y" && !typing) {
        // Ctrl+Y: the usual redo on Windows and Linux
        e.preventDefault();
        redo();
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        magicRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const visibleScreens = useMemo(() => (project && app ? resolveScreens(app, project, role) : []), [project, app, role]);

  if (!project || !app) {
    return (
      <div className="empty studio-missing">
        <div className="empty-icon">🫥</div>
        <h2>We couldn't find that app</h2>
        <p className="muted">It may have been deleted, or it was made in another browser.</p>
        <a className="btn btn-brand" href={href("/my-apps")}>
          Go to My apps
        </a>
      </div>
    );
  }

  const score = readiness(project, app);
  const langList = languagesOf(project).list;
  const previewLang = langPick && langList.includes(langPick) ? langPick : langList[0] ?? "en";
  const props: StepProps = { app, project, update, setScreen, previewLang, setPreviewLang };

  const launch = () => {
    update((p) => ({ ...p, launchedAt: Date.now(), done: [...new Set([...p.done, "words", "publish", "launch"])], badges: [...new Set([...p.badges, "launched"])] }), { bump: true });
    celebrate([project.theme.primary, project.theme.accent, "#FFFFFF", "#FFD166"]);
    toast("🚀", `${project.name} is launched!`, "Download the blueprint to hand it to your build team");
  };

  return (
    <div className="studio">
      {/* ---------- top bar ---------- */}
      <header className="studio-top">
        <a href={href("/my-apps")} className="icon-btn" title="My apps">
          ←
        </a>
        <span className="studio-app">
          <AppIcon style={project.iconStyle} glyph={project.icon} theme={project.theme} size={34} />
          <span className="studio-app-name">{project.name || "Untitled"}</span>
        </span>
        <PromptPanel inputRef={magicRef} app={app} project={project} update={update} screenId={screen ?? visibleScreens[0]?.screen.id} role={role} />
        <div className="studio-actions">
          <button className="icon-btn" onClick={undo} disabled={history.current.length === 0} title={`Undo (${MOD}Z)`}>
            ↩️
          </button>
          <button className="icon-btn" onClick={redo} disabled={future.current.length === 0} title={`Redo (${MOD === "⌘" ? "⇧⌘" : "Ctrl+Shift+"}Z)`}>
            ↪️
          </button>
          <span className="saved">✓ Saved</span>
          <DevConnectButton appName={project.name} projectId={project.id} label="🧑‍💻 Get a developer" />
          {(
            <a className="btn btn-dark btn-sm" href={href(`/run/${project.id}`)} title="Run your app for real, every side live">
              ▶ Run
            </a>
          )}
          <button className="btn btn-brand btn-sm" onClick={() => goStep(STEPS.length - 1)}>
            🚀 Launch
          </button>
        </div>
      </header>

      <div className="studio-body">
        {/* ---------- step rail ---------- */}
        <nav className="rail">
          {STEPS.map((s, i) => {
            const done = project.done.includes(s.id);
            return (
              <button key={s.id} className={`rail-step ${i === stepIndex ? "is-on" : ""} ${done ? "is-done" : ""}`} onClick={() => goStep(i)}>
                <span className="rail-icon">{done && i !== stepIndex ? "✓" : s.icon}</span>
                <span className="rail-text">
                  <small>Step {i + 1}</small>
                  {s.title}
                </span>
              </button>
            );
          })}
          <button
            className="finish-all"
            title="Make sensible choices for every step and go to Launch"
            onClick={() => {
              let next = getProject(project.id) ?? project;
              const done: string[] = [];
              for (const st of ["identity", "style", "features", "screens", "words", "publish"]) {
                const r = autopilot(st, app, next);
                next = { ...r.project, done: [...new Set([...r.project.done, st])] };
                if (r.did) done.push(r.did);
              }
              update(() => next, { bump: true });
              setStepIndex(STEPS.length - 1);
              toast("⚡", "Your app is ready to launch", done.slice(0, 2).join(" · "));
            }}
          >
            <span>⚡</span>
            <span className="rail-text">Finish it for me</span>
          </button>
          <div className="rail-score">
            <Ring value={score} size={64} stroke={6} />
            <div>
              <b>Readiness</b>
              <div className="muted small">{score < 40 ? "Just getting started" : score < 75 ? "Taking shape!" : score < 100 ? "Nearly there" : "Ready to ship 🎉"}</div>
            </div>
          </div>
          {project.badges.length > 0 && (
            <div className="rail-badges" title="Badges you've earned">
              {project.badges.map((b) => (
                <span key={b}>{{ stylist: "🎨", power: "⚡", wordsmith: "✍️", wizard: "🧙", launched: "🚀" }[b] ?? "🏅"}</span>
              ))}
            </div>
          )}
        </nav>

        {/* ---------- step panel ---------- */}
        <section className="panel">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.2 }}>
              <div className="panel-head">
                <span className="panel-icon">{STEPS[stepIndex].icon}</span>
                <div className="grow">
                  <h2>{STEPS[stepIndex].title}</h2>
                  <p className="muted">{STEPS[stepIndex].hint}</p>
                </div>
                {step !== "launch" && (
                  <motion.button
                    className="auto-btn"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      const { project: next, did } = autopilot(step, app, project);
                      update(() => ({ ...next, done: next.done.includes(step) ? next.done : [...next.done, step] }), { bump: true });
                      toast("✨", "Done for you", did);
                    }}
                    title="Let us make sensible choices for this step"
                  >
                    ✨ Do it for me
                  </motion.button>
                )}
              </div>
              {step === "identity" && <IdentityStep {...props} />}
              {step === "style" && <StyleStep {...props} />}
              {step === "features" && <FeaturesStep {...props} />}
              {step === "screens" && <ScreensStep {...props} />}
              {step === "words" && <WordsStep {...props} />}
              {step === "publish" && <PublishStep app={app} project={project} update={update} />}
              {step === "launch" && <LaunchStep {...props} onLaunch={launch} score={score} />}
            </motion.div>
          </AnimatePresence>
          <div className="panel-foot">
            <button className="btn btn-ghost" onClick={() => goStep(stepIndex - 1)} disabled={stepIndex === 0}>
              ← Back
            </button>
            {stepIndex < STEPS.length - 1 && (
              <button className="btn btn-dark" onClick={() => goStep(stepIndex + 1)}>
                Next: {STEPS[stepIndex + 1].title} →
              </button>
            )}
          </div>
        </section>

        {/* ---------- live preview ---------- */}
        <section className="preview">
          <div className="preview-head">
            <RoleSwitcher app={app} role={role} onChange={switchRole} compact />
            <PreviewLangs project={project} lang={previewLang} onChange={setPreviewLang} />
            <div className="screen-pills">
              {visibleScreens.map(({ screen: s }) => (
                <button key={s.id} className={(screen ?? visibleScreens[0]?.screen.id) === s.id ? "is-on" : ""} onClick={() => setScreen(s.id)}>
                  {s.icon} {s.name}
                </button>
              ))}
            </div>
            {step !== "words" && (
              <button className={`edit-toggle ${editToggle ? "is-on" : ""}`} onClick={() => setEditToggle(!editToggle)} title="Tap text in the preview to edit it">
                ✍️ {editToggle ? "Editing text" : "Edit text"}
              </button>
            )}
          </div>
          <FitDevice
              className="preview-stage"
              fitHeight
              role={role}
              app={app}
              project={project}
              screenId={screen}
              onScreenChange={setScreen}
              bump={bump}
              lang={previewLang}
              onLangChange={setPreviewLang}
              edit={
                previewLang === "en"
                  ? { editable, texts: project.texts, onEdit: (key, value) => update((p) => ({ ...p, texts: { ...p.texts, [key]: value } })) }
                  : {
                      // in another language, tapping text edits that language's words
                      editable,
                      texts: { ...project.texts, ...languagesOf(project).strings[previewLang] },
                      onEdit: (key, value) => update((p) => putTranslations(p, previewLang, { [key]: value }, sourceStrings(app, p))),
                    }
              }
            />
          <button className="ask-change" onClick={() => magicRef.current?.focus()}>
            ✨ Ask for any change <kbd>/</kbd>
          </button>
          <p className="muted small center">
            {editable ? "👆 Tap any outlined text to change it" : `Live preview · based on `}
            {!editable && <a href={href(`/app/${app.id}`)}>{app.name}</a>}
          </p>
        </section>
      </div>
    </div>
  );
}
