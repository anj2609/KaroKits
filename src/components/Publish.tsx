import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { RATING_QUESTIONS, STORES, customerFeatures, defaultRatingAnswers, draftListing, estimateRating, isIncluded, quote, storeSupport, type Listing, type RatingAnswers, type StoreId } from "../catalog/publishing";
import { rupees } from "../catalog/tiers";
import type { CatalogApp } from "../catalog/types";
import type { Project } from "../lib/project";
import { APP_ID_RE, ApiError, defaultAppId, publishApi, type Connection, type Release, type ReleaseRun, type StoreCheck } from "../lib/publishApi";
import { toast } from "./ui";

type Update = (fn: (p: Project) => Project, meta?: { coalesce?: boolean; bump?: boolean }) => void;

export function publishOf(project: Project) {
  return project.publish ?? { stores: [] as StoreId[], account: "managed" as const };
}

/** The listing as it will be submitted: written from the kit, with the client's edits on top */
export function listingFor(app: CatalogApp, project: Project): Listing {
  const pub = publishOf(project);
  const draft = draftListing(app, project.name || app.name, project.tagline, customerFeatures(app, project));
  const { category, ...edits } = pub.listing ?? {};
  return { ...draft, ...(category && !edits.playCategory ? { playCategory: category } : {}), ...edits } as Listing;
}

export function ratingFor(app: CatalogApp, project: Project): RatingAnswers {
  return { ...defaultRatingAnswers(app), ...publishOf(project).rating };
}

