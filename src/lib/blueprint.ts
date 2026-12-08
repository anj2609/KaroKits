import { estimateRating, quote } from "../catalog/publishing";
import type { CatalogApp } from "../catalog/types";
import { listingFor, ratingFor } from "../components/Publish";
import { appScreensFor, type Project } from "./project";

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
    screens: { order: project.screenOrder, hidden: project.hiddenScreens, borrowed: project.imports ?? [], renamed: project.screenNames ?? {} },
    textChanges: project.texts,
    /** The finished customer app, ready to render (karokits_app reads this) */
    appScreens: appScreensFor(app, project),
    idea: project.idea ?? null,
    createdAt: new Date(project.createdAt).toISOString(),
    launchedAt: project.launchedAt ? new Date(project.launchedAt).toISOString() : null,
  };
}
