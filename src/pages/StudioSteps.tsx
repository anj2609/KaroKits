import { PaymentsSetup } from "../components/PaymentsSetup";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { ADDONS } from "../catalog/addons";
import type { AppTheme, CatalogApp, FontId } from "../catalog/types";
import { Pill, Ring, toast } from "../components/ui";
import { PlanCard } from "../components/Kit";
import { AppIcon } from "../components/AppIcon";
import { defaultIcon, generateIcons, initials, type IconStyle } from "../lib/icons";
import { QuoteTable, ReleaseTracker, appIdOf, publishBlockers, publishOf } from "../components/Publish";
import { publishApi } from "../lib/publishApi";
import { buildBlueprint } from "../lib/blueprint";
import { href } from "../lib/router";
import { ICON_CHOICES, suggestNames } from "../lib/names";
import { allScreens, importId, screenOffReason, stepDone, withAddons, withImport, type NavStyle, type Project } from "../lib/project";
import { CATALOG } from "../catalog";
import { analyzeIdea } from "../lib/match";
import { ACCENTS, FONTS, RADII, SWATCHES, VIBES, onColor, sameTheme } from "../lib/theme";
import { drawStoreIcon } from "../lib/storeIcon";
import { LanguagesPanel } from "../components/Languages";

export interface StepProps {
  app: CatalogApp;
  project: Project;
  update: (fn: (p: Project) => Project, meta?: { screen?: string; bump?: boolean; coalesce?: boolean }) => void;
  setScreen: (id: string) => void;
  /** The language the preview is showing, and switching it */
  previewLang?: string;
  setPreviewLang?: (code: string) => void;
}

/* ------------------------------------------------------------------ */
/* 1. Name & icon                                                      */
/* ------------------------------------------------------------------ */

