import { CATALOG } from "./catalog";
import { TeamDevelopers } from "./pages/TeamDevelopers";
import { Toasts } from "./components/ui";
import { href, useRoute } from "./lib/router";
import { useProjects } from "./lib/project";
import { lazy, Suspense } from "react";
import { Home } from "./pages/Home";

// Pages load on demand: the home page shows fast, the heavy Studio and engine only load when opened
const AppDetail = lazy(() => import("./pages/AppDetail").then((m) => ({ default: m.AppDetail })));
const Explore = lazy(() => import("./pages/Explore").then((m) => ({ default: m.Explore })));
const Match = lazy(() => import("./pages/Match").then((m) => ({ default: m.Match })));
const MyApps = lazy(() => import("./pages/MyApps").then((m) => ({ default: m.MyApps })));
const Studio = lazy(() => import("./pages/Studio").then((m) => ({ default: m.Studio })));
const TeamPayments = lazy(() => import("./pages/TeamPayments").then((m) => ({ default: m.TeamPayments })));
const Shot = lazy(() => import("./pages/Shot").then((m) => ({ default: m.Shot })));
const RunPage = lazy(() => import("./engine/RunPage").then((m) => ({ default: m.RunPage })));

// start fetching the likely next pages once the browser is idle
if (typeof window !== "undefined") {
  const warm = () => {
    void import("./pages/Match");
    void import("./pages/Explore");
    void import("./pages/AppDetail");
  };
  ("requestIdleCallback" in window ? (window as Window & { requestIdleCallback: (f: () => void) => void }).requestIdleCallback : (f: () => void) => setTimeout(f, 1500))(warm);
}

export function App() {
  const route = useRoute();
  const projects = useProjects();
  const [first, second] = route.segments;
  const inStudio = first === "studio" || first === "run";

  // Store screenshots for the publishing server: just the app, no portal around it
  if (first === "shot" && second)
    return (
      <Suspense fallback={null}>
        <Shot releaseId={second} kind={route.query.get("kind") ?? "phone"} screen={route.query.get("screen") ?? undefined} />
      </Suspense>
    );

  let page;
  if (!first) page = <Home />;
  else if (first === "match") page = <Match idea={route.query.get("idea") ?? ""} />;
  else if (first === "explore") page = <Explore initialCategory={route.query.get("cat") ?? ""} initialQuery={route.query.get("q") ?? ""} initialTier={route.query.get("tier") ?? ""} />;
  else if (first === "app" && second) page = <AppDetail id={second} />;
  else if (first === "studio" && second) page = <Studio projectId={second} />;
  else if (first === "my-apps") page = <MyApps />;
  else if (first === "team" && second === "payments") page = <TeamPayments />;
  else if (first === "team" && second === "developers") page = <TeamDevelopers />;
  else if (first === "run" && second === "kit" && route.segments[2])
    page = <RunPage target={route.segments[2]} kitMode role={route.query.get("role") ?? undefined} solo={route.query.get("solo") === "1"} />;
  else if (first === "run" && second) page = <RunPage target={second} kitMode={false} role={route.query.get("role") ?? undefined} solo={route.query.get("solo") === "1"} />;
  else page = <Home />;

  return (
    <div className={`shell ${inStudio ? "is-studio" : ""}`}>
      <div className="bg-blobs" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      {!inStudio && (
        <header className="topbar">
          <a href={href("/")} className="logo">
            <span className="logo-mark">🧰</span>
            <span>
              Karo <b>Kits</b>
            </span>
          </a>
          <nav className="topnav">
            <a href={href("/explore")} className={first === "explore" ? "is-on" : ""}>
              Kits <span className="count">{CATALOG.length}</span>
            </a>
            <a href={href("/my-apps")} className={first === "my-apps" ? "is-on" : ""}>
              My apps {projects.length > 0 && <span className="count">{projects.length}</span>}
            </a>
            <a href={href("/")} className="btn btn-dark btn-sm">
              ✨ New idea
            </a>
          </nav>
        </header>
      )}
      <main key={route.path}>
        <Suspense fallback={<div className="page-loading"><span /></div>}>{page}</Suspense>
      </main>
      <Toasts />
    </div>
  );
}
