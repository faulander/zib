# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## [0.24.1] - 2026-12-27

### Fixed

- Settings now use a compact section menu on phones and keep the sidebar on larger screens. Switching sections returns to the top.
- Feed, folder and filter actions are visible on touchscreens. Forms wrap on narrow screens, and edit dialogs scroll so their controls remain reachable in landscape.

## [0.24.0] - 2026-12-24

### Security

- Production now requires a password and an explicit origin. Configure `ZIB_PASSWORD` and `ORIGIN` before upgrading. Docker publishes only on loopback.
- Added session authentication, same-origin write checks, security headers, request quotas and security logging.
- Removed integration secrets from settings responses and downloadable backups. Only immutable application assets are cached by the service worker.
- Added an optional monthly spending threshold for GPT and direct OpenAI embeddings, with estimated usage in AI / Grouping.

## [0.23.6] - 2026-12-24

### Fixed

- Topic filters use the publication date index and calculate both status counts in one query. Slow requests no longer overlap, and the settings page offers a retry after 15 seconds.
- **Mark all as read** at the end of the list updates confirmed rows immediately. If a request times out, ZiB unlocks the button and refreshes the list without repeating the write.

## [0.23.5] - 2026-12-24

### Fixed

- **Reload now** requests a fresh page and reports whether a different build loaded. If navigation is cancelled, the update can also be opened in a new tab.

## [0.23.4] - 2026-12-24

### Fixed

- Opening an article in a grouped row marks all unread members of that group as read. Closing the reader immediately waits for the update before refreshing the unread list.

## [0.23.3] - 2026-12-23

### Changed

- Open tabs now offer **Reload now** or **Later** when ZiB detects an update. The notice waits until you close the article reader.
- Service worker updates leave open tabs in place and bypass cached version metadata.

## [0.23.2] - 2026-12-23

### Changed

- SQLite backups run in a separate process so ZiB remains responsive while backing up. OPML replacement continues when you leave the settings page.
- Import / Export shows elapsed time, bytes written, estimated backup size and progress refreshing new or changed feeds.
- Before applying the replacement, ZiB rechecks the subscription list and pending deletions. Reading retained feeds during the backup no longer invalidates the replacement.

## [0.23.1] - 2026-12-23

### Added

- OPML Replace mode previews URL changes, additions, moves, renames and deletions. Review suggested matches to preserve article history for feeds that changed addresses.
- Replacement shows affected article counts, creates a full database backup and applies the confirmed list in one transaction. Merge remains the default.

## [0.23.0] - 2026-12-23

### Added

- Preview OPML imports, review duplicates and invalid entries, and choose whether to refresh new subscriptions immediately.
- Import nested folders as paths and preserve feed descriptions and empty folders on export.

### Fixed

- Reimporting subscriptions reuses existing folders and skips duplicate feed URLs. If a database write fails, ZiB rolls back the import.

## [0.22.0] - 2026-12-23

### Added

- Optional previously read story detection under AI / Grouping. Show a badge or automatically mark repeated coverage read after a configurable number of earlier reports within 1, 3, 7 or 14 days.
- Separate model selection, cost estimates, a check for new developments and an undo action for recent automatic read marks.
- Read timestamps for future comparisons. Existing read articles use their import dates.
- A spinner beside the headline shows when ZiB is generating an excerpt.

### Changed

- GPT event grouping now explicitly links obituaries and tributes to reports of the same death while distinguishing new developments.

## [0.21.1] - 2026-12-23

### Fixed

- Anti-clickbait now prioritizes new arrivals and includes older posts imported in the past 24 hours.

## [0.21.0] - 2026-12-23

### Added

- Optional anti-clickbait excerpts show a one-sentence answer beneath the headline in list view. Choose likely clickbait or all recent articles in Settings.
- Excerpts have their own OpenAI model selection, eligible article count, per-model cache and estimated costs. The feature starts disabled.

## [0.20.1] - 2026-12-23

### Fixed

