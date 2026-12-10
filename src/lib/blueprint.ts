import { estimateRating, quote } from "../catalog/publishing";
import type { CatalogApp } from "../catalog/types";
import { listingFor, ratingFor } from "../components/Publish";
import { appScreensFor, type Project } from "./project";
import { isRtl, langInfo, languagesOf } from "./i18n";

/**
 * Everything the client chose, as one JSON document. It goes to the build team (download),
 * and to the publishing server, which writes it into the store app (karokits_app) that renders it.
 */
export function buildBlueprint(app: CatalogApp, project: Project) {
  const features = app.features.filter((f) => !project.disabledFeatures.includes(f.id));
  return {
    blueprintVersion: 2,
    kit: { id: app.id, name: app.name, category: app.category, platform: app.platform, channels: app.channels ?? [], source: app.source ?? null, stack: app.stack ?? [] },
    plan: app.pricing ?? null,
    publishing: project.publish
      ? { stores: project.publish.stores, account: project.publish.account, listing: listingFor(app, project), rating: { answers: ratingFor(app, project), expected: estimateRating(ratingFor(app, project)) } }
      : null,
    quote: quote(app, project.publish?.stores ?? [], project.publish?.account ?? "managed"),
    roles: (app.roles ?? []).map((r) => ({ id: r.id, name: r.name, platform: r.platform ?? app.platform })),
    app: { name: project.name, tagline: project.tagline, icon: project.icon },
    theme: project.theme,
    look: project.look ?? {},
    navigation: project.nav,
    features: features.map((f) => f.id),
    powerUps: project.addons,
    /** Real payments for the store app: public settings only. The app asks the payments
     *  server (paymentsServer + /api/payments/<projectId>/order and /verify) for every payment. */
    payments:
      project.addons.includes("addon-payments") && project.payments?.status === "connected"
        ? { provider: "razorpay", projectId: project.id, keyId: project.payments.keyId, mode: project.payments.mode ?? "test", setup: project.payments.setup, methods: ["upi", "card", "wallet", "netbanking"] }
        : null,
    screens: { order: project.screenOrder, hidden: project.hiddenScreens, borrowed: project.imports ?? [], renamed: project.screenNames ?? {} },
    textChanges: project.texts,
    /** The finished customer app, ready to render (karokits_app reads this) */
    appScreens: appScreensFor(app, project),
    /** Every language the app speaks: the first is the one it opens in (unless the phone's own language is one of them) */
    languages: languagesBlock(app, project),
    idea: project.idea ?? null,
    createdAt: new Date(project.createdAt).toISOString(),
    launchedAt: project.launchedAt ? new Date(project.launchedAt).toISOString() : null,
  };
}

/** The app in each of its languages, for the store app: its screens, tagline and built-in words */
function languagesBlock(app: CatalogApp, project: Project) {
  const L = languagesOf(project);
  if (L.list.length === 1 && L.list[0] === "en") return null;
  const byLang = (fn: (code: string, strings: Record<string, string>) => unknown) => Object.fromEntries(L.list.map((c) => [c, fn(c, c === "en" ? {} : (L.strings[c] ?? {}))]));
  return {
    default: L.list[0],
    list: L.list.map((c) => ({ ...langInfo(c), rtl: isRtl(c) })),
    screens: byLang((c, s) => (c === "en" ? appScreensFor(app, project) : appScreensFor(app, project, s))),
    app: byLang((_c, s) => ({ tagline: s["app:tagline"] ?? project.tagline })),
    /** English → translated, for the store app's own words ("Next", "Type a message…") */
    ui: byLang((_c, s) => Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("ui:")).map(([k, v]) => [k.slice(3), v]))),
  };
}
