# Karo Kits: ready-made apps for your business

A portal where a client describes an app idea in plain words, gets matched to one of **150 ready-made kits** (from *Karo Kits — Master Clone Catalogue.xlsx*), previews every side of it, and makes it their own without code or drag and drop.

## Run it

Works the same on **Windows, macOS and Linux**. You need [Node.js](https://nodejs.org) **22.6 or newer** (LTS is fine) and Git.

```bash
git clone https://github.com/anj2609/KaroKits.git
cd KaroKits
npm install
npm run dev          # the portal: http://localhost:5180
npm run server       # in a second terminal: publishing + Claude (http://127.0.0.1:8787)
```

On Windows, run these in PowerShell, Command Prompt or Windows Terminal. Setting an environment variable for one command looks different per shell:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run server          # macOS / Linux / Git Bash
```

```powershell
$env:ANTHROPIC_API_KEY="sk-ant-..."; npm run server  # Windows PowerShell
```

You don't need the variable at all if you paste the key into the Studio instead (✨ **Connect Claude** in the "Ask for any change" panel).

What needs which computer:

| | Windows | Linux | macOS |
|---|:-:|:-:|:-:|
| Portal, Studio, previews, Claude edits | ✅ | ✅ | ✅ |
| Google Play builds and uploads (needs Flutter + Java) | ✅ | ✅ | ✅ |
| Apple App Store builds (needs Xcode) | ❌ | ❌ | ✅ |

iPhone apps can only be built on a Mac because Apple's Xcode only runs on macOS. On Windows and Linux the App Store option says so; everything else works.

`npm run build` makes a static site in `dist/` that you can host anywhere (Netlify, Vercel, S3, nginx).

## How it works

1. **Describe.** The home page takes an idea such as "tiffin subscription for office workers, called DabbaGo, with UPI payments" or "an app like Swiggy for my town".
2. **Match.** Every kit is scored against the idea in the browser, with no AI key needed (`src/lib/match.ts`). Results show a fit percentage, the matched words and features, the plan tier and the price. The page also picks up a name ("called DabbaGo") and extras ("payments" → Payments power-up).
3. **Preview every side.** Multi-sided kits (Rider + Driver + Admin, Customer + Restaurant + Rider + Admin…) have a **View as** switcher. Customer and partner apps show in a phone; admin panels show in a browser.
4. **Remix in the Studio.** Six guided steps replace drag and drop:
   - **Name & icon**: type a name or tap a suggestion; pick an emoji icon.
   - **Look & feel**: one-tap vibes, then colour, light or dark mode, font and corners.
   - **Features**: kit features on and off, plus power-ups (payments, chat, sign-in, maps, AI assistant…).
   - **Screens & menu**: per role; arrows to reorder; bottom tabs, side menu or top tabs.
   - **Words**: tap any text in the preview and type over it.
   - **Launch**: the plan (price, hosting, free trial), a readiness checklist and a downloadable **blueprint JSON**.
   - The **Magic bar** takes typed requests: "make it dark and purple, add chat, call it ZenFit". Undo/redo with Ctrl+Z / Ctrl+Y on Windows and Linux, ⌘Z / ⇧⌘Z on a Mac.
5. **Plans.** Prices, hosting, tiers and trials come straight from the sheet. The home page shows the six plans, and Explore filters by plan and sorts by price.

Projects are saved in the browser (localStorage) under **My apps**.

## The catalogue

- `catalog-source/karo-kits.json` is the spreadsheet converted to JSON: 150 kits with name, sheet description, pricing, tier, category, channels, roles and inspiration apps, plus the Tiers tab. Categories are lightly merged (for example "Food" and "Food & hospitality" become one) so the filters stay tidy.
- `catalog/<id>/app.json` is one full kit: roles, features, preview screens, theme, matching words and plan. See **[CATALOG_GUIDE.md](CATALOG_GUIDE.md)**.
- `npm run check-catalog` validates every kit **and compares it with the sheet**: missing kits, and any name, category, price or role-count that differs.
- The inspiration apps (Uber, Swiggy…) are used **only for matching** ("an app like Swiggy"). They never appear on the portal.

```bash
npm run add-app -- "New Kit" --tier Growth     # scaffold a kit with the plan's prices filled in
npm run check-catalog                           # validate + compare with the sheet
npm run check-catalog -- --missing              # list sheet kits not built yet
```

## Project layout

```
catalog/<id>/app.json      one folder per kit
catalog-source/            the spreadsheet as JSON (kits + tiers)
old-catalog/               the 17 earlier sample apps, moved aside; safe to delete
scripts/                   add-app, check-catalog, sync-demos
src/catalog/               types, loader, tiers & pricing, power-ups, categories
src/lib/match.ts           idea → kit matching
src/lib/commands.ts        Magic bar (plain-English edits)
src/lib/project.ts         saved projects, screens per role, readiness
src/components/Device.tsx  phone/browser frames (role-aware)
src/components/Kit.tsx     View-as switcher, tier badge, price line, plan card
src/components/Blocks.tsx  the 17 block types and tap-to-edit
src/pages/                 Home, Match, Explore, AppDetail, Studio(+Steps), MyApps
```

## The kit engine (pilot)

Kits with a `catalog/<id>/engine.json` run as **working apps**, not just previews: **Food Delivery App**, **Salon & Spa Booking** and **Simple CRM**.

- Open a kit and press **▶ Try it working**, or press **▶ Run** in the Studio or My apps to run a client's customised version.
- The Run page shows every side live and side by side: for example Customer, Restaurant, Rider and Admin. Each side signs in with name + mobile + OTP (demo code **1234**) or a one-tap demo account. An order placed on one side appears on the others instantly. **Open alone ↗** opens one side full-screen in its own tab, for a phone.
- The client's Studio choices carry over: name, icon, colours, fonts, and **features switched off** (Offers off hides coupons, Tracking off hides the timeline, and so on, through `capabilities` in engine.json).

How it is built (`src/engine/`):

| Part | What it does |
|---|---|
| `modules/orders.tsx` | Catalogue → cart → coupons → UPI/cash → order pipeline (placed → accepted → ready → picked → delivered) for buyer, seller, courier and admin |
| `modules/bookings.tsx` | Services → stylist → day → free slots (no double booking) → deposit → owner day view, services, team on/off, ratings |
| `modules/pipeline.tsx` | Lead board with ← → stage buttons, notes, follow-ups, WhatsApp/call, CSV import, manager reports |
| `store.ts` | Data layer. Today it is saved in the browser and synced live across frames and tabs; swap `LocalAdapter` for a server adapter to go multi-device |
| `Frame.tsx` | Phone/browser frame per side, sign-in, tabs, theme |
| `engine.json` | Picks the module, maps kit roles to module roles, and holds starter data (menus, services, stages, leads) |

Each new kit of the same family needs only an `engine.json`: any ordering kit uses `orders`, any slot-booking kit uses `bookings`, any pipeline-style kit uses `pipeline`.

## Publishing to Google Play and the App Store

The Studio's **Go live** step lets a client publish without doing anything in the store consoles themselves:

- **Pick stores.** Google Play is available for kits that run on Android or the web (the web version becomes an installable Android app). The Apple App Store is available for kits with a native iOS app (Mobile Lite and Mobile Pro), because Apple rejects thin web wrappers.
- **Choose the developer account and connect it.** Either Karo Kits sets one up in the client's business name, or the client brings an existing account. Either way the account is connected with real keys (below), checked live against Google and Apple.
- **Set the app ID.** One ID such as `com.towneats.app` is used as the Android package name and the iOS bundle ID.
- **Review the store listing.** It's written automatically and stays editable: name (30 characters), short description (80), full description, a Google Play and an App Store category, content-rating questions, a privacy policy URL and a support email. Screenshots, the icon and the feature graphic are generated from the app.
- **See the price.** The quote adds publishing to the plan price, and Launch shows the full one-time, monthly and first-year total.
- **Track the release.** After Launch, the publishing server builds and uploads the app, and the tracker shows each real step, the build log and the store's review state.

Prices live in `src/catalog/publishing.ts` (my assumptions; change freely):

| | Google Play | Apple App Store |
|---|---|---|
| Included in plans | Pro, Mobile Lite, Mobile Pro | Mobile Lite, Mobile Pro |
| Our publishing fee (when not included) | ₹7,500 one-time | ₹15,000 one-time |
| Store upkeep (when not included) | ₹1,000 / month | ₹1,000 / month |
| Store's own fee (passed through, only if we create the account) | ~₹2,100 once ($25) | ~₹8,300 / year ($99) |

### The publishing server

Real publishing runs in `server/`, a small Node service that builds on **the computer it runs on** with Flutter and Java (Google Play, on Windows, Linux or macOS) and Xcode (App Store, macOS only). Copying the app source, removing Flutter's debug signature, and making the launcher icons are all done in Node (`server/zip.ts`, `server/png.ts`), so no Mac- or Linux-only tools are needed. The icon is drawn in the browser from the client's choice and sent with the release.

```bash
npm run server      # http://127.0.0.1:8787, alongside npm run dev
```

The portal reaches it at `/api` through the Vite proxy. In production, `npm run build` and then `npm run server` serves the portal and the API together.

**What a release does**

| | Google Play | Apple App Store |
|---|---|---|
| Check | Signs in with the service account and opens an edit for the app ID | Registers the bundle ID if needed and finds the app record |
| Build | Copies the kit's Flutter source, sets `applicationId` and the app name, `flutter build appbundle` | Same copy, sets bundle ID, team and display name, `flutter build ios --config-only`, `xcodebuild archive` with automatic signing |
| Sign | Upload keystore made once per app ID (`keytool`), `jarsigner` | Xcode signs for distribution through the App Store Connect API key |
| Upload | Play Developer API: bundle upload, en-US listing, release to the chosen track (internal or production), commit | `xcodebuild -exportArchive` with `destination: upload` |
| After | Google's review (Play Console shows its status) | Waits for Apple processing (TestFlight), creates or reuses the App Store version, attaches the build and submits for review. The server then checks the review state every 5 minutes until the app is live |

Version codes and build numbers are always one above what the store already has. Every choice from the Studio reaches the app as Dart defines (`String.fromEnvironment("KK_APP_NAME")`, `KK_PRIMARY`, `KK_DARK`…, and `KK_BLUEPRINT` with the whole blueprint as JSON).

**The store app: `../karokits_app`.** Every kit builds from one shared Flutter app unless its `app.json` names its own Flutter project in `"source"`. The publishing server writes the client's blueprint into `assets/karokits/blueprint.json` and makes the app icon from their emoji and colours (drawn by the portal, resized by `server/png.ts`). The app then renders the customer side exactly as finished in the Studio: screens in their order, their words, colours, light or dark mode, font, corner roundness and navigation (bottom tabs, side menu or top tabs). All block types are native Flutter widgets, and the interactive ones work on the phone: checklists, polls, quizzes, timers, seat maps, swipe decks, carousels and chat.

```bash
npm run blueprint -- food-delivery-app --name TownEats --out ../karokits_app/assets/karokits/blueprint.json
cd ../karokits_app && flutter run            # try any kit on a simulator or phone
npm run blueprint -- --all --out-dir ../karokits_app/test/blueprints
cd ../karokits_app && flutter test           # renders every screen of all 150 kits
```

What the shared app doesn't do yet: the sample content is the kit's demo data, not a live backend (orders, bookings and sign-in need the kit's server), and only the customer side ships. Restaurant, rider and admin sides would each be their own store app. Apple's guideline 4.2.6 rejects template-built apps unless the client publishes them from **their own** developer account, so use "I already have one" (or an account made in the client's name) for the App Store.

**Connecting store accounts** (Go live → Store accounts):

- **Google Play.** In Google Cloud, enable the Google Play Android Developer API, create a service account and download its JSON key. In Play Console → Users and permissions, invite the service account's email with permission to release apps.
- **App Store.** In App Store Connect → Users and Access → Integrations, create a Team API key with the App Manager role. Enter the issuer ID, key ID and team ID, and upload the `.p8` file.

**Screenshots and listings.** Each release captures store screenshots of the client's app as finished in the Studio: a headless Chrome (the same one the UI audits use) opens the portal's `#/shot/<releaseId>` page, which draws each screen full size with no phone frame. App Store: 1290×2796 iPhone screenshots (the build is iPhone-only, so Apple asks for no iPad ones). Google Play: 1080×2160 phone screenshots and a 1024×500 feature graphic. The portal must be reachable (`npm run dev`, or `npm run build` so this server serves it; `KK_PORTAL_URL` to point elsewhere). If Chrome is missing the release still goes out and the checklist asks for screenshots.

- **Google Play** gets the listing words, the screenshots, the feature graphic and the 512×512 icon in the same edit as the app bundle.
- **App Store** gets the description, keywords, support URL, name, subtitle, privacy URL, category, the age rating (from the Go live answers) and the screenshots. Each part is tried on its own; anything Apple refuses goes on the checklist.

**Done once per app in the store consoles** (the stores have no API for these). When a release stops on one, the tracker shows a checklist with links, and the server checks every 10–15 minutes (or on "I've done it, check now") and carries on by itself, without rebuilding:

- **Google Play.** Create the app in Play Console and upload the first signed `.aab` there (the tracker offers it as a download); Google only lets a new app's first upload happen in the console. The server then sends the listing and graphics. Fill in Policy → App content (privacy policy, app access, ads, content rating, target audience, data safety). Until the app's first publish Google only accepts draft releases; the server rolls the saved draft out as soon as Google allows it. Every later release is automatic.
- **Apple.** Create the app record in App Store Connect → Apps → + (the bundle ID is already registered by the server); the release then restarts by itself. After the build is processed and the listing filled in, fill in App Privacy, Pricing and Availability, and the App Review contact (plus a demo login if the app needs sign-in). The server keeps trying the submission and submits as soon as Apple accepts. After that, updates go through on their own.

**Apps already on Google Play.** Go live → Android upload key → Import my key: upload the `.jks`/`.keystore` with its passwords. The key is copied into the server's keystore (new random password in the vault; the file and passwords aren't kept), and the panel shows its SHA-1 to compare with Play Console → App integrity → Upload key. Replacing a key keeps the old file as a backup.

