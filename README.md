# ZIB - RSS Reader
<img width="2346" height="1329" alt="image" src="https://github.com/user-attachments/assets/a19e2294-a94d-4565-b538-6ac013e6f630" />
<img width="390" height="844" alt="image" src="https://github.com/user-attachments/assets/acb10bf1-3873-4fdc-907f-bbbc6b424923" />
<img width="390"  alt="image" src="https://github.com/user-attachments/assets/68ca567f-013c-4d59-b2df-9246ef5f7929" />

A modern, self-hosted RSS reader built with SvelteKit and Bun. Clean interface, fast performance, and all the features you need to stay on top of your feeds.

## Features

- **Folder Organization** - Group your feeds into folders for easy navigation
- **Dual View Modes** - Switch between compact list view and visual card view with images
- **Adjustable Font Size** - Customize article list text size with +/- offset
- **Highlighted Feeds** - Mark important feeds to sort their articles first or emphasize them visually (or both)
- **Similar Articles Grouping** - Automatically groups articles about the same topic together. Opening one member marks the entire displayed group as read.
  - **GPT event grouping** - Combine independent reports and translations of the same event, with model selection and cost estimates
  - **Semantic Embeddings** - Optional AI-powered grouping via Ollama (local), OpenAI, or any OpenAI-compatible API
  - **Title Matching** - Built-in Dice coefficient fallback for title-based similarity
  - Separate configurable thresholds for each method
- **Auto Mark as Read** - Automatically mark articles as read when scrolling past them
- **Smart Refresh** - Adaptive per-feed refresh rates based on publication frequency and your reading habits
- **Full Content Extraction** - Automatically fetches full article content using Mozilla Readability
- **Article Filters** - Hide unwanted content with keyword-based rules and regex patterns (supports AND/OR logic)
- **Instapaper Integration** - Save articles to read later with one click
- **OPML Import/Export** - Easy migration from other RSS readers
- **Dark Mode** - Full dark/light theme support
- **Mobile Responsive** - Works great on desktop and mobile devices
- **Real-time Updates** - Background refreshes stream new articles into the open reader without a manual reload

## Tech Stack

- **Frontend**: SvelteKit 2, Svelte 5, TailwindCSS 4, shadcn-svelte
- **Runtime**: Bun
- **Backend**: SvelteKit API routes, bun:sqlite
- **Database**: SQLite with WAL mode for performance

## Quick Start

### Local Development

```bash
# Install dependencies
bun install

# Start development server
bun run dev
```

### Docker

**Upgrading to v0.24.0** requires a private `.env` beside the Compose file before the first restart. Set `ORIGIN` to the exact public HTTPS origin without a trailing slash and set `ZIB_PASSWORD` to a unique random password of at least 24 characters. Generate one with `openssl rand -hex 24` and store it in a password manager. Keep the file readable only by the owner. For local Docker use `ORIGIN=http://localhost:3000`. Use the same hostname in the browser.

The reverse proxy must preserve the original Origin header and reach `zib:3000` on the shared Docker network or use the host loopback binding. The production deployment script validates the remote environment using Python 3 and Docker Compose before syncing. Missing credentials block access. The local Vite dev server allows passwordless loopback development when no password is set. Do not expose it.

```bash
# Using Docker Compose (recommended)
docker compose up -d --build

# Or build and run manually
docker build -t zib .
docker run --env-file .env -p 127.0.0.1:3000:3000 -v $(pwd)/data:/app/data zib
```

The app will be available at `http://localhost:3000`.

Background refresh runs on startup and every 15 minutes, selecting feeds due for a refresh.
When it finds new articles, the open reader updates automatically. The SSE connection
sends keepalives and reconnects automatically; on reconnection the reader reloads to
recover any updates missed while disconnected. Manual Refresh still reloads the reader
when the request finishes.

### Settings on mobile

On screens narrower than 768 pixels, use the menu at the top of **Settings** to switch sections. Tap the back arrow to return to your articles. The menu and **Sign out** stay visible as you scroll. On touchscreens, feed, folder and filter actions are visible directly in each row. Scroll inside a dialog to reach its buttons on a short screen.

