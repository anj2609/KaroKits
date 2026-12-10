import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { rolePlatform } from "../catalog";
import type { CatalogApp } from "../catalog/types";
import type { Project } from "../lib/project";
import { paySettingsFor } from "../lib/payments";
import { themeVars } from "../lib/theme";
import { MODULES } from "./modules";
import type { Tab } from "./module";
import { useData, type LocalAdapter } from "./store";
import type { EngineConfig, EngineUser } from "./types";
import { Btn, Field, Page, Row } from "./ui";

interface FrameProps {
  app: CatalogApp;
  project?: Project;
  config: EngineConfig;
  db: LocalAdapter;
  namespace: string;
  roleId: string;
  /** Fill the screen instead of drawing a device (for opening one side on a real phone) */
  solo?: boolean;
}

/** One side of a working app (Customer, Rider, Admin…) inside a phone or browser frame */
export function EngineFrame({ app, project, config, db, namespace, roleId, solo }: FrameProps) {
  useData(db);
  const sessionKey = `karokits.session.${namespace}.${roleId}`;
  const [userId, setUserId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(sessionKey);
    } catch {
      return null;
    }
  });
  const user = db.list("users").find((u) => u.id === userId) as EngineUser | undefined;
  const signIn = (id: string | null) => {
    setUserId(id);
    try {
      if (id) localStorage.setItem(sessionKey, id);
      else localStorage.removeItem(sessionKey);
    } catch {
      /* ignore */
    }
  };

  const theme = project?.theme ?? app.theme;
  const appName = project?.name || app.name;
  const icon = project?.icon ?? app.icon;
  const role = app.roles?.find((r) => r.id === roleId);
  const isWeb = rolePlatform(app, roleId) === "web";
  const moduleRole = MODULES[config.module].roles[(config.roles as Record<string, string>)[roleId]];
  const disabled = new Set(project?.disabledFeatures ?? []);
  const can = (capability: string) => !Object.entries(config.capabilities ?? {}).some(([feature, cap]) => cap === capability && disabled.has(feature));

  const pay = project && paySettingsFor(project);
  const ctx = user ? { config, can, user, appName, pay } : null;
  const tabs: Tab[] = useMemo(() => (ctx && moduleRole ? moduleRole.tabs(ctx) : []), [ctx?.user.id, moduleRole, project?.disabledFeatures.join(), pay?.keyId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<string | undefined>();
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];
  useEffect(() => setTab(undefined), [user?.id]);

  const accountTab: Tab = {
    id: "__account",
    label: "Account",
    icon: "👤",
    render: () => (
      <Page title="Account" subtitle={`${role?.icon ?? ""} ${role?.name ?? roleId}`}>
        <div className="ek-card">
          <Row icon="🙂" title={user?.name} sub={`+91 ${user?.phone}`} />
        </div>
        <Btn kind="ghost" block onClick={() => signIn(null)}>
          Sign out
        </Btn>
      </Page>
    ),
  };
  const allTabs = user ? [...tabs, accountTab] : [];
  const current = tab === "__account" ? accountTab : active;

  const body = !moduleRole ? (
    <div className="ek-page">This side isn't part of the working app yet.</div>
  ) : !user ? (
    <SignIn app={app} appName={appName} icon={icon} roleName={role?.name ?? roleId} config={config} db={db} roleId={roleId} onDone={signIn} />
  ) : (
    <motion.div key={current?.id} className="ek-view" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
      {ctx && current?.render({ ...ctx, db, go: setTab })}
    </motion.div>
  );

  const nav = user && (
    <nav className={isWeb ? "ek-sidebar" : "ek-tabbar"}>
      {isWeb && (
        <div className="ek-brand">
          <span className="ek-brand-icon">{icon}</span>
          <span className="ek-min0">
            {appName}
            <small>{role?.name}</small>
          </span>
        </div>
      )}
      {allTabs.map((t) => (
        <button key={t.id} className={current?.id === t.id ? "is-on" : ""} onClick={() => setTab(t.id)}>
          <span className="ek-tab-icon">{t.icon}</span>
          <span className="ek-tab-label">{t.label}</span>
        </button>
      ))}
    </nav>
  );

  const content = isWeb ? (
    <div className="ek-web">
      {nav}
      <div className="ek-main">{body}</div>
    </div>
  ) : (
    <div className="ek-mobile">
      <div className="ek-main">{body}</div>
      {nav}
    </div>
  );

  return (
    <div className={`ek-root ${isWeb ? "is-web" : "is-mobile"} ${solo ? "is-solo" : ""}`} style={themeVars(theme)}>
      {solo ? (
        content
      ) : isWeb ? (
        <div className="dv-browser ek-device">
          <div className="dv-browser-bar">
            <span className="dv-dot" style={{ background: "#FF5F57" }} />
            <span className="dv-dot" style={{ background: "#FEBC2E" }} />
            <span className="dv-dot" style={{ background: "#28C840" }} />
            <span className="dv-url">🔒 {appName.toLowerCase().replace(/[^a-z0-9]+/g, "")}.app/{roleId}</span>
          </div>
          {content}
        </div>
      ) : (
        <div className="dv-phone ek-device">
          <div className="dv-notch" />
          <div className="dv-status">
            <span>9:41</span>
            <span>▂▄▆ 📶 🔋</span>
          </div>
          {content}
        </div>
      )}
    </div>
  );
}

