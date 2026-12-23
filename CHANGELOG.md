# Changelog

All notable changes to Servitor CMS are listed here. Versions follow [Semantic Versioning](https://semver.org/); before 1.0.0, a minor version may change configuration, the API or the data in incompatible ways, and its notes say so.

## 0.5.0 - 2026-12-23

### Added

- The dashboard starts a post, a card or an upload and lists the posts and cards you changed last. Staff see how many submissions are waiting for review.
- The post list and the card list can be searched by title and filtered by the status of a translation.
- **Files** shows where every image is used. The list can be narrowed to images in posts, in cards or not used at all, and to the images of one post or card; the editor of a post or card links to its files. Each image has a page with its details, its address and the posts and cards that use it.
- Images can be edited: turned, mirrored, cropped freely or to a fixed shape, adjusted in brightness, contrast and saturation, and made black and white. An edit is saved as a new image; the original and the posts that use it stay as they are.
- Admins and the founder can look at the files of everyone. Only the owner of a file can describe, edit or delete it.
- A post that gets another slug keeps its old addresses: `/blog/<language>/<old-slug>` redirects to the new address with `301`. The API lists earlier slugs of every translation in `previous_slugs`, and the `by-slug` endpoints still find a post or card by an earlier slug.
- **Pages** are new: standalone content such as About or Contact, created by admins and the founder in the post editor. A page has no category and no tags, stays out of the lists and feeds of posts, and can take a place in the menu that the public site shows in its header. Pages have their own API endpoints under `/api/v1/pages` and their own webhook events with the `page.` prefix.
- **Series** group posts that are read in order. Admins and the founder create series under **Structure → Series**; the owner of a post chooses the series and a part number in the post settings. The public page of a post lists the parts a reader can see and links to the previous and the next part. The API has `GET /api/v1/series`, the field `series` on every post and the filter `series` on the list of posts.
- **Calendar** in the sidebar shows one month at a time: what is scheduled, what waits for review with a date and what was published, for posts, cards and pages. Days and times follow the time zone of the browser. Drafts and content without a date are listed below the month.
- **Views**: Servitor counts how often a post or page is read on the public site, without cookies and without storing anything about the reader. The post lists show the number, the dashboard lists the most read posts of the last 30 days, and `sort=views` on `GET /api/v1/posts` returns the most read first.
- **Writing drafts through the API**: an API key can be given a user to write as, under **Integrations → API keys**. Such a key creates posts and saves working drafts as that user through `/api/v1/drafts`, from HTML, Markdown or the document as JSON. It has the rights of an author, reaches only the posts of that user and publishes nothing; a person publishes in the panel. Existing keys stay read-only.
- **MCP server**: an AI assistant that speaks the Model Context Protocol connects to `/api/v1/mcp` with an API key. It can search and read published posts and, with a key that writes, read and save drafts. There is no tool that publishes; see [MCP server](docs/mcp.md).
- **AI translation**: the founder can enter an Anthropic API key under **Settings → Set up AI translation**. The editor of a post or page then offers **Translate with AI**, which drafts the translation into a language the post does not have yet. It is off by default, sends the text of that one draft to Anthropic only when someone presses the button, and publishes nothing. See [AI translation](docs/ai-translation.md).
- **Related posts**: the public page of a post lists up to three posts of the same language that share tags or the category, and `GET /api/v1/posts/{id}/related?lang=` serves them to other sites.

### Changed

- The sidebar shows daily work first: **Posts**, **Cards**, **Files** and **Reviews**. **Languages**, **Categories** and **Card types** moved to a group named **Structure**; this group, **Integrations** and **Administration** are closed until they are needed. **My account** and **Documentation** moved to the bottom of the sidebar. No address changed.
- **Media** is now named **Files**. Alternative texts and **Delete** moved from the list to the page of an image.
- **New post** and **New card** are buttons above the lists. The language of the first translation is asked for only when more than one content language is enabled.

### Upgrading

- Set `SERVITOR_VERSION=0.5` in your `.env` and take a backup first. Seven migrations run on start. Existing posts, cards, images and their addresses stay as they are. The migrations add:
  1. a column to the media table that links an edited image to its original;
  2. the table that remembers earlier slugs. Slugs that were changed before this version are not known and still answer with `404`;
  3. two columns to the posts table for pages, and they rebuild the table of webhook deliveries so that it accepts page events. Deliveries and their attempts are kept;
  4. the tables for series and two columns to the posts table;
  5. the table of views per translation and day. Counting starts with this version;
  6. a column to the API keys that names the user a key writes as. It is empty for existing keys, which keep reading only;
  7. the table of the AI settings. It is empty, and no text leaves the server, until the founder turns AI translation on.
- A backup written by 0.5.0 cannot be restored on 0.4.x. To go back, restore the backup you took before the update on 0.4.1.
- Links and bookmarks to **Media** keep working; the page is still at `/panel/media`.
- Webhooks that exist already are not subscribed to the page events; tick them in the webhook when a site shows pages.
- Behind a reverse proxy, counting views needs `ADDRESS_HEADER`, as the rate limits do.
- In the API, every post gains the field `series`, which is `null` until a post joins a series, and every translation of a post or card gains `previous_slugs`. Clients that reject unknown fields need an update.
- The API stays read-only for every existing key. `POST` and `PUT` are accepted only on `/api/v1/drafts` and `/api/v1/mcp`.

## 0.4.1 - 2026-12-23

### Security

- Updated every dependency with a known vulnerability, among them Better Auth, tar, happy-dom, ws, Zod, sanitize-html, Nodemailer, Vite and SvelteKit. The critical report about Better Auth concerns signing in by magic link and through OAuth, which Servitor CMS does not offer.

### Changed

- The app is built with SvelteKit 3 and its Node adapter 6. Configuration, data and addresses stay as they are.
- A request to the API with a method other than `GET`, `HEAD` or `OPTIONS` that has no `Content-Type` header is refused with `403` before it reaches the API; with a JSON body it gets `405` as before.
- Pages no longer send a `Link` header to preload their styles and scripts; the same hints are part of the HTML.
- Tables in new revisions leave out `colspan="1"` and `rowspan="1"`, which changes nothing about how they look.
- The end-to-end tests can run on another port with `SERVITOR_E2E_PORT`.

### Fixed

- Reloading a public page or a page of the documentation no longer shows it without styles. The answer that told the browser its copy was still current carried the strict policy meant for files instead of the policy of the page, and browsers applied it to their copy.
- The software bill of materials in the image lists every package in the image. It left out the packages that development tools use as well, among them Better Auth, Drizzle, better-sqlite3 and Zod.

### Upgrading

- Installations that set `SERVITOR_VERSION=0.4` get this release with `docker compose pull` and `docker compose up -d`. Take a backup first. There are no migrations and no new settings.
- Backups written by 0.4.0 can be restored on 0.4.1. The format of backups did not change.
- A client of the API that sends `POST`, `PUT`, `PATCH` or `DELETE` without a `Content-Type` header now gets `403` where it got `405`. The API was and is read-only; no request that worked before is refused.
- If a reverse proxy or a script relied on the `Link` header of pages for preloading, it finds the same hints in the HTML.
- Without Docker, the app needs Node.js 22.17 or newer; Node.js 24 stays the supported version.

## 0.4.0 - 2026-10-16

### Added

- Card types under **Content → Card types**: staff define the fields of a type, such as text, numbers, prices with a currency, choices, yes or no, links and dates, and start from a ready-made product structure or from an empty one. Each field can be required, and text fields can have a separate value per language.
- Cards under **Content → Cards**: each card is created from a card type and written in the post editor, with the same translations, revisions, review, scheduling and moderation as posts. The new **Card** tab holds the fields of the type, with per-language values saved in the draft and shared values for all translations, and a gallery of up to 20 images. A card is published once it has a title and every required field. Cards stay out of the post list, the blog and the post API.
- Webhook events for cards: `card.published`, `card.updated`, `card.unpublished`, `card.hidden`, `card.unhidden` and `card.deleted`, with `card_id` and `card_type` in the body.
- Cards in the REST API: `GET /api/v1/cards` with filters for the type, category, tag and the values of shared fields, including ranges for numbers, prices and dates, and sorting by a field; `GET /api/v1/cards/{id}`, `GET /api/v1/cards/by-slug/{lang}/{slug}` and `GET /api/v1/card-types`. The OpenAPI document describes them.

### Changed

- The post editor leaves room below the text and scrolls before the cursor reaches the bottom of the screen, so the line you write can stay near the middle.

### Upgrading

- Set `SERVITOR_VERSION=0.4` in your `.env` and take a backup first. Three migrations run on start: they add the card types, the card fields of posts and revisions and the gallery, and rebuild the webhook delivery table to allow the card events. Waiting and failed deliveries and their attempts are kept.
- Existing webhooks keep their events. Subscribe a webhook to the `card.*` events to be notified about cards.
- The post endpoints of the API and the blog are unchanged and never return cards.

## 0.3.0 - 2026-10-06

### Added

- Focus mode in the post editor: the last button of the toolbar spreads the title and the content over the whole window, and `Esc` returns to the full page.

### Changed

- The post editor uses more of the screen width and starts taller, and its toolbar stays visible while you scroll through a long post.
- The publishing actions and the translation fields share one card next to the editor, with the fields in the **Details**, **SEO** and **Settings** tabs. The card stays in view while you scroll.
- Publishing and submitting for review need a title, content, an excerpt and a meta description. The editor lists what is missing and marks the tabs that hold it, and the server refuses the request otherwise. Live translations stay online, but publishing them again needs the same fields.
- The project moved to the Rua Systems organization on GitHub: the repository is [github.com/Rua-Systems/servitor-cms](https://github.com/Rua-Systems/servitor-cms), and the old address forwards there. Images are published at `ghcr.io/rua-systems/servitor-cms`, which also has 0.2.1. The former image address `ghcr.io/justhasanuknow/servitor-cms`, which the `docker-compose.yml` of earlier releases names, no longer exists; change the `image` line of your Compose file to the new address.
- The Coolify guide deploys the published image from a Compose file pasted into Coolify, instead of a Compose resource from the repository that builds the image on the server.
- Troubleshooting explains the start failure caused by relative data paths such as `DATABASE_PATH=./data/servitor.db` in a container.

### Upgrading

- Set `SERVITOR_VERSION=0.3` in your `.env`. There are no new migrations.
- If your Compose file names `ghcr.io/justhasanuknow/servitor-cms`, change its `image` line to `ghcr.io/rua-systems/servitor-cms`.
- Translations without an excerpt or a meta description stay online, but need both before they can be published again.

## 0.2.1 - 2026-09-25

### Added

- Every password and passphrase field in the panel has a button that shows what was typed. Sending the form hides the value again so that browsers do not remember it, and without JavaScript the button is left out.

### Changed

- The app uses the Servitor icons: an adaptive SVG favicon with an ICO fallback, an Apple touch icon, and the mark next to the product name in the panel, on the sign-in pages and in the documentation.
- The README shows the logo in the light and dark themes of GitHub.

### Fixed

- `/favicon.ico` is served with the `image/x-icon` type.

## 0.2.0 - 2026-09-25

### Added

- Backups and restores in the panel under **Administration → Backups**, for the founder with two-factor authentication: create backups in the background, download them, optionally encrypted with a passphrase, upload archives of any size in chunks, delete them, and restore one through a controlled restart that applies it before the database is opened.
- Scheduled backups every day or every Monday at a UTC hour, keeping a chosen number of scheduled archives and emailing the founder when one fails.
- `decrypt-backup` on the command line for archives downloaded with a passphrase.
- A documentation page on backups and restores.

### Changed

- Backups leave out sessions and verification tokens, so restoring one signs everybody out; restores also remove sessions from older archives.
- Restores compare the database with the schema of its migration history and refuse archives from newer versions or with extra tables, triggers or views.
- The backup manifest records the app version and whether the panel, the schedule or the command line made it.
- The systemd example restarts the app always, which a restore from the panel needs.

### Upgrading

- Set `SERVITOR_VERSION=0.2` in your `.env`. A new migration adds the `backup_schedule` table; it runs on start.

## 0.1.1 - 2026-09-24

### Added

- Every release is published as a prebuilt image for `linux/amd64` and `linux/arm64` at `ghcr.io/justhasanuknow/servitor-cms`, tagged with the version, the minor line and `latest`, and with a signed build provenance attestation.

### Changed

- `docker-compose.yml` runs the prebuilt image in the version set by the new `SERVITOR_VERSION` variable instead of building on the server; `docker compose up -d --build` still builds from the source. Add `SERVITOR_VERSION`, for example `0.1`, to your `.env` when you update, and use `docker compose pull` to fetch new versions.
- The installation and update guides describe the prebuilt image and pinning a version.
- The project website is [servitor.rua.systems](https://servitor.rua.systems).

### Fixed

- An end-to-end test of the public pages could fail when it ran at the same time as the headless mode test.

## 0.1.0 - 2026-09-24

The first public release.

### Writing

- Block editor with headings, nested and task lists, quotes, tables, highlighted code, math, images from the media library and YouTube and Vimeo embeds.
- Automatic saving of the working draft, a revision history with restore, and previews of unpublished versions.
- Media library that re-encodes uploads to WebP in several sizes, removes metadata and keeps alternative texts per language.

### Languages

- One translation per content language for every post, with its own slug, excerpt, tags, search and sharing fields and publishing state.
- Content languages with any BCP 47 code; the panel in English, Turkish, French, German, Japanese and Simplified Chinese.

### Workflow

- Founder, admin and author roles, direct publishing for trusted authors, a review queue, scheduled first publication, moderation with reasons and an append-only audit log.

### Delivery

- Server-rendered public reading pages without JavaScript, with SEO metadata, RSS feeds and sitemaps, and a headless mode.
- Read-only REST API with scoped API keys, full-text search, rate limits, conditional requests and an OpenAPI 3.1 description.
- Signed webhooks with a persistent queue, retries and SSRF protection.

### Security and operations

- Reviewed against OWASP ASVS 5.0 levels 1 and 2.
- Single container with SQLite, automatic migrations, a health check, backup and restore commands and a software bill of materials.
- Documentation for installation, deployment, operations, every part of the panel and the integrations, served by the app at `/docs`.
