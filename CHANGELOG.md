# Changelog

All notable changes to Sonara. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).
Russian version: [CHANGELOG_ru.md](CHANGELOG_ru.md).

## [Unreleased]

## [2.1.3] - 2026-12-26

### Fixed
- **Critical desktop playback speed issue (distortion, crackling and stuttering)**:
  - Windows (WebView2/Chromium) and macOS (WKWebView) now use native `<audio>` rate/pitch scaling (`preservesPitch = false`, `webkitPreservesPitch = false`) just like Android and iOS — eliminating full-track re-decoding, HLS concatenation artifacts and coarse buffer resampling.
  - On Linux (WebKitGTK), the fallback Web Audio engine (`src/player/rateEngine.ts`) no longer tears down and restarts `AudioBufferSourceNode` on every `0.05` step: rate ramps smoothly in place (`playbackRate.setTargetAtTime`) with an integrated clock, micro-fades prevent clicks on start (`10 ms`) and pause/seek/stop (`8 ms`), and volume ramps smoothly (`setTargetAtTime`).
  - Prevented repeated buffer restarts while dragging the speed dial during decode (`bufferingKey`), and ensured `speedBuffer()` follows fallback sources (`alternates` / `streamOnly`).
  - Added unit tests in `tests/rate-engine.test.ts` covering in-place rate ramping, continuous position tracking, micro-fades and smooth volume changes.

- Aligned the JavaScript Tauri API and HTTP plugin with their Rust crate versions so desktop release builds pass dependency checks.
- Fixed pause, resume, seeking, saved queues with duplicates, and HLS recovery. Desktop Cast now waits for the receiver and scopes commands to the confirmed media session.
- Improved listening statistics, shared playback and search cancellation. Offline downloads reject previews, and the shared Yandex Music token stays on the server.

## [2.1.2] - 2026-12-26

### Added
- **Redesigned community survey around feature wishes**: three tabs to add, remove or change existing Sonara features, selectable feature chips for remove/change, optional notes up to 500 characters, and restored favourite music source and country questions.
- **Supabase survey migrations** `0007_sonara_survey_wishes.sql` and `0008_restore_sonara_survey_source.sql`: new wish fields, updated `submit_sonara_survey()` RPC with source/country support, and expanded `get_sonara_stats()` aggregates for sources, countries and feature requests.

### Changed
- **Local developer dashboard** (`stats.html`, gitignored): refined layout with colored donut charts for music sources and countries, ranked remove/change feature bars, source/country filters and improved light/dark themes.

## [2.1.1] - 2026-12-26

### Changed
- **Unified new logo across all platforms**: regenerated Android adaptive icons (`ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml`, `splash_icon.xml`) and legacy mipmap PNGs (`ic_launcher.png`, `ic_launcher_round.png`), iOS AppIcon and splash screens (`splash-2732x2732*.png`), desktop Tauri icons (`PNG`, `icon.ico`, `icon.icns`), Discord Rich Presence icon (`assets/discord-sonara.png`), and repository banner (`assets/banner.svg` / `assets/banner.png`) with the new twin-crescent four-point star emblem.
- Bumped app version to `2.1.1` (`versionCode 2010199`) across web, desktop, Android, and iOS.

## [2.1.0] - 2026-12-26

