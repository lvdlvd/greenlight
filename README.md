# Greenlight

A Chrome extension that curates YouTube for young children — only channels you've approved are shown, and Shorts are always hidden.

## The problem

YouTube's recommendation engine is designed to maximise engagement, not wellbeing. Even when a child is watching something enriching, the sidebar and end-screen fill up with algorithmically-chosen suggestions that are hard to ignore. Greenlight replaces that feed with only the channels you've decided are worth their time.

## How it works

- **Sidebar suggestions** are filtered to approved channels only — everything else is hidden
- **End-screen suggestions** are filtered the same way
- **Shorts are always hidden** across the entire site
- **"Greenlight this channel"** — a button injected directly on YouTube channel and video pages lets you approve a channel in one click while browsing together
- **Options page** — view, search, and remove approved channels at any time

## Installation

Greenlight is not yet on the Chrome Web Store. Install it manually:

1. [Download the latest release](../../releases/latest) and unzip it
2. Go to `chrome://extensions/` in Chrome
3. Enable **Developer mode** (toggle in the top-right)
4. Click **Load unpacked** and select the unzipped `greenlight` folder
5. Navigate to YouTube — filtering is active immediately

## Approving channels

The easiest way to build your list is to browse YouTube together with your child. When you find a channel they enjoy:

1. Navigate to the channel page or any video by that channel
2. Click the green **Greenlight this channel** button that appears near the channel name
3. It's immediately added to the approved list

You can also add channels manually by pasting a `/channel/UCxxxx` URL into the options page.

**Important:** Until at least one channel is approved, all content is shown. Once you add the first channel, only approved channels appear in suggestions.

## Managing the list

Click the Greenlight toolbar icon → **Manage approved channels** to open the options page. From there you can search your list and remove individual channels or clear everything.

## Notes

- The approved list is stored in `chrome.storage.sync` and syncs across Chrome profiles tied to the same Google account
- The extension only works in Chrome on this device — YouTube on phones, tablets, or other browsers is unaffected
- YouTube's page structure changes occasionally; if filtering stops working, check for an updated release

## License

This is free and unencumbered software released into the public domain. See [LICENSE](LICENSE) for details.
