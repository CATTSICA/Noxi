# Streak reminders and iPhone feedback

## Publish to the existing site

On Windows, attach **Noxi-Reminders-Update.zip** in the project that manages [Noxi](https://lumi-lectura-r7v2.awakemap2048.chatgpt.site/). The update includes the earlier PWA and website changes. **Noxi-Reminders.zip** is the complete source, including the optional Swift app.

You can send the project owner this instruction along with the update.

> Merge the attached update at the existing Noxi project root, preserving newer edits. Keep the same URL, access rules, sign-in, D1 database and private R2 bucket. Run the existing migration workflow including 0002_streak_reminders. Build and publish the site and worker, including the scheduled handler and its one-minute trigger. Verify that the trigger runs in production and that outbound Web Push requests are supported. Keep the bucket private. If this host cannot run Worker schedules, check the optional scheduling instructions in REMINDERS.md.

The update cannot deliver push notifications until the website, worker and database change are deployed and the schedule is running. It creates no personal reminders until you choose to enable them.

## Turn on reminders

1. Open Noxi from its Home Screen icon on an iPhone or iPad running iOS or iPadOS 16.4 or newer. If you haven’t installed it yet, use Safari's **Share → Add to Home Screen**. Choose **Open as Web App** when offered. Sign in with the same account you use on Windows.
2. On **Home**, open **Today → Streak reminders**. You can also tap your account initials and choose **Reminders & feedback**.
3. Choose a time and tap **Enable reminders**. Allow notifications when prompted. The default is **8 p.m.** in the device's current time zone. Save the time again after travelling to change the zone.
4. After a couple of minutes, tap **Check server status**. **Server checks active** confirms the scheduler has checked this subscription. The device's notification permissions, connectivity and Focus settings can still affect delivery.
5. Turn reminders on separately on each device where you want them. Enabling only the iPhone avoids a second alert on your iPad. Use **Turn off** to remove a device subscription.

The server checks the same study days as Statistics. Synced reading, reviews and XP count, including study on another device. Offline study cannot cancel a reminder until it syncs. Aim to get **Synced** before your chosen time. If a scheduled check runs late, it can catch up for 45 minutes on the same local day. A notification already handed to the device's push service cannot be recalled.

## iPhone haptics

**Subtle haptics** is on by default for supported iPhones. Find it in **Reminders & feedback** and turn it off there. The preference syncs through your Noxi account.

The Home Screen app uses iPhone switch controls for word ratings, saving a bookmark and reading settings. This includes saving a bookmark in the downloaded reader. The physical response depends on iOS, the browser and the phone's settings. The optional Swift app uses light, rate-limited UIKit feedback for bookmarks, page changes and ratings. Use the installed web app to receive Web Push, even if you also have the Swift app.

## Deployment and verification

- The migration adds a separate reminder_devices table. Preserve the existing records, translations and books. The server creates its Web Push signing key once in the private R2 bucket, outside book storage. Never make the bucket public or overwrite the key during releases. Device subscriptions and private keys stay out of sync data and library exports.
- The worker's scheduled handler is configured for every minute in vite.config.ts. Confirm that your hosting service deploys this trigger. A browser tab does not need to be open. The local service worker displays the notification as soon as the push arrives. Notification text is generic and includes no study data.
- If the scheduler status stays pending or becomes stale, check the deployed trigger and worker logs. A delivered push requires outbound HTTPS access to the relevant push provider, including web.push.apple.com for Apple. If a new release is still showing an old panel, reopen Noxi from its icon while online.
- With project dependencies installed, run `node --import tsx --test tests/reminders.test.mjs tests/pwa.test.mjs` on Node 24, then `npm run build`. The automated tests use simulated push delivery. For a live check, use a test account without activity today, enable a reminder a few minutes ahead and close the app. Check that the alert opens Noxi. On another day, sync a flashcard from Windows first and verify there is no reminder.

### Alternative for hosts without Worker schedules

Use only if the host supports a server-side scheduler that can reach the application over HTTPS and forward a private authorization header. The optional endpoint is disabled by default.

1. Generate a long random token with a password manager and keep it in your host's secret store as **NOXI_REMINDER_TOKEN**. Use at least 32 random characters. Keep it out of the source, URLs, browser and chat.
2. Configure a trusted scheduler to send an empty HTTPS POST once per minute to the site's **/api/reminders/tick** path. Set the Authorization header to the word Bearer, a space and the token, using the scheduler's private secret field. A successful check returns 204. Use this alternative only when the built-in trigger is unavailable.
3. If the hosting platform requires an interactive sign-in before the request can reach the endpoint, use the built-in Worker trigger or ask the host to enable scheduled execution. Keep the site's existing access restrictions in place.

## Platform references

- [Web Push for Home Screen apps on iPhone and iPad](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [Apple Web Push delivery](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)
- [WebKit switches](https://webkit.org/blog/15054/an-html-switch-control/)
- [Cloudflare scheduled triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
