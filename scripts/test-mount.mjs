/**
 * Offline mount test. Serves stub pages at the real URLs so the content script sees a
 * genuine location.href, then asserts what it mounts. No network, no login, deterministic —
 * this is what covers Facebook Reels, where a live test would need a logged-in session.
 * Run: node scripts/test-mount.mjs
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(__dirname, '../extension');

const SCRIPTS = ['sites.config.js', 'site-matcher.js', 'content.js'].map((f) =>
  fs.readFileSync(path.join(EXT, f), 'utf8')
);
const CSS = fs.readFileSync(path.join(EXT, 'content.css'), 'utf8');

const PLAIN = '<body style="background:#111">nothing here</body>';
const SHORTS_DOM = `<body style="background:#111">
  <div id="shorts-player"></div>
  <ytd-reel-video-renderer is-active><a href="/shorts/FROMLINK9">x</a></ytd-reel-video-renderer>
</body>`;
// A Shorts page keeps a hidden 0x0 <video> beside the real one, and does not reliably
// mark the active renderer — the picker has to choose by visible area.
const SHORTS_PLAYER_DOM = `<body style="background:#111;margin:0">
  <div id="shorts-player">
    <video id="real" style="width:315px;height:560px" muted></video>
  </div>
  <video id="decoy" style="width:0;height:0"></video>
</body>`;

// Several videos down a scrolling feed, as Facebook renders inline video.
const FEED_DOM = `<body style="background:#111;margin:0">
  <video id="v1" style="width:500px;height:280px;display:block" muted></video>
  <div style="height:900px"></div>
  <video id="v2" style="width:500px;height:280px;display:block" muted></video>
  <div style="height:900px"></div>
  <video id="v3" style="width:500px;height:280px;display:block" muted></video>
  <div style="height:900px"></div>
</body>`;

// Facebook's watch feed, as observed: the URL keeps naming the first video while the
// suggested ones below it play. Each feed player carries an "Enlarge" link to its own
// video; the page's own player has none, only comment timestamps.
const fbPost = (id, videoId) => `<div class="post" style="padding-top:200px">
  <div class="player"><div><video id="${id}" style="width:860px;height:590px;display:block" muted></video></div>
    <a role="link" aria-label="Enlarge" href="/watch/?v=${videoId}&__cft__[0]=AZx"></a></div>
  <a href="/watch/100047396224319/?__cft__[0]=AZx">Some Page</a>
  <a href="#">Like</a>
</div>`;
const FB_WATCH_DOM = `<body style="background:#111;margin:0"><div id="watch_feed">
  <div class="post">
    <div><div><video id="main" style="width:790px;height:540px;display:block" muted></video></div></div>
    <div class="comments"><a href="https://www.facebook.com/reel/1783624479332638/?comment_id=2031422090813710&__tn__=R">20:05</a></div>
  </div>
  ${fbPost('f1', '3673357206413170')}
  ${fbPost('f2', '1452976566721641')}
  <div class="pair">
    <div class="post" style="padding-top:200px"><div><video id="nolink" style="width:860px;height:590px;display:block" muted></video></div></div>
    ${fbPost('f3', '2645247192568172')}
  </div>
  <div class="post" style="padding-top:200px">
    <div><video id="ambiguous" style="width:860px;height:590px;display:block" muted></video></div>
    <a href="/reel/1111111111/">one</a><a href="/reel/2222222222/">two</a>
  </div>
  <div style="height:900px"></div>
</div></body>`;
// The page's own player with no comments: nothing links to it, but the URL names it.
const FB_WATCH_BARE_DOM = `<body style="background:#111;margin:0"><div id="watch_feed">
  <div class="post"><div><div><video id="main" style="width:790px;height:540px;display:block" muted></video></div></div></div>
  ${fbPost('f1', '3673357206413170')}
  <div style="height:900px"></div>
</div></body>`;

const WATCH_DOM = `<body style="background:#111">
  <div id="movie_player"><video class="html5-main-video"></video>
    <div class="ytp-right-controls" style="display:flex;height:40px;width:300px">
      <button class="ytp-settings-button" style="width:40px">cog</button>
    </div>
  </div></body>`;

let failures = 0;
function expect(label, actual, want) {
  const ok = JSON.stringify(actual) === JSON.stringify(want);
  if (ok) console.log(`  ok   ${label} -> ${JSON.stringify(actual)}`);
  else {
    failures++;
    console.error(`  FAIL ${label}\n       want: ${JSON.stringify(want)}\n       got:  ${JSON.stringify(actual)}`);
  }
}

async function open(browser, url, body, prelude) {
  const page = await browser.newPage();
  await page.route('**/*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html>${body}</html>` })
  );
  await page.goto(url);
  await page.addStyleTag({ content: CSS });
  if (prelude) await page.addScriptTag({ content: prelude });
  for (const src of SCRIPTS) await page.addScriptTag({ content: src });
  await page.waitForTimeout(400);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const btn = document.getElementById('youtube-open-short-button');
    const rect = btn?.getBoundingClientRect();
    return {
      href: btn instanceof HTMLAnchorElement ? btn.href : null,
      target: btn?.getAttribute('target') || null,
      label: btn?.querySelector('.youtube-open-short-label')?.textContent || null,
      visible: Boolean(rect && rect.width > 8 && rect.height > 8),
      inWrapper: Boolean(btn?.closest('.youtube-open-short-floating')),
      // `position` config places the bar, so measure the bar, not the widget inside it.
      offset: (() => {
        const bar = document.querySelector('.youtube-open-short-floating');
        if (!bar) return null;
        const b = bar.getBoundingClientRect();
        return { top: Math.round(b.top), right: Math.round(window.innerWidth - b.right) };
      })(),
      speedMounted: Boolean(document.getElementById('youtube-open-short-speed')),
      speedBefore: document.getElementById('youtube-open-short-speed')?.nextElementSibling?.className || null,
      seekMounted: Boolean(document.getElementById('youtube-open-short-seek')),
      muteMounted: Boolean(document.getElementById('youtube-open-short-mute')),
      // Order of widgets inside the shared floating bar.
      barContents: [...(document.querySelector('.youtube-open-short-floating')?.children || [])].map(
        (c) => c.id || c.tagName.toLowerCase()
      ),
      barCount: document.querySelectorAll('.youtube-open-short-floating').length,
    };
  });

/**
 * id of the video the slider is actually driving, via its playbackRate. Resets every
 * video to 1x first, so videos driven by an earlier probe do not also register.
 */
const drivenVideoId = (page, rate = 1.5) =>
  page.evaluate((r) => {
    document.querySelectorAll('video').forEach((v) => {
      v.playbackRate = 1;
    });
    const slider = document.querySelector('#youtube-open-short-speed input[type="range"]');
    if (!slider) return null;
    slider.value = String(r);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    const hit = [...document.querySelectorAll('video')].filter((v) => v.playbackRate === r);
    return hit.length === 1 ? hit[0].id : `${hit.length} videos at ${r}x`;
  }, rate);

const href = (page) =>
  page.evaluate(() => document.getElementById('youtube-open-short-button')?.href ?? null);

/** Trigger the MutationObserver the way a real SPA re-render would. */
const nudge = (page) =>
  page.evaluate(() => document.body.appendChild(document.createElement('i')));

async function main() {
  const browser = await chromium.launch();
  try {
    console.log('Button mounting:');
    for (const [url, body, wantHref, wantSpeed, wantOffset] of [
      ['https://www.youtube.com/shorts/abc123', PLAIN, 'https://www.youtube.com/watch?v=abc123', false, { top: 72, right: 24 }],
      ['https://www.facebook.com/reel/1234567890', PLAIN, 'https://www.facebook.com/watch?v=1234567890', false, { top: 68, right: 24 }],
      ['https://www.facebook.com/', PLAIN, null, false, null],
      ['https://www.instagram.com/reels/DcwGOO6kd6g/', PLAIN, 'https://www.instagram.com/p/DcwGOO6kd6g/', false, { top: 76, right: 24 }],
      ['https://www.instagram.com/', PLAIN, null, false, null],
      ['https://www.youtube.com/watch?v=abc123', WATCH_DOM, null, true, null],
      ['https://www.youtube.com/feed/subscriptions', PLAIN, null, false, null],
      ['https://www.tiktok.com/@someone/video/7123456789', PLAIN, null, false, null],
    ]) {
      const page = await open(browser, url, body);
      const s = await state(page);
      expect(`${url} href`, s.href, wantHref);
      expect(`${url} speed slider`, s.speedMounted, wantSpeed);
      if (wantHref) {
        expect(`${url} presentation`, { visible: s.visible, inWrapper: s.inWrapper, target: s.target, label: s.label }, { visible: true, inWrapper: true, target: '_blank', label: 'Open' });
        expect(`${url} position`, s.offset, wantOffset);
      }
      if (wantSpeed) expect(`${url} slider sits before the cog`, s.speedBefore, 'ytp-settings-button');
      // Seek controls are floating-bar only; the watch page keeps YouTube's own.
      expect(`${url} seek controls`, s.seekMounted, false);
      expect(`${url} mute button`, s.muteMounted, false);
      await page.close();
    }

    console.log('SPA navigation:');
    {
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', PLAIN);
      await page.evaluate(() => history.pushState({}, '', '/shorts/xyz789'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('youtube next short', await href(page), 'https://www.youtube.com/watch?v=xyz789');
      await page.goBack();
      await page.waitForTimeout(400);
      expect('youtube back', await href(page), 'https://www.youtube.com/watch?v=abc123');
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.facebook.com/reel/111', PLAIN);
      await page.evaluate(() => history.pushState({}, '', '/reel/222'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('facebook next reel', await href(page), 'https://www.facebook.com/watch?v=222');
      await page.evaluate(() => history.pushState({}, '', '/'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('facebook leaves reel (button removed)', await href(page), null);
      await page.evaluate(() => history.pushState({}, '', '/reel/333'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('facebook enters reel again', await href(page), 'https://www.facebook.com/watch?v=333');
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.instagram.com/reels/111/', PLAIN);
      await page.evaluate(() => history.pushState({}, '', '/reels/222/'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('instagram next reel', await href(page), 'https://www.instagram.com/p/222/');
      await page.evaluate(() => history.pushState({}, '', '/'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('instagram leaves reel (button removed)', await href(page), null);
      await page.evaluate(() => history.pushState({}, '', '/reels/333/'));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('instagram enters reel again', await href(page), 'https://www.instagram.com/p/333/');
      await page.close();
    }

    console.log('Shared floating bar:');
    {
      // A Short shows both widgets, in a single bar, Open first.
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM);
      const st = await state(page);
      expect('shorts: one bar', st.barCount, 1);
      expect('shorts: grip + Open + mute + speed + seek, in order', st.barContents, [
        'youtube-open-short-grip',
        'youtube-open-short-button',
        'youtube-open-short-mute',
        'youtube-open-short-speed',
        'youtube-open-short-layout',
        'youtube-open-short-toggle',
        'youtube-open-short-seek',
      ]);
      expect('shorts: picker ignores the 0x0 decoy', await drivenVideoId(page), 'real');
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.facebook.com/reel/111', SHORTS_PLAYER_DOM);
      const st = await state(page);
      expect('reel: Open + mute + speed + seek share one bar', st.barContents, [
        'youtube-open-short-grip',
        'youtube-open-short-button',
        'youtube-open-short-mute',
        'youtube-open-short-speed',
        'youtube-open-short-layout',
        'youtube-open-short-toggle',
        'youtube-open-short-seek',
      ]);
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.instagram.com/reels/111/', SHORTS_PLAYER_DOM);
      const st = await state(page);
      expect('instagram reel: Open + mute + speed + seek share one bar', st.barContents, [
        'youtube-open-short-grip',
        'youtube-open-short-button',
        'youtube-open-short-mute',
        'youtube-open-short-speed',
        'youtube-open-short-layout',
        'youtube-open-short-toggle',
        'youtube-open-short-seek',
      ]);
      await page.close();
    }
    {
      // The feed has no Open button, so the bar holds the slider alone.
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      const st = await state(page);
      expect('facebook feed: mute + slider + seek only', st.barContents, ['youtube-open-short-grip', 'youtube-open-short-mute', 'youtube-open-short-speed', 'youtube-open-short-layout', 'youtube-open-short-toggle', 'youtube-open-short-seek']);
      expect('facebook feed: no Open button', st.href, null);
      await page.close();
    }
    {
      // The Instagram feed has no Open button either, so the bar holds the slider alone.
      const page = await open(browser, 'https://www.instagram.com/', FEED_DOM);
      const st = await state(page);
      expect('instagram feed: mute + slider + seek only', st.barContents, ['youtube-open-short-grip', 'youtube-open-short-mute', 'youtube-open-short-speed', 'youtube-open-short-layout', 'youtube-open-short-toggle', 'youtube-open-short-seek']);
      expect('instagram feed: no Open button', st.href, null);
      await page.close();
    }
    {
      // TikTok gets the controls but no Open button, at its own offset. The feed keeps
      // a small muted preview <video> beside the real one, like Shorts' decoy.
      const page = await open(browser, 'https://www.tiktok.com/foryou', `<body style="background:#111;margin:0">
        <video id="main" style="width:414px;height:736px;display:block" muted></video>
        <video id="thumb" style="width:50px;height:50px;position:fixed;top:0;left:0" muted></video>
      </body>`);
      const st = await state(page);
      expect('tiktok: mute + slider + seek, no Open', st.barContents, ['youtube-open-short-grip', 'youtube-open-short-mute', 'youtube-open-short-speed', 'youtube-open-short-layout', 'youtube-open-short-toggle', 'youtube-open-short-seek']);
      expect('tiktok: bar clears the top-right buttons', st.offset, { top: 72, right: 24 });
      expect('tiktok: drives the feed video, not the preview', await drivenVideoId(page), 'main');
      await page.close();
    }
    {
      // Broad facebook match, but nothing to control -> no bar at all.
      const page = await open(browser, 'https://www.facebook.com/somepage', PLAIN);
      const st = await state(page);
      expect('facebook page with no video: no bar', st.barCount, 0);
      expect('facebook page with no video: no slider', st.speedMounted, false);
      expect('facebook page with no video: no seek', st.seekMounted, false);
      await page.close();
    }
    {
      // Broad instagram match, but nothing to control -> no bar at all.
      const page = await open(browser, 'https://www.instagram.com/somepage', PLAIN);
      const st = await state(page);
      expect('instagram page with no video: no bar', st.barCount, 0);
      expect('instagram page with no video: no slider', st.speedMounted, false);
      await page.close();
    }

    console.log('Most-visible video targeting:');
    {
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      expect('feed: drives the top video', await drivenVideoId(page), 'v1');

      await page.evaluate(() => window.scrollTo(0, 1180));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('feed: retargets after scrolling', await drivenVideoId(page), 'v2');

      await page.evaluate(() => window.scrollTo(0, 2360));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('feed: retargets again', await drivenVideoId(page), 'v3');
      await page.close();
    }
    {
      // The chosen speed should carry to whichever video becomes active next.
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      await drivenVideoId(page); // sets 1.5x on v1
      await page.evaluate(() => window.scrollTo(0, 1180));
      await nudge(page);
      await page.waitForTimeout(500);
      const carried = await page.evaluate(() => {
        const v2 = document.getElementById('v2');
        v2.dispatchEvent(new Event('canplay'));
        return v2.playbackRate;
      });
      expect('speed carries to the next video', carried, 1.5);
      await page.close();
    }
    {
      // A floating mount has no native speed control of its own to defer to, so a
      // site resetting a video's rate on its own (observed on Instagram, where a
      // freshly-active reel's rate got reset to 0.5x moments after we set it) must
      // be corrected back rather than adopted as a new preference.
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      await drivenVideoId(page); // sets 1.5x on v1
      const after = await page.evaluate(() => {
        const v1 = document.getElementById('v1');
        v1.playbackRate = 0.5; // the site resetting it behind our back
        return v1.playbackRate;
      });
      await page.waitForTimeout(200);
      const restored = await page.evaluate(() => document.getElementById('v1').playbackRate);
      expect('external rate reset lands at 0.5 momentarily', after, 0.5);
      expect('floating mount snaps an external reset back to the chosen speed', restored, 1.5);
      await page.close();
    }
    {
      // A player-bar mount (YouTube watch) has a real native speed control next to
      // the settings cog, so a rate change there is adopted as the new preference,
      // not corrected away.
      const page = await open(browser, 'https://www.youtube.com/watch?v=abc123', WATCH_DOM);
      await page.evaluate(() => {
        document.querySelector('video.html5-main-video').playbackRate = 1.75;
      });
      await page.waitForTimeout(200);
      const readout = await page.evaluate(
        () => document.querySelector('.youtube-open-short-speed-readout').textContent
      );
      expect('player-bar mount adopts a native rate change', readout, '1.75×');
      await page.close();
    }

    console.log('Open follows the playing video (Facebook watch feed):');
    {
      const url = 'https://www.facebook.com/watch/?v=1783624479332638';
      const page = await open(browser, url, FB_WATCH_DOM);
      const scrollToVideo = async (id) => {
        await page.evaluate((v) => document.getElementById(v).scrollIntoView({ block: 'start' }), id);
        await nudge(page);
        await page.waitForTimeout(400);
      };

      const top = await state(page);
      expect('top: Open links to the page\'s own video', top.href, 'https://www.facebook.com/watch?v=1783624479332638');
      expect('top: grip + Open + mute + speed + seek, in order', top.barContents, [
        'youtube-open-short-grip',
        'youtube-open-short-button',
        'youtube-open-short-mute',
        'youtube-open-short-speed',
        'youtube-open-short-layout',
        'youtube-open-short-toggle',
        'youtube-open-short-seek',
      ]);
      expect('top: new tab, labelled Open', { target: top.target, label: top.label }, { target: '_blank', label: 'Open' });

      await scrollToVideo('f1');
      expect('scrolled on: Open follows the playing video', await href(page), 'https://www.facebook.com/watch?v=3673357206413170');
      await scrollToVideo('f2');
      expect('and the next', await href(page), 'https://www.facebook.com/watch?v=1452976566721641');
      expect('the URL never moved', page.url(), url);

      await scrollToVideo('nolink');
      const nolink = await state(page);
      expect('a video with no link of its own: no Open, not its neighbour\'s', nolink.href, null);
      expect('...but the controls stay', nolink.barContents, [
        'youtube-open-short-grip',
        'youtube-open-short-mute',
        'youtube-open-short-speed',
        'youtube-open-short-layout',
        'youtube-open-short-toggle',
        'youtube-open-short-seek',
      ]);
      await scrollToVideo('f3');
      expect('Open comes back for the next linked video', await href(page), 'https://www.facebook.com/watch?v=2645247192568172');
      await scrollToVideo('ambiguous');
      expect('links to two videos equally near: no Open rather than a guess', await href(page), null);

      await page.evaluate(() => window.scrollTo(0, 0));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('back at the top', await href(page), 'https://www.facebook.com/watch?v=1783624479332638');
      await page.close();
    }
    for (const [url, want] of [
      ['https://www.facebook.com/watch/?v=1783624479332638', 'https://www.facebook.com/watch?v=1783624479332638'],
      ['https://www.facebook.com/NASA/videos/2026-total-solar-eclipse/1617067833466601/', 'https://www.facebook.com/watch?v=1617067833466601'],
      ['https://www.facebook.com/watch/', null],
    ]) {
      const page = await open(browser, url, FB_WATCH_BARE_DOM);
      expect(`${url}: unlinked first player falls back to the URL`, await href(page), want);
      await page.evaluate(() => document.getElementById('f1').scrollIntoView({ block: 'start' }));
      await nudge(page);
      await page.waitForTimeout(400);
      expect(`${url}: feed video still uses its own link`, await href(page), 'https://www.facebook.com/watch?v=3673357206413170');
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.facebook.com/watch/?v=1783624479332638', PLAIN);
      const st = await state(page);
      expect('watch page with no video: no bar', st.barCount, 0);
      await page.close();
    }

    console.log('Speed slider drives the video:');
    {
      const page = await open(browser, 'https://www.youtube.com/watch?v=abc123', WATCH_DOM);
      const rate = await page.evaluate(() => {
        const slider = document.querySelector('#youtube-open-short-speed input[type="range"]');
        slider.value = '1.5';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        return {
          playbackRate: document.querySelector('video.html5-main-video').playbackRate,
          readout: document.querySelector('.youtube-open-short-speed-readout').textContent,
        };
      });
      expect('slider at 1.5 sets playbackRate', rate.playbackRate, 1.5);
      expect('readout follows the slider', rate.readout, '1.50\u00d7');

      const slow = await page.evaluate(() => {
        const slider = document.querySelector('#youtube-open-short-speed input[type="range"]');
        slider.value = slider.min;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        return {
          min: slider.min,
          playbackRate: document.querySelector('video.html5-main-video').playbackRate,
          readout: document.querySelector('.youtube-open-short-speed-readout').textContent,
        };
      });
      expect('slider minimum is 0.5', slow.min, '0.5');
      expect('slow motion reaches 0.5x', slow.playbackRate, 0.5);
      expect('readout shows 0.50\u00d7', slow.readout, '0.50\u00d7');

      // Two decimals at a fixed width: the slider must not shift under the pointer.
      const widths = await page.evaluate(() => {
        const slider = document.querySelector('#youtube-open-short-speed input[type="range"]');
        const readout = document.querySelector('.youtube-open-short-speed-readout');
        return ['1', '1.55', '2'].map((v) => {
          slider.value = v;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
          return { text: readout.textContent, readout: readout.getBoundingClientRect().width, slider: slider.getBoundingClientRect().left };
        });
      });
      expect('readout texts', widths.map((w) => w.text), ['1.00\u00d7', '1.55\u00d7', '2.00\u00d7']);
      expect('readout width and slider position never change', new Set(widths.map((w) => `${w.readout}@${w.slider}`)).size, 1);
      await page.close();
    }

    console.log('Seek controls:');
    {
      // The panel: grip · Open · mute · speed · layout · collapse, then the seek
      // buttons, then the scrubber.
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM);
      const layout = await page.evaluate(() => {
        const rect = (el) => (typeof el === 'string' ? document.getElementById(el) : el).getBoundingClientRect();
        const bar = rect(document.querySelector('.youtube-open-short-floating'));
        const firstRow = ['grip', 'button', 'mute', 'speed', 'layout', 'toggle'].map((id) => rect(`youtube-open-short-${id}`));
        const seekRow = rect(document.querySelector('.youtube-open-short-seek-row'));
        const scrubRow = rect(document.querySelector('.youtube-open-short-scrub-row'));
        const toggle = rect('youtube-open-short-toggle');
        const middle = (r) => r.top + r.height / 2;
        return {
          firstRowLevel: firstRow.every((r) => Math.abs(middle(r) - middle(firstRow[0])) <= 1),
          firstRowInOrder: firstRow.every((r, i) => i === 0 || r.left >= firstRow[i - 1].right),
          collapseAtEnd: Math.round(bar.right - toggle.right),
          rows: seekRow.top >= firstRow[0].bottom && scrubRow.top >= seekRow.bottom,
          // The bar is as wide as its first row (or the 252px floor), not the rows summed.
          barWidth: Math.round(bar.width),
          firstRowWidth: Math.round(toggle.right - firstRow[0].left) + 16,
          seekFillsRow: Math.round(seekRow.width) === Math.round(bar.width) - 16,
          height: Math.round(bar.height),
        };
      });
      console.log('       layout', JSON.stringify(layout));
      expect('shorts: first row is level and in order', { level: layout.firstRowLevel, order: layout.firstRowInOrder }, { level: true, order: true });
      expect('shorts: collapse button ends the first row', layout.collapseAtEnd, 8);
      expect('shorts: seek buttons, then scrubber, below it', layout.rows, true);
      expect('shorts: bar width follows the first row', layout.barWidth, Math.max(252, layout.firstRowWidth));
      expect('shorts: seek row fills the bar', layout.seekFillsRow, true);
      expect('shorts: three compact rows', layout.height, 101);
      await page.close();
    }
    {
      // A feed has no Open button; the bar still leaves room for all seven seek buttons.
      const page = await open(browser, 'https://www.instagram.com/', FEED_DOM);
      const fit = await page.evaluate(() => {
        const row = document.querySelector('.youtube-open-short-seek-row');
        const buttons = [...row.children].map((b) => b.getBoundingClientRect());
        const r = row.getBoundingClientRect();
        return {
          inside: buttons.every((b) => b.left >= r.left - 0.5 && b.right <= r.right + 0.5),
          apart: buttons.every((b, i) => i === 0 || b.left >= buttons[i - 1].right),
          barWidth: Math.round(document.querySelector('.youtube-open-short-floating').getBoundingClientRect().width),
        };
      });
      expect('feed: all seven seek buttons fit the 252px floor', fit, { inside: true, apart: true, barWidth: 252 });
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      // Stub videos carry no media; give each one a duration and a settable position.
      await page.evaluate(() => {
        for (const v of document.querySelectorAll('video')) {
          let t = 0;
          Object.defineProperty(v, 'duration', { get: () => 125 });
          Object.defineProperty(v, 'currentTime', {
            get: () => t,
            set: (x) => {
              t = x;
              v.dispatchEvent(new Event('timeupdate'));
            },
          });
          v.dispatchEvent(new Event('durationchange'));
        }
      });
      const read = () =>
        page.evaluate(() => {
          const slider = document.querySelector('#youtube-open-short-seek input[type="range"]');
          return {
            t: document.getElementById('v1').currentTime,
            readout: [...document.querySelectorAll('.youtube-open-short-seek-readout')].map((r) => r.textContent).join(' / '),
            max: slider.max,
            disabled: slider.disabled,
          };
        });
      const click = (step) =>
        page.evaluate((s) => document.querySelector(`.youtube-open-short-seek-button[data-step="${s}"]`).click(), step);

      expect('scrubber spans the duration', await read(), { t: 0, readout: '0:00 / 2:05', max: '125', disabled: false });
      await click(10);
      await click(5);
      await click(-1);
      expect('+10 +5 -1 lands at 14s', (await read()).t, 14);
      expect('readout follows', (await read()).readout, '0:14 / 2:05');
      await click(-10);
      await click(-10);
      expect('seeking back clamps at 0', (await read()).t, 0);
      await page.evaluate(() => {
        document.getElementById('v1').currentTime = 122;
      });
      await click(10);
      expect('seeking forward clamps at the end', (await read()).t, 125);

      await page.evaluate(() => {
        const slider = document.querySelector('#youtube-open-short-seek input[type="range"]');
        slider.value = '60';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect('scrubber seeks', (await read()).t, 60);
      expect('played part of the track is shaded to the thumb', await page.evaluate(() =>
        document.querySelector('#youtube-open-short-seek input[type="range"]').style.getPropertyValue('--yos-progress')
      ), '48.00%');

      const leaked = await page.evaluate(() => {
        let hits = 0;
        document.addEventListener('click', () => hits++);
        document.querySelector('.youtube-open-short-seek-button[data-step="-10"]').click();
        return hits;
      });
      expect('clicks do not reach the page', leaked, 0);
      expect('...but still seek (60 -> 50)', (await read()).t, 50);

      const readoutAt = (t) =>
        page.evaluate((tt) => {
          document.getElementById('v1').currentTime = tt;
          const [current, duration] = document.querySelectorAll('.youtube-open-short-seek-readout');
          const slider = document.querySelector('#youtube-open-short-seek input[type="range"]');
          return { text: current.textContent, width: current.getBoundingClientRect().width, slider: slider.getBoundingClientRect().left };
        }, t);
      const nine = await readoutAt(599);
      const ten = await readoutAt(600);
      expect('time readout keeps its width from 9:59 to 10:00', { texts: [nine.text, ten.text], same: nine.width === ten.width && nine.slider === ten.slider }, { texts: ['9:59', '10:00'], same: true });
      await page.evaluate(() => {
        document.getElementById('v1').currentTime = 50;
      });

      await page.evaluate(() => window.scrollTo(0, 1180));
      await nudge(page);
      await page.waitForTimeout(400);
      await click(5);
      const after = await page.evaluate(() => ['v1', 'v2'].map((id) => document.getElementById(id).currentTime));
      expect('after scrolling, seek drives the next video', after, [50, 5]);
      await page.close();
    }
    {
      // No media loaded: nothing to scrub yet.
      const page = await open(browser, 'https://www.instagram.com/', FEED_DOM);
      const st = await page.evaluate(() => ({
        disabled: document.querySelector('#youtube-open-short-seek input[type="range"]').disabled,
        readout: [...document.querySelectorAll('.youtube-open-short-seek-readout')].map((r) => r.textContent).join(' / '),
      }));
      expect('unknown duration disables the scrubber', st, { disabled: true, readout: '0:00 / ' });

      const icons = await page.evaluate(() =>
        [...document.querySelectorAll('.youtube-open-short-seek-button')].map((b) => ({
          step: b.dataset.step,
          number: b.querySelector('svg text')?.textContent,
          // Forward mirrors the arrow; the number stays upright.
          mirrored: b.querySelector('svg g')?.getAttribute('transform') === 'matrix(-1 0 0 1 24 0)',
          numberMirrored: Boolean(b.querySelector('svg text')?.closest('[transform]')),
          label: b.getAttribute('aria-label'),
        }))
      );
      expect('seek buttons show their seconds in a circular arrow, labelled for tooltips', icons, [
        { step: '-10', number: '10', mirrored: false, numberMirrored: false, label: 'Back 10 seconds' },
        { step: '-5', number: '5', mirrored: false, numberMirrored: false, label: 'Back 5 seconds' },
        { step: '-1', number: '1', mirrored: false, numberMirrored: false, label: 'Back 1 second' },
        { step: '1', number: '1', mirrored: true, numberMirrored: false, label: 'Forward 1 second' },
        { step: '5', number: '5', mirrored: true, numberMirrored: false, label: 'Forward 5 seconds' },
        { step: '10', number: '10', mirrored: true, numberMirrored: false, label: 'Forward 10 seconds' },
      ]);
      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll('.youtube-open-short-seek-button, #youtube-open-short-play')].map((b) => {
          const r = b.getBoundingClientRect();
          return `${Math.round(r.width)}x${Math.round(r.height)}`;
        })
      );
      expect('seek and play buttons are 32px targets', [...new Set(sizes)], ['32x32']);
      await page.close();
    }

    console.log('Mute button:');
    {
      // FEED_DOM videos start muted, as autoplaying feed video does.
      const page = await open(browser, 'https://www.instagram.com/', FEED_DOM);
      const mute = () =>
        page.evaluate(() => {
          const b = document.getElementById('youtube-open-short-mute');
          const v = (id) => document.getElementById(id);
          return {
            pressed: b.getAttribute('aria-pressed'),
            label: b.getAttribute('aria-label'),
            v1: v('v1').muted,
            v2: v('v2').muted,
            v3: v('v3').muted,
          };
        });
      const scrollTo = async (y) => {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await nudge(page);
        await page.waitForTimeout(400);
      };

      expect('untouched until pressed', await mute(), { pressed: 'true', label: 'Unmute', v1: true, v2: true, v3: true });

      await page.evaluate(() => {
        document.getElementById('v1').volume = 0;
        document.getElementById('youtube-open-short-mute').click();
      });
      await page.waitForTimeout(50);
      expect('press unmutes the active video', await mute(), { pressed: 'false', label: 'Mute', v1: false, v2: true, v3: true });
      expect('unmuting at zero volume restores volume', await page.evaluate(() => document.getElementById('v1').volume), 1);

      await scrollTo(1180);
      expect('unmute carries to the next video', (await mute()).v2, false);

      // The site re-muting a freshly-active video is corrected.
      await page.evaluate(() => {
        document.getElementById('v2').muted = true;
      });
      await page.waitForTimeout(100);
      expect('a site reset right after switching is undone', (await mute()).v2, false);

      // Later, a change is the user tapping the site's own control, and is adopted.
      await page.waitForTimeout(1600);
      await page.evaluate(() => {
        document.getElementById('v2').muted = true;
        document.getElementById('v3').muted = false;
      });
      await page.waitForTimeout(100);
      const adopted = await mute();
      expect('native mute is adopted, not fought', { v2: adopted.v2, pressed: adopted.pressed }, { v2: true, pressed: 'true' });
      await scrollTo(2360);
      expect('the adopted choice carries on', (await mute()).v3, true);

      // Long after v3 became active, a loop restarts it and the site re-applies its own
      // sound setting; the user's choice must survive every way a loop can show up.
      await page.evaluate(() => document.getElementById('youtube-open-short-mute').click());
      for (const how of ['seeking', 'play', 'wrap']) {
        // Outlast the previous grace window, so each kind of loop has to be detected itself.
        await page.waitForTimeout(1600);
        await page.evaluate((kind) => {
          const v = document.getElementById('v3');
          if (kind === 'wrap') {
            // Playhead jumps from near the end back to the start between timeupdates.
            let t = 12;
            Object.defineProperty(v, 'currentTime', { configurable: true, get: () => t, set: (x) => { t = x; } });
            v.dispatchEvent(new Event('timeupdate'));
            t = 0.1;
            v.dispatchEvent(new Event('timeupdate'));
          } else {
            v.dispatchEvent(new Event(kind));
          }
          v.muted = true; // the site's reset as the loop starts
        }, how);
        await page.waitForTimeout(100);
        const st = await mute();
        expect(`loop via ${how} keeps the chosen unmute`, { v3: st.v3, pressed: st.pressed }, { v3: false, pressed: 'false' });
      }

      const leaked = await page.evaluate(() => {
        let hits = 0;
        document.addEventListener('click', () => hits++);
        document.getElementById('youtube-open-short-mute').click();
        return hits;
      });
      expect('clicks do not reach the page', leaked, 0);
      await page.close();
    }

    console.log('Mute through the site\'s own control:');
    {
      // Two reels, each with its own Instagram-style mute toggle (a role=button inside
      // the volume slider). Like the real sites, a toggle changes its video's sound a
      // moment after the click and keeps the site's own idea of muted in data-site-muted.
      const NATIVE_DOM = `<body style="background:#111;margin:0">
        ${['a', 'b']
          .map(
            (id) => `<div class="reel" style="height:760px"><div><div>
              <video id="${id}" style="width:400px;height:700px;display:block" muted></video>
              <div role="slider"><div><div role="button" id="native-${id}" data-site-muted="true" data-clicks="0"></div></div></div>
            </div></div></div>`
          )
          .join('')}
        <script>
          for (const b of document.querySelectorAll('[id^=native-]')) {
            b.addEventListener('click', () => {
              if (b.dataset.broken) return;
              b.dataset.clicks = String(Number(b.dataset.clicks) + 1);
              const muted = b.dataset.siteMuted !== 'true';
              b.dataset.siteMuted = String(muted);
              setTimeout(() => { document.getElementById(b.id.slice(7)).muted = muted; }, 30);
            });
          }
        </script>
      </body>`;
      const page = await open(browser, 'https://www.instagram.com/reels/', NATIVE_DOM);
      const st = () =>
        page.evaluate(() => {
          const one = (id) => ({
            muted: document.getElementById(id).muted,
            site: document.getElementById(`native-${id}`).dataset.siteMuted === 'true',
            clicks: Number(document.getElementById(`native-${id}`).dataset.clicks),
          });
          return { a: one('a'), b: one('b'), pressed: document.getElementById('youtube-open-short-mute').getAttribute('aria-pressed') };
        });
      const press = () => page.evaluate(() => document.getElementById('youtube-open-short-mute').click());

      await press();
      await page.waitForTimeout(400);
      expect('unmute presses the active reel\'s own toggle, not its neighbour\'s', await st(), {
        a: { muted: false, site: false, clicks: 1 },
        b: { muted: true, site: true, clicks: 0 },
        pressed: 'false',
      });

      // The site re-applying its own state (as on a loop) now agrees with the user.
      await page.waitForTimeout(1600);
      await page.evaluate(() => {
        const v = document.getElementById('a');
        v.muted = document.getElementById('native-a').dataset.siteMuted === 'true';
      });
      await page.waitForTimeout(100);
      expect('site re-applying its own state keeps the sound on', (await st()).a, { muted: false, site: false, clicks: 1 });

      await press();
      await page.waitForTimeout(400);
      expect('muting goes through the site too', (await st()).a, { muted: true, site: true, clicks: 2 });

      // A toggle that doesn't respond: fall back to setting muted directly.
      await page.evaluate(() => {
        document.getElementById('native-a').dataset.broken = '1';
      });
      await press();
      await page.waitForTimeout(400);
      const broken = await st();
      expect('unresponsive site toggle falls back to muted directly', { muted: broken.a.muted, pressed: broken.pressed }, { muted: false, pressed: 'false' });
      await page.close();
    }

    console.log('Play/pause button:');
    {
      const page = await open(browser, 'https://www.facebook.com/', FEED_DOM);
      // Stub videos carry no media to play; stand in for play()/pause() and their events.
      await page.evaluate(() => {
        for (const v of document.querySelectorAll('video')) {
          let paused = true;
          let ended = false;
          Object.defineProperty(v, 'paused', { get: () => paused });
          Object.defineProperty(v, 'ended', { get: () => ended });
          v.play = () => {
            paused = false;
            ended = false;
            v.dispatchEvent(new Event('play'));
            return Promise.resolve();
          };
          v.pause = () => {
            paused = true;
            v.dispatchEvent(new Event('pause'));
          };
          v.finish = () => {
            paused = true;
            ended = true;
            v.dispatchEvent(new Event('ended'));
          };
        }
      });
      const play = () =>
        page.evaluate(() => {
          const b = document.getElementById('youtube-open-short-play');
          return {
            label: b.getAttribute('aria-label'),
            state: b.dataset.state,
            v1: document.getElementById('v1').paused,
            v2: document.getElementById('v2').paused,
          };
        });
      const press = () => page.evaluate(() => document.getElementById('youtube-open-short-play').click());

      const row = await page.evaluate(() =>
        [...document.querySelector('.youtube-open-short-seek-row').children].map((c) => c.id || c.dataset.step)
      );
      expect('play sits between the back and forward buttons', row, ['-10', '-5', '-1', 'youtube-open-short-play', '1', '5', '10']);
      expect('starts on Play for a paused video', await play(), { label: 'Play', state: 'paused', v1: true, v2: true });
      await press();
      expect('press plays the active video only', await play(), { label: 'Pause', state: 'playing', v1: false, v2: true });
      await press();
      expect('press again pauses it', await play(), { label: 'Play', state: 'paused', v1: true, v2: true });

      await page.evaluate(() => document.getElementById('v1').play());
      expect('follows the site starting playback', (await play()).state, 'playing');
      await page.evaluate(() => document.getElementById('v1').finish());
      expect('shows Replay once the video ends', await play(), { label: 'Replay', state: 'ended', v1: true, v2: true });
      await page.evaluate(() => {
        document.getElementById('v1').currentTime = 0.5; // pretend it got somewhere first
      });
      await press();
      const replayed = await play();
      expect('replay plays it again', replayed.state, 'playing');

      // The next video autoplays or not as the site decides; the button just follows it.
      await page.evaluate(() => window.scrollTo(0, 1180));
      await nudge(page);
      await page.waitForTimeout(400);
      expect('follows the newly active video', await play(), { label: 'Play', state: 'paused', v1: false, v2: true });

      const leaked = await page.evaluate(() => {
        let hits = 0;
        document.addEventListener('click', () => hits++);
        document.getElementById('youtube-open-short-play').click();
        return hits;
      });
      expect('clicks do not reach the page', leaked, 0);
      await page.close();
    }

    console.log('Moving the bar:');
    {
      // Stands in for chrome.storage.local, already holding a spot for another site.
      const STORAGE = `window.__store = { barPositions: { 'www.facebook.com': { top: '1px', left: '1px', right: 'auto', bottom: 'auto' } } };
        window.chrome = { storage: { local: {
          get: async (key) => ({ [key]: window.__store[key] }),
          set: async (items) => { Object.assign(window.__store, JSON.parse(JSON.stringify(items))); },
        } } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORAGE);
      const bar = () =>
        page.evaluate(() => {
          const el = document.querySelector('.youtube-open-short-floating');
          const r = el.getBoundingClientRect();
          const root = document.documentElement;
          return {
            left: Math.round(r.left),
            top: Math.round(r.top),
            right: Math.round(root.clientWidth - r.right),
            bottom: Math.round(root.clientHeight - r.bottom),
          };
        });
      const gripCentre = () =>
        page.evaluate(() => {
          const r = document.getElementById('youtube-open-short-grip').getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
      const dragBy = async (dx, dy) => {
        const g = await gripCentre();
        await page.mouse.move(g.x, g.y);
        await page.mouse.down();
        await page.mouse.move(g.x + dx, g.y + dy, { steps: 5 });
        await page.mouse.up();
      };
      const saved = () => page.evaluate(() => window.__store.barPositions);

      const start = await bar();
      expect('another site\'s saved spot is not used here', { top: start.top, right: start.right }, { top: 72, right: 24 });

      await dragBy(-200, 300);
      const moved = await bar();
      expect('dragging moves the bar with the pointer', { dx: moved.left - start.left, dy: moved.top - start.top }, { dx: -200, dy: 300 });
      expect('saved against the nearest edges, for this site only', await saved(), {
        'www.facebook.com': { top: '1px', left: '1px', right: 'auto', bottom: 'auto' },
        'www.youtube.com': { top: 'auto', right: `${moved.right}px`, bottom: `${moved.bottom}px`, left: 'auto' },
      });

      await nudge(page);
      await page.waitForTimeout(200);
      expect('a re-render keeps the moved spot', await bar(), moved);

      await dragBy(-5000, 5000);
      const clamped = await bar();
      expect('dragging off screen stops at the edge', { left: clamped.left, bottom: clamped.bottom }, { left: 0, bottom: 0 });

      await page.focus('#youtube-open-short-grip');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowUp');
      const nudged = await bar();
      expect('arrow keys nudge it', { left: nudged.left, bottom: nudged.bottom }, { left: 10, bottom: 10 });

      const leaked = await page.evaluate(() => {
        let hits = 0;
        document.addEventListener('click', () => hits++);
        document.getElementById('youtube-open-short-grip').click();
        return hits;
      });
      expect('clicks on the grip do not reach the page', leaked, 0);

      const g = await gripCentre();
      await page.mouse.dblclick(g.x, g.y);
      await page.waitForTimeout(50);
      expect('double-click puts it back', await bar(), start);
      expect('...and forgets this site\'s spot', Object.keys(await saved()), ['www.facebook.com']);
      await page.close();
    }
    {
      // A spot saved earlier is where the bar first appears.
      const STORAGE = `window.chrome = { storage: { local: {
          get: async () => ({ barPositions: { 'www.youtube.com': { top: 'auto', right: 'auto', bottom: '40px', left: '30px' } } }),
          set: async () => {},
        } } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORAGE);
      const spot = await page.evaluate(() => {
        const r = document.querySelector('.youtube-open-short-floating').getBoundingClientRect();
        return { left: Math.round(r.left), bottom: Math.round(document.documentElement.clientHeight - r.bottom) };
      });
      expect('opens where it was left', spot, { left: 30, bottom: 40 });
      await page.close();
    }

    console.log('Collapsing the bar:');
    {
      // Stands in for chrome.storage.local, already holding a state for another site.
      const STORAGE = `window.__store = { barStates: { 'www.facebook.com': { collapsed: true } } };
        window.chrome = { storage: { local: {
          get: async (key) => ({ [key]: window.__store[key] }),
          set: async (items) => { Object.assign(window.__store, JSON.parse(JSON.stringify(items))); },
        } } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORAGE);
      const look = () =>
        page.evaluate(() => {
          const shown = (el) => Boolean(el && el.getClientRects().length && getComputedStyle(el).display !== 'none');
          const bar = document.querySelector('.youtube-open-short-floating');
          const toggle = document.getElementById('youtube-open-short-toggle');
          const open = document.getElementById('youtube-open-short-button');
          return {
            shown: [...bar.children].filter(shown).map((c) => c.id),
            label: shown(document.querySelector('.youtube-open-short-label')),
            href: open?.href ?? null,
            openWidth: Math.round(open.getBoundingClientRect().width),
            toggle: { label: toggle.getAttribute('aria-label'), expanded: toggle.getAttribute('aria-expanded') },
          };
        });
      const press = () => page.evaluate(() => document.getElementById('youtube-open-short-toggle').click());
      const saved = () => page.evaluate(() => window.__store.barStates);
      const EXPANDED = ['youtube-open-short-grip', 'youtube-open-short-button', 'youtube-open-short-mute', 'youtube-open-short-speed', 'youtube-open-short-layout', 'youtube-open-short-toggle', 'youtube-open-short-seek'];
      const PILL = ['youtube-open-short-grip', 'youtube-open-short-button', 'youtube-open-short-toggle'];

      const start = await look();
      expect('starts expanded (another site\'s state is not used here)', start.shown, EXPANDED);
      expect('toggle offers to collapse', start.toggle, { label: 'Collapse controls', expanded: 'true' });

      await press();
      const pill = await look();
      expect('collapsed: grip, Open and expand only', pill.shown, PILL);
      expect('collapsed: Open loses its label but keeps its link', { label: pill.label, href: pill.href, openWidth: pill.openWidth }, { label: false, href: 'https://www.youtube.com/watch?v=abc123', openWidth: 28 });
      expect('toggle offers to expand', pill.toggle, { label: 'Expand controls', expanded: 'false' });
      expect('saved for this site only', await saved(), { 'www.facebook.com': { collapsed: true }, 'www.youtube.com': { collapsed: true, layout: 'panel' } });

      await nudge(page);
      await page.waitForTimeout(200);
      expect('a re-render keeps it collapsed', (await look()).shown, PILL);
      await page.evaluate(() => history.pushState({}, '', '/shorts/xyz789'));
      await nudge(page);
      await page.waitForTimeout(400);
      const next = await look();
      expect('the next short stays collapsed', { shown: next.shown, href: next.href }, { shown: PILL, href: 'https://www.youtube.com/watch?v=xyz789' });

      const leaked = await page.evaluate(() => {
        let hits = 0;
        document.addEventListener('click', () => hits++);
        document.getElementById('youtube-open-short-toggle').click();
        return hits;
      });
      expect('clicks on the toggle do not reach the page', leaked, 0);
      const back = await look();
      expect('expand brings everything back', { shown: back.shown, label: back.label }, { shown: EXPANDED, label: true });
      expect('...and forgets this site\'s state', await saved(), { 'www.facebook.com': { collapsed: true } });
      await page.close();
    }
    {
      // A site saved collapsed opens collapsed, without showing the full bar first.
      const STORAGE = `window.chrome = { storage: { local: {
          get: async (key) => ({ [key]: key === 'barStates' ? { 'www.instagram.com': { collapsed: true } } : undefined }),
          set: async () => {},
        } } };`;
      const page = await open(browser, 'https://www.instagram.com/', FEED_DOM, STORAGE);
      const shown = await page.evaluate(() =>
        [...document.querySelector('.youtube-open-short-floating').children]
          .filter((c) => c.getClientRects().length)
          .map((c) => c.id)
      );
      expect('feed saved collapsed: grip and expand only', shown, ['youtube-open-short-grip', 'youtube-open-short-toggle']);
      await page.close();
    }
    {
      // Nothing to collapse when the bar holds only the Open button.
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', PLAIN);
      const toggleShown = await page.evaluate(() => document.getElementById('youtube-open-short-toggle').getClientRects().length > 0);
      expect('Open-only bar: no collapse button', toggleShown, false);
      await page.close();
    }

    console.log('One-row strip:');
    {
      const STORAGE = `window.__store = {};
        window.chrome = { storage: { local: {
          get: async (key) => ({ [key]: window.__store[key] }),
          set: async (items) => { Object.assign(window.__store, JSON.parse(JSON.stringify(items))); },
        } } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORAGE);
      const look = () =>
        page.evaluate(() => {
          const shown = (el) => Boolean(el && el.getClientRects().length && getComputedStyle(el).display !== 'none');
          const bar = document.querySelector('.youtube-open-short-floating');
          const b = bar.getBoundingClientRect();
          const parts = ['grip', 'button', 'mute', 'seek', 'speed', 'layout', 'toggle'].map((id) => document.getElementById(`youtube-open-short-${id}`).getBoundingClientRect());
          const middle = (r) => r.top + r.height / 2;
          const layoutButton = document.getElementById('youtube-open-short-layout');
          return {
            oneRow: parts.every((r) => Math.abs(middle(r) - middle(parts[0])) <= 1),
            inOrder: parts.every((r, i) => i === 0 || r.left >= parts[i - 1].right),
            seekButtons: [...document.querySelectorAll('.youtube-open-short-seek-button')].filter(shown).length,
            height: Math.round(b.height),
            width: Math.round(b.width),
            onScreen: b.left >= 0 && b.right <= document.documentElement.clientWidth,
            layoutButton: shown(layoutButton) ? layoutButton.getAttribute('aria-label') : null,
          };
        });
      const pressLayout = () => page.evaluate(() => document.getElementById('youtube-open-short-layout').click());
      const saved = () => page.evaluate(() => window.__store.barStates);

      expect('panel offers the one-row strip', (await look()).layoutButton, 'Switch to one row');
      await pressLayout();
      const strip = await look();
      console.log('       strip', JSON.stringify(strip));
      expect('strip: one row, grip · Open · mute · seek · speed · layout · collapse', { oneRow: strip.oneRow, inOrder: strip.inOrder }, { oneRow: true, inOrder: true });
      expect('strip: keeps all six seek buttons', strip.seekButtons, 6);
      expect('strip: one 44px row, on screen', { height: strip.height, onScreen: strip.onScreen }, { height: 44, onScreen: true });
      expect('strip: offers the panel back', strip.layoutButton, 'Switch to panel');
      expect('strip: saved for this site', await saved(), { 'www.youtube.com': { collapsed: false, layout: 'strip' } });

      await nudge(page);
      await page.waitForTimeout(200);
      expect('a re-render keeps the strip', (await look()).oneRow, true);

      await page.evaluate(() => document.getElementById('youtube-open-short-toggle').click());
      const pill = await page.evaluate(() =>
        [...document.querySelector('.youtube-open-short-floating').children].filter((c) => c.getClientRects().length).map((c) => c.id)
      );
      expect('collapsing the strip gives the same pill', pill, ['youtube-open-short-grip', 'youtube-open-short-button', 'youtube-open-short-toggle']);
      await page.evaluate(() => document.getElementById('youtube-open-short-toggle').click());
      expect('expanding brings the strip back', (await look()).oneRow, true);

      await page.setViewportSize({ width: 900, height: 720 });
      await page.waitForTimeout(200);
      const narrow = await look();
      expect('narrow window: falls back to the panel, without the layout button', { oneRow: narrow.oneRow, layoutButton: narrow.layoutButton, seekButtons: narrow.seekButtons }, { oneRow: false, layoutButton: null, seekButtons: 6 });
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.waitForTimeout(200);

      await pressLayout();
      const panel = await look();
      expect('back to the panel', { oneRow: panel.oneRow, height: panel.height }, { oneRow: false, height: 101 });
      expect('...and the site\'s entry is gone', await saved(), {});
      await page.close();
    }
    {
      // A bar put near the right edge, anchored left, would run off screen as a strip.
      const STORAGE = `window.__store = { barPositions: { 'www.youtube.com': { top: '72px', left: '900px', right: 'auto', bottom: 'auto' } } };
        window.chrome = { storage: { local: {
          get: async (key) => ({ [key]: window.__store[key] }),
          set: async (items) => { Object.assign(window.__store, JSON.parse(JSON.stringify(items))); },
        } } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORAGE);
      await page.evaluate(() => document.getElementById('youtube-open-short-layout').click());
      const spot = await page.evaluate(() => {
        const r = document.querySelector('.youtube-open-short-floating').getBoundingClientRect();
        return { right: Math.round(document.documentElement.clientWidth - r.right), top: Math.round(r.top) };
      });
      expect('switching to the strip pulls it back on screen', spot, { right: 0, top: 72 });
      expect('...and saves the new spot', (await page.evaluate(() => window.__store.barPositions['www.youtube.com'])).right, '0px');
      await page.close();
    }

    console.log('Open label setting:');
    {
      // Stands in for chrome.storage.sync with the label turned off on the Options page.
      const STORED = `window.chrome = { storage: {
          sync: { get: async (key) => (key === 'showOpenLabel' ? { showOpenLabel: false } : {}) },
          onChanged: { addListener: (fn) => { window.__onStorageChanged = fn; } },
        } };`;
      const page = await open(browser, 'https://www.youtube.com/shorts/abc123', SHORTS_PLAYER_DOM, STORED);
      const look = () =>
        page.evaluate(() => {
          const open = document.getElementById('youtube-open-short-button');
          const label = open.querySelector('.youtube-open-short-label');
          return {
            label: label.getClientRects().length > 0,
            width: Math.round(open.getBoundingClientRect().width),
            name: open.getAttribute('aria-label'),
            href: open.href,
          };
        });
      expect('label off: Open is a 28px icon that still names its action', await look(), {
        label: false,
        width: 28,
        name: 'Open as regular video in new tab',
        href: 'https://www.youtube.com/watch?v=abc123',
      });
      await page.evaluate(() => window.__onStorageChanged({ showOpenLabel: { newValue: true } }, 'sync'));
      expect('turning it back on applies without a reload', (await look()).label, true);
      await page.close();
    }

    console.log('Default speed from Options:');
    {
      // Stands in for chrome.storage.sync holding a speed saved on the Options page.
      const STORED = `window.chrome = { storage: { sync: { get: async () => ({ defaultSpeed: 1.5 }) } } };`;
      const page = await open(browser, 'https://www.youtube.com/watch?v=abc123', WATCH_DOM, STORED);
      const got = await page.evaluate(() => ({
        playbackRate: document.querySelector('video.html5-main-video').playbackRate,
        readout: document.querySelector('.youtube-open-short-speed-readout').textContent,
        ticks: [...document.querySelectorAll('.youtube-open-short-speed-tick')].map((el) =>
          el.classList.contains('youtube-open-short-speed-tick--unity') ? 'unity' : el.classList.contains('youtube-open-short-speed-tick--major') ? 'major' : 'quarter'
        ),
      }));
      expect('video starts at the saved default', got.playbackRate, 1.5);
      expect('readout starts at the saved default', got.readout, '1.50\u00d7');
      expect('ticks every 0.25\u00d7: 1\u00d7 tallest, then each half', got.ticks, ['major', 'quarter', 'unity', 'quarter', 'major', 'quarter', 'major']);
      await page.close();
    }
    {
      const page = await open(browser, 'https://www.youtube.com/watch?v=abc123', WATCH_DOM);
      const readout = await page.evaluate(
        () => document.querySelector('.youtube-open-short-speed-readout').textContent
      );
      expect('no storage available falls back to 1\u00d7', readout, '1.00\u00d7');
      await page.close();
    }

    console.log('URL lagging behind the DOM (pageSelectors + fallback):');
    for (const [url, body, want, label] of [
      ['https://www.youtube.com/', SHORTS_DOM, 'https://www.youtube.com/watch?v=FROMLINK9', 'id recovered from the active reel link'],
      ['https://www.youtube.com/', '<body><div id="shorts-player"></div></body>', null, 'shorts DOM but no resolvable id'],
      ['https://example.com/', SHORTS_DOM, null, 'unconfigured host is never touched'],
      ['https://www.youtube.com/shorts/URLWINS1', SHORTS_DOM, 'https://www.youtube.com/watch?v=URLWINS1', 'URL wins over stale DOM'],
    ]) {
      const page = await open(browser, url, body);
      expect(label, await href(page), want);
      await page.close();
    }
  } finally {
    await browser.close();
  }

  if (failures) {
    console.error(`\nFAIL: ${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\nPASS: all mount checks passed');
}

main();
