/**
 * Offline test of the URL patterns in extension/sites.config.js.
 * No browser, no network. Run: node scripts/test-url-config.mjs
 */
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

require(path.resolve(__dirname, '../extension/sites.config.js'));
require(path.resolve(__dirname, '../extension/site-matcher.js'));

const config = globalThis.OPEN_SHORT_CONFIG;
const matcher = globalThis.OpenShortMatcher;

/** [url, expected open-target URL or null, expected speed-target id or null] */
const CASES = [
  // YouTube Shorts -> watch, and Shorts now get the floating speed slider too
  ['https://www.youtube.com/shorts/abc123', 'https://www.youtube.com/watch?v=abc123', 'youtube-shorts'],
  ['https://m.youtube.com/shorts/abc123?feature=share', 'https://www.youtube.com/watch?v=abc123', 'youtube-shorts'],
  ['https://youtube.com/shorts/k-YQCdqyQUo', 'https://www.youtube.com/watch?v=k-YQCdqyQUo', 'youtube-shorts'],
  // YouTube watch pages: no Open button, native in-player slider
  ['https://www.youtube.com/watch?v=abc123', null, 'youtube-watch'],
  ['https://www.youtube.com/watch?t=10&v=abc123', null, 'youtube-watch'],
  ['https://www.youtube.com/', null, null],
  ['https://www.youtube.com/feed/subscriptions', null, null],
  // Facebook Reels -> watch. Every facebook.com page matches the speed entry; the
  // slider itself only renders when a video is actually on screen.
  ['https://www.facebook.com/reel/1234567890', 'https://www.facebook.com/watch?v=1234567890', 'facebook-video'],
  ['https://web.facebook.com/reel/1234567890/?s=x', 'https://www.facebook.com/watch?v=1234567890', 'facebook-video'],
  ['https://m.facebook.com/reel/987?mibextid=y', 'https://www.facebook.com/watch?v=987', 'facebook-video'],
  // The video-page URL forms, including the one /watch/?v= redirects to. On these the
  // Open button follows the playing video's own link; from the URL alone (the page's own
  // player) they resolve to the video the URL names.
  ['https://www.facebook.com/watch/?v=123', 'https://www.facebook.com/watch?v=123', 'facebook-video'],
  ['https://www.facebook.com/watch?v=123&t=4', 'https://www.facebook.com/watch?v=123', 'facebook-video'],
  ['https://www.facebook.com/NASA/videos/1617067833466601/', 'https://www.facebook.com/watch?v=1617067833466601', 'facebook-video'],
  ['https://www.facebook.com/NASA/videos/2026-total-solar-eclipse/1617067833466601/', 'https://www.facebook.com/watch?v=1617067833466601', 'facebook-video'],
  // Watch pages that name no video: the button still follows whatever plays.
  ['https://www.facebook.com/watch/', null, 'facebook-video'],
  ['https://www.facebook.com/watch/100047396224319/', null, 'facebook-video'],
  ['https://www.facebook.com/', null, 'facebook-video'],
  // Instagram Reels -> post permalink. Every instagram.com page matches the speed
  // entry; the slider itself only renders when a video is actually on screen.
  ['https://www.instagram.com/reels/DcwGOO6kd6g/', 'https://www.instagram.com/p/DcwGOO6kd6g/', 'instagram-video'],
  ['https://www.instagram.com/reel/DcwGOO6kd6g/', 'https://www.instagram.com/p/DcwGOO6kd6g/', 'instagram-video'],
  ['https://instagram.com/reels/DcwGOO6kd6g/?igsh=x', 'https://www.instagram.com/p/DcwGOO6kd6g/', 'instagram-video'],
  ['https://www.instagram.com/p/DcwGOO6kd6g/', null, 'instagram-video'],
  ['https://www.instagram.com/', null, 'instagram-video'],
  // TikTok: no Open button (a video's own page is already its regular page); every
  // tiktok.com page matches the speed entry, rendered only when a video is on screen.
  ['https://www.tiktok.com/foryou', null, 'tiktok-video'],
  ['https://www.tiktok.com/@scout2015/video/6718335390845095173', null, 'tiktok-video'],
  ['https://m.tiktok.com/@scout2015', null, 'tiktok-video'],
  ['https://nottiktok.com/foryou', null, null],
  // Host guard: the path alone is not enough
  ['https://example.com/reel/123', null, null],
  ['https://notfacebook.com/reel/123', null, null],
  ['https://example.com/shorts/abc123', null, null],
  ['https://example.com/reels/abc123', null, null],
  ['https://notinstagram.com/reels/abc123', null, null],
];

