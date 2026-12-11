import { useEffect, useMemo, useState } from "react";
import { getApp } from "../catalog";
import { AppIcon } from "../components/AppIcon";
import { Device } from "../components/Device";
import { call } from "../lib/publishApi";
import { resolveScreens, type Project } from "../lib/project";
import "../styles/shot.css";

/**
 * #/shot/<releaseId>?kind=list|phone|graphic&screen=<id>
 *
 * Opened only by the publishing server's headless Chrome (server/shots.ts) to take store
 * screenshots: the client's app exactly as finished in the Studio, full screen with no phone
 * frame, at whatever size the server sets. Signals the server through window globals.
 */

declare global {
  interface Window {
    __shotReady?: boolean;
    __shotError?: string;
    __shotScreens?: { id: string; name: string }[];
  }
}

/** The phone preview's own screen width; the shot zooms it up so the layout matches the preview exactly */
const PHONE_W = 280;
/** Not worth showing in a store listing */
const SKIP = /^(signup|login|sign-?in|sign-?up|onboarding|splash)$/i;

export function Shot({ releaseId, kind, screen }: { releaseId: string; kind: string; screen?: string }) {
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("shot-mode");
    call<{ project: Project }>("GET", `/releases/${releaseId}/shot-data`)
      .then((d) => setProject(d.project))
      .catch((e: Error) => (window.__shotError = e.message));
  }, [releaseId]);

  const app = project ? getApp(project.templateId) : undefined;
  const mainRole = app?.roles?.[0]?.id;
  const screens = useMemo(() => (app && project ? resolveScreens(app, project, mainRole) : []), [app, project, mainRole]);

  useEffect(() => {
    if (!project) return;
    if (!app) {
      window.__shotError = `Kit ${project.templateId} isn't in this portal`;
      return;
    }
    if (kind === "list") window.__shotScreens = screens.filter((s) => !SKIP.test(s.screen.id)).map((s) => ({ id: s.screen.id, name: s.screen.name }));
  }, [project, app, kind, screens]);

  // Ready once every picture and font has loaded and the entry animations have settled
  useEffect(() => {
    if (!project || !app || kind === "list") return;
    let gone = false;
    (async () => {
      await document.fonts.ready;
      for (let k = 0; k < 40; k++) {
        const imgs = [...document.images];
        if (imgs.every((i) => i.complete)) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      await new Promise((r) => setTimeout(r, 1400));
      if (!gone) window.__shotReady = true;
    })();
    return () => {
      gone = true;
    };
  }, [project, app, kind, screen]);

  if (!project || !app) return null;

  if (kind === "graphic") {
    const t = project.theme ?? app.theme;
    return (
      <div className="shot-graphic" style={{ background: `linear-gradient(120deg, ${t.primary}, ${t.accent})` }}>
        <AppIcon style={project.iconStyle} glyph={project.icon} theme={t} size={190} />
        <div>
          <b>{project.name || app.name}</b>
          <span>{project.tagline || app.tagline}</span>
        </div>
      </div>
    );
  }

  const zoom = window.innerWidth / PHONE_W;
  return (
    <div className="shot-stage" style={{ ["--shot-zoom" as string]: zoom, ["--shot-h" as string]: `${window.innerHeight / zoom}px` }}>
      <Device key={screen} app={app} project={project} role={mainRole} screenId={screen} interactive={false} />
    </div>
  );
}