/** Studio → Go live: pick stores, account, review the auto-written listing, see the price */
export function PublishStep({ app, project, update }: { app: CatalogApp; project: Project; update: Update }) {
  const pub = publishOf(project);
  const listing = listingFor(app, project);
  const answers = ratingFor(app, project);
  const rating = estimateRating(answers);
  const q = quote(app, pub.stores, pub.account);
  const set = (patch: Partial<typeof pub>, coalesce = false) => update((p) => ({ ...p, publish: { ...publishOf(p), ...patch } }), { coalesce });
  const setListing = (patch: Partial<Listing>) => set({ listing: { ...pub.listing, ...patch } }, true);
  const setAnswer = (id: keyof RatingAnswers, v: boolean) => set({ rating: { ...pub.rating, [id]: v } });
  const toggle = (id: StoreId) => set({ stores: pub.stores.includes(id) ? pub.stores.filter((s) => s !== id) : [...pub.stores, id] });
  const screenNames = app.screens.filter((s) => !s.role || s.role === app.roles?.[0]?.id).map((s) => `${s.icon} ${s.name}`);
  // which build tools the publishing server's computer has (iPhone builds need a Mac with Xcode)
  const [tools, setTools] = useState<{ flutter: boolean; xcode: boolean; java: boolean }>();
  useEffect(() => {
    publishApi.health().then((h) => setTools(h.tools), () => undefined);
  }, []);

  return (
    <div className="step-body">
      <h4 className="label">Where should it go live?</h4>
      <div className="store-grid">
        {(Object.keys(STORES) as StoreId[]).map((id) => {
          const s = STORES[id];
          const sup = storeSupport(app, id);
          const on = pub.stores.includes(id);
          const inc = isIncluded(app, id);
          return (
            <motion.button key={id} whileTap={sup.ok ? { scale: 0.97 } : undefined} className={`store-card ${on ? "is-on" : ""}`} disabled={!sup.ok} onClick={() => sup.ok && toggle(id)} aria-pressed={on}>
              <span className="store-icon">{s.icon}</span>
              <b>{s.name}</b>
              <small>{sup.how}</small>
              <span className="store-price">{!sup.ok ? "Not available" : inc ? "Included in your plan" : `${rupees(s.serviceFee)} + ${rupees(s.upkeepMonthly)}/mo`}</span>
              <small>Review: {s.review}</small>
              {sup.ok && <span className={`switch ${on ? "is-on" : ""}`}><i /></span>}
            </motion.button>
          );
        })}
      </div>
      {tools && pub.stores.includes("appstore") && !tools.xcode && (
        <p className="tool-note">🍎 iPhone builds need the publishing server to run on a Mac with Xcode. This computer can't build them, so run <code>npm run server</code> on a Mac for the App Store release. Google Play works from here.</p>
      )}
      {tools && pub.stores.includes("play") && (!tools.flutter || !tools.java) && (
        <p className="tool-note">🤖 Google Play builds need {[!tools.flutter && "Flutter", !tools.java && "Java (keytool, jarsigner)"].filter(Boolean).join(" and ")} on the computer running <code>npm run server</code>. Install {!tools.flutter && !tools.java ? "them" : "it"} and restart the server.</p>
      )}

      {pub.stores.length > 0 && (
        <>
          <h4 className="label">Developer account</h4>
          <div className="nav-grid acct-grid">
            <button className={`nav-card ${pub.account === "managed" ? "is-on" : ""}`} onClick={() => set({ account: "managed" })}>
              <span className="nav-art">🪪</span>
              We set it up for you
              <small className="muted">In your business name. We need PAN/GST, an ID and a D-U-N-S number for Apple.</small>
            </button>
            <button className={`nav-card ${pub.account === "own" ? "is-on" : ""}`} onClick={() => set({ account: "own" })}>
              <span className="nav-art">🔗</span>
              I already have one
              <small className="muted">Give us release access; store fees aren't charged again.</small>
            </button>
          </div>
          <p className="muted small acct-note">
            {pub.account === "managed"
              ? "Once your account is ready in your business name, our team connects it below. Releases start after that."
              : "Connect your accounts below. Keys go to our publishing server only; they're never stored in this page."}
          </p>

          <h4 className="label">App ID</h4>
          <AppIdField app={app} project={project} set={set} />

          <h4 className="label">Store accounts</h4>
          <ConnectPanel app={app} project={project} set={set} />

          <h4 className="label">Store listing · written for you, edit anything</h4>
          <div className="listing">
            <label>
              <span>
                App name <em className={listing.title.length > 30 ? "over" : ""}>{listing.title.length}/30</em>
              </span>
              <input className="input" value={listing.title} maxLength={30} onChange={(e) => setListing({ title: e.target.value })} />
            </label>
            <label>
              <span>
                Short description <em className={listing.shortDescription.length > 80 ? "over" : ""}>{listing.shortDescription.length}/80</em>
              </span>
              <input className="input" value={listing.shortDescription} maxLength={80} onChange={(e) => setListing({ shortDescription: e.target.value })} />
            </label>
            <label>
              <span>Full description</span>
              <textarea className="input" rows={6} value={listing.fullDescription} onChange={(e) => setListing({ fullDescription: e.target.value })} />
            </label>
            <div className="two-col">
              <label>
                <span>Google Play category</span>
                <input className="input" value={listing.playCategory} onChange={(e) => setListing({ playCategory: e.target.value })} />
              </label>
              <label>
                <span>App Store category</span>
                <input className="input" value={listing.appStoreCategory} onChange={(e) => setListing({ appStoreCategory: e.target.value })} />
              </label>
              <label>
                <span>Privacy policy (we host it)</span>
                <input className="input" value={listing.privacyUrl} onChange={(e) => setListing({ privacyUrl: e.target.value })} />
              </label>
              <label>
                <span>Support email</span>
                <input className="input" value={listing.supportEmail} onChange={(e) => setListing({ supportEmail: e.target.value })} />
              </label>
            </div>
            <div className="rating-qs">
              <span className="rating-title">Content rating questions</span>
              {RATING_QUESTIONS.map((r) => (
                <div key={r.id} className="rating-q">
                  <span>{r.q}</span>
                  <div className="seg">
                    <button className={answers[r.id] ? "is-on" : ""} onClick={() => setAnswer(r.id, true)} aria-pressed={answers[r.id]}>
                      Yes
                    </button>
                    <button className={!answers[r.id] ? "is-on" : ""} onClick={() => setAnswer(r.id, false)} aria-pressed={!answers[r.id]}>
                      No
                    </button>
                  </div>
                </div>
              ))}
              <div className="rating-result">
                {pub.stores.includes("play") && (
                  <span>
                    🤖 Google Play: <b>{rating.play}</b>
                  </span>
                )}
                {pub.stores.includes("appstore") && (
                  <span>
                    🍎 App Store: <b>{rating.appstore}</b>
                  </span>
                )}
              </div>
              <span className="muted small">An estimate. Each store gives the final rating from its own questionnaire, which we fill in with these answers.</span>
            </div>
            <div className="shots-auto">
              <span>📸 Screenshots are captured automatically from your screens:</span>
              <div className="name-chips">
                {screenNames.slice(0, 6).map((n) => (
                  <span key={n} className="chip">
                    {n}
                  </span>
                ))}
              </div>
              <span className="muted small">App icon and feature graphic are made from your icon {project.icon} and colours.</span>
            </div>
          </div>
        </>
      )}

      <h4 className="label">Your price</h4>
      <QuoteTable app={app} project={project} />
      {pub.stores.length === 0 && <p className="muted small">Pick a store above to add publishing to your quote.</p>}
      {q.lines.some((l) => l.passThrough) && <p className="muted small">Store fees are charged by Google/Apple in USD and passed through at cost; rupee amounts are approximate.</p>}
    </div>
  );
}

