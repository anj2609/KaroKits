import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { rolePlatform } from "../catalog";
import type { CatalogApp } from "../catalog/types";
import { resolveScreens, type Project } from "../lib/project";
import { dictionaryFor, isRtl, langInfo, languagesOf, translateLive } from "../lib/i18n";
import { themeVars } from "../lib/theme";
import { paySettingsFor } from "../lib/payments";
import { BlockView, EditContext, type EditState } from "./Blocks";
import { authRoute } from "../runtime/account";
import { AppIcon } from "./AppIcon";
import { adapterFor, useData } from "../engine/store";
import { Incoming, LiveCart, LiveContext, MyActivity, Overview, addToCart, cartLines, isActivityScreen, isAddToCart, isCartScreen, kindFor, record, userNameFor, type LiveState } from "../runtime/live";
import type { Item } from "../catalog/types";
import { FlowHost, flowKindFor, type FlowReq } from "../runtime/flows";
import { Glyph, GlyphModeCtx } from "./Glyph";
import { LangCtx, LangSheet } from "./LangSwitch";
import { BackBar, DetailView, Flash, PlayContext, SuccessSheet, kitCta, outcomeFor, screenForLabel, type Detail, type PlayState } from "./Play";

interface DeviceProps {
  app: CatalogApp;
  project?: Project;
  /** Controlled active screen */
  screenId?: string;
  onScreenChange?: (id: string) => void;
  /** Cycle through screens on its own */
  autoplay?: boolean;
  edit?: EditState;
  /** Show this URL in the frame instead of the rendered preview */
  demoUrl?: string;
  /** Increment to make the frame do a little "changed!" bounce */
  bump?: number;
  /** Which side of a multi-sided kit to show (Rider, Driver, Admin…). Defaults to the main role. */
  role?: string;
  /** Taps navigate, inputs work (default). Off for thumbnails. */
  interactive?: boolean;
  /** Language to show (a code from the project's languages). Defaults to the app's main language. */
  lang?: string;
  /** The in-app language switch was used */
  onLangChange?: (code: string) => void;
}

