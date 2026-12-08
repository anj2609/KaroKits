# Adding and editing kits

Every kit in Karo Kits is one folder in `catalog/`. Add a folder and it shows up in Explore, in idea matching and in the Studio. You don't need to change any code. The 150 kits from the spreadsheet are listed in `catalog-source/karo-kits.json`.

```
catalog/
  glow-booking/
    app.json          ← required: describes the app
    screens/          ← optional: real screenshots (png, jpg, webp)
      01-home.png
      02-booking.png
```

## Quick start

```bash
npm run add-app -- "Tiffin Box" --tier "Mobile Pro"      # mobile kit, plan prices filled in
npm run add-app -- "Clinic Desk" --web --tier Growth     # web kit
npm run add-app -- "My Kit" --source ../my_kit_code      # link real code
```

This writes `catalog/<id>/app.json` with `TODO`s to fill in. When you're done, run:

```bash
npm run check-catalog
```

It lists every error and leftover `TODO`, kit by kit, and compares each kit with the sheet (name, category, prices, number of roles). `catalog/ride-booking-app/app.json` is a full example with three roles.

## What each field does

| Field | What to put | Why it matters |
|---|---|---|
| `id` | lowercase-with-dashes, **same as the folder name** | Links and saved projects use it. Don't rename it later. |
| `name`, `icon`, `tagline` | Name, one emoji, one short line | Shown on cards |
| `description` | 2–3 sentences | Detail page; also used for matching |
| `category` | e.g. `Finance`, `Booking & Services` (list in `src/catalog/categories.ts`) | Filters and category icons |
| `platform` | `mobile` or `web` | Phone frame or browser frame |
| `tags` | 6–10 short words: `booking`, `salon`, `appointments` | **Matching.** Strongest signal after the name |
| `keywords` | 10–16 words people might type: synonyms, business types, Hindi-English terms (`tiffin`, `kirana`, `pg`) | **Matching.** More keywords mean more ideas find this app |
| `idealFor` | 2–4 audiences: `Yoga studios` | "Perfect for" list; also matched |
| `pricing` | `{ "tier": "Mobile Pro", "oneTime": 150000, "monthly": 10000, "yearOne": 270000, "trial": "2 days" }` | Price line, plan card, tier filter, price sort. Must match the sheet. |
| `channels` | `["Android", "iOS", "Web admin"]`, `["Web", "Android"]`, `["WhatsApp"]`, `["Phone"]` | "Runs on" badges |
| `roles` | The sides of the kit (see below) | "View as" switcher, "N apps in one kit" |
| `inspiredBy` | `["Uber", "Ola"]` | **Matching only** ("an app like Uber"). Never shown on the portal. |
| `theme` | `primary`, `accent` (hex), `mode` (`light`/`dark`), `font` (`jakarta`, `inter`, `serif`, `rounded`, `grotesk`, `mono`), `radius` (0–32) | The app's starting look; "Original" vibe in the Studio |
| `stack` | `["Flutter", "Firebase"]` | "Built with" on the detail page |
| `source` | Path to the kit's own Flutter project, relative to this folder: `../equity_calc` | What the publishing server builds for the app stores. Leave it out and the kit builds from the shared store app, `../karokits_app`, which renders the client's screens from their blueprint |
| `demo.url` | Any hosted URL of the running app | "Try the real app" button runs it inside the frame |
| `demo.webBuild` | A local web build folder, e.g. `../equity_calc/build/web` | Same, after `npm run sync-demos` |
| `features` | 4–8 features (see below) | Studio → Features step |
| `screens` | Preview screens (see below). The first screen of each role is that role's home. | The live preview |

### Roles (multi-sided kits)

```json
"roles": [
  { "id": "rider", "name": "Rider", "icon": "🙋", "description": "Books a ride, tracks the driver and pays" },
  { "id": "driver", "name": "Driver", "icon": "🧑‍✈️", "description": "Accepts trips and sees earnings" },
  { "id": "admin", "name": "Admin", "icon": "🛠️", "description": "Runs fleet, fares and payouts", "platform": "web" }
]
```

- The first role is the main one; screens without `"role"` belong to it, and power-up screens are added to it.
- Give every other screen `"role": "<role id>"`. Each role needs at least one screen.
- `"platform": "web"` previews that role in a browser frame. Use it for admin panels inside a mobile kit.

### Features

```json
{ "id": "loyalty", "name": "Loyalty stamps", "icon": "🎁",
  "description": "Every 10th visit is free.", "screen": "rewards" }
```

- `core: true` means the feature can't be switched off. Use it for the app's backbone.
- `screen` names the screen this feature owns. Switching the feature off hides that screen.
- Any block can carry `"feature": "<id>"`, and it disappears when that feature is off. Use this for features without their own screen, such as a deposit banner on the booking screen.

Make sure turning a feature off **visibly changes the preview**, so people trust the switches.

### Screens and blocks

A screen is a list of blocks, drawn top to bottom in the app's theme:

| Block | Fields |
|---|---|
| `header` | `title`, `subtitle?`, `avatar?` (emoji) |
| `search` | `placeholder` |
| `hero` | `title`, `subtitle?`, `cta?`, `emoji?` |
| `chips` | `items: string[]` |
| `cards` | `title?`, `layout: "row" \| "grid"`, `items: Item[]` |
| `list` | `title?`, `items: Item[]` |
| `stats` | `items: [{ label, value }]` (2–4) |
| `progress` | `label`, `value` (0–100) |
| `chart` | `title?`, `kind: "bar" \| "line"`, `values: number[]` |
| `calendar` | `title?`, `slots: string[]` |
| `map` | `label` |
| `chat` | `messages: [{ from: "me" \| "them", text }]` |
| `form` | `fields: string[]`, `submit` |
| `profile` | `name`, `subtitle?`, `emoji?` |
| `banner` | `text`, `emoji?` |
| `button` | `label` |
| `table` | `columns: string[]`, `rows: string[][]` (works best in web apps) |

An `Item` is `{ title, subtitle?, emoji?, meta? }`, where `meta` is the short text on the right: a price, a rating or a time.

Keep text short: titles under about 28 characters, subtitles under about 36. Everything shown is editable by users in the Studio's Words step.

## Screenshots and live demos

- **Screenshots**: drop image files in `catalog/<id>/screens/`. They appear on the detail page in filename order.
- **Live demo (Flutter or any web build)**: set `"demo": { "webBuild": "../my_app/build/web" }`, run `flutter build web` in the app, then run `npm run sync-demos` here. The build is copied to `public/demos/<id>/` and runs inside the phone frame. Run it again after each rebuild.
- **Hosted demo**: set `"demo": { "url": "https://staging.my-app.com" }` instead.

## Tips

1. Start from the closest kit: copy its folder, rename it, and edit the copy. It's faster than starting blank.
2. Spend your time on `tags` and `keywords`. They decide whether an idea finds the kit. Think "what would a shop owner type?", not "what is the tech?". Similar kits (for example Food Delivery vs Restaurant Brand App) need words that tell them apart.
3. Give each kit a distinct `theme.primary`, so the gallery doesn't look like one app repeated.
4. Test matching: on the home page, type 3–4 ideas you expect to land on the kit and see where it ranks.
5. When prices change in the sheet, update `catalog-source/karo-kits.json` and the kit's `pricing`. `npm run check-catalog` flags any kit that no longer matches.