### Added
- **Sonara Pulse interface** across mobile, tablet, and desktop: star-cutout artwork and portraits (preserved on both cover and lyrics views), pure monochrome black-and-white palette with full light and dark theme parity, and a bottom-anchored top-floating navigation dock with the original navbar icon set.
- **Redesigned brand identity & monochrome splash screen**: new four-point star emblem (`mark.svg`, `logo.svg`, `logo-square.svg`), updated `scripts/gen-brand.mjs`, and a pure black-and-white startup animation (with the rotating conic rectangle removed).
- **New Year mode** (enabled by default, toggleable in **Settings → Appearance → Interface**): whisper-thin fairy-light garland (under the desktop title bar and along the top edge on phones), soft frost rim, gentle 3-layer GPU-accelerated snowfall adapted for dark and light themes, and a subtle snowflake accent beside the home greeting. Fully respects reduced-motion settings.
- **Interface scale presets** in Settings (`uiScale`): **Small (85%)**, **Medium (100%)**, and **Large (120%)** presented as theme-style selector cards using CSS `zoom` for proportional scaling across screens, controls, and dialogs.
- **Real artist directory** (`ArtistDirectory`) powered by merged Deezer and SoundCloud search/browse results with artist portraits and deduplication, replacing the static shortlist.
- **Geo-based artist picker for new accounts** (`src/player/geoArtists.ts`): anonymous country detection (IP lookup via `get.geojs.io` with 7-day cache and timezone/locale fallback, no permission prompts) tailored across 13 regions (`RU`, `UA`, `KZ`, `BY`, `US`, `GB`, `DE`, `FR`, `TR`, `JP`, `KR`, `BR`, `GLOBAL`) with manual region switcher chips and automatic onboarding after sign-up/demo login (including email confirmation flow).
- **Community survey & wishlist inside Notifications**: unread indicator dot on the bell icon, region selector, preferred music source, feature wishlist chips, and free-text suggestion box (up to 500 characters), persisted locally and synced to Supabase via `submit_sonara_survey()`.
- **Supabase survey & analytics migrations** (`0005_sonara_survey.sql`, `0006_sonara_stats_dev_handle.sql`): locked-down `public.survey_responses` table with RLS, validated `submit_sonara_survey()` RPC, and aggregated `get_sonara_stats()` RPC restricted to the developer handle (`@bash`).
- **Developer badge** (`assets/developer.png`, `DeveloperBadge`) shown beside the creator's nickname across Profile, Menu, Settings, LookSheet, and Comments, with automatic light-theme inversion.
- **Expanded haptics** (`src/ui/haptics.ts`): 11 distinct tactile patterns (`tap`, `playback`, `selection`, `toggle`, `like`, `unlike`, `success`, `warning`, `error`, `snap`, `longPress`) plus `hapticThrottle` for sliders and queue reordering on coarse pointers; native iOS haptics, CarPlay scene, and iOS 26 preview scripts.
- **Responsive Sonara launch page** with particle wave, product film, scroll-choreographed mark/player transitions, and release downloads.
- **Unit test coverage** (`tests/pulse-features.test.ts` and `tests/settings.test.ts`): expanded `test:unit` to **144 offline tests**, covering haptics, artist directory merging, case-insensitive artist selection, UI scale clamping, normalized title keys, daily pick rotation, geo region detection, and New Year mode defaults/toggling.

### Changed
- **Desktop full-screen player** rebuilt as a balanced 2-column layout (navigation sidebar removed) with centered artwork, star cutout, and a dedicated right panel for Queue, Lyrics, Comments, and Track Info.
- **Lyrics playback & readability**: enlarged lyric typography with smooth GPU-composited blur/scale/opacity transitions (uniform font size and weight to eliminate layout jumps), word-by-word liquid fill timing, and `requestAnimationFrame` eased auto-scroll.
- **Home tab decluttered & daily personalized "For you"**: removed Mixes for you, Deezer chart, YouTube trending, and generic trending track fallbacks; **For you** is strictly taste-matched with daily rotation (`localDayKey()`), unique normalized titles (`titleKey()`), and a pick-artists CTA when taste history is empty.
- **Mobile Dynamic Island** reworked as an expanding playback capsule with refreshed controls.
- **Settings & matte controls**: simplified appearance cards, matte dialogs/dropdowns, restored PNG navbar icons, centered wide-screen settings layout, and refreshed library/profile appearance editor (banner, page background, avatar frame) with extended music import.
- **Wave & recommendations**: unified wide navigation and Wave controls, isolated recommendation queues, and recording history for queue continuation.
- **Android build**: version bumped to `2.1.0` (`versionCode 2010099`), Android SDK path automatically passed to Gradle in `scripts/android-gradle.mjs`, and monochrome splash accent resources in `styles.xml`.
- **iOS simulator tooling**: updated Capacitor/CarPlay Swift signatures and supported status bar options for iOS preview builds.
- **Repository hygiene**: added `stats.html` (local developer analytics dashboard) to `.gitignore`.