### App updates

ZiB checks for new deployments every minute. When an update is available, choose **Reload now** to load it or **Later** to dismiss the notice for the rest of the page session. You can refresh manually when ready. The notice stays hidden while an article is open. **Reload now** bypasses cached pages and confirms the running version after the update. If the browser keeps you on the old page, choose **Open in new tab**.

## Security

- Sign in with the installation password. Sessions expire after seven days or a server restart. Sign out from Settings. For recovery, change the password in the server environment and recreate the container. Use HTTPS outside loopback. Only health checks and static assets are public.
- The API requires a session cookie. Writes also require the exact Origin. Per minute, the single installation allows 10 sign-in attempts, 600 API requests, 30 job/settings writes and 6 bulk transfers. These limits are shared across clients. Rejections are logged without credentials. Keep a proxy-level traffic limit as well.
- The service worker only caches immutable application assets. Private pages require connectivity. Clear old browser site data on shared devices. A new worker removes legacy ZiB caches on activation.
- Saved credentials are write-only in the UI. Blank inputs preserve credentials for the same endpoint. Changing an embedding URL clears its saved key unless replaced. Environment keys default to the OpenAI URL. Pin custom destinations with `EMBEDDING_API_URL`. Downloaded SQLite snapshots omit the GPT key, embedding key and Instapaper password. Re-enter them after restore. Server snapshots and the live database contain secrets and require filesystem access controls. Treat feed URLs and downloads as private.
- Set `ZIB_MONTHLY_USD` on the server to pause new GPT and direct OpenAI embedding calls once estimated monthly usage reaches the threshold (UTC). Zero pauses those calls, blank disables the threshold. Unpriced models and unpriced monthly usage block calls when enabled. Settings → AI / Grouping shows the estimate. Requests already started can exceed the threshold. Custom embedding hosts, standalone scripts and other applications are outside this estimate. Older embedding usage was not recorded.
- Before first use, rotate credentials that may have been exposed by an earlier release.

## Configuration

ZIB stores all data in a SQLite database. By default, this is located at `data/rss.db`. You can change this by setting the `DATABASE_PATH` environment variable.

```bash
DATABASE_PATH=/path/to/your/rss.db
```

## OPML import and export

Go to **Settings → Import / Export**. **Merge** is the default and only adds subscriptions. Choose a UTF-8 `.opml` or `.xml` file up to 5 MB. Review the new feeds, folders, duplicates and invalid entries before selecting **Confirm import**. Previewing a file leaves your library unchanged.

- ZiB accepts RSS and Atom subscriptions with HTTP or HTTPS feed URLs. It skips duplicate URLs, keeps existing subscriptions in their current folders and reuses matching folder names. Nested folders become names such as `News / Europe`.
- **Fetch new feeds immediately** starts a background refresh after confirmation. Clear it to wait for the next scheduled refresh. Enabled GPT features may incur charges when articles arrive.
- **Export OPML** downloads `feeds.opml` in OPML 2.0 format with titles, feed URLs, website URLs, descriptions and folders, including empty folders. Keep the file private if it contains subscription tokens.
- For articles, read status, filters and settings, use **Database Backup** on the same screen.

### Replace the subscription list

Choose **Replace** and select an OPML file. ZiB previews the resulting folder structure, new subscriptions, title changes, moves and removals. Empty subscription lists, invalid URLs, duplicate URLs and duplicate folder paths block replacement.

1. Review the URL matches. ZiB keeps exact URL matches and suggests replacements using similar names. Check each suggestion, especially when a publisher has changed domains. Select an existing feed to keep its ID, article history, read marks, saved articles and GPT results. **New feed** creates a fresh subscription.
2. Check the deletion list. Any unmatched feed and all its articles, including saved and starred items, will be deleted. Changing a match updates the counts. You can also choose whether to refresh new and changed URLs immediately.
3. Confirm the preview and select **Back up and replace**. ZiB creates a full SQLite backup in the database’s `backups` directory, then applies the changes in one transaction. Allow enough disk space for the snapshot. If the backup or a database write fails, ZiB leaves subscriptions unchanged. Changes to the subscription list or article counts on feeds marked for removal require a fresh preview.
4. You can continue reading or close the tab. Return to **Settings → Import / Export** to see elapsed time, bytes written and an estimated backup size. The progress bar is approximate because SQLite compacts the database. After replacement, ZiB shows the backup filename, feeds checked and any refresh failures.

