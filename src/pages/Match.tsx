import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { CATALOG } from "../catalog";
import { getAddon } from "../catalog/addons";
import { categoryIcon } from "../catalog/categories";
import { DeviceThumb, FitDevice } from "../components/Device";
import { Pill, Ring } from "../components/ui";
import { Channels, PriceLine, RoleSwitcher, TierBadge } from "../components/Kit";
import { analyzeIdea, type MatchResult } from "../lib/match";
import { href, navigate } from "../lib/router";
import { startRemix } from "../lib/start";
import { planFromIdea } from "../lib/generate";
import { draftProject, saveProject } from "../lib/project";
import { AppIcon } from "../components/AppIcon";
import { generateIcons, type IconStyle } from "../lib/icons";
import { suggestNames } from "../lib/names";

const THINKING = ["Reading your idea", `Checking ${CATALOG.length} ready-made kits`, "Ranking the best fits"];

export function Match({ idea }: { idea: string }) {
  const [draft, setDraft] = useState(idea);
  const [step, setStep] = useState(0);
  const [topRole, setTopRole] = useState<string | undefined>();
  const analysis = useMemo(() => analyzeIdea(idea, CATALOG), [idea]);
  const thinking = step < THINKING.length;

  useEffect(() => {
    setStep(0);
    const timers = THINKING.map((_, i) => setTimeout(() => setStep(i + 1), 420 * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, [idea]);

  const plan = useMemo(() => planFromIdea(idea, analysis), [idea, analysis]);
  const baseApp = useMemo(
    () => (plan ? draftProject(plan.base, { idea, addons: plan.addons, name: plan.name, tagline: plan.tagline, imports: plan.borrowed.map(({ kitId, screenId }) => ({ kitId, screenId })) }, "idea-draft") : null),
    [plan, idea],
  );
  const [draftRole, setDraftRole] = useState<string | undefined>();
  const [override, setOverride] = useState<{ name?: string; icon?: IconStyle }>({});
  useEffect(() => setOverride({}), [idea]);
  // the app built for the idea, with any name/icon the person regenerated
  const ideaApp = baseApp && {
    ...baseApp,
    name: override.name ?? baseApp.name,
    iconStyle: override.icon ?? baseApp.iconStyle,
    icon: override.icon?.mode === "emoji" ? override.icon.glyph : baseApp.icon,
  };
  const createCustom = () => {
    if (!plan || !ideaApp) return;
    const p = { ...ideaApp, id: Math.random().toString(36).slice(2, 10), createdAt: Date.now() };
    saveProject(p);
    navigate(`/studio/${p.id}`);
  };
  const [top, ...rest] = analysis.results;
  const others = rest.filter((r) => r.percent >= 40).slice(0, 6);
  const remix = (r: MatchResult) =>
    startRemix(r.app, { idea, addons: analysis.suggestedAddons, name: analysis.suggestedName });

  return (
    <div className="match">
      <form
        className="refine"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) navigate(`/match?idea=${encodeURIComponent(draft.trim())}`);
        }}
      >
        <span className="refine-icon">💡</span>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Describe your app idea…" />
        <button className="btn btn-brand btn-sm">Match again</button>
      </form>

      <AnimatePresence mode="wait">
        {thinking ? (
          <motion.div key="thinking" className="thinking" exit={{ opacity: 0, y: -10 }}>
            <div className="scanner">
              {CATALOG.slice(0, 12).map((a, i) => (
                <motion.span
                  key={a.id}
                  className="scan-icon"
                  initial={{ opacity: 0.2, scale: 0.8 }}
                  animate={{ opacity: [0.2, 1, 0.2], scale: [0.8, 1.15, 0.8] }}
                  transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.09 }}
                >
                  {a.icon}
                </motion.span>
              ))}
            </div>
            <ul className="think-steps">
              {THINKING.map((t, i) => (
                <li key={t} className={i < step ? "is-done" : i === step ? "is-active" : ""}>
                  <span className="tick">{i < step ? "✓" : i === step ? "•" : ""}</span>
                  {t}
                </li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <motion.div key="results" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            {analysis.understood.length > 0 && (
              <div className="understood">
                <span className="muted small">We picked up on</span>
                {analysis.understood.map((w) => (
                  <Pill key={w} tone={top?.matchedWords.includes(w) ? "brand" : undefined}>
                    {w}
                  </Pill>
                ))}
                {analysis.platformHint && <Pill tone="soft">{analysis.platformHint === "web" ? "🖥️ web" : "📱 mobile"}</Pill>}
              </div>
            )}

            {!top ? (
              <div className="empty">
                <div className="empty-icon">🔭</div>
                <h2>No close match yet</h2>
                <p className="muted">
                  Try describing who uses it and what they do, like “customers book a slot and pay a deposit”.
                </p>
                <a className="btn btn-brand" href={href("/explore")}>
                  Browse all {CATALOG.length} kits
                </a>
              </div>
            ) : (
              <>
                {plan && ideaApp && (
                  <section className="custom-app">
                    <div className="custom-device">
                      <RoleSwitcher app={plan.base} role={draftRole ?? plan.base.roles?.[0]?.id} onChange={setDraftRole} compact />
                      <FitDevice app={plan.base} project={ideaApp} role={draftRole} key={draftRole ?? "main"} />
                    </div>
                    <div className="custom-info">
                      <div className="badge-custom">✨ Built for your idea</div>
                      <div className="top-title">
                        <AppIcon style={ideaApp.iconStyle} glyph={ideaApp.icon} theme={ideaApp.theme} size={56} animateKey={JSON.stringify(ideaApp.iconStyle ?? ideaApp.icon)} />
                        <div className="grow">
                          <h1>{ideaApp.name}</h1>
                          <p className="muted">{plan.tagline}</p>
                        </div>
                      </div>
                      <div className="regen-row">
                        <button className="regen" onClick={() => setOverride((o) => ({ ...o, name: suggestNames(plan.base, idea, Date.now()).find((n) => n !== ideaApp.name) }))}>
                          🔄 New name
                        </button>
                        <button className="regen" onClick={() => setOverride((o) => ({ ...o, icon: generateIcons(plan.base, ideaApp.name, ideaApp.theme, Date.now(), 1)[0] }))}>
                          🔄 New icon
                        </button>
                      </div>
                      <h4 className="label">How we put it together</h4>
                      <ul className="recipe">
                        <li>
                          <span className="recipe-icon">{plan.base.icon}</span>
                          <div>
                            <b>Base: {plan.base.name}</b>
                            <small>
                              {plan.base.screens.length} screens · {plan.base.features.length} features
                              {plan.baseCovers.length ? ` · covers ${plan.baseCovers.join(", ")}` : ""}
                            </small>
                          </div>
                        </li>
                        {plan.borrowed.map((b) => (
                          <li key={b.kitId + b.screenId}>
                            <span className="recipe-icon">{b.screenIcon}</span>
                            <div>
                              <b>+ “{b.screenName}” screen from {b.kitIcon} {b.kitName}</b>
                              <small>for {b.covers.join(", ")}</small>
                            </div>
                          </li>
                        ))}
                        {plan.addons.map((id) => {
                          const a = getAddon(id);
                          return a ? (
                            <li key={id}>
                              <span className="recipe-icon">{a.icon}</span>
                              <div>
                                <b>+ {a.name}</b>
                                <small>{a.description}</small>
                              </div>
                            </li>
                          ) : null;
                        })}
                        {plan.uncovered.length > 0 && (
                          <li className="recipe-todo">
                            <span className="recipe-icon">🧩</span>
                            <div>
                              <b>Not covered yet: {plan.uncovered.join(", ")}</b>
                              <small>Add a screen for it from any template in the Studio</small>
                            </div>
                          </li>
                        )}
                      </ul>
                      <div className="card-meta top-meta">
                        <TierBadge app={plan.base} />
                        <PriceLine app={plan.base} />
                      </div>
                      <div className="cta-row">
                        <button className="btn btn-brand btn-lg" onClick={createCustom}>
                          🚀 Create this app
                        </button>
                        <button className="btn btn-ghost btn-lg" onClick={() => document.getElementById("templates")?.scrollIntoView({ behavior: "smooth" })}>
                          See templates ↓
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                <h2 className="or-head" id="templates">Or start from a template</h2>
                <section className="top-match">
                  <div className="top-device">
                    <RoleSwitcher app={top.app} role={topRole ?? top.app.roles?.[0]?.id} onChange={setTopRole} compact />
                    <FitDevice app={top.app} role={topRole} autoplay key={topRole ?? "main"} />
                  </div>
                  <div className="top-info">
                    <div className="badge-best">🏆 Best match</div>
                    <div className="top-title">
                      <span className="app-icon">{top.app.icon}</span>
                      <div>
                        <h1>{top.app.name}</h1>
                        <p className="muted">{top.app.tagline}</p>
                        {top.app.highlight && <div className="highlight">✨ {top.app.highlight}</div>}
                      </div>
                      <Ring value={top.percent} size={74} stroke={7} label={<><b>{top.percent}%</b><small>fit</small></>} />
                    </div>

                    <div className="card-meta top-meta">
                      <TierBadge app={top.app} />
                      <PriceLine app={top.app} />
                      {top.app.pricing && <span className="muted small">· {top.app.pricing.trial} free trial</span>}
                    </div>
                    <Channels app={top.app} />

                    <div className="why">
                      <h4>Why it fits your idea</h4>
                      <ul>
                        {top.matchedWords.length > 0 && (
                          <li>
                            <span>🎯</span>
                            {/* one text run, so the words wrap like a sentence instead of each being a flex item */}
                            <span>
                              Covers{" "}
                              {top.matchedWords.map((w, i) => (
                                <span key={w}>
                                  <mark>{w}</mark>
                                  {i < top.matchedWords.length - 1 ? ", " : ""}
                                </span>
                              ))}
                            </span>
                          </li>
                        )}
                        {top.relatedWords.length > 0 && (
                          <li>
                            <span>🧭</span> Close to {top.relatedWords.join(", ")}
                          </li>
                        )}
                        {top.matchedFeatures.length > 0 && (
                          <li>
                            <span>🧱</span> Already has {top.matchedFeatures.join(", ")}
                          </li>
                        )}
                        <li>
                          <span>👥</span> Built for {top.app.idealFor.slice(0, 3).join(", ").toLowerCase()}
                        </li>
                        <li>
                          <span>🧩</span>{" "}
                          {top.app.roles && top.app.roles.length > 1 ? `${top.app.roles.map((r) => r.name).join(" + ")} · ` : ""}
                          {top.app.screens.length} screens · {top.app.features.length} features
                        </li>
                      </ul>
                    </div>

                    {(analysis.suggestedAddons.length > 0 || analysis.suggestedName) && (
                      <div className="extras">
                        <span className="muted small">We'll also set up</span>
                        {analysis.suggestedName && <Pill tone="ok">✏️ Name: {analysis.suggestedName}</Pill>}
                        {analysis.suggestedAddons.map((id) => {
                          const a = getAddon(id);
                          return a ? (
                            <Pill key={id} tone="ok">
                              {a.icon} {a.name}
                            </Pill>
                          ) : null;
                        })}
                      </div>
                    )}

                    <div className="cta-row">
                      <button className="btn btn-brand btn-lg" onClick={() => remix(top)}>
                        🪄 Make it mine
                      </button>
                      <a className="btn btn-ghost btn-lg" href={href(`/app/${top.app.id}`)}>
                        Look inside
                      </a>
                    </div>
                  </div>
                </section>

                {others.length > 0 && (
                  <section className="section">
                    <div className="section-head">
                      <h2>Also worth a look</h2>
                      <a href={href("/explore")} className="link">
                        Browse everything →
                      </a>
                    </div>
                    <div className="match-grid">
                      {others.map((r, i) => (
                        <motion.div
                          key={r.app.id}
                          className="match-card"
                          initial={{ opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.05 * i }}
                          whileHover={{ y: -4 }}
                        >
                          <a href={href(`/app/${r.app.id}`)} className="match-thumb">
                            <DeviceThumb app={r.app} scale={{ web: 0.42, phone: 0.32 }} />
                          </a>
                          <div className="match-body">
                            <div className="match-top">
                              <span className="app-icon sm">{r.app.icon}</span>
                              <div className="grow">
                                <h3>{r.app.name}</h3>
                                <span className="muted small">
                                  {categoryIcon(r.app.category)} {r.app.category}
                                </span>
                              </div>
                              <Ring value={r.percent} size={46} stroke={5} />
                            </div>
                            <p className="small">{r.app.tagline}</p>
                            <div className="card-meta">
                              <TierBadge app={r.app} />
                              <PriceLine app={r.app} short />
                            </div>
                            {r.matchedWords.length > 0 && (
                              <div className="small muted">
                                Covers {r.matchedWords.slice(0, 4).map((w) => <mark key={w}>{w}</mark>)}
                              </div>
                            )}
                            <div className="row-gap">
                              <button className="btn btn-dark btn-sm" onClick={() => remix(r)}>
                                Make it mine
                              </button>
                              <a className="btn btn-ghost btn-sm" href={href(`/app/${r.app.id}`)}>
                                Peek
                              </a>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