### Fixed
- **Lyrics melody icon & countdown timer alignment**: horizontally centered `p.lyric-gap` (music note and `3 · 2 · 1` intro/break countdown) across mobile star lyrics, desktop lyrics panel, and the lyrics sheet with symmetric center transform origin.
- **ArtistDirectory defensive handling**: guarded against missing/non-array `artists` payloads so malformed `/api/artists` responses can no longer crash the screen.
- **Light theme contrast**: fixed light-mode lyrics text visibility, volume slider track contrast, and inverted monochrome assets (logo, navbar icons, developer badge, player action icons).
- **Wide & short desktop layouts**: fixed dock label truncation for Russian tabs, star/title overlap on the desktop player, Wave back button and slider label alignment, and settings screen scrolling.
- **Duplicate track menus**: prevented duplicate menus and added external music actions.
- **New Year garland geometry**: switched bulbs from stretched SVG circles to crisp circular HTML elements anchored under the desktop title bar and along the top edge on phones.

### Removed
- **VK Music** search and branding.
- **Interface tint settings** in favor of pure monochrome light/dark themes and custom player icons.
- **In-app "Project analytics" tab** from Notifications (moved to a separate gitignored standalone dashboard backed by `get_sonara_stats()`).
- **Freeform UI scale slider** (replaced by Small / Medium / Large preset cards).
- **Rotating splash-screen glow rectangle** (`.splash-vignette` / `splash-sweep`).

### Security
- Direct table access on `public.survey_responses` is closed by RLS with no public read/write policies; submissions go through the validated `public.submit_sonara_survey()` RPC, and aggregated analytics in `public.get_sonara_stats()` verify the unique developer `username` (`'bash'`) rather than the non-unique `display_name`.

## [2.0.2] - 2026-11-28
### Changed
- Dropdowns now open and close with perspective, edge-aware rotation and translateZ depth, including morphing between Repeat, Sleep timer and other nested choices.
- Menus respect reduced-motion preferences while keeping their matched-geometry transitions.

## [2.0.1] - 2026-11-27
### Fixed
- Liquid Glass on Android follows each surface's real corner radius again: the navigation bar, mini player and menus were drawn far rounder than designed.
- Removed a corrupted alpha seam that cut across the middle of every glass surface.
- The bars no longer swap to plain blur while scrolling on phones, and menus keep their refraction while opening and while moving between submenus — glass stays on at all times.
- Menus render their glass on the first open instead of falling back to flat blur until the first navigation inside the menu.

### Changed
- The network bypass can auto-detect a local SOCKS5 proxy (ports 10808/10809) when the upstream field is left empty.
- The graphics quality setting is gone: the glass runtime is now a single-map pipeline with automatic fallbacks.
- New "Censorship" setting mutes profanity in synced lyrics (English, Russian, Ukrainian).

## [2.0.0] - 2026-10-22
### Fixed
- The Android widgets' play/pause button (and the shape picker's accents) follow the Material You wallpaper palette instead of a static violet; the built-in violet stays as the fallback below Android 12.
- The daylist history no longer evicts the tail of a freshly recorded batch when the 800-key cap trims it.
- Desktop and mobile navigation lenses now snap to measured slots and support pointer dragging.

### Changed
- `test:unit` now runs the whole offline suite (126 tests): navigation, library, settings, look, sleep timer, island notices, LRU, i18n parity, the extended player queue, EQ curves and the widget colour wiring.


Pre-release. The new interface and the features below are not yet tested on every device.

