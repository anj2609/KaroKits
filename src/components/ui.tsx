import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "motion/react";
import { useSyncExternalStore, type ReactNode } from "react";

export function Ring({ value, size = 56, stroke = 6, label, color = "var(--brand)" }: { value: number; size?: number; stroke?: number; label?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 0.9, ease: "easeOut" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ring-label">{label ?? `${value}%`}</span>
    </div>
  );
}

/* ---------- toasts ---------- */

interface Toast {
  id: number;
  icon: string;
  title: string;
  body?: string;
}

let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let toastSeq = 0;

export function toast(icon: string, title: string, body?: string) {
  const t = { id: ++toastSeq, icon, title, body };
  toasts = [...toasts.slice(-3), t];
  toastListeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    toastListeners.forEach((l) => l());
  }, 3600);
}

export function Toasts() {
  const list = useSyncExternalStore(
    (cb) => {
      toastListeners.add(cb);
      return () => toastListeners.delete(cb);
    },
    () => toasts,
  );
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div
            key={t.id}
            className="toast"
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40 }}
            layout
          >
            <span className="toast-icon">{t.icon}</span>
            <div>
              <div className="toast-title">{t.title}</div>
              {t.body && <div className="toast-body">{t.body}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function celebrate(colors?: string[]) {
  const opts = { colors: colors ?? ["#7C5CFF", "#FF5FA2", "#FFB443", "#2EC4B6"], disableForReducedMotion: true };
  confetti({ ...opts, particleCount: 90, spread: 75, origin: { y: 0.7 } });
  setTimeout(() => confetti({ ...opts, particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } }), 180);
  setTimeout(() => confetti({ ...opts, particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } }), 300);
}

export function Pill({ children, tone }: { children: ReactNode; tone?: "brand" | "soft" | "ok" }) {
  return <span className={`pill ${tone ? `pill-${tone}` : ""}`}>{children}</span>;
}
