import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { getApp, getEngine } from "../catalog";
import { toast } from "../components/ui";
import { getProject } from "../lib/project";
import { href } from "../lib/router";
import { EngineFrame } from "./Frame";
import { FitDevice } from "../components/Device";
import type { CatalogApp } from "../catalog/types";
import type { Project } from "../lib/project";
import { MODULES } from "./modules";
import { adapterFor } from "./store";
import "./engine.css";

const GUIDES: Record<string, string> = {
  orders: "Place an order as the customer → accept it in the restaurant app → mark it ready → accept and deliver it as the rider. The admin sees everything live.",
  bookings: "Book a service and a slot as the customer → it appears instantly in the owner's day view. Mark it done, then rate it as the customer.",
  pipeline: "Add a lead or open one → move it through the stages with the arrows → set a follow-up. The manager's reports update live.",
};

/** #/run/kit/<kitId> (try a kit) or #/run/<projectId> (a client's customised app). ?role=<id>&solo=1 shows one side full-screen. */
export function RunPage({ target, kitMode, role, solo }: { target: string; kitMode: boolean; role?: string; solo?: boolean }) {
  const project = kitMode ? undefined : getProject(target);
  const app = getApp(kitMode ? target : project?.templateId ?? "");
  const config = app ? getEngine(app.id) : undefined;
  const namespace = kitMode ? `kit-${target}` : `app-${target}`;
  const [resetKey, setResetKey] = useState(0);

  const db = useMemo(() => {
    if (!config) return null;
    const a = adapterFor(namespace);
    if (a.isEmpty()) MODULES[config.module].seed(a, config);
    return a;
  }, [namespace, config, resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (app && !config) return <LiveRun app={app} project={project} kitMode={kitMode} target={target} role={role} solo={solo} />;

  if (!app || !config || !db) {
    return (
      <div className="empty studio-missing">
        <div className="empty-icon">🛠️</div>
        <h2>{app ? `${app.name} isn't a working app yet` : "We couldn't find that app"}</h2>
        <p className="muted">The engine pilot runs Food Delivery, Salon & Spa Booking and Simple CRM. More kits are on the way.</p>
        <a className="btn btn-brand" href={href(app ? `/app/${app.id}` : "/explore")}>
          Back
        </a>
      </div>
    );
  }

  const roles = (app.roles ?? []).filter((r) => r.id in config.roles);
  const name = project?.name || app.name;
  const icon = project?.icon ?? app.icon;
  const base = kitMode ? `/run/kit/${target}` : `/run/${target}`;

  if (solo && role) return <EngineFrame app={app} project={project} config={config} db={db} namespace={namespace} roleId={role} solo />;

  return (
    <div className="run">
      <header className="run-top">
        <a href={href(project ? `/studio/${project.id}` : `/app/${app.id}`)} className="icon-btn" title="Back">
          ←
        </a>
        <span className="studio-app">
          <span className="studio-app-icon" style={{ background: (project?.theme ?? app.theme).primary }}>
            {icon}
          </span>
          <span className="studio-app-name">{name}</span>
        </span>
        <span className="run-live">
          <i /> Working app · live
        </span>
        <div className="studio-actions">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!confirm("Clear all orders, bookings and sign-ins in this demo and start fresh?")) return;
              db.reset();
              roles.forEach((r) => {
                try {
                  localStorage.removeItem(`karokits.session.${namespace}.${r.id}`);
                } catch {
                  /* ignore */
                }
              });
              setResetKey((k) => k + 1);
              toast("↺", "Fresh start", "Starter data is back");
            }}
          >
            ↺ Reset demo
          </button>
        </div>
      </header>
      <div className="run-guide">
        <span>🧭</span>
        <p>
          <b>Try it:</b> {GUIDES[config.module]} Data is shared between every side and every open tab.
        </p>
      </div>
      <div className="run-stage" key={resetKey}>
        {roles.map((r, i) => (
          <motion.div key={r.id} className="run-col" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
            <div className="run-col-head">
              <b>
                {r.icon} {r.name}
              </b>
              <a href={href(`${base}?role=${r.id}&solo=1`)} target="_blank" rel="noreferrer" title="Open this side on its own, e.g. on your phone">
                Open alone ↗
              </a>
            </div>
            <EngineFrame app={app} project={project} config={config} db={db} namespace={namespace} roleId={r.id} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/** Any kit without a dedicated engine: every side as a live, interactive preview sharing one store */
function LiveRun({ app, project, kitMode, target, role, solo }: { app: CatalogApp; project?: Project; kitMode: boolean; target: string; role?: string; solo?: boolean }) {
  const roles = app.roles?.length ? app.roles : [{ id: "main", name: "App", icon: app.icon, description: "" }];
  const base = kitMode ? `/run/kit/${target}` : `/run/${target}`;
  const ns = `live-${project?.id ?? app.id}`;
  const [k, setK] = useState(0);
  if (solo && role) return <div className="run-solo"><FitDevice app={app} project={project} role={role} fitHeight /></div>;
  return (
    <div className="run">
      <header className="run-top">
        <a href={href(project ? `/studio/${project.id}` : `/app/${app.id}`)} className="icon-btn" title="Back">
          ←
        </a>
        <span className="studio-app">
          <span className="studio-app-icon" style={{ background: (project?.theme ?? app.theme).primary }}>
            {project?.icon ?? app.icon}
          </span>
          <span className="studio-app-name">{project?.name || app.name}</span>
        </span>
        <span className="run-live">
          <i /> Working app · live
        </span>
        <div className="studio-actions">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!confirm("Clear all orders, bookings, requests and chats in this demo?")) return;
              adapterFor(ns).reset();
              setK((x) => x + 1);
              toast("↺", "Fresh start");
            }}
          >
            ↺ Reset demo
          </button>
        </div>
      </header>
      <div className="run-guide">
        <span>🧭</span>
        <p>
          <b>Try it:</b> as the {roles[0].name}, open an item and tap its main button (or add to cart and place an order). It appears instantly on the {roles.slice(1).map((r) => r.name).join(" and ") || "other"} side{roles.length > 2 ? "s" : ""}: accept it, start it, complete it, and watch the status update back. Chats are shared too.
        </p>
      </div>
      <div className="run-stage" key={k}>
        {roles.map((r, i) => (
          <motion.div key={r.id} className="run-col" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
            <div className="run-col-head">
              <b>
                {r.icon} {r.name}
              </b>
              <a href={href(`${base}?role=${r.id}&solo=1`)} target="_blank" rel="noreferrer">
                Open alone ↗
              </a>
            </div>
            <div className="run-device">
              <FitDevice app={app} project={project} role={r.id} max={1} />
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
