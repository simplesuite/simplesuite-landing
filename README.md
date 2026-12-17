<p align="center">
  <img width="250" height="250" alt="simpleSuite logo" src="src/assets/logo.png" />
</p>

<h1 align="center">simpleSuite Landing</h1>

<p align="center">
  The marketing and documentation site for simpleSuite — an open-source suite of personal productivity apps.
</p>

<p align="center">
  <a href="https://github.com/simplesuite/simplesuite-landing/blob/master/LICENSE"><img src="https://img.shields.io/github/license/simplesuite/simplesuite-landing" alt="License" /></a>
  <a href="https://github.com/simplesuite/simplesuite-landing/stargazers"><img src="https://img.shields.io/github/stars/simplesuite/simplesuite-landing" alt="Stars" /></a>
  <a href="https://github.com/simplesuite/simplesuite-landing/issues"><img src="https://img.shields.io/github/issues/simplesuite/simplesuite-landing" alt="Issues" /></a>
</p>

---

## What is this?

This is the source for [simplesuite.dev](https://simplesuite.dev) — the landing site, pricing page, guides, and legal pages for the simpleSuite ecosystem.

## simpleSuite Apps

| App | Description | Repo |
|-----|-------------|------|
| simpleBudget | Personal budgeting & expense tracking | [simplesuite/simplebudget](https://github.com/simplesuite/simplebudget) |
| simpleTracker | Notes, tasks & project management | [simplesuite/simpletracker](https://github.com/simplesuite/simpletracker) |
| [simpleHome](https://home.simplesuite.dev) | Home maintenance, assets & small projects | [simplesuite/simplehome](https://github.com/simplesuite/simplehome) |
| Self-Host | Deploy the full stack on your own server | [simplesuite/simplesuite-selfhost](https://github.com/simplesuite/simplesuite-selfhost) |

## Pages

| Route | Description |
|-------|-------------|
| `/` | Landing page |
| `/simplebudget` | simpleBudget product page |
| `/simpletracker` | simpleTracker product page |
| `/simplehome` | simpleHome product page |
| `/pricing` | Pricing & FAQ |
| `/account` | Sign-in, account, app access, and billing |
| `/about` | About page |
| `/guides` | User guides |
| `/privacy` | Privacy policy |
| `/terms` | Terms of service |

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Astro 7 |
| Content | MDX guides (@astrojs/mdx) |
| Sitemap | @astrojs/sitemap |
| Accounts | Supabase (@supabase/supabase-js) |
| Hosting | Vercel |

## Getting Started

Use Node.js 22.23.4 or newer and npm 10.8.2 or newer.

```bash
# Clone the repo
git clone https://github.com/simplesuite/simplesuite-landing.git
cd simplesuite-landing

# Install dependencies
npm ci

# Start dev server
npm run dev
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Production build (outputs to `dist/`) |
| `npm run preview` | Preview production build locally |

## Project Structure

```
src/
├── account/         # Account page logic (backend selection, data, page)
├── assets/          # Images, logos, and app screenshots
├── content/
│   └── guides/      # Markdown and MDX guide articles
├── layouts/
│   └── Base.astro   # Shared page layout
├── pages/
│   ├── index.astro
│   ├── simplebudget.astro
│   ├── simpletracker.astro
│   ├── simplehome.astro
│   ├── pricing.astro
│   ├── account.astro
│   ├── about.astro
│   ├── guides/
│   ├── privacy.astro
│   └── terms.astro
├── products.ts      # App metadata shared across pages
└── content.config.ts

public/config.js     # Runtime backend configuration for the account page
```

## Account Backends

The account page uses SimpleSuite Cloud by default. On the sign-in screen, open **Backend settings** to enter a custom Supabase URL, publishable or anon key, and optional app URLs. The settings apply to this browser. The dashboard checks for data on the selected instance, shows counts for owned and shared data, and displays billing for SimpleSuite Cloud. When the backend supports SimpleHome invitations, the account page shows how many are pending.

To host the landing site with your own suite, set `window.__SUPABASE_CONFIG__` in [`public/config.js`](public/config.js) before deploying. Set each app URL to its address in your deployment. Use an HTTPS Supabase URL when the account page is served over HTTPS. Allow your account page’s `/account` and `/account?mode=reset` URLs in the backend’s Supabase Auth redirect settings for email verification and password resets.

The account SQL ships as the `suite_account` migration in [simplesuite-selfhost](https://github.com/simplesuite/simplesuite-selfhost/blob/master/supabase/migrations/20261215000500_suite_account.sql). Apply it to the selected Supabase database after the shared suite migrations (the self-host Compose stack does this automatically). It keeps the public profile email in sync after a confirmed Auth email change and enables self-service data and account deletion. The account page discovers the deletion controls from the connected backend.

App-data deletion keeps the account and subscription. It removes owned data and access to shared data, preserves other users’ resources, and requires owners to resolve sharing before deleting shared resources they own. Existing device sessions for the deleted app must sign in again to save changes. Data on another backend and unsynced local copies are outside the operation. Account deletion checks the billing entitlements synced to Supabase and requires all subscriptions to have ended.

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

## License

This project is licensed under the [GNU AGPL v3](LICENSE).