- GPT topic filtering now checks proposed matches a second time before hiding them. The review distinguishes similar subjects, such as ice hockey and soccer, and keeps uncertain articles visible.
- The filter settings explain the extra API requests. Both passes count toward the estimated filtering cost.

## [0.20.0] - 2026-12-23

### Added

- Optional GPT topic filter in Settings → Filters. Describe unwanted coverage in plain language, review recent matches and track filtering costs separately.

- Optional GPT event grouping in Settings → AI / Grouping. Choose a suggested model or enter a compatible model ID. Existing Ollama and title similarity settings remain available.
- Saved event groups across reader pages, with membership scoped to the current filters.
- Estimated GPT costs for the latest API run, current UTC month and all time, including cached input and editable model rates.
- A separate 24-hour evaluation tool that generates a searchable HTML report without changing reader data.

### Fixed

- GPT grouping now considers translations published seconds apart in the same feed, even when the headlines share no distinctive words.

- Short or grouped pages continue loading through the end of the list without skipping articles at page boundaries.
- Restored auto-mark-as-read after paginated loading: attach the observer when article rows render and record rows visible before scrolling.
- Fixed the Docker health probe to use Bun (the image does not include `wget`), and stopped embedding jobs from retrying the same failed articles without end when the provider is unavailable.
- Auto-mark-as-read sends one batch update for scrolled articles instead of sequential per-article requests, so counts and row states update together after a fast scroll.
- Short folders now keep unread articles visible until the user scrolls down; stale article and count requests can no longer overwrite newer folder state.
- Avoid scanning the entire FTS and article tables during database startup, which could stall requests on large libraries.
- Startup only calculates missing feed TTLs instead of synchronously recalculating every feed; daily recalculation yields between feeds to keep requests responsive.
- Folder and feed unread counts now scan unread entries rather than fetching every article body; read/star updates no longer rebuild the full-text index.
- Replaced automatic end-of-list and short-list marking with an explicit "Mark all as read" button scoped to the current folder, feed, or filtered list.
- Reader settings requests no longer compute unused full-library embedding statistics, which blocked the initial page load on large databases.
- Background embedding scans and embedding statistics now page through bounded article batches and yield between batches, so neither startup processing nor Settings polling can block reader requests on large libraries.
- Article lists stay visible during modal close and background refresh; stale responses cannot replace an open article, and initial loading no longer duplicates the list request.
- Unread sidebar counts now refresh after an article-open mark-read request completes, rather than racing the database update.

## [0.10.0] - 2026-10-30

### Added

- **Color themes** - New Theme setting (Settings → General) with Slate (default), GitHub, Nord, Solarized, Gruvbox, Catppuccin, Dracula, Tokyo Night, Rosé Pine, One Dark and Sepia. Each theme has light and dark variants; the existing light/dark toggle picks the variant. The theme is stored server-side and rendered into the page, so there is no flash on load.

### Changed

- **RSS favicon** - Replaced the Svelte logo with an orange RSS feed icon.

### Fixed

- **Stale pages from the service worker** - Page navigations are now network-first (cached copy only when offline), so server-rendered state such as the theme is never one load behind.

## [0.9.7] - 2026-04-20

### Fixed

- **Similar article grouping now respects both thresholds** - When embeddings were configured, the client was sending only the embedding threshold (e.g. 90%) and the server was using it as the Dice fallback threshold too, silently overriding the user's Dice slider (e.g. 45%). Server now reads both thresholds from settings independently so each slider applies to its own algorithm.

### Changed

- **Embeddings now use title only** - Previously embedded title + first 200 chars of body, which meant near-identical titles from different sources often scored below the cosine threshold because the body text diverged. Title-only embeddings group same-topic articles across sources much more reliably. Existing embeddings should be purged and regenerated via Settings.

## [0.9.6] - 2026-02-27

### Fixed

