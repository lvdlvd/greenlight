// Greenlight - Content Script

const GL_DEBUG = false;
const gl = (...args) => GL_DEBUG && console.log('[Greenlight]', ...args);

let approvedChannels = {};
let filteringEnabled = true;
let observer = null;

// ─── Bootstrap ────────────────────────────────────────────────────────────────

chrome.storage.sync.get(['approvedChannels', 'filteringEnabled'], (result) => {
  approvedChannels = result.approvedChannels || {};
  filteringEnabled = result.filteringEnabled !== false;
  gl('Loaded approved channels:', Object.keys(approvedChannels).length, '| filtering:', filteringEnabled);
  init();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.approvedChannels) {
    approvedChannels = changes.approvedChannels.newValue || {};
    gl('Storage updated, now approved:', Object.keys(approvedChannels).length);
    if (filteringEnabled) filterAll();
    injectGreenlightButton();
  }
  if (changes.filteringEnabled) {
    filteringEnabled = changes.filteringEnabled.newValue !== false;
    gl('filteringEnabled changed to:', filteringEnabled);
    if (filteringEnabled) { filterAll(); } else { showAll(); }
  }
});

// ─── Channel ID extraction ────────────────────────────────────────────────────

function getChannelIdFromUrl(url) {
  if (!url) return null;
  // /channel/UCxxxx
  const m = url.match(/\/channel\/(UC[\w-]+)/);
  if (m) return m[1];
  // /@handle — YouTube now uses these in the DOM instead of /channel/ URLs
  const h = url.match(/\/@([\w.-]+)/);
  if (h) return '@' + h[1].toLowerCase();
  return null;
}

function getChannelIdFromElement(el) {
  const anchors = el.querySelectorAll('a[href]');
  for (const a of anchors) {
    const href = a.getAttribute('href') || '';
    const id = getChannelIdFromUrl(href);
    if (id) return id;
  }
  return null;
}

function getCurrentPageChannelInfo() {
  let channelId = null;
  let channelName = null;
  let channelAvatar = null;

  const isWatchPage   = location.pathname === '/watch';
  const isChannelPage = location.pathname.startsWith('/channel/') || location.pathname.startsWith('/@');

  // ── Channel page: scope to ytd-browse[page-subtype="channels"] ──
  // YouTube's SPA keeps multiple ytd-browse elements in the DOM simultaneously.
  // Scoping to the one with page-subtype="channels" gives us a clean subtree
  // with no stale nodes from other pages. URL is still used for the ID since
  // it's simpler and always correct.
  if (isChannelPage) {
    channelId = getChannelIdFromUrl(location.pathname);
    gl('channel page: id from URL:', channelId);

    const browsEl = document.querySelector('ytd-browse[page-subtype="channels"]');
    if (browsEl) {
      const nameEl =
        browsEl.querySelector('yt-page-header-renderer yt-dynamic-text-view-model') ||
        browsEl.querySelector('#page-header ytd-channel-name yt-formatted-string') ||
        browsEl.querySelector('ytd-channel-name yt-formatted-string') ||
        browsEl.querySelector('ytd-channel-name');
      if (nameEl) channelName = nameEl.textContent.trim();

      const avatarEl =
        browsEl.querySelector('yt-page-header-renderer #avatar img') ||
        browsEl.querySelector('#page-header #avatar img') ||
        browsEl.querySelector('yt-avatar-shape img') ||
        browsEl.querySelector('#avatar img');
      if (avatarEl) {
        channelAvatar = avatarEl.src;
        if (!channelName && avatarEl.alt) channelName = avatarEl.alt;
      }
    }

    // Fallback display name
    if (!channelName && channelId) channelName = channelId;

    gl('channel page result:', { channelId, channelName, channelAvatar: !!channelAvatar });
    return { channelId, channelName, channelAvatar };
  }

  // ── Watch page: scope all queries to ytd-watch-metadata to avoid stale SPA nodes ──
  if (isWatchPage) {
    const watchMeta = document.querySelector('ytd-watch-metadata') || document.querySelector('#primary');

    if (watchMeta) {
      const ownerAnchor =
        watchMeta.querySelector('ytd-video-owner-renderer > a') ||
        watchMeta.querySelector('ytd-video-owner-renderer a[href^="/@"]') ||
        watchMeta.querySelector('ytd-video-owner-renderer a[href^="/channel/"]');

      if (ownerAnchor) {
        channelId = getChannelIdFromUrl(ownerAnchor.getAttribute('href'));
        const avatarImg = watchMeta.querySelector('ytd-video-owner-renderer #avatar img, ytd-video-owner-renderer yt-img-shadow img');
        channelName = avatarImg?.getAttribute('alt') ||
          watchMeta.querySelector('ytd-video-owner-renderer #channel-name')?.textContent.trim() ||
          ownerAnchor.textContent.trim();
        channelAvatar = avatarImg?.src || null;
        gl('watch page ownerAnchor:', channelName, 'href:', ownerAnchor.getAttribute('href'), '→ id:', channelId);
      }
    }
  }

  gl('getCurrentPageChannelInfo result:', { channelId, channelName, channelAvatar: !!channelAvatar });
  return { channelId, channelName, channelAvatar };
}