let failures = 0;

function check(label, actual, expected) {
  if (actual === expected) {
    console.log(`  ok   ${label} -> ${actual === null ? 'no match' : actual}`);
    return;
  }
  failures++;
  console.error(`  FAIL ${label}\n       expected: ${expected}\n       actual:   ${actual}`);
}

console.log('URL config cases:');
for (const [url, expectedTarget, expectedSpeedId] of CASES) {
  const openEntry = matcher.findEntry(url, config.openTargets);
  // An activeVideoLink entry reads the URL the way it does for the page's own player.
  const target = !openEntry
    ? null
    : openEntry.activeVideoLink
      ? matcher.resolveLink(url, openEntry)
      : matcher.resolveTarget(url, openEntry);
  check(url, target, expectedTarget);

  const speedEntry = matcher.findEntry(url, config.speedTargets);
  const speedId = speedEntry ? speedEntry.id : null;
  if (speedId !== expectedSpeedId) {
    failures++;
    console.error(
      `  FAIL ${url} (speed target)\n       expected: ${expectedSpeedId}\n       actual:   ${speedId}`
    );
  }
}

// Which open entry a page gets: reels keep their own, video pages get the follower.
console.log('Open entry by page:');
for (const [url, expectedId] of [
  ['https://www.facebook.com/reel/111', 'facebook-reel'],
  ['https://www.facebook.com/watch/?v=111', 'facebook-watch'],
  ['https://www.facebook.com/watch/', 'facebook-watch'],
  ['https://www.facebook.com/watch', 'facebook-watch'],
  ['https://www.facebook.com/NASA/videos/', 'facebook-watch'],
  ['https://www.facebook.com/NASA/videos/1617067833466601/', 'facebook-watch'],
  ['https://www.facebook.com/', null],
  ['https://www.facebook.com/somepage', null],
  ['https://www.facebook.com/somepage/posts/pfbid0abc', null],
  ['https://www.facebook.com/watchparty/123', null],
]) {
  check(url, matcher.findEntry(url, config.openTargets)?.id ?? null, expectedId);
}

// Links found beside the playing video on Facebook's watch feed (hrefs as observed live).
console.log('Links beside the active video:');
{
  const entry = config.openTargets.find((e) => e.id === 'facebook-watch');
  const base = 'https://www.facebook.com/watch/?v=1783624479332638';
  for (const [href, expected] of [
    // The player's "Enlarge" link
    ['/watch/?v=3673357206413170&__cft__[0]=AZisIdebxEvdDFJ1sV5VdStRWCuoScLv', 'https://www.facebook.com/watch?v=3673357206413170'],
    // A comment timestamp, the page's own player's nearest link
    ['https://www.facebook.com/reel/1783624479332638/?comment_id=2031422090813710&__tn__=R', 'https://www.facebook.com/watch?v=1783624479332638'],
    ['/100047396224319/videos/1148059754861884/?__so__=permalink&__cft__[0]=AZh', 'https://www.facebook.com/watch?v=1148059754861884'],
    ['/NASA/videos/2026-total-solar-eclipse/1617067833466601/', 'https://www.facebook.com/watch?v=1617067833466601'],
    ['https://web.facebook.com/watch?v=42', 'https://www.facebook.com/watch?v=42'],
    // Nearby links that are not to a video
    ['/watch/100047396224319/?__cft__[0]=AZh', null],
    ['/watch/', null],
    ['/watch/live/?ref=watch', null],
    ['/reel/?s=bookmark', null],
    ['#', null],
    ['', null],
    ['https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fwatch%2F%3Fv%3D1', null],
    ['https://www.youtube.com/watch?v=123', null],
    ['javascript:void(0)', null],
    // Only the digits are taken, so an id cannot carry anything into the target.
    ['/watch/?v=12%26evil%3D1', 'https://www.facebook.com/watch?v=12'],
  ]) {
    check(`link ${href || '(empty)'}`, matcher.resolveLink(href, entry, base), expected);
  }
}