export function IdentityStep({ app, project, update }: StepProps) {
  const [seed, setSeed] = useState(() => Date.now());
  const [iconSeed, setIconSeed] = useState(() => Date.now());
  const names = useMemo(() => suggestNames(app, project.idea, seed), [app, project.idea, seed]);
  const iconIdeas = useMemo(() => generateIcons(app, project.name || app.name, project.theme, iconSeed, 8), [app, project.name, project.theme, iconSeed]);
  const emojis = useMemo(() => [...new Set([app.icon, ...ICON_CHOICES])], [app.icon]);
  const current = project.iconStyle ?? defaultIcon(project.icon, project.theme);
  const same = (a: IconStyle, b: IconStyle) => a.glyph === b.glyph && a.c1 === b.c1 && a.shape === b.shape && a.pattern === b.pattern;

  const newName = () => {
    const pool = suggestNames(app, project.idea, Date.now()).filter((n) => n !== project.name);
    const n = pool[0] ?? project.name;
    update((p) => ({ ...p, name: n, iconStyle: p.iconStyle?.mode === "monogram" ? { ...p.iconStyle, glyph: initials(n) } : p.iconStyle }), { bump: true });
    setSeed(Date.now());
  };
  const setIcon = (st: IconStyle) => update((p) => ({ ...p, iconStyle: st, icon: st.mode === "emoji" ? st.glyph : p.icon }), { bump: true });

  return (
    <div className="step-body">
      <div className="identity-top">
        <div className="identity-icon">
          <AppIcon style={current} size={92} animateKey={JSON.stringify(current)} />
          <button className="regen" onClick={() => { const next = generateIcons(app, project.name || app.name, project.theme, Date.now(), 1)[0]; setIcon(next); setIconSeed(Date.now()); }} title="Make a new icon">
            🔄 New icon
          </button>
        </div>
        <div className="grow">
          <label className="field-label">App name</label>
          <div className="name-row">
            <input
              className="big-input"
              value={project.name}
              maxLength={24}
              onChange={(e) => update((p) => ({ ...p, name: e.target.value }), { coalesce: true })}
              placeholder="Give it a name"
            />
            <button className="regen" onClick={newName} title="Suggest a different name">
              🔄 New name
            </button>
          </div>
          <label className="field-label">Tagline</label>
          <input className="input" value={project.tagline} maxLength={70} onChange={(e) => update((p) => ({ ...p, tagline: e.target.value }), { coalesce: true })} />
        </div>
      </div>

      <div className="card-soft">
        <div className="row-between">
          <h4 className="label">💡 Name ideas, tap one</h4>
          <button className="btn btn-ghost btn-sm" onClick={() => setSeed(Date.now())}>
            🔄 More names
          </button>
        </div>
        <div className="name-chips">
          {names.map((n, i) => (
            <motion.button
              key={n + seed}
              className={`chip ${project.name === n ? "is-on" : ""}`}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.04 }}
              onClick={() => update((p) => ({ ...p, name: n, iconStyle: p.iconStyle?.mode === "monogram" ? { ...p.iconStyle, glyph: initials(n) } : p.iconStyle }), { bump: true })}
            >
              {n}
            </motion.button>
          ))}
        </div>
      </div>

      <div className="row-between">
        <h4 className="label">🎨 Icon ideas, tap one</h4>
        <button className="btn btn-ghost btn-sm" onClick={() => setIconSeed(Date.now())}>
          🔄 More icons
        </button>
      </div>
      <div className="icon-ideas">
        {iconIdeas.map((st, i) => (
          <motion.button key={iconSeed + ":" + i} className={same(st, current) ? "is-on" : ""} onClick={() => setIcon(st)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} title={st.mode === "monogram" ? "Initials" : "Emoji"}>
            <AppIcon style={st} size={58} />
          </motion.button>
        ))}
      </div>

      <h4 className="label">Or put your own emoji on it</h4>
      <div className="icon-grid">
        {emojis.map((ic) => (
          <button key={ic} className={current.glyph === ic ? "is-on" : ""} onClick={() => setIcon({ ...current, mode: "emoji", glyph: ic })}>
            {ic}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Look & feel                                                      */
/* ------------------------------------------------------------------ */

export function StyleStep({ app, project, update }: StepProps) {
  const setTheme = (patch: Partial<AppTheme>, coalesce = false) =>
    update((p) => ({ ...p, theme: { ...p.theme, ...patch }, vibe: undefined }), { bump: !coalesce, coalesce });
  const t = project.theme;

  return (
    <div className="step-body">
      <h4 className="label">Pick a vibe — one tap restyles everything</h4>
      <div className="vibe-grid">
        {[{ id: "original", name: "Original", emoji: "🧩", blurb: `${app.name}'s own look`, theme: app.theme }, ...VIBES].map((v) => {
          const on = sameTheme(t, v.theme);
          return (
            <motion.button
              key={v.id}
              className={`vibe-card ${on ? "is-on" : ""}`}
              whileTap={{ scale: 0.95 }}
              onClick={() => update((p) => ({ ...p, theme: { ...v.theme }, vibe: v.id }), { bump: true })}
              style={{ background: v.theme.mode === "dark" ? "#14161F" : "#fff", color: v.theme.mode === "dark" ? "#F3F4F6" : "#15161C" }}
            >
              <span className="vibe-sample" style={{ fontFamily: FONTS[v.theme.font].stack, background: v.theme.primary, color: onColor(v.theme.primary), borderRadius: v.theme.radius / 2 }}>
                Aa
              </span>
              <span className="vibe-dot" style={{ background: v.theme.accent }} />
              <b>
                {v.emoji} {v.name}
              </b>
              <small>{v.blurb}</small>
              {on && <span className="vibe-check">✓</span>}
            </motion.button>
          );
        })}
      </div>

      <h4 className="label">Main colour</h4>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button key={c} className={`swatch ${t.primary.toLowerCase() === c.toLowerCase() ? "is-on" : ""}`} style={{ background: c }} onClick={() => setTheme({ primary: c })} aria-label={`Main colour ${c}`} />
        ))}
        <label className="swatch swatch-custom" title="Any colour">
          🎨
          <input type="color" value={t.primary} onChange={(e) => setTheme({ primary: e.target.value }, true)} />
        </label>
      </div>

      <h4 className="label">Accent</h4>
      <div className="swatches">
        {ACCENTS.map((c) => (
          <button key={c} className={`swatch sm ${t.accent.toLowerCase() === c.toLowerCase() ? "is-on" : ""}`} style={{ background: c }} onClick={() => setTheme({ accent: c })} aria-label={`Accent ${c}`} />
        ))}
        <label className="swatch sm swatch-custom" title="Any colour">
          🎨
          <input type="color" value={t.accent} onChange={(e) => setTheme({ accent: e.target.value }, true)} />
        </label>
      </div>

      <div className="two-col">
        <div>
          <h4 className="label">Mode</h4>
          <button className={`mode-switch ${t.mode === "dark" ? "is-dark" : ""}`} onClick={() => setTheme({ mode: t.mode === "dark" ? "light" : "dark" })}>
            <span>☀️ Light</span>
            <span>🌙 Dark</span>
            <motion.i layout transition={{ type: "spring", stiffness: 500, damping: 30 }} />
          </button>
        </div>
        <div>
          <h4 className="label">Corners</h4>
          <div className="segmented wide">
            {RADII.map((r) => (
              <button key={r.value} className={t.radius === r.value ? "is-on" : ""} onClick={() => setTheme({ radius: r.value })}>
                <span className="corner-demo" style={{ borderRadius: r.value / 2.4 }} />
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <h4 className="label">Font</h4>
      <div className="font-grid">
        {(Object.keys(FONTS) as FontId[]).map((f) => (
          <button key={f} className={t.font === f ? "is-on" : ""} onClick={() => setTheme({ font: f })}>
            <span style={{ fontFamily: FONTS[f].stack }}>Aa</span>
            <small>
              {FONTS[f].label} · {FONTS[f].feel}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Features                                                         */
/* ------------------------------------------------------------------ */

export function FeaturesStep({ app, project, update }: StepProps) {
  const screenOfBlockFeature = (featureId: string) => app.screens.find((s) => s.blocks.some((b) => b.feature === featureId))?.id;

  const toggleFeature = (id: string) => {
    const f = app.features.find((x) => x.id === id)!;
    const turningOn = project.disabledFeatures.includes(id);
    update(
      (p) => ({
        ...p,
        disabledFeatures: turningOn ? p.disabledFeatures.filter((x) => x !== id) : [...p.disabledFeatures, id],
      }),
      { bump: true, screen: turningOn ? f.screen ?? screenOfBlockFeature(id) : screenOfBlockFeature(id) },
    );
  };

  const toggleAddon = (id: string) => {
    const on = project.addons.includes(id);
    const addon = ADDONS.find((a) => a.id === id);
    update((p) => withAddons(p, on ? p.addons.filter((x) => x !== id) : [...p.addons, id]), {
      bump: true,
      screen: !on ? addon?.screenSpec?.id : undefined,
    });
  };

  const onCount = app.features.length - project.disabledFeatures.length;

  return (
    <div className="step-body">
      <div className="row-between">
        <h4 className="label">Built into {app.name}</h4>
        <Pill tone="soft">
          {onCount}/{app.features.length} on
        </Pill>
      </div>
      <div className="toggle-list">
        {app.features.map((f) => {
          const on = !project.disabledFeatures.includes(f.id);
          return (
            <motion.button
              key={f.id}
              layout
              className={`toggle-card ${on ? "is-on" : ""} ${f.core ? "is-core" : ""}`}
              onClick={() => !f.core && toggleFeature(f.id)}
              whileTap={f.core ? undefined : { scale: 0.97 }}
              aria-pressed={on}
              disabled={f.core}
            >
              <span className="toggle-icon">{f.icon}</span>
              <span className="toggle-text">
                <b>{f.name}</b>
                <small>{f.description}</small>
              </span>
              {f.core ? <span className="lock">🔒 Always on</span> : <span className={`switch ${on ? "is-on" : ""}`}><i /></span>}
            </motion.button>
          );
        })}
      </div>

      <div className="row-between">
        <h4 className="label">⚡ Power-ups — add anything</h4>
        <Pill tone="soft">{project.addons.length} added</Pill>
      </div>
      <div className="addon-grid">
        {ADDONS.map((a) => {
          const on = project.addons.includes(a.id);
          return (
            <motion.button key={a.id} className={`addon-card ${on ? "is-on" : ""}`} onClick={() => toggleAddon(a.id)} whileTap={{ scale: 0.95 }} aria-pressed={on}>
              <span className="addon-icon">{a.icon}</span>
              <b>{a.name}</b>
              <small>{a.description}</small>
              <span className="addon-cta">{on ? "✓ Added" : "+ Add"}</span>
              {a.screenSpec && <span className="addon-screen">+1 screen</span>}
            </motion.button>
          );
        })}
      </div>

      {project.addons.includes("addon-payments") && <PaymentsSetup app={app} project={project} update={(fn) => update(fn, { coalesce: true })} />}

      <TemplatePicker app={app} project={project} update={update} />
    </div>
  );
}

/** Borrow any screen from any of the 150 kits */
function TemplatePicker({ app, project, update }: Pick<StepProps, "app" | "project" | "update">) {
  const [q, setQ] = useState("");
  const imports = project.imports ?? [];
  const kits = useMemo(() => {
    const others = CATALOG.filter((k) => k.id !== app.id);
    if (q.trim()) return analyzeIdea(q, others).results.slice(0, 6).map((r) => r.app);
    // no search yet: kits related to the idea, then same category
    const seed = project.idea ? analyzeIdea(project.idea, others).results.slice(0, 4).map((r) => r.app) : [];
    const same = others.filter((k) => k.category === app.category && !seed.includes(k));
    return [...seed, ...same].slice(0, 5);
  }, [q, app, project.idea]);
  const has = (kitId: string, screenId: string) => imports.some((i) => i.kitId === kitId && i.screenId === screenId);
  const toggle = (kitId: string, screenId: string) => {
    const on = !has(kitId, screenId);
    update((p) => withImport(p, { kitId, screenId }, on), { bump: true, screen: on ? importId({ kitId, screenId }) : undefined });
  };
  const RICH = new Set(["stories", "feed", "reels", "player", "quiz", "flashcards", "timer", "countdown", "tracker", "seats", "swipe", "poll", "carousel", "compare", "qr", "streak", "checklist", "live", "ai", "record", "kanban", "counter"]);

  return (
    <>
      <div className="row-between">
        <h4 className="label">🧩 Add from any template</h4>
        <Pill tone="soft">{imports.length} added</Pill>
      </div>
      <p className="muted small">Borrow any screen from the other 149 kits. It takes on your app's colours and appears in the preview straight away.</p>
      <div className="search-box picker-search">
        <span>🔍</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search features: “loyalty”, “live class”, “seat map”, “quiz”…" />
      </div>
      {imports.length > 0 && (
        <div className="name-chips">
          {imports.map((i) => {
            const k = CATALOG.find((x) => x.id === i.kitId);
            const sc = k?.screens.find((x) => x.id === i.screenId);
            return (
              <button key={importId(i)} className="chip is-on" onClick={() => toggle(i.kitId, i.screenId)} title="Remove">
                {sc?.icon} {sc?.name} · {k?.name} ✕
              </button>
            );
          })}
        </div>
      )}
      <div className="picker-list">
        {kits.map((k) => (
          <div key={k.id} className="picker-kit">
            <div className="picker-head">
              <span className="app-icon sm">{k.icon}</span>
              <div className="grow">
                <b>{k.name}</b>
                {k.highlight && <small>✨ {k.highlight}</small>}
              </div>
            </div>
            <div className="picker-screens">
              {k.screens
                .filter((sc) => !sc.role || sc.role === k.roles?.[0]?.id)
                .map((sc) => {
                  const on = has(k.id, sc.id);
                  const rich = sc.blocks.filter((b) => RICH.has(b.type)).map((b) => b.type);
                  return (
                    <button key={sc.id} className={`picker-screen ${on ? "is-on" : ""}`} onClick={() => toggle(k.id, sc.id)}>
                      <span>{sc.icon}</span>
                      <span className="grow">
                        <b>{sc.name}</b>
                        <small>{rich.length ? rich.slice(0, 2).join(" · ") : `${sc.blocks.length} sections`}</small>
                      </span>
                      <em>{on ? "✓ Added" : "+ Add"}</em>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Screens & menu                                                   */
/* ------------------------------------------------------------------ */

const NAV_OPTIONS: Record<"mobile" | "web", { id: NavStyle; label: string; art: string }[]> = {
  mobile: [
    { id: "tabs", label: "Bottom tabs", art: "▭\n▪▪▪▪" },
    { id: "drawer", label: "Side menu", art: "☰" },
    { id: "top", label: "Top tabs", art: "▪▪▪\n▭" },
  ],
  web: [
    { id: "tabs", label: "Sidebar", art: "▌▭" },
    { id: "top", label: "Top bar", art: "▬\n▭" },
  ],
};

export function ScreensStep({ app, project, update, setScreen }: StepProps) {
  const candidates = allScreens(app, project);
  const ordered = [...candidates].sort((a, b) => {
    const ia = project.screenOrder.indexOf(a.screen.id);
    const ib = project.screenOrder.indexOf(b.screen.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  const ids = ordered.map((s) => s.screen.id);
  const multi = (app.roles?.length ?? 0) > 1;
  const groups = multi ? app.roles!.map((r) => ({ role: r, rows: ordered.filter((o) => o.role === r.id) })) : [{ role: undefined, rows: ordered }];

  // Move a screen inside its own group (role), keeping other groups where they are
  const move = (id: string, groupIds: string[], dir: -1 | 1 | "top") => {
    const i = groupIds.indexOf(id);
    const nextGroup = [...groupIds];
    nextGroup.splice(i, 1);
    const to = dir === "top" ? 0 : Math.max(0, Math.min(nextGroup.length, i + dir));
    nextGroup.splice(to, 0, id);
    const inGroup = new Set(groupIds);
    let k = 0;
    const next = ids.map((x) => (inGroup.has(x) ? nextGroup[k++] : x));
    update((p) => ({ ...p, screenOrder: next }), { screen: id });
  };

  const toggleHidden = (id: string) =>
    update(
      (p) => ({
        ...p,
        hiddenScreens: p.hiddenScreens.includes(id) ? p.hiddenScreens.filter((x) => x !== id) : [...p.hiddenScreens, id],
      }),
      { bump: true, screen: id },
    );

  const navOptions = NAV_OPTIONS[app.platform];

  return (
    <div className="step-body">
      <h4 className="label">How people move around</h4>
      <div className="nav-grid">
        {navOptions.map((n) => {
          const on = project.nav === n.id || (app.platform === "web" && n.id === "tabs" && project.nav === "drawer");
          return (
            <button key={n.id} className={`nav-card ${on ? "is-on" : ""}`} onClick={() => update((p) => ({ ...p, nav: n.id }), { bump: true })}>
              <span className="nav-art">{n.art}</span>
              {n.label}
            </button>
          );
        })}
      </div>

      <p className="muted small" style={{ marginTop: 18 }}>
        Use the arrows to reorder. The top screen opens first. Tap a row to see it.
      </p>
      {groups.map(({ role, rows }) => {
        const groupIds = rows.map((r) => r.screen.id);
        const visibleCount = rows.filter((r) => !screenOffReason(app, project, r.screen.id)).length;
        return (
          <div key={role?.id ?? "all"}>
            <div className="row-between">
              <h4 className="label">{role ? `${role.icon} ${role.name} ${(role.platform ?? app.platform) === "web" ? "panel" : "app"}` : "Screens"}</h4>
              <Pill tone="soft">{visibleCount} showing</Pill>
            </div>
            <motion.div className="screen-list" layout>
              {rows.map(({ screen, fromAddon, fromKit }, i) => {
                const reason = screenOffReason(app, project, screen.id);
                const hiddenByFeature = reason && reason !== "Hidden";
                return (
                  <motion.div key={screen.id} layout transition={{ type: "spring", stiffness: 500, damping: 35 }} className={`screen-row ${reason ? "is-off" : ""}`} onClick={() => !reason && setScreen(screen.id)}>
                    <span className="screen-icon">{screen.icon}</span>
                    <div className="grow">
                      <b>{screen.name}</b> {i === 0 && <span className="home-tag">⭐ Opens first</span>}
                      {fromAddon && <span className="addon-tag">power-up</span>}
                      {fromKit && <span className="addon-tag">from {fromKit}</span>}
                      {reason && <div className="muted small">{reason}</div>}
                    </div>
                    <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                      {i > 0 && (
                        <button title="Make this the first screen" onClick={() => move(screen.id, groupIds, "top")}>
                          ⭐
                        </button>
                      )}
                      <button title="Move up" disabled={i === 0} onClick={() => move(screen.id, groupIds, -1)}>
                        ↑
                      </button>
                      <button title="Move down" disabled={i === rows.length - 1} onClick={() => move(screen.id, groupIds, 1)}>
                        ↓
                      </button>
                      {!hiddenByFeature && (
                        <button title={reason ? "Show" : "Hide"} onClick={() => toggleHidden(screen.id)} disabled={!reason && visibleCount <= 1}>
                          {reason ? "🙈" : "👁️"}
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Words                                                            */
/* ------------------------------------------------------------------ */

export function WordsStep({ app, project, update, setScreen, previewLang = "en", setPreviewLang = () => undefined }: StepProps) {
  const edits = Object.entries(project.texts);
  const screenName = (id: string) => allScreens(app, project).find((s) => s.screen.id === id)?.screen.name ?? id;
  return (
    <div className="step-body">
      <LanguagesPanel app={app} project={project} update={update} previewLang={previewLang} setPreviewLang={setPreviewLang} />

      <div className="tap-hint">
        <span className="tap-finger">👆</span>
        <div>
          <b>Tap any text in the preview to change it.</b>
          <div className="muted small">Headlines, buttons, prices, menu items — everything with a dotted outline. Press Enter to save.</div>
        </div>
      </div>

      <h4 className="label">Jump to a screen</h4>
      <div className="name-chips">
        {allScreens(app, project).map(({ screen }) =>
          screenOffReason(app, project, screen.id) ? null : (
            <button key={screen.id} className="chip" onClick={() => setScreen(screen.id)}>
              {screen.icon} {screen.name}
            </button>
          ),
        )}
      </div>

      <div className="row-between">
        <h4 className="label">Your changes</h4>
        {edits.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => update((p) => ({ ...p, texts: {} }))}>
            ↺ Reset all
          </button>
        )}
      </div>
      {edits.length === 0 ? (
        <div className="card-soft muted small">Nothing yet. Try changing the main headline on the first screen.</div>
      ) : (
        <div className="edit-list">
          {edits.map(([key, value]) => {
            const [sid] = key.split(":");
            return (
              <motion.div key={key} className="edit-row" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
                <button className="link-btn" onClick={() => setScreen(sid)}>
                  {screenName(sid)}
                </button>
                <span className="edit-value">“{value}”</span>
                <button
                  className="x"
                  title="Undo this change"
                  onClick={() =>
                    update((p) => {
                      const texts = { ...p.texts };
                      delete texts[key];
                      return { ...p, texts };
                    })
                  }
                >
                  ✕
                </button>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Launch                                                           */
/* ------------------------------------------------------------------ */

export function LaunchStep({ app, project, update, onLaunch, score }: StepProps & { onLaunch: () => void; score: number }) {
  const checks = [
    { ok: project.name.trim() !== "" && project.name !== app.name, label: "Gave it your own name" },
    { ok: stepDone(project, app, "style"), label: "Picked a look" },
    { ok: stepDone(project, app, "features"), label: "Chose features" },
    { ok: stepDone(project, app, "screens"), label: "Arranged screens" },
    { ok: Object.keys(project.texts).length > 0, label: "Wrote your own words" },
    { ok: !!project.publish?.stores.length, label: "Chose app stores to publish on" },
  ];
  const stores = publishOf(project).stores;
  const blockers = publishBlockers(app, project);
  const [starting, setStarting] = useState(false);
  if (stores.length) checks.push({ ok: blockers.length === 0, label: blockers.length ? `Ready to publish: ${blockers.join(", ").toLowerCase()}` : "Ready to publish: accounts connected, app code ready" });
  const features = app.features.filter((f) => !project.disabledFeatures.includes(f.id));

  const blueprint = () => buildBlueprint(app, project);

  const download = () => {
    const blob = new Blob([JSON.stringify(blueprint(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "my-app"}.blueprint.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("⬇️", "Blueprint downloaded");
  };

  /** Send this blueprint to the publishing server, which builds and uploads it */
  const startRelease = async (): Promise<boolean> => {
    const pub = publishOf(project);
    setStarting(true);
    try {
      // the store icon is drawn here, so the server needs no OS-specific image tools
      const icon = await drawStoreIcon(project.iconStyle, project.icon, project.theme).catch(() => undefined);
      const rel = await publishApi.createRelease({
        projectId: project.id,
        appId: appIdOf(project),
        blueprint: blueprint(),
        icon,
        // the server's headless Chrome draws the store screenshots from it
        project,
        stores: pub.stores.map((s) => ({ store: s, connectionId: pub.connections![s]!, track: s === "play" ? (pub.track ?? "internal") : undefined })),
      });
      update((p) => ({ ...p, publish: { ...publishOf(p), appId: appIdOf(p), releaseId: rel.id } }));
      toast("📦", "Release started", "Building on the publishing server; this page follows it live");
      return true;
    } catch (e) {
      toast("⚠️", "Couldn't start the release", (e as Error).message);
      return false;
    } finally {
      setStarting(false);
    }
  };

  const launch = async () => {
    if (stores.length && !blockers.length && !(await startRelease())) return;
    onLaunch();
  };

  return (
    <div className="step-body">
      <div className="launch-card" style={{ background: `linear-gradient(135deg, ${project.theme.primary}, ${project.theme.accent})`, color: onColor(project.theme.primary) }}>
        <AppIcon style={project.iconStyle} glyph={project.icon} theme={project.theme} size={72} className="launch-tile" />
        <div className="grow">
          <h2>{project.name || "Untitled app"}</h2>
          <p>{project.tagline}</p>
          <div className="launch-stats">
            <span>{features.length + project.addons.length} features</span>
            <span>{app.platform === "web" ? "🖥️ Web" : "📱 Mobile"}</span>
            <span>Based on {app.name}</span>
            {app.roles && app.roles.length > 1 && <span>{app.roles.map((r) => r.icon).join(" ")} {app.roles.length} apps</span>}
          </div>
        </div>
        <Ring value={score} size={78} stroke={7} color="#fff" label={<b>{score}%</b>} />
      </div>

      <PlanCard app={app} />
      <h4 className="label">Your total</h4>
      <QuoteTable app={app} project={project} />

      <h4 className="label">Readiness checklist</h4>
      <ul className="checklist">
        {checks.map((c) => (
          <li key={c.label} className={c.ok ? "is-ok" : ""}>
            <span>{c.ok ? "✅" : "⬜"}</span> {c.label}
          </li>
        ))}
      </ul>

      {!project.launchedAt ? (
        <>
          <motion.button className="btn btn-brand btn-xl" whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }} onClick={launch} disabled={starting}>
            {starting ? "Starting the release…" : `🚀 Launch ${project.name || "my app"}`}
          </motion.button>
          {stores.length > 0 && blockers.length > 0 && <p className="muted small">Launching saves your blueprint. It goes to the stores once you fix: {blockers.join("; ")}.</p>}
        </>
      ) : (
        <motion.div className="launched" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <ReleaseTracker project={project} onRetry={() => void startRelease()} />
          {stores.length > 0 && !publishOf(project).releaseId && (
            <div className="card-soft">
              {blockers.length ? (
                <p className="small">📦 Not sent to the stores yet: {blockers.join("; ")}.</p>
              ) : (
                <button className="btn btn-brand btn-sm" disabled={starting} onClick={() => void startRelease()}>
                  {starting ? "Starting…" : "📦 Publish to the stores"}
                </button>
              )}
            </div>
          )}
          <h3>🎉 It's launched!</h3>
          <p className="muted">
            Your app blueprint is ready. It holds every choice you made, so the {app.name} kit can be set up as{" "}
            <b>{project.name}</b> without guesswork{app.pricing ? `, starting with the ${app.pricing.trial} free trial` : ""}.
          </p>
          <div className="row-gap">
            {(
              <a className="btn btn-brand" href={href(`/run/${project.id}`)}>
                ▶ Open my working app
              </a>
            )}
            <button className="btn btn-dark" onClick={download}>
              ⬇️ Download blueprint
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(JSON.stringify(blueprint(), null, 2))
                  .then(() => toast("📋", "Blueprint copied"))
                  .catch(() => toast("⚠️", "Couldn't copy", "Use Download instead"));
              }}
            >
              📋 Copy blueprint
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
