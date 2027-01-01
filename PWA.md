# Noxi on iPhone, iPad and Windows

For notifications and iPhone haptics, follow **REMINDERS.md** first. This release adds a database migration and a scheduled worker.

## Publish the update once

Use **Noxi-Reminders-Update.zip** for the [existing Noxi site](https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/). The update includes the earlier website changes from this project. **Noxi-Reminders.zip** is the full source for safekeeping and includes the separate native iOS project.

On Windows, open the ChatGPT project that owns the existing website and attach the update ZIP. You can use this request there.

> Apply the attached Noxi-Reminders-Update.zip to my existing Noxi site at https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/. Merge the files at the project root and preserve any newer edits. Keep the existing URL, sign-in, access controls, database and stored books. Follow REMINDERS.md for the reminder database migration and scheduled worker. Check the build, verify the web app manifest and root service worker, then publish the update to this same site.

If you maintain the source directly, extract the update into a working copy beside package.json. Preserve any newer edits when merging the app, public and tests folders. Build and publish with the existing site's workflow. The PWA itself requires no new dependencies. Apply migration 0002_streak_reminders and deploy the reminder schedule for this release. Uploading only the public folder will leave out the download controls and sync changes.

## Install on each Apple device

1. After publication, open [Noxi](https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/) in Safari and sign in.
2. Open **Share** and choose **Add to Home Screen**. On iPad you may need **More** or **View More**. Enable **Open as Web App** when offered and tap **Add**.
3. Launch Noxi from the new icon while connected. Sign into the same account as on Windows if prompted. Wait for **Synced** and check your library.
4. On **Home**, open **Offline reading**. You can also tap the account initials and choose **Manage offline books**. Tap **Save offline** next to each book and wait for **On device**.
5. Repeat on the other device. The installed app may have separate storage from Safari. Choose downloads inside each installed copy.

Apple's instructions are available for [iPhone](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) and [iPad](https://support.apple.com/en-gb/guide/ipad/ipad8f1f7a29/27/ipados/27).

On Windows, open the same site in Edge or Chrome. Use **Home → Install Noxi & read offline** and choose **Install Noxi** if available, or use the browser's install option.

## Read without internet

Launch from the icon and select a downloaded book. If the full app is already open and loses its connection, choose **Open saved books** in the offline notice. Tap an underlined word for a saved or built-in meaning. Use **A−** and **A+** to adjust the reading size. Tap a word before saving a bookmark to mark it precisely. **Books** returns to the list, where you can jump to or remove a bookmark.

The offline reader saves your place, bookmarks, text size and active reading time. Reopen or keep Noxi open when internet access returns so it can sync with the same account. Wait for **Synced** before switching devices. Your online library, vocabulary, XP, level, statistics and settings use the existing account sync. New translations, online context, import, full study tools and server backups require a connection. Fonts may fall back to a device font offline.

Downloads and saved meanings are readable by anyone using this unlocked app offline. Use a personal device. **Remove** or **Remove all offline copies** leaves your online library intact. Opening the signed-out screen or changing accounts clears offline books. Device storage can be reclaimed, so keep a separate backup and sync before clearing browser data or removing the app.

## Quick check after publication

- The manifest at /manifest.webmanifest and script at /sw.js should be served with the correct content types on the site's HTTPS origin. A sign-in page returned for the script or a hosting policy that disables service workers prevents offline setup.
- Save the starter story from the installed app, close it, enable airplane mode and reopen it. Turn a page if available, tap a word, save a bookmark and adjust the font size. Close and reopen while offline to check the saved place.
- Restore internet, open the app and wait for **Synced**. On Windows check the bookmark, size and position. Verify the phone's bottom tabs, iPad translation panel and narrow Split View.
- If the Home card is missing, verify that the updated website was published to the original address. If offline setup reports a problem, check storage, reopen online and tap **Retry**.

## Development

On Node 24, run `node --test tests/pwa.test.mjs` to exercise the manifest, static offline resources, network fallback, device queue and offline interactions with simulated browser interfaces. Use the existing dependency installation and production build steps before deployment. Increment the cache version in public/sw.js when changing the offline HTML, CSS, script or icon. The service worker caches only those public resources. It never saves authenticated HTML or API responses in its cache.
