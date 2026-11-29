/**
 * Site configuration — data only, no logic.
 *
 * To support a new site, add an entry here. No code changes are needed.
 *
 * openTargets[] — pages that get the floating "Open" button.
 *   id      unique slug, used in debug logs
 *   hosts   host names; each also matches its subdomains (youtube.com -> www./m.)
 *   match   regular expression (string, case-insensitive) run against pathname + search
 *   target  destination URL; $1..$9 are replaced with the capture groups of `match`
 *   label   button text
 *   title   button tooltip / aria-label
 *   position  floating button offsets, applied as CSS custom properties
 *   pageSelectors  optional; light-DOM selectors that mean "this page is showing a
 *                  short/reel" even though the SPA URL has not caught up yet.
 *   fallback  optional; how to recover the id in that case. The active item is located
 *             with `activeItemSelector`, then the first `linkSelector` href inside it
 *             is run through `match`/`target`.
 *   activeVideoLink  optional; for pages that keep the first video's URL while you
 *             scroll on and others play (Facebook's watch feed). The id comes from the
 *             link nearest the video being watched instead of the URL, and `match`
 *             only decides where the button may appear.
 *     match   regular expression run against each nearby link's pathname + search;
 *             its capture groups fill `target`. The page's own first player has no
 *             link to itself, so for it the page URL is run through this instead.
 *
 * speedTargets[] — pages that get the playback-speed slider.
 *   id, hosts, match  as above
 *   mount             'player-bar' (default) mounts into the site's own controls using
 *                     controlsSelector/insertBeforeSelector; 'floating' renders in the
 *                     shared floating bar, for players with no usable control bar.
 *   videoStrategy     'selector' (default) uses videoSelector; 'most-visible' picks the
 *                     video covering the most of the viewport, for pages that hold
 *                     several videos (a feed) or a hidden decoy video (Shorts).
 *   controlsSelector      player control bar to mount into ('player-bar' only)
 *   insertBeforeSelector  optional; control to insert before (else appended)
 *   videoSelector         the media element to control ('selector' strategy only)
 *   position              floating bar offsets, as in openTargets ('floating' only)
 *   seek                  optional; also show skip buttons (±1/5/10 s) and a position
 *                         scrubber in the floating bar ('floating' only)
 *   mute                  optional; also show a mute/unmute button in the floating bar
 *                         ('floating' only)
 *   muteSelector          optional; the site's own mute toggle. Our button presses the
 *                         match nearest the active video, so the site's own mute state
 *                         (which it re-applies on loop and to the next video) agrees.
 *                         Without one, or if pressing it doesn't take, `muted` is set
 *                         directly. Avoid localized aria-labels.
 */
