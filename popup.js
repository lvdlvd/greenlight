const channelCountEl = document.getElementById('channelCount');
const openOptionsBtn  = document.getElementById('openOptions');
const openYTBtn       = document.getElementById('openYT');
const filterToggle    = document.getElementById('filterToggle');
const toggleRow       = document.getElementById('toggleRow');
const toggleLabel     = document.getElementById('toggleLabel');
const logoEl          = document.getElementById('logoEl');
const taglineEl       = document.getElementById('taglineEl');
const pulseEl         = document.getElementById('pulseEl');

function applyUI(filteringEnabled) {
  filterToggle.checked = filteringEnabled;
  if (filteringEnabled) {
    toggleRow.classList.remove('paused');
    toggleLabel.textContent = 'Filtering active';
    logoEl.classList.remove('paused');
    logoEl.textContent = '🟢';
    taglineEl.classList.remove('paused');
    taglineEl.textContent = 'Curated YouTube for your child';
    pulseEl.classList.remove('paused');
  } else {
    toggleRow.classList.add('paused');
    toggleLabel.textContent = 'Filtering paused';
    logoEl.classList.add('paused');
    logoEl.textContent = '🟡';
    taglineEl.classList.add('paused');
    taglineEl.textContent = 'All content visible';
    pulseEl.classList.add('paused');
  }
}

// Load state
chrome.storage.sync.get(['approvedChannels', 'filteringEnabled'], (result) => {
  const channels = result.approvedChannels || {};
  channelCountEl.textContent = Object.keys(channels).length;
  const enabled = result.filteringEnabled !== false; // default on
  applyUI(enabled);
});

// Toggle handler — save state and tell all YouTube tabs
filterToggle.addEventListener('change', () => {
  const enabled = filterToggle.checked;
  chrome.storage.sync.set({ filteringEnabled: enabled });
  applyUI(enabled);

  // Notify all YouTube tabs
  chrome.tabs.query({ url: 'https://www.youtube.com/*' }, (tabs) => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'SET_FILTERING', enabled }).catch(() => {});
    });
  });
});

openOptionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

openYTBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://www.youtube.com' });
  window.close();
});