function SignIn({ app, appName, icon, roleName, config, db, roleId, onDone }: { app: CatalogApp; appName: string; icon: string; roleName: string; config: EngineConfig; db: LocalAdapter; roleId: string; onDone: (id: string) => void }) {
  const moduleRole = MODULES[config.module].roles[(config.roles as Record<string, string>)[roleId]];
  const link = moduleRole.link?.(config);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedId, setLinkedId] = useState(link?.options[0]?.id ?? "");
  const [step, setStep] = useState<"details" | "otp">("details");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");

  const create = (n: string, p: string) => {
    const existing = db.list("users").find((u) => u.phone === p && u.role === roleId) as EngineUser | undefined;
    if (existing) return onDone(existing.id);
    const u = db.insert("users", { role: roleId, name: n, phone: p, linkedId: link ? linkedId : undefined });
    onDone(u.id);
  };

  return (
    <div className="ek-signin">
      <div className="ek-signin-hero">
        <span className="ek-signin-icon">{icon}</span>
        <div className="ek-h1">{appName}</div>
        <div className="ek-sub">
          Sign in as {roleName} · {app.tagline}
        </div>
      </div>
      {step === "details" ? (
        <>
          <Field label="Your name">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" />
          </Field>
          <Field label="Mobile number">
            <div className="ek-phone">
              <span>+91</span>
              <input value={phone} inputMode="numeric" maxLength={10} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="98765 43210" />
            </div>
          </Field>
          {link && (
            <Field label={link.label}>
              <select value={linkedId} onChange={(e) => setLinkedId(e.target.value)}>
                {link.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.emoji} {o.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {error && <div className="ek-error">{error}</div>}
          <Btn
            block
            onClick={() => {
              if (name.trim().length < 2) return setError("Please enter your name");
              if (phone.length !== 10) return setError("Enter a 10-digit mobile number");
              setError("");
              setStep("otp");
            }}
          >
            Send OTP
          </Btn>
          <button className="ek-link" onClick={() => create(moduleRole.demoName, `9${String(Math.abs(hash(roleId))).padStart(9, "0").slice(0, 9)}`)}>
            Skip: use a demo {roleName.toLowerCase()} account
          </button>
        </>
      ) : (
        <>
          <div className="ek-sub">
            We sent a code to +91 {phone}. <b>Demo code: 1234</b>
          </div>
          <Field label="OTP">
            <input value={otp} inputMode="numeric" maxLength={4} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="••••" autoFocus />
          </Field>
          {error && <div className="ek-error">{error}</div>}
          <Btn
            block
            onClick={() => {
              if (otp !== "1234") return setError("Wrong code. In the demo it's 1234.");
              create(name.trim(), phone);
            }}
          >
            Verify & continue
          </Btn>
          <button className="ek-link" onClick={() => setStep("details")}>
            ← Change number
          </button>
        </>
      )}
    </div>
  );
}

function hash(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}
