# YouTube Open Short

Adds a floating **Open** button on short-form video pages that opens the current video as a regular watch URL in a new tab:

| Page | Opens |
| --- | --- |
| `youtube.com/shorts/{id}` | `youtube.com/watch?v={id}` |
| `facebook.com/reel/{id}` | `facebook.com/watch?v={id}` |
| Facebook watch and video pages (`facebook.com/watch/?v={id}`, `/{page}/videos/{id}`) | whichever video is playing, as `facebook.com/watch?v={id}` |
| `instagram.com/reels/{id}` | `instagram.com/p/{id}` |

On a Facebook video page, the suggested videos below it start playing as you scroll on, but the address bar keeps naming the first one. There, the button follows the video that is actually playing, using the link Facebook puts beside it, so **Open** opens that one. If Facebook shows no link for a video, the button hides rather than guessing.

The button appears in the top-right corner and behaves like a normal link, so middle-click and ⌘/Ctrl-click work too. Where a page has both the button and the speed slider — a Short or a Reel — they share a single floating bar.

Adds a **playback speed slider** from 0.5× to 2.0× in 0.05 steps, with a tick every 0.25× (taller at 0.5×, 1.5×, and 2.0×, and tallest at 1.0× so normal speed is easy to find). The readout always shows two decimals at a fixed width, so the slider stays put under your pointer as you drag:

| Page | Slider |
| --- | --- |
| YouTube watch | in the player control bar, left of the settings cog |
| YouTube Shorts | in the floating bar (the Shorts player has no control bar) |
| Facebook video, Reels, and the feed | in the floating bar |
| Instagram video, Reels, and the feed | in the floating bar |
| TikTok feed and video pages | in the floating bar |

Each tab starts at your **default speed** — 1.0× unless you change it on the extension's Options page (right-click the toolbar icon → Options, or Details → Extension options in `chrome://extensions`; in Firefox, `about:addons` → Preferences). Your chosen speed applies to other videos in the same tab only, and carries over as you scroll from one Short, Reel, or feed video to the next. Where a page has several videos at once, the slider drives whichever one covers the most of the screen.

Adds **seek controls** on YouTube Shorts, Facebook, Instagram, and TikTok, whose players don't all let you scrub or skip: buttons to jump back or forward 1, 5, or 10 seconds (each shows its seconds inside a circular arrow), a **play/pause button** between them, and a position scrubber, shaded up to the playhead, with the current time and length either side. The play/pause button follows whatever the video is doing (and turns into a replay button once a video ends), so scrolling to the next video still lets it autoplay as the site intends. They sit below the first row of the floating bar and, like the speed slider, act on whichever video covers the most of the screen. Regular YouTube watch pages keep their native controls.

**Move the floating bar** by dragging the ⋮⋮ grip at its left end (or focus the grip and use the arrow keys). Each site remembers where you put it, in this browser; double-click the grip to put it back.

**Collapse the floating bar** with the arrows button at its right end: it shrinks to a small pill holding the grip, the Open icon, and an expand button. The **layout button** beside it switches between the three-row panel and a **one-row strip** across the screen, with the same controls; windows narrower than 1000px always get the panel. Each site remembers both, in this browser. For a narrower bar, untick **Show the “Open” label** on the Options page, which leaves Open as an icon.

On the same sites, a **mute/unmute button** sits beside the speed slider, so you don't have to hunt for the player's own small overlay icon. Once you use it, your choice follows you to the next Short, Reel, or feed video; muting with the site's own control (or tapping an Instagram reel) still works and becomes the new choice. The button presses the site's own mute control for you where it can find it, so the site agrees about the sound and doesn't re-mute a video when it loops or when the next one starts. On Facebook that currently needs the site in English; in other languages the button still mutes and unmutes, but the site may re-apply its own setting.

Works in **Google Chrome**, **Dia**, and other Chromium-based browsers that support Manifest V3 extensions.

**Current version:** 1.2.0

## Installation

### Chrome / Dia / Edge / Brave