- **Embedding progress bar** - "Process now" button now shows a live progress bar with article count and spinner during embedding processing
- **Server-synced processing state** - UI detects background embedding jobs (from feed refreshes) and shows progress automatically
- **Embedding job drains queue** - Job re-queries after each pass to embed articles that arrived during processing, so no "pending" remain after completion
- **Stable stats display** - Shows "X articles (Y pending)" instead of confusing X/total ratios that jumped when denominators changed

## [0.9.5] - 2026-02-27

### Added

- **Semantic similarity via embeddings** - Articles can now be grouped by semantic meaning using LLM embedding models, not just title text matching
  - New embedding provider system supporting Ollama (local), OpenAI API, and any OpenAI-compatible endpoint
  - Background embedding job processes new articles automatically after each feed refresh and when adding new feeds
  - Hybrid similarity: uses cosine similarity per article pair when both have embeddings, falls back to Dice coefficient on titles
  - New `article_embeddings` SQLite table stores embeddings as compact Float32Array BLOBs
  - New Settings > AI / Embeddings page with provider configuration, model selection, connection testing, and embedding status
  - Two separate threshold sliders: embedding (cosine, 80-98%) and title (Dice, 0-100%) with independent controls
  - Rate limiting support for OpenAI API (configurable requests/min)
  - Embedding purge on model change with user confirmation
  - `EMBEDDING_API_KEY` environment variable support
  - Ollama reverse proxy auth support (Bearer token sent when API key is configured)

## [0.9.4] - 2026-02-26

### Changed

- **Engagement-based feed statistics** - Feed engagement metric now tracks genuine user interaction (opened, saved, sent to Instapaper) instead of scroll-based read marks
  - New `is_opened` flag set when an article is viewed in the reading modal
  - New `is_sent_to_instapaper` flag set on successful Instapaper send
  - Engagement rate replaces read rate in adaptive TTL calculation, feed edit dialog, and settings feed list
  - TTL thresholds recalibrated for realistic engagement rates (20%/10%/3% instead of 80%/50%/20%)

### Fixed

- Saved articles count in sidebar and tools panel now updates immediately when saving/unsaving an article
- Feed fetcher now detects JSON responses and shows a clear error message instead of a cryptic XML parser error

### Improved

- **Highlight theming** - Amber highlight colors now use CSS custom properties for consistent light/dark mode support
- **Article row DOM** - Deduplicated mobile/desktop article row markup into a single responsive layout
- **Card view read state** - Read articles in card view now show reduced opacity and lighter title text
- **Card focus vs highlight** - Focus ring and highlight ring no longer conflict on card views
- **Card view height** - Cards use `min-h` instead of fixed `h` to prevent content clipping
- **Highlight separator** - Subtle gradient divider between highlighted and normal articles in sort-first mode
- **Saved view empty state** - Dedicated empty message for saved articles view
- **Saved count in sidebar** - Sidebar "Saved" button now shows total saved article count
- **Tools panel saved context** - Tools panel title and count reflect saved articles view
- **Article reading font** - Article modal uses Source Serif 4 serif font for comfortable long-form reading

## [0.9.3] - 2026-02-26

### Added

- **Highlighted Feeds** - Mark important feeds so their articles stand out
  - Per-feed "Highlight this feed" toggle in feed edit dialog
  - Sparkle icon on highlighted feeds in the sidebar
  - Three display modes configurable in Settings > General:
    - **Visual emphasis** - Amber left border, subtle background tint, and bold feed name on articles from highlighted feeds
    - **Sort first** - Articles from highlighted feeds appear at the top of the list
    - **Both** - Combines visual emphasis and sort-first ordering
  - Works in both list and card views
  - Cursor-based pagination supports highlight-aware ordering

### Fixed

- Similar articles grouping no longer breaks highlight-based sort order
  - Grouping previously re-sorted all articles by date, ignoring the highlight rank

## [0.9.2] - 2026-02-25

### Fixed

- Saved articles no longer appear with muted/read styling in the saved view
  - Read articles in the saved view now display with full-contrast text, matching unread appearance

## [0.9.1] - 2026-02-25

### Fixed