### Added
- **Redesigned interface** for phones and desktop: light and dark themes, neutral surfaces with the accent taken from the cover, Material You, a preset or a custom colour. The desktop sidebar can sit on the left or the right.
- **Full-screen player** after the desktop reference: a cover card with Up next, About and Lyrics panels, the speed control over the cover, a vertical volume control on phones, swipe down to close.
- **Android home screen widgets** in three sizes (4×1 bar, 2×2 cover, 4×2 large) with a cover shape per widget, chosen from the Material 3 shapes.
- **Listen together**: create a room and share its code; guests follow the host's track, position and pause.
- **Current lyric line** in the Android media notification and the 4×1 and 4×2 widgets.
- **Profile appearance**: a banner (gradient or your photo), a page background (gradient or the cover of the last played track) and an avatar frame.
- **Statistics** on their own screen, opened from the profile.
- **Daylist** that remembers what it offered for ten days and brings new tracks.
- **Scrubbing shows the time** under the finger.

### Changed
- Likes tab: the liked songs card with Play and Shuffle, a grid of playlists.
- Home: greeting, a carousel of Wave, the daylist and mixes, recently played tiles.
- Settings: theme and sidebar side; the Copy logs button is gone from About.
- The 2.0 interface is neutral by default; the earlier tinted look can be turned back on in Settings.

### Fixed
- The equalizer reaches the sound: the audio element is shared correctly with the audio graph, and the saved curve is applied when the graph is built.
- The Android app no longer crashes when lyric updates arrive while the service starts.
- Dev server: `tauri dev` and `pnpm dev` reuse a running Vite instead of failing with "port 5173 is already in use".

## [1.2.4] - 2026-10-22

### Added
- **Android home screen widgets**: three sizes. The 4×1 bar (cover, title, artist, previous / play-pause / next), the 2×2 cover with a play / pause button, and the 4×2 large widget with the transport buttons.
- **Cover shapes for the widgets**: every Material 3 shape (cookie, clover, arch, circle, pill, burst, flower and more). Each widget gets its own shape from a picker when it is added.
- **Daylist**: a playlist built from your listening by time of day, with its own screen.
- **Playback speed** in the full-screen player: a glass chip with presets from 0.5× to 1.5×, a dial for 0.05 steps, and a counting animation of the value.
- **Fallback sources**: when a track cannot play, the same recording is looked up on another enabled source.

### Changed
- **Equalizer** bands are drawn in the app's slider style, and the Adaptive preset applies to the track that is already playing (titles are used when a source has no genres, e.g. YouTube and Deezer).
- **Discord Rich Presence** logs why it is not connected (usually Discord is not running).
- **Local API server**: browsers can call it only from the dev server and from origins listed in `SONARA_ORIGINS`. The Yandex CDN proxy accepts only https.
- **Settings**: the fields for the Yandex Music token, YouTube key, proxy and Discord App ID were removed. Those values come from the build (`.env`) instead.

### Fixed
- **Widget covers** are sharp at every size and keep their shape inside the widget.
- **Playback speed on Linux** works through Web Audio and no longer stops or crashes the player.
- **Home screen widget** no longer shows a black background in the corners of the cover size.

## [1.2.3] - 2026-10-15

### Added
- **Headphones in the island player**: when headphones connect, the island grows into a card with a picture of the model (AirPods, AirPods Pro, AirPods Max, earbuds, over-ear), their name and a battery ring, like iOS, then shrinks back to the track. Android and Linux show the battery; Windows shows the name.
- **Equalizer**: ten bands with presets (Bass boost, Vocal, Night and more), a custom curve, and a separate profile for each pair of headphones.
- **Chromecast** from the desktop and Android: the cast button in the player sends the track to a device on the same Wi-Fi.
- **Android widget** and **Android Auto** support.
- **Desktop tray**: the app can close to the tray while music keeps playing.
- **Island notices and chips**: short banners for lost connection and similar tracks added, a sleep timer, and download progress in the island.
- **Own proxy (SOCKS5)** in Settings for desktop traffic, for example an SSH tunnel (`ssh -D`) or a VPN client port.
- **Copy logs** in Settings → About; the terminal of the desktop dev build shows the app's log too.

