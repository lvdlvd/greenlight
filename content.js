// Greenlight - Content Script
// Filters YouTube to approved channels only and removes Shorts

let approvedChannels = {}; // { channelId: { name, avatar, addedAt } }
let observer = null;
let endscreenObserver = null;

// ─── Bootstrap ────────────────────────────────────────────────────────────────

chrome.storage.sync.get(['approvedChannels'], (result) => {
  approvedChannels = result.approvedChannels || {};
  init();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.approvedChannels) {
    approvedChannels = changes.approvedChannels.newValue || {};
    filterAll();
  }
});

// ─── Channel ID extraction ────────────────────────────────────────────────────

function getChannelIdFromUrl(url) {
  if (!url) return null;
  // /channel/UCxxxx
  const channelMatch = url.match(/\/channel\/(UC[\w-]+)/);
  if (channelMatch) return channelMatch[1];
  return null;
}

function getChannelIdFromElement(el) {
  // Try anchor links pointing to a channel
  const anchors = el.querySelectorAll('a[href]');
  for (const a of anchors) {
    const href = a.getAttribute('href') || '';
    const id = getChannelIdFromUrl(href);
    if (id) return id;
  }
  return null;
}

// Extract channel info from the current video page
function getCurrentPageChannelInfo() {
  // Channel name
  const nameEl =
    document.querySelector('ytd-video-owner-renderer #channel-name a') ||
    document.querySelector('#owner #channel-name a') ||
    document.querySelector('ytd-channel-name a');

  // Channel ID from link
  let channelId = null;
  let channelName = null;
  let channelAvatar = null;

  if (nameEl) {
    channelName = nameEl.textContent.trim();
    channelId = getChannelIdFromUrl(nameEl.getAttribute('href'));
  }

  // Try meta tag as fallback for channel ID
  if (!channelId) {
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      // On channel pages the canonical is the channel URL
      channelId = getChannelIdFromUrl(canonical.getAttribute('href'));
    }
  }

  // Avatar
  const avatarEl =
    document.querySelector('ytd-video-owner-renderer #avatar img') ||
    document.querySelector('#owner #avatar img');
  if (avatarEl) channelAvatar = avatarEl.src;

  // On a /channel/ or /@handle page directly
  if (!channelId) {
    channelId = getChannelIdFromUrl(location.pathname);
  }

  return { channelId, channelName, channelAvatar };
}

// ─── Filtering helpers ────────────────────────────────────────────────────────

function isShort(el) {
  if (!el) return false;
  const tag = el.tagName && el.tagName.toLowerCase();
  if (tag === 'ytd-reel-shelf-renderer' || tag === 'ytd-shorts') return true;

  const links = el.querySelectorAll ? el.querySelectorAll('a[href]') : [];
  for (const link of links) {
    if ((link.getAttribute('href') || '').startsWith('/shorts/')) return true;
  }

  const overlay = el.querySelector && el.querySelector(
    'ytd-thumbnail-overlay-time-status-renderer[overlay-style="SHORTS"]'
  );
  if (overlay) return true;

  const titleEl = el.querySelector && el.querySelector('#title, #title-text');
  if (titleEl && titleEl.textContent.trim().toLowerCase() === 'shorts') return true;

  return false;
}

function isApproved(el) {
  if (Object.keys(approvedChannels).length === 0) return true; // no list yet = show all
  const channelId = getChannelIdFromElement(el);
  if (!channelId) return true; // can't determine — give benefit of doubt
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

function filterAll() {
  // Reset processed flags so we re-evaluate with new channel list
  document.querySelectorAll('[data-gl-processed]').forEach(resetElement);
  // Also reset via JS flag
  document.querySelectorAll('*').forEach(el => {
    if (el.__glProcessed) resetElement(el);
  });

  const selectors = [
    // Sidebar / feed suggestions
    'ytd-compact-video-renderer',
    'ytd-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-rich-item-renderer',
    // Shelves (Shorts shelves, topic shelves)
    'ytd-reel-shelf-renderer',
    'ytd-shelf-renderer',
    'ytd-rich-shelf-renderer',
    // Search results
    'ytd-compact-video-renderer',
    // Shorts items
    'ytd-reel-item-renderer',
    'ytd-shorts',
  ];

  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(filterElement);
  });

  // Sidebar nav Shorts link
  document.querySelectorAll('ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer').forEach(el => {
    const t = el.querySelector('.title, #title');
    if (t && t.textContent.trim().toLowerCase() === 'shorts') {
      el.style.setProperty('display', 'none', 'important');
    }
  });

  // Endscreen elements
  filterEndscreen();
}

