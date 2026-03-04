const channelCountEl = document.getElementById('channelCount');
const openOptionsBtn = document.getElementById('openOptions');
const openYTBtn = document.getElementById('openYT');

// Get channel count from storage
chrome.storage.sync.get(['approvedChannels'], (result) => {
  const channels = result.approvedChannels || {};
  channelCountEl.textContent = Object.keys(channels).length;
});

openOptionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

openYTBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://www.youtube.com' });
  window.close();
});