### Changed
- **Wave and recommendations** use a taste model: tracks that several related lists agree on come first, sped-up, karaoke, cover and junk uploads are skipped, and the queue continues on its own before it ends.
- **Downloads** of SoundCloud tracks are kept piece by piece and play through hls.js; they used to stop after the first piece.
- **Yandex Music** home and library use only the token entered in your own Settings.
- **Built-in bypass** resolves hosts with the system DNS first and uses DoH only when that fails.

### Fixed
- **Downloads on desktop** stopped after the first megabyte: the media proxy now passes the file size to the app.
- **Playback on desktop** could drop to a dead local port when the PO-token window used a proxy; that window now has its own network session.
- **Media proxy** restarts when it stops answering, and answers CORS preflight, so downloads work from the browser side.
- **Dev server**: Vite listens on 127.0.0.1, and the app points its window at the same address.
- **SoundCloud copies** that cannot be streamed are skipped, and the next source is tried.

## [1.1.23] - 2026-10-10

### Fixed
- **Glass on desktop**: the glass shader is compiled at startup instead of on the first glass element, its maps are encoded in parallel (faster), and switching Clear / Tinted or the accent palette now updates the glass at once. Without WebGL2 the glass falls back to a readable frosted fill; Settings → About shows which mode is in use.
- **Bottom player bar** on desktop is frosted enough that page text under it no longer blends with its labels; Clear glass is lighter than Tinted in battery saver too.
- **Links on desktop** (Open in SoundCloud, update downloads) did nothing: the opener permission had no URL scope.
- **Reduce motion**: with the island player, long titles no longer strobe; they stay still and end with an ellipsis.
- Accounts: a build without cloud keys says plainly that its account stays on this device; every build prints which `.env` keys it carries.

### Added
- **Volume slider** in the full-screen player (phones and desktop).

## [1.1.22] - 2026-10-10

### Fixed
- Yandex Music did not work in release builds: the token was never built in. Release builds now carry one; a token entered in Settings → Sources still takes priority.

## [1.1.21] - 2026-10-09

### Added
- **Update notice** on every platform: a short, dismissible card (or the island, when the island player is on) when a new version is out, with a Download button. Settings → About → Check for updates.
- The island player is sized to its content, with a wider minimum for track titles; the update card in it fits its text.

### Fixed
- The update notice's close button stays in its row instead of wrapping below it.

## [1.1.2] - 2026-10-09

### Added
- **Bypass sanctions and blocking** (for example in Russia; Settings → Bypass blocking): a built-in DPI bypass in the spirit of zapret / ByeDPI for YouTube, SoundCloud, Deezer and Yandex, on desktop and Android. Only Sonara's own traffic, no VPN, root or driver; a preset or a custom strategy per service.
- **Pick automatically**: tries every strategy on your own network and keeps the fastest one that gets through.
- Strategies for stricter DPI: `tlsfrag` (the start of the connection in one-byte TLS records), `chunk` (sent as small TCP packets) and `oob`.
- Sites hidden by the provider's DNS still open: bypass hosts resolve over DNS-over-HTTPS.

### Fixed
- YouTube no longer hangs forever after a blocked request: requests time out and the next search starts a new session.

## [1.1.1] - 2026-10-09

### Added
- **Offline downloads**: download a track, a whole playlist or all liked songs together with the cover, title and artists. Downloaded tracks play without internet; a Downloads screen lists them with their size and can delete them all.
- **Yandex Music** as a source: search and similar tracks without an account; with a Yandex Music token and Plus, full tracks, "Мне нравится", your playlists and albums (enter the token in Settings → Sources).
- **Import by link**: a playlist or album from Yandex Music, YouTube, SoundCloud or Deezer becomes one of your playlists.
- **Sleep timer** in the track menu: 15 to 60 minutes or the end of the track.
- Lyrics show a note during intros and pauses and count down 3, 2, 1 before the next line.
- Real logos of every source.