ZiB runs one backup at a time in a separate process, including manual backups and downloads. Only finished backups appear in the backup list. Replacement status is kept in server memory. If the server restarts, check your subscriptions before submitting again.

For API clients, confirmed replacement returns HTTP 202. Poll `GET /api/import/opml` for the latest job and backup progress. A completed replacement can still have feed refresh failures.

## Previously read stories

Open **Settings → AI / Grouping → Previously read stories**. The feature starts off. Choose **Show an “Already read” badge** to try it without changing unread counts, or **Automatically mark as read** to move repeated coverage out of Unread. Choose a lookback of 24 hours, 3, 7 or 14 days and a minimum of 1, 2, 3 or 5 articles. The defaults are 7 days and 3 articles.

- ZiB checks new arrivals across feeds after refresh. Enabling the feature leaves your current unread list alone. Existing read articles can provide context. ZiB records when you mark articles read, including bulk actions. For older read marks without a timestamp it uses the import date.
- ZiB looks for shared headline terms locally, then sends candidate headlines, publication dates and up to 110 characters of RSS text per article to OpenAI. It checks each match twice and separately asks whether the incoming story contains a new development. For example, another obituary can match an earlier death announcement. A newly announced memorial should stay visible.
- Each pass can incur charges. This setting has its own model selection and cost totals, shares the OpenAI key and rates, and works independently of the 24-hour event groups. Use a Responses API model that supports strict structured output.
- Saved, starred, opened and manually restored articles stay protected. Automatic read marks from this feature never count toward the threshold. Incomplete checks leave articles visible for retry on refresh.
- The badge shows how many earlier reports matched. Check **Recent matches** for the last 20 decisions and use **Undo** to restore an automatic mark. You can also mark the article unread in All Items. Switching off stops new checks and hides badges while preserving read status.
- Matching can miss translations and unusual headlines or mistake a follow-up for a repeat. Start with badges if you want to review the results.

## Anti-clickbait excerpts

Open **Settings → Anti-clickbait** to show a short answer in smaller text below each eligible headline. The default is **Off**. Choose **Clickbait headlines only** to pick likely teasers locally using German and English phrases and punctuation. This can miss some teasers and include ordinary questions. **All articles** also requests a concrete detail for straightforward headlines.

Choose a suggested model or enter a Responses API model ID that supports strict structured output. Excerpts share the OpenAI key and model rates with grouping and filtering. The model selection and estimated costs are separate. Review the eligible count before saving.

- Saving an enabled mode starts processing visible articles published or imported in the past 24 hours, including read items and older posts from newly added feeds. After a refresh, new arrivals take priority over older pending articles. An in-progress request finishes first. A spinner beside a headline marks the article currently being processed. It disappears when processing ends, even if ZiB skips the answer.
- ZiB uses available article text and may fetch the publisher page if the feed is short. It sends the headline and up to 6,000 characters of text to OpenAI. Each generation request can cost money even if no answer is displayed.
- GPT is asked to answer in the headline’s language and quote a supporting passage. ZiB checks that the passage appears in the source and skips missing or malformed answers. The check cannot guarantee accuracy.
- ZiB caches results, including skips, per article and model. Switching models can incur new charges. Turning excerpts off hides them and stops further processing. An in-flight request may still be billed.

## GPT topic filter

Open **Settings → Filters** and switch on **GPT topic filter**. Describe the coverage you want to hide in your own words. For example, select **Use soccer example** or enter the following.

> Hide association football in any language, including match reports, transfers, players and club news. Keep American football and other sports.

Choose a model, review the number of articles and save. This feature is off by default. It shares the OpenAI key and model rates with event grouping, but uses its own model selection, switch and usage totals. It also works with Ollama grouping or title matching.