function filterEndscreen() {
  document.querySelectorAll('.ytp-endscreen-element, ytd-endscreen-video-renderer').forEach(el => {
    if (el.__glProcessed) return;
    el.__glProcessed = true;

    // Endscreen elements have a href or data-* with channel info — best we can do
    // is check channel links inside
    if (!isApproved(el)) {
      el.style.setProperty('display', 'none', 'important');
      el.__glHidden = 'unapproved';
    }
  });
}

// ─── "Greenlight this channel" button ────────────────────────────────────────

let greenlightBtn = null;

function injectGreenlightButton() {
  // Only on watch pages or channel pages
  const isWatchPage = location.pathname === '/watch';
  const isChannelPage = location.pathname.startsWith('/channel/') ||
    location.pathname.startsWith('/@');

  if (!isWatchPage && !isChannelPage) {
    if (greenlightBtn) greenlightBtn.remove();
    greenlightBtn = null;
    return;
  }

  const { channelId, channelName, channelAvatar } = getCurrentPageChannelInfo();
  if (!channelId) return;

  // Remove old button
  if (greenlightBtn) greenlightBtn.remove();

  const already = !!approvedChannels[channelId];

  greenlightBtn = document.createElement('div');
  greenlightBtn.id = 'greenlight-btn';
  greenlightBtn.setAttribute('data-channel-id', channelId);
  greenlightBtn.innerHTML = already
    ? `<span class="gl-icon">✓</span><span class="gl-label">Greenlighted</span>`
    : `<span class="gl-icon">●</span><span class="gl-label">Greenlight this channel</span>`;
  greenlightBtn.className = already ? 'gl-approved' : 'gl-pending';

  greenlightBtn.addEventListener('click', () => {
    if (already) return; // already approved, clicking does nothing (remove via options)
    const entry = {
      name: channelName || 'Unknown Channel',
      avatar: channelAvatar || '',
      addedAt: Date.now(),
    };
    approvedChannels[channelId] = entry;
    chrome.storage.sync.set({ approvedChannels }, () => {
      greenlightBtn.innerHTML = `<span class="gl-icon">✓</span><span class="gl-label">Greenlighted!</span>`;
      greenlightBtn.className = 'gl-approved';
    });
  });

  // Inject near the channel name / subscribe button area
  const target =
    document.querySelector('#owner #subscribe-button') ||
    document.querySelector('ytd-video-owner-renderer') ||
    document.querySelector('#meta-contents') ||
    document.querySelector('#channel-header-container') ||
    document.querySelector('#primary-inner');

  if (target) {
    target.style.position = 'relative';
    target.appendChild(greenlightBtn);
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
        shouldFilter = true;

        // Re-inject button if owner area changed
        if (node.id === 'owner' || node.id === 'channel-header-container' ||
            (node.querySelector && node.querySelector('#owner, #channel-header-container'))) {
          shouldInjectBtn = true;
        }
      }
    }

    if (shouldFilter) {
      const selectors = [
        'ytd-compact-video-renderer', 'ytd-video-renderer', 'ytd-grid-video-renderer',
        'ytd-rich-item-renderer', 'ytd-reel-shelf-renderer', 'ytd-shelf-renderer',
        'ytd-rich-shelf-renderer', 'ytd-reel-item-renderer', 'ytd-shorts',
        '.ytp-endscreen-element', 'ytd-endscreen-video-renderer',
      ];
      selectors.forEach(sel => {
        document.querySelectorAll(sel).forEach(filterElement);
      });
    }

    if (shouldInjectBtn) {
      setTimeout(injectGreenlightButton, 500);
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
}

// ─── SPA navigation ──────────────────────────────────────────────────────────

window.addEventListener('yt-navigate-finish', () => {
  // Reset and re-filter on each page navigation
  document.querySelectorAll('*').forEach(el => {
    if (el.__glProcessed) resetElement(el);
  });

  [300, 800, 1500, 3000].forEach(delay => {
    setTimeout(() => {
      filterAll();
      injectGreenlightButton();
    }, delay);
  });
});

// ─── Init ─────────────────────────────────────────────────────────────────────

function init() {
  filterAll();
  injectGreenlightButton();
  startObserver();
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_STATUS') {
    const count = Object.keys(approvedChannels).length;
    sendResponse({ channelCount: count });
  }
  if (message.type === 'OPEN_OPTIONS') {
    chrome.runtime.openOptionsPage();
  }
});