// ─── Filtering ────────────────────────────────────────────────────────────────

function isShort(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'ytd-reel-shelf-renderer' || tag === 'ytd-shorts') return true;

  const links = el.querySelectorAll ? el.querySelectorAll('a[href]') : [];
  for (const link of links) {
    if ((link.getAttribute('href') || '').startsWith('/shorts/')) return true;
  }

  const overlay = el.querySelector &&
    el.querySelector('ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]');
  if (overlay) return true;

  const titleEl = el.querySelector && el.querySelector('#title, #title-text');
  if (titleEl && titleEl.textContent.trim().toLowerCase() === 'shorts') return true;

  return false;
}

function isApproved(el) {
  if (Object.keys(approvedChannels).length === 0) return true;
  const channelId = getChannelIdFromElement(el);
  if (!channelId) return true;
  return !!approvedChannels[channelId];
}

function filterElement(el) {
  if (!el || el.__glProcessed) return;
  el.__glProcessed = true;

  if (isShort(el)) {
    el.style.setProperty('display', 'none', 'important');
    el.__glHidden = 'short';
    return;
  }

  if (!isApproved(el)) {
    el.style.setProperty('display', 'none', 'important');
    el.__glHidden = 'unapproved';
  }
}

function resetElement(el) {
  if (!el) return;
  el.__glProcessed = false;
  el.__glHidden = null;
  el.style.removeProperty('display');
}

function showAll() {
  document.querySelectorAll('*').forEach(el => {
    if (el.__glHidden) {
      el.style.removeProperty('display');
      el.__glProcessed = false;
      el.__glHidden = null;
    }
  });
  gl('showAll: all content visible');
}

function filterAll() {
  if (!filteringEnabled) return;
  document.querySelectorAll('*').forEach(el => {
    if (el.__glProcessed) resetElement(el);
  });

  const selectors = [
    'ytd-compact-video-renderer', 'ytd-video-renderer', 'ytd-grid-video-renderer',
    'ytd-rich-item-renderer', 'ytd-reel-shelf-renderer', 'ytd-shelf-renderer',
    'ytd-rich-shelf-renderer', 'ytd-reel-item-renderer', 'ytd-shorts',
    '.ytp-endscreen-element', 'ytd-endscreen-video-renderer',
  ];

  let hidden = 0;
  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(el => {
      filterElement(el);
      if (el.__glHidden) hidden++;
    });
  });

  if (hidden > 0) gl(`filterAll: hid ${hidden} elements`);

  document.querySelectorAll('ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer').forEach(el => {
    const t = el.querySelector('.title, #title');
    if (t && t.textContent.trim().toLowerCase() === 'shorts') {
      el.style.setProperty('display', 'none', 'important');
    }
  });
}

// ─── Greenlight button ────────────────────────────────────────────────────────

let greenlightBtn = null;

