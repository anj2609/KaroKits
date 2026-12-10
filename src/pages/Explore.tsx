import { useEffect, useMemo, useState } from "react";
import { CATALOG, categoriesInCatalog, getEngine } from "../catalog";
import { categoryIcon } from "../catalog/categories";
import { TIERS } from "../catalog/tiers";
import type { CatalogApp } from "../catalog/types";
import { DeviceThumb } from "../components/Device";
import { Channels, PriceLine, TierBadge } from "../components/Kit";
import { analyzeIdea } from "../lib/match";
import { href } from "../lib/router";
import { startRemix } from "../lib/start";

export function AppCard({ app, percent, delay = 0 }: { app: CatalogApp; percent?: number; delay?: number }) {
  return (
    <div className="app-card" style={{ animationDelay: `${delay}s` }}>
      <a href={href(`/app/${app.id}`)} className="app-card-art" style={{ background: `linear-gradient(135deg, ${app.theme.primary}22, ${app.theme.accent}33)` }}>
        <DeviceThumb app={app} scale={{ web: 0.42, phone: 0.34 }} />
        <span className="card-badges">
          {percent !== undefined && <span className="fit-badge">{percent}% fit</span>}
          {app.featured && <span className="featured-badge">★ Featured</span>}
          {getEngine(app.id) && <span className="works-badge">⚡ Working app</span>}
          {app.roles && app.roles.length > 1 && (
            <span className="roles-badge" title={app.roles.map((r) => r.name).join(" + ")}>
              {app.roles.length} apps in 1
            </span>
          )}
        </span>
      </a>
      <div className="app-card-body">
        <div className="app-card-title">
          <span className="app-icon sm">{app.icon}</span>
          <div className="grow">
            <h3>{app.name}</h3>
            <span className="muted small">
              {categoryIcon(app.category)} {app.category}
            </span>
          </div>
        </div>
        <p className="small">{app.tagline}</p>
        {app.highlight && <div className="highlight">✨ {app.highlight}</div>}
        <div className="card-meta">
          <TierBadge app={app} />
          <PriceLine app={app} short />
        </div>
        <Channels app={app} />
        <div className="row-gap">
          <button className="btn btn-dark btn-sm" onClick={() => startRemix(app)}>
            🪄 Make it mine
          </button>
          <a className="btn btn-ghost btn-sm" href={href(`/app/${app.id}`)}>
            Peek inside
          </a>
        </div>
      </div>
    </div>
  );
}

type Sort = "name" | "price-low" | "price-high";

export function Explore({ initialCategory, initialQuery, initialTier }: { initialCategory: string; initialQuery: string; initialTier?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [tier, setTier] = useState(initialTier ?? "");
  const [platform, setPlatform] = useState<"all" | "mobile" | "web">("all");
  const [sort, setSort] = useState<Sort>("name");
  const categories = useMemo(categoriesInCatalog, []);
  const PAGE = 24;
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [query, category, tier, platform, sort]);

  const list = useMemo(() => {
    const filtered = CATALOG.filter(
      (a) =>
        (!category || a.category === category) &&
        (!tier || a.pricing?.tier === tier) &&
        (platform === "all" || a.platform === platform),
    );
    let rows: { app: CatalogApp; percent?: number }[] = query.trim()
      ? analyzeIdea(query, filtered).results.map((r) => ({ app: r.app, percent: r.percent }))
      : filtered.map((app) => ({ app }));
    // featured kits lead the default list
    if (sort === "name" && !query.trim()) rows = [...rows.filter((r) => r.app.featured), ...rows.filter((r) => !r.app.featured)];
    if (sort !== "name") {
      const price = (a: CatalogApp) => a.pricing?.oneTime ?? 0;
      rows = [...rows].sort((x, y) => (sort === "price-low" ? price(x.app) - price(y.app) : price(y.app) - price(x.app)) || x.app.name.localeCompare(y.app.name));
    }
    return rows;
  }, [query, category, tier, platform, sort]);

  return (
    <div className="explore">
      <div className="explore-head">
        <div>
          <h1>Explore {CATALOG.length} kits</h1>
          <p className="muted">Every kit is a ready-made app. Pick one, preview every side of it, then make it yours.</p>
        </div>
        <div className="search-box">
          <span>🔍</span>
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: “salon”, “delivery”, “like Swiggy”…" />
          {query && (
            <button className="x" onClick={() => setQuery("")} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="tier-pills scroll-row">
        <button className={!tier ? "is-on" : ""} onClick={() => setTier("")}>
          All plans
        </button>
        {TIERS.map((t) => (
          <button
            key={t.tier}
            className={tier === t.tier ? "is-on" : ""}
            onClick={() => setTier(tier === t.tier ? "" : t.tier)}
            style={tier === t.tier ? { background: t.color, borderColor: t.color } : undefined}
          >
            {t.emoji} {t.tier}
            <small>from ₹{(t.oneTime / 1000).toFixed(0)}k</small>
          </button>
        ))}
      </div>

      <div className="filters">
        <div className="cat-pills scroll-row">
          <button className={!category ? "is-on" : ""} onClick={() => setCategory("")}>
            ✨ All
          </button>
          {categories.map((c) => (
            <button key={c} className={category === c ? "is-on" : ""} onClick={() => setCategory(category === c ? "" : c)}>
              {categoryIcon(c)} {c}
            </button>
          ))}
        </div>
      </div>

      <div className="row-between result-bar">
        <p className="muted small">
          {list.length} kit{list.length === 1 ? "" : "s"}
          {query && ` matching “${query}”`}
        </p>
        <div className="row-gap">
          <div className="segmented">
            {(["all", "mobile", "web"] as const).map((p) => (
              <button key={p} className={platform === p ? "is-on" : ""} onClick={() => setPlatform(p)}>
                {p === "all" ? "All" : p === "mobile" ? "📱 Phone-first" : "🖥️ Desk-first"}
              </button>
            ))}
          </div>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort kits">
            <option value="name">{query ? "Best match" : "A–Z"}</option>
            <option value="price-low">Price: low to high</option>
            <option value="price-high">Price: high to low</option>
          </select>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">🧐</div>
          <h2>Nothing here yet</h2>
          <p className="muted">Try another word or clear the filters.</p>
        </div>
      ) : (
        <>
          <div className="app-grid">
            {list.slice(0, shown).map(({ app, percent }, i) => (
              <AppCard key={app.id} app={app} percent={percent} delay={Math.min(i % PAGE, 8) * 0.03} />
            ))}
          </div>
          {shown < list.length && (
            <div className="more-row">
              <button className="btn btn-ghost btn-lg" onClick={() => setShown((n) => n + PAGE)}>
                Show more kits · {list.length - shown} left
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
