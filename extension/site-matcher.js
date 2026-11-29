/**
 * Pure URL matching for the entries in sites.config.js.
 * No DOM access, so scripts/test-url-config.mjs can exercise it directly in Node.
 */
(function () {
  'use strict';

  const regexCache = new Map();

  function toRegExp(pattern) {
    let re = regexCache.get(pattern);
    if (!re) {
      re = new RegExp(pattern, 'i');
      regexCache.set(pattern, re);
    }
    return re;
  }

  function parseUrl(url) {
    try {
      return new URL(url);
    } catch (_) {
      return null;
    }
  }

  /** A host matches its own name and any subdomain of it. */
  function hostMatches(hostname, hosts) {
    if (!hostname || !Array.isArray(hosts)) return false;
    const h = hostname.toLowerCase();
    return hosts.some((host) => {
      const candidate = String(host).toLowerCase();
      return h === candidate || h.endsWith(`.${candidate}`);
    });
  }

  /** The part of the URL that `match` patterns are tested against. */
  function matchPath(parsed) {
    return `${parsed.pathname}${parsed.search}`;
  }

  function execEntry(url, entry) {
    if (!entry || !entry.match) return null;
    const parsed = parseUrl(url);
    if (!parsed || !hostMatches(parsed.hostname, entry.hosts)) return null;
    return toRegExp(entry.match).exec(matchPath(parsed));
  }

  /** First entry whose host and URL pattern both match, else null. */
  function findEntry(url, entries) {
    if (!Array.isArray(entries)) return null;
    for (const entry of entries) {
      if (execEntry(url, entry)) return entry;
    }
    return null;
  }

  /** Fill `$1..$9` from `groups`; null when the template names a group that is not there. */
  function expand(template, groups) {
    let missing = false;
    const out = String(template).replace(/\$([1-9])/g, (whole, index) => {
      const value = groups[Number(index)];
      if (value === undefined) {
        missing = true;
        return whole;
      }
      return encodeURIComponent(value);
    });
    return missing ? null : out;
  }

  /** Resolve `url` to the entry's target URL, or null when it does not match. */
  function resolveTarget(url, entry) {
    const match = execEntry(url, entry);
    if (!match) return null;
    return expand(entry.target, match);
  }

  /**
   * Same as resolveTarget but for an arbitrary href, which may be relative and
   * therefore carry no host of its own.
   */
  function resolveFromHref(href, entry, base) {
    if (!href) return null;
    let absolute = href;
    try {
      absolute = new URL(href, base || undefined).href;
    } catch (_) {
      return null;
    }
    return resolveTarget(absolute, entry);
  }

  /**
   * Target for a link found beside the active video, run through the entry's
   * `activeVideoLink.match` rather than its page `match`. Also used on the page URL
   * itself, for the page's own player. Null when `href` is not a link to a video.
   */
  function resolveLink(href, entry, base) {
    const pattern = entry && entry.activeVideoLink && entry.activeVideoLink.match;
    if (!pattern || !entry.target) return null;
    // A bare "#" (a button styled as a link) would otherwise resolve to the page itself.
    href = String(href || '').trim();
    if (!href || href.startsWith('#')) return null;
    let parsed;
    try {
      parsed = new URL(href, base || undefined);
    } catch (_) {
      return null;
    }
    if (!hostMatches(parsed.hostname, entry.hosts)) return null;
    const match = toRegExp(pattern).exec(matchPath(parsed));
    return match ? expand(entry.target, match) : null;
  }

  globalThis.OpenShortMatcher = {
    hostMatches,
    findEntry,
    resolveTarget,
    resolveFromHref,
    resolveLink,
  };
})();