**Where secrets live:** `server/data/` (git-ignored) holds the release history, the store keys encrypted with AES-256-GCM, the per-app Android upload keystores and the signed builds. The encryption key is `server/data/master.key`, or set `KK_MASTER_KEY` (32 bytes, base64) to keep it elsewhere. On Windows, file permissions aren't set the Unix way, so keep `server/data/` inside your own user folder (the default when the project is there) or use `KK_MASTER_KEY`. **Back up `server/data/keystores` and the master key.** Google ties every update of an app to its upload key, and a lost key has to be reset through Play support.

**Safety:** the server only listens on 127.0.0.1, refuses requests without its `X-Karo-Kits` header or from a non-localhost origin, never sends keys back to the browser, and only builds source folders inside the folder that holds app-portal (`KK_SOURCES_ROOT` to change).

**Settings:** `KK_PORT` (8787), `KK_DATA_DIR`, `KK_MASTER_KEY`, `KK_SOURCES_ROOT`, `KK_FLUTTER` (path to `flutter`, e.g. `C:\src\flutter\bin\flutter.bat` on Windows). The UI audits (`node scripts/ui-audit-pages.mjs`, `node scripts/ui-audit-run.mjs`) find Chrome, Chromium or Edge on any OS; set `CHROME` to use a specific one.

