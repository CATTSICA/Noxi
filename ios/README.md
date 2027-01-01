# Noxi for iPhone and iPad

This is a universal SwiftUI app for iOS and iPadOS 17 or later. It opens [the existing Noxi site](https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/) in a persistent WebKit view. The native controls and web reader use the same signed-in session. The app needs internet access to start and fetch books.

## Use Noxi from Windows

Open Noxi in Safari on the iPhone or iPad. Choose **Share → Add to Home Screen**, turn on **Open as Web App** if asked, then tap **Add**. Launch the icon online and sign in with the account you use on Windows. The [Home Screen guide](../PWA.md) covers offline downloads. This works independently of the native build.

The native version uses the same deployed website. Preserve the existing D1 database, private R2 bucket, authentication and site address. Website migrations 0002 and 0003 add separate reminder tables. Before switching devices, wait for **Synced** on your original device.

## Daily notifications in the native version

Choose **More → Daily reminder**, set a local time and tap **Enable daily reminder**. Allow notifications on the device. Saving another time replaces the pending request. Use **Turn off** to cancel. This is a local reminder, so it works without the web scheduler and repeats even on study days. Permission and Focus settings can affect delivery. It is separate from the [web and calendar reminders](../REMINDERS.md).

## Checking the native build from Windows

A GitHub Actions macOS runner can run the included build script without signing credentials. With the **iOS simulator build** workflow installed, open **Actions → iOS simulator build → Run workflow** on GitHub and select main. This checks compilation for the simulator. Installing a native app on a physical iPhone or iPad requires Apple signing and a device build. A hosted Mac and TestFlight are one route for a Windows user with Apple Developer Program access. Keep signing keys and other secrets out of this repository.

## Run the app

1. On a Mac with Xcode 16 or newer, open **Noxi.xcodeproj**. The project includes the Noxi scheme, app icon and launch artwork. It has no third-party Swift dependencies.
2. Select the **Noxi** scheme and an iPhone or iPad simulator, then press Run. For a physical device, select the Noxi target, open **Signing & Capabilities**, select your Apple development team and choose a unique bundle identifier if needed. The supplied identifier is `com.cattsica.Noxi`.
3. Sign into Noxi with the same account you use in your normal browser. The app has its own persistent web session. It does not import Safari cookies. If a sign-in provider blocks embedded browsers, **More → Open in Safari** provides website access. A Safari login does not authenticate the embedded app.
4. On iPhone, use the bottom bar and **More**. Wider iPad windows have a sidebar with the level, XP and sync status. On a full-width portrait iPad, the translation panel stays beside the book. A narrow Split View switches to a bottom sheet. Focus mode hides the app controls.
5. The prefilled site address is in `Noxi/NoxiSession.swift`. Only change it under **More → Website address** if the site moves. Enter the HTTPS root, without a path. Avoid changing sites or accounts while changes are pending.

The archive contains Xcode source. Physical installation requires a signed build. No Apple account credentials, signing keys or private study data are included.

## What syncs

- Imported text, covers, metadata, folders, tags, notes, vocabulary, flashcard scheduling, ignored entries, bookmarks and the most recent book and word position.
- XP credits, reading activity, vocabulary encounters and reviews. Every device derives its level and statistics from these shared records.
- Font, weight, text sizes, spacing, contrast, highlights, phrase recognition, online context, inline translations, chosen bilingual layout, theme, library order and practice mode.

The app polls every 12 seconds while visible, pushes changes after a short pause and refreshes when reopened or reconnected. An open reader offers to jump to a newer remote position so it does not move while you are reading. The Home screen resumes at the synced position. A final save is attempted when the app is backgrounded. If iOS suspends it first, queued edits are retried next time it runs. Leave the app open until **Synced** before switching devices for an immediate handoff.

Separate settings merge independently. Concurrent edits to a single record use the newest edit timestamp. Avoid editing the same note or grading the same card simultaneously. If an account changes during sync, return to the original account to finish its queue. A book import requires a successful server upload.

Focus mode, temporary panels, bilingual translation activation, cached translations, backup verification and device accessibility preferences such as Reduce Motion stay local. Activating bilingual translation can send passages to MyMemory and remains an explicit choice for each reading session.

## Checks on a Mac

Run `sh check-build.sh` in this folder for an unsigned simulator build. The following device checks still require access to your deployed site.

- Import a new text on the website. Open it on iPhone, save a bookmark, select a later word, change the font, and review a card.
- After sync, resume on iPad. Check the word, independent bookmark, font, review count, level and XP. Rotate the device and resize the window during a word lookup.
- Adjust contrast on iPad and check the website after it syncs. Verify that changing contrast did not reset the font or text size.
- Open a text before disconnecting. Edit a note, reconnect, wait for **Synced** and verify it on the website. Test backgrounding immediately after scrolling, CSV and JSON exports to Files, keyboard interaction, VoiceOver and Reduce Motion.