function injectGreenlightButton() {
  const isWatchPage = location.pathname === '/watch';
  const isChannelPage = location.pathname.startsWith('/channel/') ||
    location.pathname.startsWith('/@');

  gl('injectGreenlightButton: path=', location.pathname, 'watch=', isWatchPage, 'channel=', isChannelPage);

  if (!isWatchPage && !isChannelPage) {
    document.getElementById('greenlight-btn')?.remove();
    greenlightBtn = null;
    return;
  }

  const { channelId, channelName, channelAvatar } = getCurrentPageChannelInfo();

  if (!channelId) {
    gl('No channelId found — button not injected. DOM selectors may need updating.');
    return;
  }

  // Remove any existing button
  document.getElementById('greenlight-btn')?.remove();
  greenlightBtn = null;

  const already = !!approvedChannels[channelId];
  gl('Injecting button for', channelId, '| already approved:', already);

  greenlightBtn = document.createElement('div');
  greenlightBtn.id = 'greenlight-btn';
  greenlightBtn.setAttribute('data-channel-id', channelId);
  greenlightBtn.innerHTML = already
    ? `<span class="gl-icon">✓</span><span class="gl-label">Greenlighted</span>`
    : `<span class="gl-icon">●</span><span class="gl-label">Greenlight this channel</span>`;
  greenlightBtn.className = already ? 'gl-approved' : 'gl-pending';

  greenlightBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();

    if (greenlightBtn.classList.contains('gl-approved')) {
      gl('Already approved, ignoring click');
      return;
    }

    gl('Saving channel:', channelId, channelName);

    // Optimistic UI update
    greenlightBtn.innerHTML = `<span class="gl-icon">✓</span><span class="gl-label">Greenlighted!</span>`;
    greenlightBtn.className = 'gl-approved';

    const entry = { name: channelName || 'Unknown Channel', avatar: channelAvatar || '', addedAt: Date.now() };
    approvedChannels[channelId] = entry;

    chrome.storage.sync.set({ approvedChannels }, () => {
      if (chrome.runtime.lastError) {
        gl('Storage write ERROR:', chrome.runtime.lastError.message);
        // Revert
        delete approvedChannels[channelId];
        greenlightBtn.innerHTML = `<span class="gl-icon">●</span><span class="gl-label">Greenlight this channel</span>`;
        greenlightBtn.className = 'gl-pending';
      } else {
        gl('Saved! Total approved:', Object.keys(approvedChannels).length);
      }
    });
  });

  // Scope injection to the correct page subtree to avoid SPA stale nodes
  const isWatchPage2  = location.pathname === '/watch';
  const isChannelPage2 = location.pathname.startsWith('/channel/') || location.pathname.startsWith('/@');

  // Root scope: channel pages use ytd-browse[page-subtype="channels"],
  // watch pages use ytd-watch-metadata or #primary
  const scopeEl = isChannelPage2
    ? document.querySelector('ytd-browse[page-subtype="channels"]')
    : (document.querySelector('ytd-watch-metadata') || document.querySelector('#primary'));

  const scope = scopeEl || document;

  const channelTargets = [
    'yt-page-header-renderer #actions',
    'yt-page-header-renderer',
    '#page-header #inner-header-container',
    '#page-header',
    'ytd-channel-header-mobile-renderer',
    '#channel-header-container',
  ];

  const watchTargets = [
    '#owner #subscribe-button',
    '#subscribe-button',
    'ytd-video-owner-renderer',
    '#meta-contents',
    '#primary-inner',
  ];

  const targets = isChannelPage2 ? channelTargets : watchTargets;

  let injected = false;
  for (const sel of targets) {
    const target = scope.querySelector(sel);
    if (target) {
      target.appendChild(greenlightBtn);
      gl('Button injected into:', sel, '(scope:', scope.tagName, ')');
      injected = true;
      break;
    }
  }

  if (!injected) {
    // Last resort: append to scope root itself
    if (scopeEl) {
      scopeEl.appendChild(greenlightBtn);
      gl('Button injected into scope root:', scopeEl.tagName);
      injected = true;
    } else {
      gl('WARNING: no injection target found. Tried:', targets.join(', '));
      gl('Available IDs:', [...document.querySelectorAll('[id]')].map(e => e.id).filter(Boolean).slice(0, 30));
    }
  }
}

// ─── MutationObserver ─────────────────────────────────────────────────────────

function startObserver() {
  if (observer) observer.disconnect();

  observer = new MutationObserver((mutations) => {
    let shouldFilter = false;
    let shouldInjectBtn = false;

    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.id === 'greenlight-btn') continue; // ignore our own node
        shouldFilter = true;

        const id = node.id || '';
        const tag = (node.tagName || '').toLowerCase();
        // Watch page signals
        if (['owner', 'subscribe-button', 'meta-contents', 'upload-info'].includes(id)) {
          shouldInjectBtn = true;
        }
        // Channel page signals
        if (tag === 'yt-page-header-renderer' || tag === 'ytd-browse' ||
            id === 'page-header' || id === 'channel-header-container') {
          shouldInjectBtn = true;
        }
        if (node.querySelector && node.querySelector(
          '#owner, ytd-video-owner-renderer, yt-page-header-renderer, #page-header'
        )) {
          shouldInjectBtn = true;
        }
      }
    }

    if (shouldFilter && filteringEnabled) {
      const selectors = [
        'ytd-compact-video-renderer', 'ytd-video-renderer', 'ytd-grid-video-renderer',
        'ytd-rich-item-renderer', 'ytd-reel-shelf-renderer', 'ytd-shelf-renderer',
        'ytd-rich-shelf-renderer', 'ytd-reel-item-renderer', 'ytd-shorts',
        '.ytp-endscreen-element', 'ytd-endscreen-video-renderer',
      ];
      selectors.forEach(sel => document.querySelectorAll(sel).forEach(filterElement));
    }

    if (shouldInjectBtn) {
      setTimeout(injectGreenlightButton, 600);
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
  gl('MutationObserver started');
}

// ─── SPA navigation ──────────────────────────────────────────────────────────

window.addEventListener('yt-navigate-finish', () => {
  gl('yt-navigate-finish → path:', location.pathname);
  document.querySelectorAll('*').forEach(el => { if (el.__glProcessed) resetElement(el); });

  [400, 900, 1800, 3500].forEach(delay => {
    setTimeout(() => {
      if (filteringEnabled) filterAll();
      injectGreenlightButton();
    }, delay);
  });
});

// ─── Init ─────────────────────────────────────────────────────────────────────

function init() {
  gl('Init on', location.href);
  filterAll();
  [0, 500, 1200, 2500].forEach(d => setTimeout(injectGreenlightButton, d));
  startObserver();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_STATUS') sendResponse({ channelCount: Object.keys(approvedChannels).length, filteringEnabled });
  if (message.type === 'OPEN_OPTIONS') chrome.runtime.openOptionsPage();
  if (message.type === 'SET_FILTERING') {
    filteringEnabled = message.enabled;
    gl('SET_FILTERING:', filteringEnabled);
    if (filteringEnabled) { filterAll(); } else { showAll(); }
    sendResponse({ ok: true });
  }
});
