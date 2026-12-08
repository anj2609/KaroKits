import { motion } from "motion/react";
import type { CatalogApp } from "../catalog/types";
import { CHANNEL_ICONS, rupees, rupeesShort, tierInfo } from "../catalog/tiers";

/** "View as: Rider · Driver · Admin" — only shown for multi-sided kits */
export function RoleSwitcher({ app, role, onChange, compact }: { app: CatalogApp; role?: string; onChange: (id: string) => void; compact?: boolean }) {
  if (!app.roles || app.roles.length < 2) return null;
  const active = role ?? app.roles[0].id;
  return (
    <div className={`role-switch ${compact ? "is-compact" : ""}`} role="tablist" aria-label="View the app as">
      {!compact && <span className="role-label">View as</span>}
      {app.roles.map((r) => (
        <button key={r.id} role="tab" aria-selected={active === r.id} className={active === r.id ? "is-on" : ""} onClick={() => onChange(r.id)} title={r.description}>
          {active === r.id && <motion.span layoutId={`role-pill-${app.id}${compact ? "-c" : ""}`} className="role-pill-bg" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
          <span className="role-text">
            {r.icon} {r.name}
            {r.platform === "web" && app.platform !== "web" && <small> · web</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function TierBadge({ app }: { app: CatalogApp }) {
  const t = tierInfo(app.pricing?.tier);
  if (!t) return null;
  return (
    <span className="tier-badge" style={{ color: t.color, background: `${t.color}14`, borderColor: `${t.color}33` }}>
      {t.emoji} {/plan$/i.test(t.tier) ? t.tier : `${t.tier} plan`}
    </span>
  );
}

/** ₹1,50,000 + ₹10,000/mo */
export function PriceLine({ app, short }: { app: CatalogApp; short?: boolean }) {
  const p = app.pricing;
  if (!p) return null;
  const f = short ? rupeesShort : rupees;
  return (
    <span className="price-line">
      <b>{f(p.oneTime)}</b>
      <span className="muted"> + {f(p.monthly)}/mo</span>
    </span>
  );
}

export function Channels({ app }: { app: CatalogApp }) {
  if (!app.channels?.length) return null;
  return (
    <span className="channels" title={app.channels.join(" · ")}>
      {app.channels.map((c) => (
        <span key={c} className="channel">
          {CHANNEL_ICONS[c] ?? "•"} {c}
        </span>
      ))}
    </span>
  );
}

/** Pricing card for the detail page and the Studio's launch step */
export function PlanCard({ app }: { app: CatalogApp }) {
  const p = app.pricing;
  const t = tierInfo(p?.tier);
  if (!p || !t) return null;
  return (
    <div className="plan-card" style={{ borderColor: `${t.color}40` }}>
      <div className="plan-head">
        <span className="plan-emoji" style={{ background: `${t.color}18` }}>
          {t.emoji}
        </span>
        <div className="grow">
          <div className="plan-tier" style={{ color: t.color }}>
            {t.tier} plan
          </div>
          <div className="muted small">{t.includes}</div>
        </div>
      </div>
      <div className="plan-prices">
        <div>
          <b>{rupees(p.oneTime)}</b>
          <small>one-time setup</small>
        </div>
        <div>
          <b>{rupees(p.monthly)}</b>
          <small>per month hosting</small>
        </div>
        <div>
          <b>{rupees(p.yearOne)}</b>
          <small>first-year total</small>
        </div>
      </div>
      <div className="plan-trial">🎁 Free {p.trial} trial before you pay</div>
    </div>
  );
}
