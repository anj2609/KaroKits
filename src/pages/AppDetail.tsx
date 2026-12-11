import { motion } from "motion/react";
import { DevConnectCard } from "../components/DevConnect";
import { useEffect, useState } from "react";
import { getApp } from "../catalog";
import { categoryIcon } from "../catalog/categories";
import { FitDevice } from "../components/Device";
import { Channels, PlanCard, RoleSwitcher, TierBadge } from "../components/Kit";
import { getEngine, screenRole } from "../catalog";
import { Pill } from "../components/ui";
import { href } from "../lib/router";
import { startRemix } from "../lib/start";

/** Finds a live demo: an explicit URL, or a web build copied by `npm run sync-demos` */
function useDemoUrl(id: string, url?: string, webBuild?: string) {
  const [found, setFound] = useState<string | undefined>(url);
  useEffect(() => {
    if (url || !webBuild) return;
    let alive = true;
    fetch(`${import.meta.env.BASE_URL}demos/${id}/synced.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && j && setFound(`${import.meta.env.BASE_URL}demos/${id}/index.html`))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, url, webBuild]);
  return found;
}

const PIN_QUERY = "(min-width: 981px) and (min-height: 700px)";
/** True while the phone panel is pinned and sized to the window (see .detail-stage CSS) */
function usePinnedStage() {
  const [on, setOn] = useState(() => matchMedia(PIN_QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(PIN_QUERY);
    const fn = () => setOn(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return on;
}

export function AppDetail({ id }: { id: string }) {
  const app = getApp(id);
  const pinned = usePinnedStage();
  const [screen, setScreen] = useState<string | undefined>(app?.screens[0]?.id);
  const [role, setRole] = useState<string | undefined>(app?.roles?.[0]?.id);
  const switchRole = (r: string) => {
    setRole(r);
    setScreen(app?.screens.find((s) => app && screenRole(app, s) === r)?.id);
  };
  const [live, setLive] = useState(false);
  const demoUrl = useDemoUrl(id, app?.demo?.url, app?.demo?.webBuild);

  if (!app) {
    return (
      <div className="empty">
        <div className="empty-icon">🫥</div>
        <h2>That kit isn't in the catalogue</h2>
        <a className="btn btn-brand" href={href("/explore")}>
          Back to explore
        </a>
      </div>
    );
  }

  return (
    <div className="detail">
      <a href={href("/explore")} className="back">
        ← All kits
      </a>
      <div className="detail-grid">
        <div className="detail-stage" style={{ background: `radial-gradient(circle at 30% 20%, ${app.theme.primary}33, transparent 60%), radial-gradient(circle at 80% 80%, ${app.theme.accent}33, transparent 55%)` }}>
          <RoleSwitcher app={app} role={role} onChange={switchRole} />
          <div className="screen-pills">
            {demoUrl && (
              <button className={`live-toggle ${live ? "is-on" : ""}`} onClick={() => setLive(!live)}>
                {live ? "◼ Stop live demo" : "▶ Try the real app"}
              </button>
            )}
            {!live &&
              app.screens.filter((s) => !role || screenRole(app, s) === role).map((s) => (
                <button key={s.id} className={screen === s.id ? "is-on" : ""} onClick={() => setScreen(s.id)}>
                  {s.icon} {s.name}
                </button>
              ))}
          </div>
          <FitDevice className={pinned ? "stage-fit" : undefined} fitHeight={pinned} app={app} role={role} screenId={screen} onScreenChange={setScreen} demoUrl={live ? demoUrl : undefined} />
          {!live && <p className="muted small center">It's clickable: tap the tabs inside the preview{app.roles && app.roles.length > 1 ? ", or switch sides above" : ""}.</p>}
        </div>

        <motion.div className="detail-info" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
          <div className="detail-title">
            <span className="app-icon lg">{app.icon}</span>
            <div>
              <h1>{app.name}</h1>
              <p className="lead-sm">{app.tagline}</p>
              {app.highlight && <div className="highlight lg">✨ {app.highlight}</div>}
            </div>
          </div>
          <div className="pill-row">
            <Pill>
              {categoryIcon(app.category)} {app.category}
            </Pill>
            <TierBadge app={app} />
            {app.pricing && <Pill tone="ok">🎁 {app.pricing.trial} free trial</Pill>}
            {app.launchTime && <Pill tone="ok">⏱️ {app.launchTime}</Pill>}
            {demoUrl && <Pill tone="brand">⚡ Live demo</Pill>}
            {getEngine(app.id) && <Pill tone="brand">⚡ Working app</Pill>}
          </div>
          <p>{app.description}</p>

          <div className="cta-row">
            <button className="btn btn-brand btn-lg" onClick={() => startRemix(app)}>
              🪄 Make it mine
            </button>
            <a className="btn btn-dark btn-lg" href={href(`/run/kit/${app.id}`)}>
              ▶ Try it working
            </a>
          </div>
          <div className="devc-inline">
            <DevConnectCard appName={app.name} />
          </div>

          <Channels app={app} />

          {app.roles && app.roles.length > 1 && (
            <>
              <h4 className="label">{app.roles.length} apps in one kit</h4>
              <div className="role-cards">
                {app.roles.map((r) => (
                  <button key={r.id} className={`role-card ${role === r.id ? "is-on" : ""}`} onClick={() => switchRole(r.id)}>
                    <span className="role-card-icon">{r.icon}</span>
                    <b>
                      {r.name} {(r.platform ?? app.platform) === "web" ? "panel" : "app"}
                    </b>
                    <small>{r.description}</small>
                  </button>
                ))}
              </div>
            </>
          )}

          <PlanCard app={app} />

          <h4 className="label">What's inside</h4>
          <div className="feature-list">
            {app.features.map((f, i) => (
              <motion.div key={f.id} className="feature-row" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.04 }}>
                <span className="feature-icon">{f.icon}</span>
                <div>
                  <b>{f.name}</b> {f.core && <span className="core-tag">core</span>}
                  <div className="muted small">{f.description}</div>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="two-col">
            <div>
              <h4 className="label">Perfect for</h4>
              <ul className="ticks">
                {app.idealFor.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            {app.stack && (
              <div>
                <h4 className="label">Built with</h4>
                <div className="pill-row">
                  {app.stack.map((s) => (
                    <Pill key={s} tone="soft">
                      {s}
                    </Pill>
                  ))}
                </div>
              </div>
            )}
          </div>

          {app.screenshots.length > 0 && (
            <>
              <h4 className="label">Screenshots</h4>
              <div className="shots">
                {app.screenshots.map((src) => (
                  <img key={src} src={src} alt={`${app.name} screenshot`} loading="lazy" />
                ))}
              </div>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
