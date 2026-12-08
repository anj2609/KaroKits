/** Kit categories (normalised from the Karo Kits sheet). Unknown ones get the 🧩 icon. */
export const CATEGORY_ICONS: Record<string, string> = {
  "Websites & creators": "🌐",
  Commerce: "🛍️",
  "Bookings & services": "📅",
  "Mobility & delivery": "🛵",
  "Food & hospitality": "🍛",
  Education: "🎓",
  "Community & social": "🫶",
  "Media & events": "🎬",
  "Health & fitness": "💪",
  Productivity: "✅",
  "Business operations": "🧾",
  "Jobs & hiring": "💼",
  "Property & travel": "🏡",
  AI: "🤖",
};

export function categoryIcon(category: string): string {
  return CATEGORY_ICONS[category] ?? "🧩";
}

/**
 * The category a kit really lives in, for naming and store listings.
 * The sheet files some kits by how they run (Food Delivery sits under "Mobility & delivery"),
 * but its name ideas and its store category should come from what people use it for.
 */
const WORLD_RULES: [RegExp, string][] = [
  [/\b(food|restaurants?|tiffin|meals?)\b/, "Food & hospitality"],
  [/\b(grocery|groceries|quick commerce|kirana)\b/, "Commerce"],
  [/\b(car rental|self drive)\b/, "Property & travel"],
];
export function kitWorld(app: { name: string; category: string; tags?: string[] }): string {
  // only "Mobility & delivery" mixes kits from different worlds; every other sheet category is already right
  if (app.category !== "Mobility & delivery") return app.category;
  const text = `${app.name} ${(app.tags ?? []).join(" ")}`.toLowerCase();
  return WORLD_RULES.find(([re]) => re.test(text))?.[1] ?? app.category;
}