// A target naming a group its pattern never captures is no URL at all.
console.log('Unfilled target groups:');
check(
  'match without a capture group',
  matcher.resolveTarget('https://www.facebook.com/x', { hosts: ['facebook.com'], match: '^/x', target: 'https://www.facebook.com/watch?v=$1' }),
  null
);

// Ids capable of breaking out of the target URL must be escaped, not interpolated raw.
console.log('Escaping:');
const injected = 'https://www.facebook.com/reel/12%263Fevil%3D1';
const injectedEntry = matcher.findEntry(injected, config.openTargets);
const injectedTarget = injectedEntry ? matcher.resolveTarget(injected, injectedEntry) : null;
check(injected, injectedTarget, 'https://www.facebook.com/watch?v=12%25263Fevil%253D1');

const injectedIg = 'https://www.instagram.com/reels/12%263Fevil%3D1/';
const injectedIgEntry = matcher.findEntry(injectedIg, config.openTargets);
const injectedIgTarget = injectedIgEntry ? matcher.resolveTarget(injectedIg, injectedIgEntry) : null;
check(injectedIg, injectedIgTarget, 'https://www.instagram.com/p/12%25263Fevil%253D1/');

// Every configured entry must be structurally complete.
console.log('Config shape:');
for (const entry of [...config.openTargets, ...config.speedTargets]) {
  const problems = [];
  if (!entry.id) problems.push('missing id');
  if (!Array.isArray(entry.hosts) || entry.hosts.length === 0) problems.push('missing hosts');
  if (!entry.match) problems.push('missing match');
  try {
    new RegExp(entry.match, 'i');
  } catch (err) {
    problems.push(`invalid match regex: ${err.message}`);
  }
  if (config.openTargets.includes(entry) && !entry.target) problems.push('missing target');
  if (entry.activeVideoLink) {
    try {
      // An alternation with the empty string matches anything, exposing the group count.
      const groups = new RegExp(`${entry.activeVideoLink.match}|`, 'i').exec('').length - 1;
      if (groups < 1) problems.push('activeVideoLink.match captures no id');
    } catch (err) {
      problems.push(`invalid activeVideoLink.match regex: ${err.message}`);
    }
  }
  if (config.speedTargets.includes(entry)) {
    const mount = entry.mount || 'player-bar';
    if (!['player-bar', 'floating'].includes(mount)) problems.push(`unknown mount: ${mount}`);
    // A player-bar entry needs somewhere to mount; a floating one does not.
    if (mount === 'player-bar' && !entry.controlsSelector) problems.push('missing controlsSelector');
    const strategy = entry.videoStrategy || 'selector';
    if (!['selector', 'most-visible'].includes(strategy)) {
      problems.push(`unknown videoStrategy: ${strategy}`);
    }
    if (strategy === 'selector' && !entry.videoSelector) problems.push('missing videoSelector');
  }
  if (problems.length) {
    failures++;
    console.error(`  FAIL ${entry.id || '(unnamed)'}: ${problems.join(', ')}`);
  } else {
    console.log(`  ok   ${entry.id}`);
  }
}

if (failures) {
  console.error(`\nFAIL: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nPASS: all URL config checks passed');