**Not covered yet:** App Privacy answers, Play's App content forms, and the App Review contact (no store API for them), listings in languages other than English, building on more than one machine, and user accounts for the server. It's single-operator and local, so don't expose it to the internet as is.

## Reader-app building blocks

These came from the Karostartup app, which now lives in its own project (`../karostartup`). Any kit can use them:

- **Editorial design** (`look.design: "editorial"`): flat white, black rules, the brand colour and no emoji tiles. Any project can switch to it in "Ask for any change", for example "make it look like a newspaper".
- **Links between screens:** an item with `link: "<screen id>"` opens that screen. A card row whose items all have links shows as compact shortcut tiles. Screens that aren't tabs open with a back bar.
- **Articles:** an item with "N min read" in its subtitle or meta opens in the article reader (summary, byline, bookmark, share and a free sign-up gate that logged-in readers skip). Its `body` holds the story text.
- **Photos:** `image` (an https URL) on items, heroes, reels, stories, carousels and the audio player.
- **Accounts:** an `auth` block with `mode` `signup`, `login` or `account` (Google, LinkedIn, X or email). Each device signs up once, then only logs in. Name the screens `signup`, `login` and `account`; buttons like "Sign up", "Log in" and "Get Plus" go to the right one. A hero's `perks` list what its membership checkout includes.
- **Live stories:** a block with `live: { source, feed, category?, limit? }` is filled from a news source through the server (`/api/feeds/...`, settings in `.env`, see `.env.example`), keeping its written items as the fallback. The only source today is karostartup.com.

