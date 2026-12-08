import { AnimatePresence, motion } from "motion/react";
import { getApp } from "../catalog";
import { DeviceThumb } from "../components/Device";
import { AppIcon } from "../components/AppIcon";
import { Ring, toast } from "../components/ui";
import { deleteProject, duplicateProject, readiness, useProjects } from "../lib/project";
import { href, navigate } from "../lib/router";

function ago(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function MyApps() {
  const projects = useProjects();

  return (
    <div className="my-apps">
      <div className="section-head">
        <div>
          <h1>My apps</h1>
          <p className="muted">Everything you've remixed. Saved in this browser automatically.</p>
        </div>
        <a className="btn btn-brand" href={href("/")}>
          ✨ Start a new idea
        </a>
      </div>

      {projects.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">🪄</div>
          <h2>No apps yet</h2>
          <p className="muted">Describe an idea and we'll find a ready-made app to start from.</p>
          <a className="btn btn-brand" href={href("/")}>
            Describe my idea
          </a>
        </div>
      ) : (
        <motion.div layout className="project-grid">
          <AnimatePresence>
            {projects.map((p, i) => {
              const app = getApp(p.templateId);
              if (!app) return null;
              const score = readiness(p, app);
              return (
                <motion.div
                  key={p.id}
                  layout
                  className="project-card"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ delay: i * 0.04 }}
                  whileHover={{ y: -4 }}
                >
                  <a href={href(`/studio/${p.id}`)} className="project-art" style={{ background: `linear-gradient(140deg, ${p.theme.primary}, ${p.theme.accent})` }}>
                    <DeviceThumb app={app} project={p} scale={{ web: 0.34, phone: 0.44 }} />
                    {p.launchedAt && <span className="launched-badge">🚀 Launched</span>}
                  </a>
                  <div className="project-body">
                    <div className="app-card-title">
                      <AppIcon style={p.iconStyle} glyph={p.icon} theme={p.theme} size={40} />
                      <div className="grow">
                        <h3>{p.name || "Untitled"}</h3>
                        <span className="muted small">
                          from {app.name} · {ago(p.updatedAt)}
                        </span>
                      </div>
                      <Ring value={score} size={44} stroke={5} />
                    </div>
                    <div className="row-gap">
                      <button className="btn btn-dark btn-sm" onClick={() => navigate(`/studio/${p.id}`)}>
                        Open studio
                      </button>
                      {(
                        <button className="btn btn-brand btn-sm" onClick={() => navigate(`/run/${p.id}`)}>
                          ▶ Run
                        </button>
                      )}
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          duplicateProject(p.id);
                          toast("🪞", "Copy made");
                        }}
                      >
                        Duplicate
                      </button>
                      <button
                        className="btn btn-ghost btn-sm danger"
                        onClick={() => {
                          if (confirm(`Delete “${p.name}”? This can't be undone.`)) deleteProject(p.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
}