globalThis.OPEN_SHORT_CONFIG = {
  openTargets: [
    {
      id: 'youtube-shorts',
      hosts: ['youtube.com'],
      match: '^/shorts/([^/?#&]+)',
      target: 'https://www.youtube.com/watch?v=$1',
      label: 'Open',
      title: 'Open as regular video in new tab',
      position: { top: '72px', right: '24px' },
      pageSelectors: ['#shorts-player', 'ytd-shorts', '#shorts-container'],
      fallback: {
        activeItemSelector:
          'ytd-reel-video-renderer[is-active], ytd-reel-video-renderer[reel-active]',
        linkSelector: 'a[href*="/shorts/"]',
      },
    },
    {
      id: 'facebook-reel',
      hosts: ['facebook.com'],
      match: '^/reel/([^/?#&]+)',
      target: 'https://www.facebook.com/watch?v=$1',
      label: 'Open',
      title: 'Open as regular video in new tab',
      position: { top: '68px', right: '24px' },
    },
    {
      // Video pages keep the first video's URL while you scroll on and the suggested
      // videos below it play, so the id comes from the link Facebook puts beside the
      // playing video (its player's "Enlarge" link, or a timestamp) instead.
      // Logged in, /{page}/videos/{id}/ redirects to /watch/?v=; logged out, the reverse.
      id: 'facebook-watch',
      hosts: ['facebook.com'],
      match: '^/(?:watch(?:[/?]|$)|[^/?#]+/videos/)',
      target: 'https://www.facebook.com/watch?v=$1',
      label: 'Open',
      title: 'Open the playing video in a new tab',
      position: { top: '68px', right: '24px' },
      activeVideoLink: {
        // /reel/{id}, /watch/?v={id}, /{page}/videos/{id}/ and /{page}/videos/{slug}/{id}/
        match: '^/(?:reel/|watch/?\\?(?:.*&)?v=|[^/?#]+/videos/(?:[^/?#]+/)?)(\\d+)',
      },
    },
    {
      id: 'instagram-reel',
      hosts: ['instagram.com'],
      match: '^/reels?/([^/?#&]+)',
      target: 'https://www.instagram.com/p/$1/',
      label: 'Open',
      title: 'Open as regular post in new tab',
      position: { top: '76px', right: '24px' },
    },
  ],

  speedTargets: [
    {
      id: 'youtube-watch',
      hosts: ['youtube.com'],
      match: '^/watch\\?(?:.*&)?v=',
      mount: 'player-bar',
      controlsSelector: '.ytp-right-controls',
      insertBeforeSelector: '.ytp-settings-button',
      videoSelector: '#movie_player video.html5-main-video, video.html5-main-video',
    },
    {
      // The Shorts player has no control bar at all — no .ytp-right-controls,
      // .ytp-chrome-bottom or .ytp-settings-button — so this one has to float.
      id: 'youtube-shorts',
      hosts: ['youtube.com'],
      match: '^/shorts/',
      mount: 'floating',
      videoStrategy: 'most-visible',
      seek: true,
      mute: true,
      muteSelector: 'button.ytdVolumeControlsMuteIconButton',
      position: { top: '72px', right: '24px' },
    },
    {
      // Deliberately broad: Facebook serves video at /watch/?v=, /{page}/videos/{id}/,
      // /{page}/videos/{slug}/{id}/, /reel/{id} and inline in the feed, and /watch/?v=
      // redirects to the /videos/ form. Matching widely is safe because the slider only
      // renders when a video is actually on screen.
      // Its control bar is unusable: every class is a Meta atomic class, and the only
      // semantic handles are localized aria-labels.
      id: 'facebook-video',
      hosts: ['facebook.com'],
      match: '.',
      mount: 'floating',
      videoStrategy: 'most-visible',
      seek: true,
      mute: true,
      // No language-independent handle (the icon is a sprite), so this matches only
      // English; other languages fall back to setting `muted` directly.
      muteSelector: '[role="button"][aria-label="Mute"], [role="button"][aria-label="Unmute"]',
      position: { top: '68px', right: '24px' },
    },
    {
      // Deliberately broad, like facebook-video: Instagram's own player controls have
      // no reliable class hooks either, and the slider only renders when a video is
      // actually visible on screen (see mountFloatingSpeedControl in content.js).
      id: 'instagram-video',
      hosts: ['instagram.com'],
      match: '.',
      mount: 'floating',
      videoStrategy: 'most-visible',
      seek: true,
      mute: true,
      // The speaker icon is a role=button inside the volume slider; both roles are
      // language-independent, unlike its "Audio is muted" label.
      muteSelector: '[role="slider"] [role="button"]',
      position: { top: '76px', right: '24px' },
    },
    {
      // Deliberately broad, like facebook-video: the For You feed, video pages, and
      // profile grids all play video, and TikTok's classes are generated. A video's
      // own page is already its "regular" page, so TikTok gets no Open button.
      id: 'tiktok-video',
      hosts: ['tiktok.com'],
      match: '.',
      mount: 'floating',
      videoStrategy: 'most-visible',
      seek: true,
      mute: true,
      // Generated class names keep the component name; the aria-label is localized.
      muteSelector: '[class*="DivVolumeControlContainer"] button',
      // Below the top-right Upload / Log in buttons.
      position: { top: '72px', right: '24px' },
    },
  ],
};