## Languages

Studio → **Words & languages** makes a client's app multilingual:

- Add any language: quick picks for Indian languages, or type any name ("Bhojpuri", "Swahili"). The first one in the list is the language the app opens in.
- **Translate** sends every word of the app to Claude through the local server (`POST /api/translate`, with batches of 120 and three running at once). That covers the client's words, tab names, the tagline and the app's built-in words like "View cart" and "Payment failed". After that, only new or changed words are translated again.
- Without Claude, or to fix a word: choose a language over the preview and tap any text to type its translation.
- Right-to-left languages (Arabic, Urdu, Persian, Hebrew) mirror the whole preview and the store app.
- The preview has a 🌐 switch inside the app, and the blueprint carries a `languages` block with each language's screens. The store app opens in the phone's language when it has it, and offers a language menu.

The built-in words come from `src/lib/uiStrings.json`. Run `npm run ui-strings` after changing text in the preview components.

## Payments

Real payments through **Razorpay**, in every kit. The money always goes into the **client's own** Razorpay account (their business name, bank and KYC); Karo Kits never holds it.

- **Turn it on:** Studio → Features → switch on the **Payments** power-up. A Payments panel appears with two choices that end the same way:
  - **I'll add my own keys:** the client pastes their Razorpay Key ID and Key Secret.
  - **Set it up for me:** the client sends their business name, phone and email. The request shows on the team page, **`#/team/payments`**, where the team creates the account in the client's name (ideally from the Razorpay Partner dashboard) and pastes its keys.