- The first pass checks unread articles and articles published in the last 24 hours. **Include older read articles** expands the scan to the entire library and can incur substantial API charges.
- ZiB sends the topic description, headlines and up to 240 characters of RSS text per article to OpenAI. Feed refreshes check new arrivals. Changing the description or model clears previous decisions and rechecks the selected scope.
- For new decisions, GPT reviews proposed matches in a second paid request with up to five articles. Only articles that pass both checks are hidden. Uncertain matches stay visible. A failed review leaves the affected articles visible for retry on the next refresh.
- Both passes count toward estimated filtering costs. Upgrading preserves cached decisions and does not trigger a full rescan.
- Recent matches and estimated costs appear under Filters. Articles remain visible until a classification succeeds. GPT can miss stories or hide unrelated articles, especially with ambiguous headlines.
- Disabling and saving restores articles hidden by GPT without changing their read or saved status. Keyword rules remain active. Re-enabling the same configuration reuses cached decisions.

## GPT event grouping

Existing installations keep their similarity settings, including Ollama. GPT is opt-in.

1. Open **Settings → AI / Grouping** and choose **Same news event · OpenAI GPT**.
2. Select a suggestion or enter a model ID. The model must support strict JSON schema output in the Responses API.
3. Enter an OpenAI API key or set `OPENAI_API_KEY` in the server environment. Docker Compose reads the `.env` beside the Compose file. Recreate the container after changing it.
4. Review the rates and select **Save and group articles**. Check progress and estimated costs in the same section.

A key saved in the UI takes precedence and is stored in SQLite. Protect database backups accordingly. To pause paid grouping, switch back to similarity and save. This resumes automatic embedding jobs on subsequent refreshes and lets you remove the saved GPT key.

Saving GPT starts a background pass over articles published in the past 24 hours. Future refreshes compare new articles with recent reports. The server sends candidate headlines and short RSS excerpts to OpenAI. Paid requests have no application spending cap. Switching models starts a separate decision history. Switching back reuses saved decisions.

Estimated USD costs cover only GPT grouping requests with reported usage in this installation. The UI shows the latest API run, current UTC month and all-time totals. Standard rates are bundled for suggested models. Custom rates fill in previously unpriced requests for that model and apply going forward. Past priced requests retain their original estimates.

A group appears once across reader pages. Feed, folder, search and unread filters determine which reports appear in that view. If a request fails, unprocessed articles stay visible and the next refresh retries them.

## Event grouping test

Run this isolated experiment separately from the reader with Python 3 and Node.js 24 or later. The sampler opens SQLite read-only and selects the 24 hours before the current time. To replay a specific window, append an ISO timestamp with a timezone to the Python command.

```sh
umask 077
mkdir -p data/event-test
python3 scripts/event-sample.py data/rss.db > data/event-test/day.json
node scripts/event-test.mjs
```

The default command estimates cost locally. With `OPENAI_API_KEY` in the environment, run `node scripts/event-test.mjs --run` to send candidate headline pairs and up to 140 characters of RSS text per article to OpenAI. Feed names stay in the local report. Treat the sample and report as private, especially for subscription feeds.

The test accepts up to 1,000 articles. It uses GPT-5.4 mini in batches of 30 pairs. Each headline can be compared with up to three earlier reports. To catch translations with little shared vocabulary, ZiB prioritizes a same-feed report with the same image within a minute or a publication time one to five seconds apart. GPT decides whether the pair covers the same event. Feed IDs and image URLs stay local. Exact headline copies are grouped automatically. The runner saves each completed batch beside the sample and prints the searchable HTML report path. Running again with the same sample reuses completed results. The $0.24 estimate limit applies per sample and configuration, including a reserve for interrupted requests. Check current API rates before large experiments.

Run the offline checks without an API key.

```sh
node --test tests/event-test.mjs
node --conditions=browser --test tests/update-notice.mjs
bun test tests/event-grouping.test.js
bun test tests/group-read.test.ts
bun test tests/topic-filter.test.ts
bun test tests/excerpts.test.ts
bun test tests/repeats.test.ts
bun test tests/opml.test.ts
bun test tests/opml-replace.test.ts
```

## License

MIT