export function Device({ app, project, screenId, onScreenChange, autoplay, edit, demoUrl, bump, role, interactive = true, lang: langProp, onLangChange }: DeviceProps) {
  // ---- languages: the preview draws the English words and a translator swaps them as they appear
  const langs = languagesOf(project).list;
  const [langOwn, setLangOwn] = useState<string>();
  const lang = langProp ?? (langOwn && langs.includes(langOwn) ? langOwn : langs[0]) ?? "en";
  const dict = useMemo(() => (project && lang !== "en" ? dictionaryFor(app, project, lang) : new Map<string, string>()), [app, project, lang]);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => (rootRef.current ? translateLive(rootRef.current, dict) : undefined), [dict, bump]);
  const setLang = (n: string) => (onLangChange ? onLangChange(n) : setLangOwn(n));
  const [langSheet, setLangSheet] = useState<"pick" | "first" | null>(null);
  const activeRole = role ?? app.roles?.[0]?.id;
  const screens = useMemo(() => resolveScreens(app, project, activeRole), [app, project, activeRole]);
  const [internal, setInternal] = useState<string | undefined>(undefined);
  const activeId = screenId ?? internal;
  const active = screens.find((s) => s.screen.id === activeId) ?? screens[0];
  const theme = project?.theme ?? app.theme;
  const name = project?.name ?? app.name;
  const icon = project?.icon ?? app.icon;
  const isWeb = rolePlatform(app, activeRole) === "web";
  // a web admin panel inside a mobile kit always uses a sidebar
  const nav = isWeb && app.platform !== "web" ? "tabs" : project?.nav ?? "tabs";
  const roleInfo = app.roles?.find((r) => r.id === activeRole);
  const roleLabel = app.roles && app.roles.length > 1 && roleInfo ? `${roleInfo.icon} ${roleInfo.name}` : null;

  const go = (id: string) => {
    if (onScreenChange) onScreenChange(id);
    else setInternal(id);
  };

  // ---- clickable prototype state
  const [stack, setStack] = useState<Detail[]>([]);
  // the screen a menu row was tapped on, for the back bar of screens that aren't tabs
  const [cameFrom, setCameFrom] = useState<string>();
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<{ icon: string; title: string; label: string; next?: string; nextId?: string; live?: boolean } | null>(null);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [flow, setFlow] = useState<FlowReq | null>(null);
  const [touched, setTouched] = useState(false);
  const [dir, setDir] = useState(1);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const playing = interactive && !edit?.editable && !demoUrl;

  // ---- live runtime: one shared store per app (kit preview or client project)
  const mainRole = app.roles?.[0]?.id ?? "main";
  const roleId = activeRole ?? mainRole;
  const db = playing ? adapterFor(`live-${project?.id ?? app.id}`) : null;
  useData(db ?? NOOP_DB);
  const pay = project && paySettingsFor(project);
  const live: LiveState | null = db ? { db, app, role: roleId, mainRole, userName: userNameFor(app, roleId), pay, openFlow: (r) => setFlow(r as FlowReq) } : null;
  const allMain = app.screens.filter((x) => (x.role ?? mainRole) === mainRole);
  const activityScreenId = (allMain.find((x) => isActivityScreen(x) && !isCartScreen(x)) ?? allMain[allMain.length - 1])?.id;
  const cartCount = db ? cartLines(db).reduce((a, l) => a + l.qty, 0) : 0;

  useEffect(() => {
    setStack([]);
    setQuery("");
    setSheet(null);
  }, [active?.screen.id, activeRole]);
  useEffect(() => setFlow(null), [activeRole]);

  // ---- real-app feel: splash on open, shimmer between screens
  const splashKey = `${project?.id ?? app.id}:${activeRole}`;
  const [splash, setSplash] = useState(() => playing && !SPLASHED.has(splashKey));
  // the first time someone opens a multi-language app, ask which language they want
  useEffect(() => {
    if (!playing || splash || langs.length < 2 || langProp || LANG_ASKED.has(splashKey)) return;
    LANG_ASKED.add(splashKey);
    setLangSheet("first");
  }, [playing, splash, langs.length, langProp, splashKey]);
  useEffect(() => {
    if (!splash) return;
    SPLASHED.add(splashKey);
    const t = setTimeout(() => setSplash(false), 1200);
    return () => clearTimeout(t);
  }, [splash, splashKey]);
  const [loading, setLoading] = useState(false);
  const firstScreen = useRef(true);
  useEffect(() => {
    if (firstScreen.current || !playing) {
      firstScreen.current = false;
      return;
    }
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 320);
    return () => clearTimeout(t);
  }, [active?.screen.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cartScreen = screens.find((x) => isCartScreen(x.screen))?.screen;
  const cartTotal = db ? cartLines(db).reduce((a, l) => a + l.amount * l.qty, 0) : 0;

  const flash = (msg: string) => {
    setFlashMsg(msg);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashMsg(null), 1500);
  };
  const goScreen = (id: string) => {
    setDir(1);
    go(id);
  };
  const play: PlayState = {
    interactive: playing,
    query,
    setQuery,
    category: app.category,
    flash,
    open: (d) => {
      setDir(1);
      setStack((st) => [...st, d]);
    },
    go: (id) => {
      if (!screens.some((x) => x.screen.id === id)) return flash("That screen is switched off");
      setCameFrom(active?.screen.id);
      setStack([]);
      goScreen(id);
    },
    save: (label, item) => {
      if (live) record(live, kindFor(label) ?? "Shortlist", label, item);
      flash(`♥ ${label === "Shortlist" ? "Shortlisted" : label} · ${item.title}`);
    },
    act: (label, item, note) => {
      const list = screens.map((x) => x.screen);
      if (live) {
        // 0. sign up once, then log in; Plus needs a free account first
        const route = authRoute(live.db, label, list.map((x) => x.id));
        if (route) {
          if (route.note) flash(route.note);
          goScreen(route.to);
          return;
        }
        // 1. add to cart when the app has a cart
        if (item && isAddToCart(label) && list.some(isCartScreen)) {
          const qty = Number(note?.match(/^qty:(\d+)/)?.[1] ?? 1);
          addToCart(live.db, item, qty);
          flash(`🛒 Added ${item.title}${qty > 1 ? ` ×${qty}` : ""} · open Cart to check out`);
          return;
        }
        // 2. checkout from the cart screen
        if (active && isCartScreen(active.screen) && cartLines(live.db).length > 0 && /order|checkout|pay|buy|place/i.test(label)) {
          setFlow({ kind: "Order", label, fromCart: true });
          return;
        }
        // 3. a form that was filled in on the screen: save it as it is
        if (note && !note.startsWith("qty:") && note !== "seats") {
          const kind = kindFor(label) ?? "Request";
          record(live, kind, label, item ?? heroItem(active?.screen), { note, ref: `${kind.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`, details: Object.fromEntries(note.split(" · ").map((p) => p.split(": ")).filter((x) => x.length === 2)) });
          const actScreen = list.find((x) => x.id === activityScreenId);
          setSheet({ ...outcomeFor(label), label, next: actScreen && actScreen.id !== active?.screen.id ? actScreen.name : undefined, nextId: actScreen?.id, live: true });
          return;
        }
        // 4. a real action (order, book, pay, subscribe…) opens its full flow
        const fk = flowKindFor(label);
        if (fk && fk !== "Edit") {
          const hero = heroItem(active?.screen);
          // subscribing on a pricing screen charges the plan price in its hero ("₹499/mo · ₹4,999/yr")
          const plan = fk === "Subscription" && /₹[\d,\s]+\/\s*(mo|month|yr|year)/i.test(hero?.subtitle ?? "") ? hero?.subtitle : undefined;
          const base = item ?? hero;
          // a "Monthly · ₹499/mo" card keeps its own price, gets the yearly one from the hero, and opens on its own plan
          const own = base?.meta ?? "";
          const priced = base && plan ? { ...base, meta: /₹/.test(own) ? `${own} · ${plan}` : plan } : base;
          // a plan card or benefit row on a membership screen checks out listing that membership's services
          const it = fk === "Subscription" && priced && hero?.body ? { ...priced, body: hero.body } : priced;
          const cycle = /\/\s*(mo|month)/i.test(own) && !/\/\s*(yr|year)/i.test(own) ? "plan:month" : undefined;
          setFlow({ kind: fk, label, item: it, note: note ?? cycle });
          return;
        }
        // 5. "Change dates in Rooms": the label names a screen, so go there
        const named = label.match(/\b(?:in|on|to)\s+([A-Z][\w &]+)$/)?.[1];
        const namedScreen = named && list.find((x) => x.name.toLowerCase() === named.toLowerCase().trim());
        if (namedScreen && namedScreen.id !== active?.screen.id) {
          setStack([]);
          goScreen(namedScreen.id);
          return;
        }
        if (fk) {
          setFlow({ kind: fk, label, item: item ?? heroItem(active?.screen), note });
          return;
        }
      }
      let target = screenForLabel(label, list, active?.screen.id);
      if (!target && /profile/i.test(label)) target = list.find((x) => x.blocks.some((b) => b.type === "profile") || /^(me|profile|account)$/i.test(x.name));
      if (target && target.id !== active?.screen.id) {
        setStack([]);
        goScreen(target.id);
        return;
      }
      if (live && label === "Notifications") return setFlow({ kind: "Inbox", label });
      if (live && label === "Profile") return setFlow({ kind: "Account", label });
      const i = list.findIndex((x) => x.id === active?.screen.id);
      const next = list[i + 1];
      setSheet({ ...outcomeFor(label), label, next: next?.name, nextId: next?.id });
    },
  };

  useEffect(() => {
    if (!autoplay || touched || screens.length < 2) return;
    const t = setInterval(() => {
      const i = screens.findIndex((s) => s.screen.id === (screenId ?? internal ?? screens[0].screen.id));
      go(screens[(i + 1) % screens.length].screen.id);
    }, 2800);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, touched, screens, screenId, internal]);

  // phone apps show up to 5 tabs; other screens are opened from menus and get a back bar
  const offTab = playing && nav === "tabs" && !isWeb && !!active && !screens.slice(0, 5).some((x) => x.screen.id === active.screen.id);
  // icons: thin line icons unless the owner asked for emoji tiles or realistic emoji
  const iconMode = project?.look?.icons ?? "line";
  const content = demoUrl ? (
    <iframe className="dv-iframe" src={demoUrl} title={`${name} live demo`} />
  ) : active ? (
    <AnimatePresence mode="popLayout" initial={false} custom={dir}>
      <motion.div
        key={`${active.screen.id}:${stack.length}`}
        className="dv-screen"
        custom={dir}
        initial={{ opacity: 0, x: dir * 40 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: dir * -40 }}
        transition={{ duration: 0.24, ease: "easeOut" }}
      >
        {loading && stack.length === 0 ? (
          <div className="sk">
            <div className="sk-line sk-w60" />
            <div className="sk-line sk-w40" />
            <div className="sk-box" />
            <div className="sk-row"><div className="sk-card" /><div className="sk-card" /></div>
            <div className="sk-line sk-w80" />
            <div className="sk-line sk-w50" />
          </div>
        ) : stack.length > 0 ? (
          <DetailView
            detail={stack[stack.length - 1]}
            category={app.category}
            kitAction={kitCta(screens.map((x) => x.screen))}
            onBack={() => {
              setDir(-1);
              setStack((st) => st.slice(0, -1));
            }}
            onOpen={play.open}
            onAct={play.act}
          />
        ) : (
          <>
            {live && roleId === mainRole && isCartScreen(active.screen) && <LiveCart onPlaced={(l) => setSheet({ ...outcomeFor(l), label: l, next: list0(screens, activityScreenId)?.name, nextId: activityScreenId, live: true })} />}
            {live && roleId === mainRole && active.screen.id === activityScreenId && <MyActivity />}
            {live && roleId !== mainRole && active.screen.id === screens[0]?.screen.id && (isAdminRole(app, roleId) ? <Overview /> : <Incoming />)}
            {offTab && (
              <BackBar
                title={active.screen.name}
                onBack={() => {
                  setDir(-1);
                  go(cameFrom && screens.some((x) => x.screen.id === cameFrom) ? cameFrom : screens[0].screen.id);
                }}
              />
            )}
            {active.blocks.map(({ block, index }) => <BlockView key={index} block={block} index={index} screenId={active.screen.id} />)}
          </>
        )}
      </motion.div>
    </AnimatePresence>
  ) : (
    <div className="dv-empty">No screens switched on</div>
  );

  const tabs = screens.slice(0, isWeb ? 8 : 5);
  const overlays = playing ? (
    <>
      <AnimatePresence>
        {splash && (
          <motion.div className="pl-splash" initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.06 }} transition={{ duration: 0.35 }}>
            <motion.span className="pl-splash-icon" initial={{ scale: 0.4, rotate: -15 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }}>
              {project?.iconStyle ? <AppIcon style={project.iconStyle} size={86} /> : icon}
            </motion.span>
            <motion.b initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>{name}</motion.b>
            <span className="pl-splash-dots"><i /><i /><i /></span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {cartCount > 0 && cartScreen && roleId === mainRole && active?.screen.id !== cartScreen.id && !flow && (
          <motion.button className="pl-cartbar" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} onClick={() => { setStack([]); goScreen(cartScreen.id); }}>
            <span>🛒 {cartCount} item{cartCount > 1 ? "s" : ""}{cartTotal ? ` · ₹${cartTotal.toLocaleString("en-IN")}` : ""}</span>
            <b>View cart →</b>
          </motion.button>
        )}
      </AnimatePresence>
      <SuccessSheet
        sheet={sheet}
        onClose={() => setSheet(null)}
        onNext={() => {
          const id = sheet?.nextId;
          setSheet(null);
          if (id) goScreen(id);
        }}
      />
      <Flash msg={flashMsg} />
      <FlowHost
        req={flow}
        onClose={() => setFlow(null)}
        onGoActivity={() => activityScreenId && goScreen(activityScreenId)}
        activityName={(() => {
          const sc = app.screens.find((x) => x.id === activityScreenId);
          return sc && isActivityScreen(sc) ? sc.name : undefined;
        })()}
      />
    </>
  ) : null;

  const frame = isWeb ? (
    <div className="dv-browser">
      <div className="dv-browser-bar">
        <span className="dv-dot" style={{ background: "#FF5F57" }} />
        <span className="dv-dot" style={{ background: "#FEBC2E" }} />
        <span className="dv-dot" style={{ background: "#28C840" }} />
        <span className="dv-url">🔒 {slug(name)}.app/{roleLabel ? `${activeRole}/` : ""}{active?.screen.id ?? ""}</span>
        {langs.length > 1 && interactive && !demoUrl && (
          <button className="dv-lang" data-no-translate onClick={() => setLangSheet("pick")} title={`Language: ${langInfo(lang).name}. Tap to switch`}>
            🌐 {langInfo(lang).native}
          </button>
        )}
      </div>
      <div className={`dv-web ${nav === "top" ? "is-top" : ""}`}>
        {nav === "top" ? (
          <div className="dv-topnav">
            <span className="dv-brand">
              <span className="dv-brand-icon">{icon}</span>
              {name}
            </span>
            <div className="dv-topnav-links">
              {tabs.map((s) => (
                <button key={s.screen.id} className={s.screen.id === active?.screen.id ? "is-on" : ""} onClick={() => { setStack([]); goScreen(s.screen.id); }}>
                  {s.screen.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="dv-sidebar">
            <span className="dv-brand">
              <span className="dv-brand-icon">{icon}</span>
              {name}
            </span>
            {tabs.map((s) => (
              <button key={s.screen.id} className={s.screen.id === active?.screen.id ? "is-on" : ""} onClick={() => { setStack([]); goScreen(s.screen.id); }}>
                <span><Glyph e={s.screen.icon} name={s.screen.name} always /></span> {s.screen.name}
              </button>
            ))}
          </div>
        )}
        <div className="dv-web-main">{content}</div>
        {overlays}
        <LangSheet open={!!langSheet} first={langSheet === "first"} onClose={() => setLangSheet(null)} />
      </div>
    </div>
  ) : (
    <div className="dv-phone">
      <div className="dv-notch" />
      <div className="dv-status">
        <span>9:41</span>
        <span className="dv-status-r">
          📶 🔋
        </span>
      </div>
      {nav !== "tabs" && !demoUrl && (
        <div className="dv-appbar">
          <span className="dv-brand">
            {nav === "drawer" && <span className="dv-burger">☰</span>}
            <span className="dv-brand-icon">{icon}</span>
            {name}
          </span>
          {nav === "top" && (
            <div className="dv-toptabs">
              {tabs.map((s) => (
                <button key={s.screen.id} className={s.screen.id === active?.screen.id ? "is-on" : ""} onClick={() => { setStack([]); goScreen(s.screen.id); }}>
                  {s.screen.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className={`dv-viewport${offTab ? " is-offtab" : ""}`}>{content}</div>
      {overlays}
        <LangSheet open={!!langSheet} first={langSheet === "first"} onClose={() => setLangSheet(null)} />
      {nav === "tabs" && !demoUrl && (
        <div className="dv-tabbar">
          {tabs.map((s) => (
            <button key={s.screen.id} className={s.screen.id === active?.screen.id ? "is-on" : ""} onClick={() => { setStack([]); goScreen(s.screen.id); }}>
              <span className="dv-tab-icon">
                <Glyph e={s.screen.icon} name={s.screen.name} always />
                {cartCount > 0 && isCartScreen(s.screen) && <i className="lv-dot">{cartCount}</i>}
              </span>
              <span className="dv-tab-label">{s.screen.name}</span>
            </button>
          ))}
        </div>
      )}
      {nav === "drawer" && !demoUrl && (
        <div className="dv-drawer-dots">
          {screens.map((s) => (
            <button
              key={s.screen.id}
              aria-label={s.screen.name}
              className={s.screen.id === active?.screen.id ? "is-on" : ""}
              onClick={() => { setStack([]); goScreen(s.screen.id); }}
            />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <LiveContext.Provider value={live}>
    <PlayContext.Provider value={play}>
    <EditContext.Provider value={edit ?? { editable: false, texts: project?.texts ?? {} }}>
    <GlyphModeCtx.Provider value={iconMode === "line" ? "line" : "emoji"}>
    <LangCtx.Provider value={{ langs: interactive && !demoUrl ? langs : [], lang, set: setLang, open: () => setLangSheet("pick") }}>
      <motion.div
        ref={rootRef}
        // a new language redraws the app from its English words, so the translator starts clean
        key={`${bump ?? 0}:${lang}`}
        dir={isRtl(lang) ? "rtl" : "ltr"}
        lang={lang}
        className={`dv-root ${isWeb ? "is-web" : "is-mobile"} ds-${project?.look?.design ?? app.look?.design ?? designOf(app.id)} ic-${iconMode} isz-${project?.look?.iconSize ?? "normal"} tx-${project?.look?.text ?? "normal"} dn-${project?.look?.density ?? "normal"} ${edit?.editable ? "is-editing" : ""}`}
        style={themeVars(theme)}
        onPointerDown={() => !touched && setTouched(true)}
        initial={bump ? { scale: 0.97 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
      >
        {frame}
      </motion.div>
    </LangCtx.Provider>
    </GlyphModeCtx.Provider>
    </EditContext.Provider>
    </PlayContext.Provider>
    </LiveContext.Provider>
  );
}

/** A scaled-down, non-interactive preview for cards. Renders only once it scrolls into view. */
export function DeviceThumb({
  app,
  project,
  scale: scaleIn = 0.5,
  autoplay,
}: {
  app: CatalogApp;
  project?: Project;
  /** one size, or separate sizes for a web frame and a phone (the frame follows the first role, not app.platform) */
  scale?: number | { web: number; phone: number };
  autoplay?: boolean;
}) {
  const isWeb = rolePlatform(app, app.roles?.[0]?.id) === "web";
  const scale = typeof scaleIn === "number" ? scaleIn : isWeb ? scaleIn.web : scaleIn.phone;
  const w = isWeb ? 720 : 300;
  const h = isWeb ? 470 : 620;
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  return (
    <div ref={ref} className="dv-thumb" style={{ width: w * scale, height: h * scale }}>
      {visible ? (
        <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: w, height: h, pointerEvents: "none" }}>
          <Device app={app} project={project} autoplay={autoplay} interactive={false} />
        </div>
      ) : (
        <div className="dv-thumb-ghost" style={{ borderRadius: isWeb ? 8 : 24 * scale * 2 }} />
      )}
    </div>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "") || "myapp";
}

/**
 * Scales the device so it fits the space it is given (width, and height when fitHeight is set).
 * Keeps clicks and tap-to-edit working because it uses CSS zoom rather than a transform.
 */
export function FitDevice({ max = 1, fitHeight, className, ...props }: DeviceProps & { max?: number; fitHeight?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const isWeb = rolePlatform(props.app, props.role ?? props.app.roles?.[0]?.id) === "web";
  const natW = isWeb ? 722 : 300;
  const natH = isWeb ? 472 : 620;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      let z = Math.min(max, w / natW);
      if (fitHeight && h > 0) z = Math.min(z, h / natH);
      setZoom(Math.max(0.3, Math.round(z * 100) / 100));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [max, fitHeight, natW, natH]);

  return (
    <div ref={ref} className={`fit-device ${className ?? ""}`}>
      <div style={{ zoom }}>
        <Device {...props} />
      </div>
    </div>
  );
}

const NOOP_DB = { subscribe: () => () => {}, getVersion: () => 0 } as unknown as Parameters<typeof useData>[0];

function list0(screens: { screen: { id: string; name: string } }[], id?: string) {
  return screens.find((x) => x.screen.id === id)?.screen;
}

/** Admin-type sides get the live overview; partner/staff sides get the incoming queue */
function isAdminRole(app: CatalogApp, roleId: string) {
  const r = app.roles?.find((x) => x.id === roleId);
  return !!r && /admin|manager|ops|head|committee|editor|hq|super/i.test(`${r.id} ${r.name}`);
}

/** What a screen-level button acts on: the screen's hero or header */
function heroItem(screen?: { name: string; icon: string; blocks: { type: string }[] }): Item | undefined {
  if (!screen) return undefined;
  const hero = screen.blocks.find((b) => b.type === "hero") as { title?: string; subtitle?: string; emoji?: string; perks?: string[] } | undefined;
  const header = screen.blocks.find((b) => b.type === "header") as { title?: string; subtitle?: string } | undefined;
  return { title: hero?.title ?? header?.subtitle ?? screen.name, subtitle: hero?.subtitle, emoji: hero?.emoji ?? screen.icon, body: hero?.perks?.join("\n") };
}

/** Apps that already showed their splash this session (so it doesn't replay on every tab switch) */
const SPLASHED = new Set<string>();
const LANG_ASKED = new Set<string>();

/** Each kit gets one of three visual styles so neighbouring templates don't look alike */
const DESIGNS = ["soft", "bold", "glass"] as const;
export function designOf(id: string) {
  return DESIGNS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 3];
}