- **Keys:** the secret is checked with Razorpay, then kept encrypted in the vault (`pay-<projectId>`). Only the public Key ID reaches the browser and the blueprint. `rzp_test_…` keys are test mode (no real money; UPI `success@razorpay`, card `4111 1111 1111 1111`); `rzp_live_…` keys take real money.
- **In the app:** with Payments on and Razorpay connected, every checkout (orders, bookings, memberships, subscriptions, and the food delivery engine) opens Razorpay Checkout instead of the demo payment screen. Without it, the demo screen stays.
- **One payment:** the app asks the server to create an order → Razorpay Checkout → the server checks the signature and asks Razorpay → the order is saved as paid with its payment id.
- **Refunds:** cancelling or declining a paid order refunds it automatically.
- **Splits (Razorpay Route):** for the food delivery kit, set a commission % and each restaurant's linked account (`acc_…`); each payment then sends the restaurant its share directly.
- **Webhooks:** point Razorpay at `https://<server>/api/pay-webhook/<projectId>` for `payment.captured`, `payment.failed` and `refund.processed`, with the webhook secret saved in the panel. Optional; they need the server online.
- **Code:** `server/payments.ts` (provider interface, Razorpay, records in `server/data/payments.json`), `src/lib/payments.ts` (API + checkout), `src/components/PaymentsSetup.tsx`, `src/pages/TeamPayments.tsx`. Another gateway (Cashfree, PhonePe, Stripe) is one more `PaymentProvider`.
- **Store app:** the blueprint carries a `payments` block (provider, project id, public key, mode). `karokits_app` needs `razorpay_flutter` and the same order/verify calls to take payments on phones.

**Before real money:** this server runs on one computer (127.0.0.1). Phone apps and webhooks need it hosted on the internet with HTTPS, plus user accounts for the team page. Apple and Google require their own in-app purchase for digital goods (courses, memberships, coins); Razorpay is for physical goods and real-world services.

## Not built yet

- **More engine modules and kits.** 3 of 150 kits run today. The same three modules can cover many more with just an `engine.json` (cloud kitchen, restaurant brand, grocery, tiffin, clinic, turf, coach and tutor booking…). Other families (feeds and community, streaming, learning, AI) need their own modules.
- **Live data in the store app.** `karokits_app` ships each client's screens with the kit's sample content. Real orders, bookings and accounts need the kit's backend wired in.
- **A real backend for the apps themselves.** Their data stays in one browser. For real clients: a server adapter (e.g. Postgres + an API), real SMS OTP, push notifications and per-client deployment.
- **Accounts for the portal itself.** Projects live in the user's browser. A backend is needed for sign-in, trials, billing and an admin view of launched kits.
- **AI matching.** Matching is keyword-based with related concepts. `analyzeIdea()` is the single place to swap in an LLM ranker.
