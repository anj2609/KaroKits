import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

/* Small UI kit for working apps. Colours come from the kit theme (--t-* variables). */

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const money = (n: number) => `₹${inr.format(Math.round(n))}`;

export function ago(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function Page({ title, subtitle, right, children }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="ek-page">
      <div className="ek-page-head">
        <div className="ek-grow">
          <div className="ek-h1">{title}</div>
          {subtitle && <div className="ek-sub">{subtitle}</div>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Btn({
  children,
  onClick,
  kind = "primary",
  small,
  block,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: "primary" | "ghost" | "danger" | "soft";
  small?: boolean;
  block?: boolean;
  disabled?: boolean;
}) {
  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.96 }}
      className={`ek-btn ek-btn-${kind} ${small ? "is-small" : ""} ${block ? "is-block" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </motion.button>
  );
}

export function Card({ children, onClick, active }: { children: ReactNode; onClick?: () => void; active?: boolean }) {
  return (
    <div className={`ek-card ${onClick ? "is-tappable" : ""} ${active ? "is-active" : ""}`} onClick={onClick} role={onClick ? "button" : undefined}>
      {children}
    </div>
  );
}

export function Row({ icon, title, sub, right, onClick }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void }) {
  return (
    <div className={`ek-row ${onClick ? "is-tappable" : ""}`} onClick={onClick}>
      {icon && <div className="ek-row-icon">{icon}</div>}
      <div className="ek-grow ek-min0">
        <div className="ek-row-title">{title}</div>
        {sub && <div className="ek-row-sub">{sub}</div>}
      </div>
      {right && <div className="ek-row-right">{right}</div>}
    </div>
  );
}

const TONES: Record<string, string> = {
  new: "#2563EB",
  placed: "#2563EB",
  booked: "#2563EB",
  accepted: "#7C3AED",
  confirmed: "#7C3AED",
  ready: "#D97706",
  picked: "#0891B2",
  delivered: "#059669",
  completed: "#059669",
  won: "#059669",
  rejected: "#DC2626",
  cancelled: "#DC2626",
  "no-show": "#DC2626",
  lost: "#DC2626",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const c = tone ? TONES[tone] ?? tone : undefined;
  return (
    <span className="ek-badge" style={c ? { color: c, background: `${c}1A` } : undefined}>
      {children}
    </span>
  );
}

export function Empty({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <div className="ek-empty">
      <div className="ek-empty-icon">{icon}</div>
      <b>{title}</b>
      {sub && <div className="ek-sub">{sub}</div>}
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="ek-stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

export function Stats({ children }: { children: ReactNode }) {
  return <div className="ek-stats">{children}</div>;
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="ek-section">
      <div className="ek-section-head">
        <span>{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="ek-seg">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "is-on" : ""} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="ek-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Stepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  if (value === 0)
    return (
      <button className="ek-add" onClick={() => onChange(1)}>
        ADD
      </button>
    );
  return (
    <div className="ek-stepper">
      <button onClick={() => onChange(value - 1)} aria-label="Remove one">
        −
      </button>
      <b>{value}</b>
      <button onClick={() => onChange(value + 1)} aria-label="Add one">
        +
      </button>
    </div>
  );
}

/** Bottom sheet inside the frame */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="ek-sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className="ek-sheet"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ek-sheet-head">
              <b>{title}</b>
              <button onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="ek-sheet-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Status timeline: steps done / current / to come */
export function Timeline({ steps, current }: { steps: { id: string; label: string }[]; current: string }) {
  const idx = steps.findIndex((s) => s.id === current);
  return (
    <div className="ek-timeline">
      {steps.map((s, i) => (
        <div key={s.id} className={`ek-tl-step ${i < idx ? "is-done" : i === idx ? "is-now" : ""}`}>
          <span className="ek-tl-dot">{i < idx ? "✓" : i + 1}</span>
          <span>{s.label}</span>
        </div>
      ))}
    </div>
  );
}