- Saved articles view now shows all saved articles regardless of read status
  - Previously, the "hide read articles" setting and "unread only" filter would
    exclude read articles from the saved view, causing them to disappear


## [0.9.0] - 2026-02-25

### Added

- **Save for Later** - Bookmark articles for later reading, separate from starring
  - New `is_saved` column with dedicated "Saved" view in sidebar
  - Bookmark icon on article rows (list and card views) and in article modal
  - `l` keyboard shortcut in article modal to toggle saved
  - Saved articles excluded from automatic cleanup (same as starred)
  - Independent from star — articles can be both saved and starred
- **Drag-and-Drop Reordering** - Reorder feeds and folders by dragging in the sidebar
  - Drag folders to reorder them
  - Drag feeds between folders to move them
  - Drag uncategorized feeds to reorder
  - Drag feeds within a folder to reorder
  - Visual drop indicator during drag
  - Positions persist via batch update API endpoints
  - Sidebar now sorted by position (previously insertion order)

## [0.8.0] - 2026-02-25

### Added

- **Feed Auto-Discovery** - Automatically detect feeds from website URLs
  - Parses `<link rel="alternate">` tags for RSS/Atom feed URLs
  - Falls back to probing common feed paths (`/feed`, `/rss`, `/atom.xml`, etc.)
  - Discovered feeds shown as clickable options in the Add Feed dialog
  - Resolves relative feed URLs to absolute
- **Database Backup** - Create and download SQLite database backups
  - Atomic backup via SQLite `VACUUM INTO` (safe with WAL mode)
  - Download backup as `.db` file from Settings > Import / Export
  - Backup list with file size and creation date
  - Automatic cleanup of old backups (keeps last 5)
- **PWA Support** - Progressive Web App for mobile installability
  - Web app manifest with standalone display mode
  - Service worker caching static assets (network-first for API calls)
  - Apple mobile web app meta tags
  - Installable from browser on mobile and desktop

## [0.7.0] - 2026-02-25

### Added

- **Full-Text Search** - Search articles by keyword across all feeds
  - SQLite FTS5 virtual table indexed on title, content, and author
  - Automatic index sync via INSERT/UPDATE/DELETE triggers
  - Search input in the tools panel with 300ms debounce
  - Prefix matching for single terms, phrase matching for multi-word queries
  - Search results scoped to current feed/folder context
  - Migration populates search index for existing articles
- **Keyboard Navigation** - Vim-style keyboard shortcuts for the article list
  - `j`/`k` or Arrow keys to navigate articles with visible focus indicator
  - `Enter`/`o` to open the focused article
  - `s` to toggle star, `m` to toggle read/unread on focused article
  - `v` to open article URL in new tab, `r` to refresh current view
  - `g a` to go to All Items, `g s` to go to Starred
  - `?` to show keyboard shortcut help overlay
  - Focus ring on article rows and cards
  - Shortcuts disabled when typing in inputs or when article modal is open

## [0.6.2] - 2026-02-24

### Changed

- Filters now match against article title only by default (previously matched full content)
  - Prevents false positives from timestamps, metadata, and HTML in article body
  - New "Title only" toggle in filter editor to control per filter
  - Existing filters automatically default to title-only matching
  - Toggle off to match against full article content when needed

## [0.6.1] - 2026-02-24

### Added

- Show last 10 matched articles per filter in settings
  - Expandable section on each filter row with chevron toggle
  - Displays article title, feed name, and publish date
  - Matches loaded lazily on expand and cached until filter is edited
  - New API endpoint `GET /api/filters/:id/matches`

## [0.6.0] - 2026-02-22

### Added

- Regex support in article filter rules
  - Use `/pattern/` syntax alongside existing quoted terms (e.g., `/\d+:\d+/` matches all score patterns)
  - Regex is always case-insensitive to match existing filter behavior
  - Can be combined with AND/OR operators and parentheses
  - Invalid regex gracefully falls back to literal substring match
  - Updated filter editor help text and placeholder with regex example