**From a release:** download `shorts-reels-as-video-chrome-<version>.zip` from [Releases](https://github.com/jbjornson/YoutubeOpenShort/releases) and unzip it. Then follow steps 2–4 below, choosing the unzipped folder in step 4. To update, replace the folder's contents with the new release and click the reload icon on the extension's card.

**From source:**

1. Clone or download this repository.
2. Open your browser’s extensions page:
   - Chrome: `chrome://extensions`
   - **Dia: `dia://extensions`**
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the **`extension`** folder (not the repo root).
5. Open any YouTube Short (`https://www.youtube.com/shorts/VIDEO_ID`), Facebook Reel (`https://www.facebook.com/reel/VIDEO_ID`), or Instagram Reel (`https://www.instagram.com/reels/VIDEO_ID/`).
6. Click **Open** in the top-right corner.

On a regular YouTube video (`https://www.youtube.com/watch?v=VIDEO_ID`), use the speed slider in the player bar to change playback speed without opening Settings.

### Firefox

1. In the `extension` folder, copy `manifest.json.firefox` over `manifest.json`.
2. Load the **`extension`** folder as a temporary add-on from `about:debugging`.

## Project layout

```
YoutubeOpenShort/
  extension/
    sites.config.js   ← which URLs map to which watch URL (edit this to add a site)
    site-matcher.js   ← pure URL matching for those patterns
    content.js        ← button + speed slider DOM work
    options.html/.js  ← Options page: default playback speed, Open label
    manifest.json     ← load the extension/ folder unpacked
  scripts/            ← dev tests and icon build
  package.json        ← dev dependencies only
  README.md
```

## Supported sites

Sites are configured, not hardcoded. To support a new one, add an entry to `openTargets` in
[`extension/sites.config.js`](extension/sites.config.js) — no code changes needed:

```js
{
  id: 'facebook-reel',
  hosts: ['facebook.com'],                          // subdomains match too
  match: '^/reel/([^/?#&]+)',                       // regex vs pathname + search
  target: 'https://www.facebook.com/watch?v=$1',    // $1..$9 = capture groups
  label: 'Open',
  title: 'Open as regular video in new tab',
  position: { top: '68px', right: '24px' },         // clears the site header
}
```

Then add the host to `matches` and `host_permissions` in both `manifest.json` and
`manifest.json.firefox`, and add a case to `scripts/test-url-config.mjs`.

Some pages keep the first video's URL while you scroll on and others play (Facebook's watch
feed). For those, `activeVideoLink` takes the id from the link nearest the playing video
instead, and `match` only decides where the button may appear:

```js
{
  id: 'facebook-watch',
  hosts: ['facebook.com'],
  match: '^/(?:watch(?:[/?]|$)|[^/?#]+/videos/)',   // where the button may appear
  target: 'https://www.facebook.com/watch?v=$1',
  activeVideoLink: {
    // run against each nearby link; $1 fills `target`
    match: '^/(?:reel/|watch/?\\?(?:.*&)?v=|[^/?#]+/videos/(?:[^/?#]+/)?)(\\d+)',
  },
}
```

The nearest link to a video wins. With none, or with links to two different videos
equally near, the button hides. The page's own first player has no link to itself, so
for it the page URL is run through `activeVideoLink.match`.

The `speedTargets` list works the same way for the playback-speed slider:

```js
{
  id: 'youtube-watch',
  hosts: ['youtube.com'],
  match: '^/watch\\?(?:.*&)?v=',
  mount: 'player-bar',                    // or 'floating' when the player has no usable bar
  controlsSelector: '.ytp-right-controls',
  insertBeforeSelector: '.ytp-settings-button',
  videoSelector: '#movie_player video.html5-main-video',
}
```

- `mount`: `'player-bar'` (default) inserts into the site's own controls next to
  `insertBeforeSelector`; `'floating'` uses the shared floating bar instead.
- `videoStrategy`: `'selector'` (default) uses `videoSelector`; `'most-visible'` picks the video
  covering the most of the viewport, which is what pages with several videos (a feed) or a hidden
  decoy video (Shorts) need.
- `seek`: `true` also shows the skip buttons and position scrubber (`'floating'` mounts only).
- `mute`: `true` also shows a mute/unmute button (`'floating'` mounts only).
- `muteSelector`: the site's own mute toggle; the button presses the match nearest the active video so the site's mute state stays in step. Prefer language-independent hooks over aria-labels.

## Development

