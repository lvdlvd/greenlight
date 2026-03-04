// Greenlight — Options Page

let approvedChannels = {};
let searchQuery = '';

// ─── Storage ──────────────────────────────────────────────────────────────────

function load(cb) {
  chrome.storage.sync.get(['approvedChannels'], (result) => {
    approvedChannels = result.approvedChannels || {};
    cb && cb();
  });
}

function save(cb) {
  chrome.storage.sync.set({ approvedChannels }, () => {
    cb && cb();
  });
}

// ─── Rendering ────────────────────────────────────────────────────────────────

function formatDate(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function render() {
  const list = document.getElementById('channelList');
  const totalCount = document.getElementById('totalCount');
  const sectionTitle = document.getElementById('sectionTitle');

  const entries = Object.entries(approvedChannels);
  totalCount.textContent = entries.length;

  const filtered = searchQuery
    ? entries.filter(([id, ch]) =>
        ch.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        id.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : entries;

  // Sort by name
  filtered.sort((a, b) => a[1].name.localeCompare(b[1].name));

  sectionTitle.textContent = filtered.length
    ? `${filtered.length} channel${filtered.length !== 1 ? 's' : ''}${searchQuery ? ' matching' : ''}`
    : '';

  if (entries.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">🎬</div>
        <h2>No channels yet</h2>
        <p>Browse YouTube with your child and click <strong>Greenlight this channel</strong> on any channel or video page to add it here.</p>
      </div>`;
    return;
  }

  if (filtered.length === 0) {
    list.innerHTML = `<div class="no-results">No channels match "<strong>${searchQuery}</strong>"</div>`;
    return;
  }

  list.innerHTML = `<div class="channel-grid">${
    filtered.map(([id, ch]) => `
      <div class="channel-card" data-id="${id}">
        <div class="channel-avatar">
          ${ch.avatar
            ? `<img src="${ch.avatar}" alt="" onerror="this.style.display='none'">`
            : '📺'}
        </div>
        <div class="channel-info">
          <div class="channel-name" title="${ch.name}">${ch.name}</div>
          <div class="channel-date">Added ${formatDate(ch.addedAt)}</div>
        </div>
        <button class="remove-btn" data-id="${id}" title="Remove">✕</button>
      </div>
    `).join('')
  }</div>`;

  // Remove buttons
  list.querySelectorAll('.remove-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const name = approvedChannels[id]?.name || id;
      delete approvedChannels[id];
      save(() => {
        render();
        showToast(`Removed "${name}"`);
      });
    });
  });
}

// ─── Add by URL ───────────────────────────────────────────────────────────────

function extractChannelId(input) {
  input = input.trim();
  // /channel/UCxxxx
  const m1 = input.match(/\/channel\/(UC[\w-]+)/);
  if (m1) return { type: 'id', value: m1[1] };
  // /@handle or youtube.com/@handle
  const m2 = input.match(/\/@([\w-]+)/);
  if (m2) return { type: 'handle', value: m2[1] };
  // bare UCxxxx
  if (/^UC[\w-]{20,}$/.test(input)) return { type: 'id', value: input };
  return null;
}

async function resolveChannelName(channelId) {
  // We can't call the YT API without OAuth, so we just use the ID as name for now
  // If the user adds via the in-page button the name is already known
  return `Channel ${channelId.slice(0, 12)}…`;
}

document.getElementById('addBtn').addEventListener('click', async () => {
  const input = document.getElementById('addUrl').value.trim();
  const feedback = document.getElementById('addFeedback');
  feedback.className = '';
  feedback.textContent = '';

  if (!input) {
    feedback.className = 'error';
    feedback.textContent = 'Please enter a YouTube channel URL.';
    return;
  }

  const parsed = extractChannelId(input);
  if (!parsed) {
    feedback.className = 'error';
    feedback.textContent = 'Could not parse a channel ID from that URL. Try a /channel/UC… URL.';
    return;
  }

  if (parsed.type === 'handle') {
    feedback.className = 'error';
    feedback.textContent = 'Handle-based URLs (@name) require visiting the channel page first — the in-page Greenlight button will detect the ID automatically.';
    return;
  }

  const id = parsed.value;
  if (approvedChannels[id]) {
    feedback.textContent = '✓ This channel is already approved.';
    return;
  }

  const name = await resolveChannelName(id);
  approvedChannels[id] = { name, avatar: '', addedAt: Date.now() };
  save(() => {
    document.getElementById('addUrl').value = '';
    render();
    showToast(`Added "${name}"`);
    feedback.textContent = '';
  });
});

document.getElementById('addUrl').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('addBtn').click();
});

// ─── Search ───────────────────────────────────────────────────────────────────

document.getElementById('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  render();
});

// ─── Clear all ────────────────────────────────────────────────────────────────

document.getElementById('clearAllBtn').addEventListener('click', () => {
  if (Object.keys(approvedChannels).length === 0) return;
  if (!confirm('Remove all approved channels? Your child will see all YouTube content until you re-approve channels.')) return;
  approvedChannels = {};
  save(() => {
    render();
    showToast('All channels removed');
  });
});

// ─── Toast ────────────────────────────────────────────────────────────────────

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

// ─── Live storage updates (if another tab changes things) ─────────────────────

chrome.storage.onChanged.addListener((changes) => {
  if (changes.approvedChannels) {
    approvedChannels = changes.approvedChannels.newValue || {};
    render();
  }
});

// ─── Init ─────────────────────────────────────────────────────────────────────

load(render);