## [0.5.0] - 2026-02-19

### Changed

- Migrated runtime from Node.js to Bun
- Replaced `better-sqlite3` with `bun:sqlite` (built-in, no native compilation)
- Replaced `@sveltejs/adapter-node` with `svelte-adapter-bun`
- Replaced `node-cron` with native `setInterval` scheduling
- Dockerfile now uses `oven/bun` base images (smaller, no build toolchain needed)
- Package manager switched from npm to bun

## [0.4.9] - 2026-02-01

### Added

- Article age filter for feed refreshes
  - Skips articles older than 7 days during regular feed refreshes
  - Prevents importing historical content when feeds return old articles
  - New "Import old articles" toggle in Settings > General to disable the filter
  - New feed subscriptions still import all articles regardless of age

## [0.4.8] - 2026-01-30

### Added

- Folder management in Settings > Folders
  - Add new folders with "Add Folder" button
  - Rename folders inline with edit button
  - Delete folders with option to move feeds to another folder or delete them
  - Shows feed count per folder

## [0.4.7] - 2026-01-30

### Added

- Feed sorting in Settings > Feeds
  - Sort by name, popularity (read rate), post frequency, or total articles
  - Toggle ascending/descending order

## [0.4.6] - 2026-01-30

### Added

- Font size adjustment for article list view
  - New setting in General settings with -2 to +2 offset
  - Affects article titles in both desktop and mobile layouts

## [0.4.5] - 2026-01-30

### Added

- Mobile UX improvements
  - Sidebar automatically closes when selecting a folder or feed
  - Action buttons (mark read, delete, refresh) always visible on mobile (hidden on desktop until hover)

### Fixed

- Hover states no longer "stick" on touch devices
  - Custom highlight colors now wrapped in `@media (hover: hover)` query

## [0.4.4] - 2026-01-30

### Fixed

- Similar articles still appearing in list despite being grouped
  - Made sort stable by using article ID as tiebreaker when dates are equal

## [0.4.3] - 2026-01-30

### Fixed

- Similar articles API endpoint still referenced removed `string-similarity` package
  - Updated `/api/articles/[id]/similar` to use local Dice coefficient implementation
  - Fixes "no similar articles found" error in article modal

## [0.4.2] - 2026-01-30

### Changed

- Replaced `string-similarity` npm package with local Dice coefficient implementation
  - Zero external dependencies for similarity calculation
  - Better performance without module overhead
  - Easier to maintain and customize

## [0.4.1] - 2026-01-30

### Fixed

- Infinite scroll not working when similarity grouping is enabled
  - API now returns `hasMore` metadata based on database query results (before grouping)
  - Fixes issue where grouped articles reduced array size, incorrectly stopping pagination

## [0.4.0] - 2026-01-30

### Added

- **Similar Articles Grouping** - Articles with similar titles are now automatically grouped together
  - Configurable similarity threshold in Settings (default 65%)
  - Badge indicator shows count of similar articles in list and card views
  - Similar articles section in article modal for easy navigation between related stories
  - Groups articles from any feed (including follow-ups within the same feed)
  - Uses 48-hour time window for comparison
  - Powered by string-similarity package for title comparison

### Changed

- Article modal now shows "Similar Articles" section when similarity grouping is enabled
- Settings page includes new slider for adjusting similarity threshold (0-100%)

## [0.3.0] - 2026-01-22

### Added

- Auto mark as read on scroll feature
- Configurable highlight colors for light and dark mode

## [0.2.0] - 2026-01-22

### Added

- Adaptive TTL for smart feed refresh rates
- Feed statistics tracking
- Application logging system

## [0.1.0] - 2026-01-22

### Added

- Initial release
- Folder organization for feeds
- List and card view modes
- Full content extraction with Mozilla Readability
- Article filters with AND/OR logic
- Instapaper integration
- OPML import/export
- Dark/light theme support
- Mobile responsive design
- Real-time updates via Server-Sent Events
- Infinite scroll for article list
- Feed error management in settings