### Changed
- Tracks start faster: stream links are reused while valid and the next track's link is prepared in advance.
- Deezer tracks only play a copy whose title, artist and length match; otherwise its preview, never a different song.
- The search source picker shows logos only on phones, so all sources fit.
- Glass panels, alerts, toasts and the mini player keep their blur during the whole opening animation.

### Fixed
- Seeking in YouTube and Deezer tracks on desktop worked only once.
- YouTube and Deezer did not play on Android (no PO token on the phone).
- Sheets could not be dragged down by the grabber on phones.
- A downloaded track could become permanently "unavailable"; damaged downloads are now replaced by the stream.
- The track length showed 0:00 for streams without a known length.
- Empty YouTube playlists.

## [1.1.0] - 2026-10-09

### Added
- **Deezer** as a third source: search, global chart, albums and playlists. Full tracks play through the matching YouTube recording, no account or key needed.
- **Artist pages**: popular tracks, albums and singles, similar artists. Open them from the track menu or by tapping the artist name in the player; tracks with several artists ("x & y", "x, y", "feat.") ask which one first.
- **Dynamic Island player** (Settings): the now-playing pill at the top on phones, and in the title bar on desktop where it replaces the bottom bar. It hides while the full-screen player is open.
- **Sync between devices** on one account: likes, playlists, saved playlists, history, "don't recommend", preferences, plus a "Continue here" card for what is playing on another device. Needs `supabase/migrations/0003_sonara_sync.sql`; the local account syncs between windows of one device.
- Playlist cover photos (choose or remove a photo from the playlist menu).
- Repeat modes (off / queue / track) in the track menu as a nested dropdown.
- BetterLyrics as a second synced-lyrics source.
- `release.sh`: one command to check, version, tag and push a release.

### Changed
- Full YouTube playback without keys: streams carry a PO token minted by BotGuard on the youtube.com origin (hidden window on desktop, invisible WebView on Android, jsdom on the server), so tracks no longer stop after about a minute.
- Dropdown menus open to the side that has room and keep the glass blur while they animate.
- Liquid Glass: tint and rim light stay on while scrolling on phones, the shader stays on in Maximum and Balanced, and Battery saver keeps the shader on the bars; desktop WebKit gets real blur; the desktop player bar floats over the content.
- The long-title marquee loops seamlessly.

### Fixed
- Seeking in the full-screen player with mouse and touch.
- Blur missing on Linux (WebKitGTK ignored `var()` in `-webkit-backdrop-filter`).
- A stretched ghost of another element's rim inside glass panels (shader maps were rendered concurrently).
- The mobile and desktop media proxies refusing ranged reads of YouTube audio.

## [1.0.0] - 2026-10-07

### Added
- Streaming from SoundCloud (client id obtained automatically) and YouTube in one library and one search.
- **Wave** — an endless, live playlist: start it from a query, a mood, a genre or a track; it learns from skips, likes and full listens.
- Personal **Picks for you** built from your liked tracks.
- Synced lyrics (LRCLIB), timed comments inside the player, "Liked by" from Sonara listeners.
- Accounts: Supabase cloud sign-in or a fully offline local account; username, display name, preset or custom avatar; likes sync across devices.
- Playlists: create, edit, reorder, save SoundCloud / YouTube playlists.
- iOS 26-style Liquid Glass interface, driven by a WebGL2 port of a custom glass shader; animated plasma Wave orb.
- Android: Material You (Dynamic Color) theming, themed icon, background playback with media notification and lock-screen controls.
- Desktop: frameless window, icon rail, glass player bar, Discord Rich Presence, low-memory mode while minimised (Windows).
- Builds for Android, iOS, Windows, macOS, Linux (glibc) and Linux (musl / Alpine).