export function QuoteTable({ app, project }: { app: CatalogApp; project: Project }) {
  const pub = publishOf(project);
  const q = quote(app, pub.stores, pub.account);
  return (
    <div className="quote">
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>One-time</th>
            <th>Monthly</th>
          </tr>
        </thead>
        <tbody>
          {q.lines.map((l) => (
            <tr key={l.label} className={l.passThrough ? "is-pass" : ""}>
              <td>
                {l.label}
                {l.note && <small>{l.note}</small>}
              </td>
              <td>{l.included ? "Included" : l.oneTime ? rupees(l.oneTime) : l.yearly ? `${rupees(l.yearly)}/yr` : "—"}</td>
              <td>{l.included ? "—" : l.monthly ? rupees(l.monthly) : "—"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Total</td>
            <td>
              {rupees(q.oneTime)}
              {q.yearly ? <small>+ {rupees(q.yearly)}/yr store fee</small> : null}
            </td>
            <td>{rupees(q.monthly)}</td>
          </tr>
        </tfoot>
      </table>
      <div className="quote-year">
        First-year total <b>{rupees(q.firstYear)}</b>
        {app.pricing && <span> · {app.pricing.trial} free trial first</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* App ID and store accounts                                           */
/* ------------------------------------------------------------------ */

type SetPub = (patch: Partial<NonNullable<Project["publish"]>>, coalesce?: boolean) => void;

export const appIdOf = (project: Project) => publishOf(project).appId ?? defaultAppId(project.name);

/** Kits need real app code (a Flutter project) before anything can be built for the stores */
export const hasAppCode = (app: CatalogApp) => !!app.source;

function AppIdField({ project, set }: { app: CatalogApp; project: Project; set: SetPub }) {
  const id = appIdOf(project);
  const ok = APP_ID_RE.test(id);
  const locked = !!publishOf(project).releaseId;
  return (
    <div className="listing">
      <label>
        <span>
          Package name / bundle ID <em className={ok ? "" : "over"}>{ok ? (locked ? "in use" : "") : "letters, digits and dots only"}</em>
        </span>
        <input className="input mono" value={id} onChange={(e) => set({ appId: e.target.value.trim() }, true)} spellCheck={false} />
      </label>
      <span className="muted small">The same ID is used on Google Play and the App Store. It can't change once the app is in a store.</span>
    </div>
  );
}

function useServer() {
  const [conns, setConns] = useState<Connection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    publishApi
      .connections()
      .then((c) => {
        setConns(c);
        setError(null);
      })
      .catch((e: ApiError) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);
  // while the server is off, look again every 5 seconds so the panel recovers on its own
  useEffect(() => {
    if (!error) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [error, reload]);
  return { conns, error, reload };
}

function ConnectPanel({ app, project, set }: { app: CatalogApp; project: Project; set: SetPub }) {
  const pub = publishOf(project);
  const { conns, error, reload } = useServer();
  if (error)
    return (
      <div className="card-soft server-off">
        ⚠️ {error}{" "}
        <button className="btn btn-ghost btn-sm" onClick={reload}>
          ↻ Try again
        </button>
      </div>
    );
  if (!conns) return <div className="card-soft muted small">Checking the publishing server…</div>;
  return (
    <div className="connect-list">
      {!hasAppCode(app) && (
        <div className="card-soft server-off">
          🧱 The {app.name} kit has no app code yet, so it can't be built for the stores. You can connect accounts and finish the listing now; publishing starts when the kit's Flutter project is added.
        </div>
      )}
      {pub.stores.map((store) => (
        <StoreAccount
          key={store}
          store={store}
          appId={appIdOf(project)}
          conns={conns.filter((c) => c.store === store)}
          selected={pub.connections?.[store]}
          onSelect={(id) => set({ connections: { ...pub.connections, [store]: id } })}
          onAdded={reload}
        />
      ))}
      {pub.stores.includes("play") && <UploadKeyPanel appId={appIdOf(project)} />}
      {pub.stores.includes("play") && (
        <div className="card-soft track-row">
          <span>Google Play release goes to</span>
          <div className="seg">
            <button className={(pub.track ?? "internal") === "internal" ? "is-on" : ""} onClick={() => set({ track: "internal" })}>
              Internal testing first
            </button>
            <button className={pub.track === "production" ? "is-on" : ""} onClick={() => set({ track: "production" })}>
              Production
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Apps already on Google Play keep their upload key: import it so updates are signed with it */
function UploadKeyPanel({ appId }: { appId: string }) {
  const [info, setInfo] = useState<{ exists: boolean; sha1?: string; sha256?: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<{ name: string; data: string } | null>(null);
  const [f, setF] = useState({ storePassword: "", alias: "", keyPassword: "" });
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!APP_ID_RE.test(appId)) return;
    publishApi.uploadKey(appId).then(setInfo).catch(() => setInfo(null));
  }, [appId]);

  const pick = (fl?: File) => {
    if (!fl) return;
    const rd = new FileReader();
    rd.onload = () => setFile({ name: fl.name, data: String(rd.result) });
    rd.readAsDataURL(fl);
  };
  const submit = async () => {
    if (!file) return setErr("Choose the keystore file");
    setBusy(true);
    setErr("");
    try {
      const r = await publishApi.importUploadKey({ appId, keystore: file.data, storePassword: f.storePassword, alias: f.alias || undefined, keyPassword: f.keyPassword || undefined, replace });
      setInfo({ exists: true, sha1: r.sha1, sha256: r.sha256 });
      setOpen(false);
      setFile(null);
      setF({ storePassword: "", alias: "", keyPassword: "" });
      toast("🔑", "Upload key imported", `Key “${r.alias}” now signs ${appId}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-soft upload-key">
      <div className="upload-key-head">
        <span>
          🔑 <b>Android upload key</b>
          <small className="muted">
            {info?.exists
              ? `Set for ${appId}. Play Console → App integrity → Upload key should show SHA-1 ${info.sha1 ?? "…"}`
              : "Made automatically on the first build. Already on Google Play? Import the key you upload with, or Google will refuse the update."}
          </small>
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}>
          {open ? "Cancel" : info?.exists ? "Replace key" : "Import my key"}
        </button>
      </div>
      {open && (
        <div className="upload-key-form">
          <label className="field">
            <span>Keystore file (.jks or .keystore)</span>
            <input type="file" accept=".jks,.keystore,.p12,.pfx" onChange={(e) => pick(e.target.files?.[0])} />
            {file && <small className="muted">{file.name}</small>}
          </label>
          <label className="field">
            <span>Keystore password</span>
            <input type="password" autoComplete="off" value={f.storePassword} onChange={(e) => setF({ ...f, storePassword: e.target.value })} />
          </label>
          <label className="field">
            <span>Key alias (if it has more than one key)</span>
            <input value={f.alias} placeholder="upload" onChange={(e) => setF({ ...f, alias: e.target.value })} />
          </label>
          <label className="field">
            <span>Key password (if different)</span>
            <input type="password" autoComplete="off" value={f.keyPassword} onChange={(e) => setF({ ...f, keyPassword: e.target.value })} />
          </label>
          {info?.exists && (
            <label className="check-row">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span>Replace the current key. Google refuses updates signed with a different key than it has on file; the old key is kept as a backup.</span>
            </label>
          )}
          <small className="muted">The key is copied into the publishing server's encrypted store on this computer; your file and passwords aren't kept.</small>
          {err && <p className="small warn">{err}</p>}
          <button className="btn btn-dark btn-sm" disabled={busy || (info?.exists && !replace)} onClick={() => void submit()}>
            {busy ? "Importing…" : "Import key"}
          </button>
        </div>
      )}
    </div>
  );
}

function StoreAccount({ store, appId, conns, selected, onSelect, onAdded }: { store: StoreId; appId: string; conns: Connection[]; selected?: string; onSelect: (id: string | undefined) => void; onAdded: () => void }) {
  const s = STORES[store];
  const current = conns.find((c) => c.id === selected);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<StoreCheck | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playJson, setPlayJson] = useState("");
  const [asc, setAsc] = useState({ issuerId: "", keyId: "", teamId: "", privateKey: "" });

  // when an account is picked, ask the store whether this app already exists there
  useEffect(() => {
    setCheck(null);
    if (!current || !APP_ID_RE.test(appId)) return;
    let live = true;
    const t = setTimeout(() => {
      publishApi
        .checkApp(current.id, appId)
        .then((c) => live && setCheck(c))
        .catch((e: Error) => live && setCheck({ appFound: false, message: e.message }));
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [current, appId]);

  const readFile = (f: File | undefined, then: (text: string) => void) => f && f.text().then(then);

  const connect = async () => {
    setBusy(true);
    setErr(null);
    try {
      const ok = APP_ID_RE.test(appId) ? appId : undefined;
      const res = store === "play" ? await publishApi.connectPlay(playJson, ok) : await publishApi.connectAppStore(asc, ok);
      onSelect(res.connection.id);
      onAdded();
      setAdding(false);
      setPlayJson("");
      setAsc({ issuerId: "", keyId: "", teamId: "", privateKey: "" });
      toast("✅", `${s.console} connected`, res.connection.label);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="store-account">
      <div className="store-account-head">
        <span className="store-icon">{s.icon}</span>
        <b>{s.console}</b>
        {current && <span className="ok-pill">✓ Connected</span>}
      </div>
      {current && !adding ? (
        <>
          <div className="conn-row">
            <span className="mono small">{current.label}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>
              Change
            </button>
          </div>
          {check && <p className={`small ${check.appFound === false ? "warn" : "muted"}`}>{check.appFound === false ? "⚠️ " : check.appFound ? "✅ " : ""}{check.message}</p>}
        </>
      ) : (
        <div className="conn-form">
          {conns.length > 0 && (
            <label>
              <span>Use a connected account</span>
              <select className="input" value={selected ?? ""} onChange={(e) => (onSelect(e.target.value || undefined), setAdding(false))}>
                <option value="">Choose…</option>
                {conns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {store === "play" ? (
            <>
              <p className="small muted">
                In Google Cloud, create a service account and download its JSON key. In Play Console → Users and permissions, invite its email with permission to release apps.
              </p>
              <label>
                <span>Service account key (.json)</span>
                <input className="input" type="file" accept=".json,application/json" onChange={(e) => readFile(e.target.files?.[0], setPlayJson)} />
              </label>
            </>
          ) : (
            <>
              <p className="small muted">In App Store Connect → Users and Access → Integrations, create an API key with the App Manager role and download the .p8 file (Apple lets you download it once).</p>
              <div className="two-col">
                <label>
                  <span>Issuer ID</span>
                  <input className="input mono" value={asc.issuerId} onChange={(e) => setAsc({ ...asc, issuerId: e.target.value })} />
                </label>
                <label>
                  <span>Key ID</span>
                  <input className="input mono" value={asc.keyId} onChange={(e) => setAsc({ ...asc, keyId: e.target.value })} />
                </label>
                <label>
                  <span>Team ID</span>
                  <input className="input mono" value={asc.teamId} onChange={(e) => setAsc({ ...asc, teamId: e.target.value })} />
                </label>
                <label>
                  <span>Private key (.p8)</span>
                  <input className="input" type="file" accept=".p8" onChange={(e) => readFile(e.target.files?.[0], (t) => setAsc((a) => ({ ...a, privateKey: t })))} />
                </label>
              </div>
            </>
          )}
          {err && <p className="small warn">⚠️ {err}</p>}
          <div className="row-gap">
            <button className="btn btn-dark btn-sm" disabled={busy || (store === "play" ? !playJson : !asc.privateKey || !asc.issuerId || !asc.keyId || !asc.teamId)} onClick={connect}>
              {busy ? "Checking with " + (store === "play" ? "Google…" : "Apple…") : "Connect"}
            </button>
            {current && (
              <button className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** What has to be true before a release can start; empty when ready */
export function publishBlockers(app: CatalogApp, project: Project): string[] {
  const pub = publishOf(project);
  if (!pub.stores.length) return [];
  const out: string[] = [];
  if (!hasAppCode(app)) out.push(`The ${app.name} kit has no app code yet`);
  if (!APP_ID_RE.test(appIdOf(project))) out.push("Set a valid app ID");
  for (const s of pub.stores) if (!pub.connections?.[s]) out.push(`Connect ${STORES[s].console}`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Release tracker                                                      */
/* ------------------------------------------------------------------ */

const ICON: Record<string, string> = { done: "✓", failed: "✕", "needs-action": "!", skipped: "–" };

/** After launch: each store's real release moving through check → build → sign → upload → review */
export function ReleaseTracker({ project, onRetry }: { project: Project; onRetry?: () => void }) {
  const pub = publishOf(project);
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openLog, setOpenLog] = useState<string | null>(null);
  const latest = releases?.find((r) => r.id === pub.releaseId) ?? releases?.[0];
  const active = latest?.runs.some((r) => r.state === "queued" || r.state === "running" || r.steps.some((s) => s.id === "review" && s.state === "running"));

  useEffect(() => {
    if (!pub.releaseId) return;
    let live = true;
    const load = () =>
      publishApi
        .releases(project.id)
        .then((r) => {
          if (!live) return;
          setReleases(r);
          setError(null);
        })
        .catch((e: Error) => live && setError(e.message));
    load();
    const t = setInterval(load, active ? 3000 : 30000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [project.id, pub.releaseId, active]);

  if (!pub.stores.length || !pub.releaseId) return null;
  if (error) return <div className="card-soft server-off">⚠️ {error}</div>;
  if (!releases) return <div className="card-soft muted small">Loading release status…</div>;
  if (!latest)
    return (
      <div className="card-soft small">
        The publishing server has no record of this release (its data may have been reset).{" "}
        {onRetry && (
          <button className="btn btn-ghost btn-sm" onClick={onRetry}>
            ↻ Start a new release
          </button>
        )}
      </div>
    );
  const ended = latest.runs.every((r) => r.state !== "queued" && r.state !== "running");

  return (
    <div className="release">
      <h4 className="label">
        Release {latest.version} · {latest.appId}
      </h4>
      {latest.runs.map((run) => (
        <StoreRunCard
          key={run.store}
          release={latest}
          run={run}
          logOpen={openLog === run.store}
          toggleLog={() => setOpenLog(openLog === run.store ? null : run.store)}
          onChange={(rel) => setReleases((all) => all?.map((x) => (x.id === rel.id ? rel : x)) ?? null)}
        />
      ))}
      {ended && onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          ↻ Start a new release
        </button>
      )}
    </div>
  );
}

function StoreRunCard({ release, run, logOpen, toggleLog, onChange }: { release: Release; run: ReleaseRun; logOpen: boolean; toggleLog: () => void; onChange: (r: Release) => void }) {
  const [checking, setChecking] = useState(false);
  const recheck = async () => {
    setChecking(true);
    try {
      const r = await publishApi.recheck(release.id, run.store);
      onChange(r.release);
      toast(r.release.runs.find((x) => x.store === run.store)?.blocker ? "⏳" : "✅", r.message);
    } catch (e) {
      toast("⚠️", (e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const tick = (item: string, done: boolean) =>
    publishApi
      .tick(release.id, run.store, item, done)
      .then(onChange)
      .catch((e: Error) => toast("⚠️", e.message));
  const s = STORES[run.store];
  const live = run.review?.live;
  const now = run.steps.find((x) => x.state === "running");
  const state = live ? "🎉 Live" : run.state === "failed" ? "Stopped" : run.state === "needs-action" ? "Needs you" : run.state === "queued" ? "Waiting for the build machine" : now ? `${now.label}…` : (run.review?.label ?? "Done");
  return (
    <div className={`release-card ${live ? "is-live" : ""} is-${run.state}`}>
      <div className="release-head">
        <span className="store-icon">{s.icon}</span>
        <b>{s.name}</b>
        <span className="release-state">{state}</span>
      </div>
      <div className="release-steps">
        {run.steps.map((st, i) => (
          <div key={st.id} className={st.state === "done" ? "is-done" : st.state === "running" ? "is-now" : `is-${st.state}`}>
            <i>{ICON[st.state] ?? i + 1}</i>
            <span>{st.label}</span>
            {st.detail && <small>{st.detail}</small>}
          </div>
        ))}
      </div>
      {run.message && (run.state === "failed" || run.state === "needs-action") && !run.steps.some((st) => st.detail === run.message) && <p className="small warn release-msg">{run.message}</p>}
      {run.checklist && run.checklist.length > 0 && (
        <div className="release-checklist">
          <b>{run.blocker ? "To do once in the store console" : "Store setup"}</b>
          {run.checklist.map((c) => (
            <label key={c.id} className={c.done ? "is-done" : ""}>
              <input type="checkbox" checked={c.done} onChange={(e) => void tick(c.id, e.target.checked)} />
              <span>
                <span className="rc-title">
                  {c.label}
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noreferrer">
                      Open ↗
                    </a>
                  )}
                </span>
                {c.detail && <small>{c.detail}</small>}
              </span>
            </label>
          ))}
          {run.blocker && (
            <div className="row-gap">
              <button className="btn btn-brand btn-sm" disabled={checking} onClick={() => void recheck()}>
                {checking ? "Checking…" : "↻ I've done it, check now"}
              </button>
              <span className="muted small">Karo Kits also checks by itself every {run.blocker === "apple-submit" ? 15 : 10} minutes{run.recheckedAt ? ` (last ${new Date(run.recheckedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})` : ""}.</span>
            </div>
          )}
        </div>
      )}
      <div className="row-gap">
        {run.hasArtifact && (
          <button className="btn btn-dark btn-sm" onClick={() => publishApi.downloadArtifact(release.id, run.store).catch((e: Error) => toast("⚠️", e.message))}>
            ⬇️ Download signed .aab
          </button>
        )}
        <button className="btn btn-ghost btn-sm" onClick={toggleLog}>
          {logOpen ? "Hide" : "Show"} build log
        </button>
      </div>
      {logOpen && <pre className="release-log">{run.log.join("\n") || "No output yet"}</pre>}
    </div>
  );
}