```bash
npm install
npm run test:urls      # Offline test of the URL patterns in sites.config.js (no browser)
npm run test:mount     # Offline mount test: stub pages served at the real URLs (covers Facebook)
npm run test:shorts    # Playwright mount smoke test (partial; loads extension/)
npm run test:watch     # Playwright watch-page speed slider smoke test
npm run build:icons    # Regenerate PNGs from extension/icons/icon.svg
```

To build release zips locally (`dist/shorts-reels-as-video-chrome-<version>.zip` and `-firefox-<version>.zip`):

```bash
npm run package
```

### Releasing

1. Bump `version` in both `extension/manifest.json` and `extension/manifest.json.firefox`, and add a `### <version>` entry to the changelog below.
2. Merge to `main`.
3. Run `npm run release` (or `node scripts/release.mjs --dry-run` to check first). It refuses a dirty tree, a branch other than `main`, an existing tag, or a missing changelog entry. Then it tags `v<version>` and pushes the tag.
4. The [Release workflow](.github/workflows/release.yml) builds both zips and publishes a GitHub Release, using the changelog entry as the release notes.
5. For the Chrome Web Store, upload the Chrome zip from the release in the [developer dashboard](https://chrome.google.com/webstore/devconsole). The first upload needs a one-time developer registration, a store listing, a privacy policy, and a justification for the `storage` permission and each host permission.

### Debugging

On a Shorts, Reels, or watch page, open DevTools and filter the console for `YoutubeOpenShort`, or run:

```javascript
__youtubeOpenShortDumpState()
```

Disable verbose logging: `localStorage.setItem('youtube-open-short-debug', '0')`

## Changelog

### 1.2.0

- Redesigned floating bar. It is now a compact panel of three rows: the grip, Open, mute, speed, and the bar's own buttons; then the seek buttons; then the scrubber.
- The bar collapses to a small pill (grip, Open icon, expand) with the arrows button at its end, for when it's in the way. Each site remembers it (`storage.local`, `barStates`), and a collapsed bar doesn't flash open on load.
- A one-row strip layout, switched per site with the layout button. It holds every control, all six seek buttons included; windows narrower than 1000px keep the panel.
- Seek buttons show their seconds inside a circular arrow instead of one to three chevrons, and are larger (32px), with play/pause on a filled circle.
- The speed readout always shows two decimals at a fixed width ("1.00×", "1.55×"), so the slider no longer jumps while you drag it. The time readouts have fixed widths too.
- Speed ticks are every 0.25×: 1.0× tallest, then 0.5×, 1.5×, and 2.0×. The scrubber is shaded up to the playhead.
- Options page: a **Show the “Open” label** checkbox (`storage.sync`, `showOpenLabel`) for a narrower bar. Changes apply to open tabs without a reload.

### 1.1.0

- Facebook watch and video pages (`/watch/?v=…`, `/{page}/videos/…`) get the **Open** button, and it follows whichever video is playing. Facebook keeps the first video's URL while the suggested videos below it play, so the button reads the link Facebook puts beside the playing video (its player's "Enlarge" link, or a comment timestamp for the page's own video). It hides when a video has no such link, rather than opening the wrong one.
- New `activeVideoLink` field on `openTargets` for pages like this, where the URL stays behind.
- A `target` naming a capture group its `match` doesn't capture now resolves to no URL, instead of a literal `$1`.

### 1.0.0

- The floating bar can be moved: drag the grip at its left end, or nudge it with the arrow keys. The spot is kept per site (`storage.local`) and anchored to the nearest screen edges; double-click the grip to reset it.
- Play/pause button in the middle of the seek row. It mirrors the active video rather than carrying a choice to the next one, and shows a replay icon once a video has ended. The time readout now sits either side of the scrubber.
- Seek controls on YouTube Shorts, Facebook, and Instagram: −10 / −5 / −1 and +1 / +5 / +10 second buttons, a `current / duration` readout, and a position scrubber, on a second row of the floating bar. Instagram's player has no way to scrub at all; this fills the gap. Enabled per site with the new `seek` field on `speedTargets`.
- TikTok support: the mute button, speed slider, and seek controls work on the For You feed, video pages, and anywhere else a TikTok video plays. No Open button, since a TikTok video's own page is already its regular page.
- Mute/unmute button in the floating bar on the same sites, beside the speed slider. The choice carries to the next video; the button works through the site's own mute control (new `muteSelector` field) so the site doesn't re-mute a reel when it loops, with a direct fallback where it can't; a site re-muting a freshly-active video is undone, while muting with the site's own control is respected. Enabled per site with the new `mute` field.

### 0.9.0

- Default playback speed: set the speed every tab starts at on the extension's Options page (saved with `storage.sync`, so it follows your browser profile). The in-player slider still changes only the current tab.
- The 1.0× tick on the speed slider is now longer and thicker than the other ticks.
- Needs the `storage` permission.

### 0.8.1

- Fixed: on a floating-bar site (Shorts, Facebook, Instagram), an external rate change — e.g. Instagram resetting a freshly-active reel's rate on its own — was adopted as the new preferred speed and then carried into every video after it. Instagram reels were opening at 0.5x, and setting the slider back to 1.0x didn't stick past the next scroll. These sites have no native speed control of their own to defer to, so an external change is now corrected back to the chosen speed instead of adopted. (YouTube's watch page still adopts changes from its own native speed control, next to the settings cog, as before.)

### 0.8.0

- Instagram support: `instagram.com/reels/{id}` and `/reel/{id}` now open as `instagram.com/p/{id}`, and the playback-speed slider works on Instagram video, Reels, and the feed the same way it does on Facebook (broad host match, floating bar, most-visible-video targeting — Instagram's own controls have no reliable class hooks either).

### 0.7.0

- Playback speed on **YouTube Shorts** and on **Facebook** video pages, Reels, and the feed.
- Slider range extended down to **0.5×** for slow motion (was 1.0×–2.0×).
- Where a page shows both the Open button and the speed slider, they now share one floating bar.
- The active video is chosen by visible area on Shorts and Facebook. A Shorts page keeps a hidden 0×0 `<video>` beside the real one and does not reliably mark the active renderer, and a feed holds many videos at once, so a selector cannot identify the right one.
- Speed carries across videos as you scroll a feed or move to the next Short or Reel.
- New config fields `mount` and `videoStrategy` on `speedTargets`; YouTube watch pages keep their native in-player slider.

### 0.6.0

- Facebook Reels support: `facebook.com/reel/{id}` now opens as `facebook.com/watch?v={id}`.
- URL patterns moved out of code into `extension/sites.config.js`; adding a site is a config entry.
- The **Open** button is now a floating pill in the top-right on every supported site, replacing the YouTube-specific action-bar mounting (and ~400 lines of shadow-DOM heuristics that broke whenever YouTube changed its markup). It is a real link, so middle-click and ⌘/Ctrl-click work.
- Playback-speed slider page detection and selectors also come from config now; YouTube behaviour is unchanged.
- Fixed: the speed slider was landing at the far right of the control bar instead of left of the settings cog. YouTube now nests its controls under `.ytp-right-controls-left`, so the old `insertBefore` threw and silently fell back to appending.
- New offline tests: `npm run test:urls` (URL patterns) and `npm run test:mount` (button and slider mounting, including Facebook, without a network or a login).

### 0.5.0

- Playback speed slider on regular watch pages, mounted in the player control bar.
- Preset ticks at 1.0, 1.25, 1.5, 1.75, and 2.0; manual selection in 0.05 increments from 1.0 to 2.0.
- Speed is scoped to the current tab (new tabs/windows always start at 1.0×).

### 0.4.0

- Extension sources moved to `extension/` so **Load unpacked** does not include `node_modules` or test artifacts.
- Added toolbar icons (YouTube-style red rounded square with white external-link glyph).

### 0.3.5

- “Open” label styling synced with native Shorts action captions.

### 0.3.4

- Mounts next to the visible Like control instead of a hidden `#buttons` container.
- Added `content.css` for reliable button layout on desktop Shorts.

### 0.3.3

- Console diagnostics (`[YoutubeOpenShort]` logs and `__youtubeOpenShortDumpState()`).

### 0.3.2

- Shorts action bar view-model and shadow DOM support; mounts above Like with fallbacks for older layouts.

### 0.3.1

- Targets `#buttons` inside `ytd-reel-player-overlay-renderer` (replacing `#actions`).

### 0.3.0

- Multiple mount fallbacks for YouTube SPA navigation (`reel-active`, mutation observers, gesture-safe link click).

## Issues and suggestions

Bug reports and pull requests are welcome on [GitHub](https://github.com/OtterBoops/YoutubeOpenShort).

## License

MIT License — see repository for details.
