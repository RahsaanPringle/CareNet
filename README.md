# CareNet

A small, single-household organizer for a CYD ESP32 display and microSD card. The display shows server status. Family members and caregivers use the web app on phones and computers connected to the home network. The firmware adapts the Wi-Fi, HTTPS, display and configuration setup from TraxxiServer. CareNet builds independently.

## Inviting a member

On **Care team**, select **Invite** beside another member. Check the site URL and optionally enter the server IP shown on the CYD display. The form uses the current server URL, including its protocol and port. For another phone, replace localhost with a reachable network hostname or IP. When opened from disk, the URL starts blank.

After **Add member** or **Replace key**, the admin can include the newly issued access key before closing the dialog. Leave the account ID blank for access-key sign-in. Set a personal password from **My profile**. Later invitations cannot retrieve a saved password or an old key.

Wi-Fi details are optional and entered manually. CareNet does not save the invitation to household records, chat or browser storage. Review the preview before copying, sharing or opening an email or text draft. Check the recipient and consider sending credentials separately. The clipboard, messaging app or recipient may keep a copy.

## Appointment locations

Open **Appointments** and choose a visit from the selector or use **Show on map**. The map centers on that visit and fits the patient, admin and caregivers with shared coordinates. Enter coordinates in the appointment and member profiles to place pins. The main **Map** stays patient-centered.

## Preview without hardware

Open [the dashboard](sd/carenet/www/index.html) directly from disk or serve the www folder over HTTP on localhost, 127.0.0.1 or [::1] (for example http://localhost:5500/). Choose Morgan (admin), Sam (patient) or Lee (caregiver) and enter **pass**. New demo accounts also use **pass**. Use **Sign out** to switch users without losing changes in the current tab. This public demo password only simulates login. Never use it for a real household. The preview saves the household in localStorage on this browser. Reloading restores saved changes instead of rebuilding the sample data. If locked out of the local demo, clear site data for the preview origin in browser settings. This also removes other saved data for that origin. Only use fictional information and test passwords in the preview. It never sends entries to a device. Opening an external map link still uses the internet.

### Sign-in and password changes

**Keep me signed in on this device** is checked by default. On a personal phone, sign in once and return using the same browser and site address. On a shared phone, uncheck it and explicitly **Sign out** when finished. A browser may restore session cookies across restarts. Anyone who can unlock a remembered phone can open CareNet. Clearing site data, private browsing or blocked cookies can prevent automatic sign-in.

Open **My profile → Change password**. Enter the current password or initial access key, then the new password twice (at least eight characters). On the CYD, note your displayed account ID, such as `admin` or `u1`. Sign in with that ID and your chosen password after signing out. Initial or replacement keys still work with the account ID left blank until you change the password. A coordinator can issue a replacement key for a member. Keep the coordinator password safe. There is no online admin recovery.

**Upgrade the CYD firmware and web files together.** The device issues a random Secure, HttpOnly, SameSite=Strict cookie. The browser keeps it for up to 180 days when selected. The device stores digests for the two most recent sign-ins per account. Sign-out removes the current session, and changing a password or replacing a key invalidates other sessions. Reconnect before signing out. If the CYD is offline, clear the site cookies on shared devices. The server has no independent wall-clock expiry. It retains token digests until revoked or displaced.

The browser derives password proofs using Web Crypto PBKDF2-SHA256 (600,000 iterations with a random salt) over trusted HTTPS. The device stores a digest of the proof. The demo uses a separate local verifier and simulates sign-in in one browser only. Never reuse a real password in the demo.

### Development storage without a CYD

Keep Five Server running at http://localhost:5500/ and start **Start-CareNet.bat** from the repository root, or run `node dev-server.js` with Node 22 or newer. The companion binds to 127.0.0.1:5517. Restart it after restarting the computer. If Five Server is unavailable, the companion also serves the app at http://127.0.0.1:5517/. This is a different browser origin, so sign-in, profiles, and private messages are separate.

- **Browser storage** saves the household immediately on each successful change. This includes profiles, patient selection, tasks, appointments, availability, chat and direct board messages. Signed-in account, password verifiers and page preferences use separate keys. When storage is blocked or full, saves report an error. The file preview is browser-only.
- **Shared records synced to local JSON** means the development service has synchronized the four shared record types in `.dev-data/public.json`. These include chat text, tasks, visits with their addresses and coordinates, and availability. User IDs are included for authors and assignments. No password verifiers, profile data or private board entries are exported. Use the same sample accounts in each browser because custom account directories remain browser-specific.
- **JSON sync pending** means changes are saved in the current browser. Leave site storage intact and restart the service. CareNet retries every eight seconds while the page is visible, on refresh and after sign-in. The service checks the file version before replacing it. Edits to different records merge by ID. For concurrent edits to one record, the last synchronized edit wins.
- **Browser storage · JSON sync unavailable** means the browser cannot reach the service or the file could not be read. Back up a damaged file before repairing it. Never clear site data while changes are pending.
- The JSON file is created at first synchronization, outside the web folder and excluded from Git. Use fictional development data only. The loopback service has no household authentication. Other local processes can access the file or API. Do not expose it on the network or point it at the CYD SD card.

Run `node --test tests/dev-server.test.js` to check the JSON service in isolation. Run `./tests/check.ps1` for the browser workflow, including persistence across reloads. No firmware changes are required for this setup.

### Remembering your place

CareNet saves the last main page for each account in this browser using localStorage. After signing in on the same site, you return to that page. A direct #map link takes priority. Unavailable or invalid pages fall back to Overview. Sign-out keeps the preference. The last-page preference contains only the section ID.

### Street map demo

Serve `sd/carenet/www` with the local preview server and open [the demo map](http://localhost:5500/#map). The sample markers represent Sam (patient), Morgan (caregiver) and two appointments at four illustrative locations in the Roanoke area. These are fictional assignments. The preview does not seed any device records.

The HTTP loopback preview requests visible street tiles from [OpenStreetMap](https://www.openstreetmap.org/copyright). Tile requests reveal the displayed area, including when you change demo locations. Use the local file preview for an offline grid. The CYD does not automatically contact the tile service. Zoom keeps the patient centered. **Fit all** restores the view containing all four markers.

## First installation

1. Use a separate CYD and microSD card or back up the old installation before flashing. A flash replaces the firmware on the selected board.
2. Install the Espressif ESP32 board package, TFT_eSPI configured for your CYD panel, and ArduinoJson 7. The build target is ESP32 Dev Module. The reference hardware uses GPIO 5 for SD chip select and GPIO 21 for the backlight. Check your board variant.
3. Copy the contents of `sd` to the root of a FAT32 card. Rename `config.sample.json` on the card to `config.json`. Replace the Wi-Fi values and set a unique, random, ASCII admin password of 32 or more characters without spaces. Keep the username `admin`. The password is the coordinator's access key. Do not use a family name or reuse the Wi-Fi password.
4. Provide a PEM server certificate and matching private key, each up to 8192 bytes, at `/carenet/tls/server.crt` and `/carenet/tls/server.key`. The certificate must cover `carenet.local` or your configured hostname and be trusted by each client. Keep the issuing CA private key off the device. If using an IP address, include that IP in the certificate's subject alternative names.
5. Open [CareNet.ino](firmware/CareNet/CareNet.ino) in Arduino IDE. Verify, select the intended board and port, and upload. Insert the prepared card before starting the board. Check the CYD display or serial monitor at 115200 baud.
6. Browse to [CareNet on the home network](https://carenet.local/) and sign in with the admin key. Resolve certificate warnings before entering any key. Do not forward a public port to this server.

Optional build and demo checks from the repository root in PowerShell:

```powershell
arduino-cli compile --fqbn esp32:esp32:esp32 firmware/CareNet
./tests/check.ps1
```

The preview test uses Chrome or Edge with a temporary profile. It exercises the disposable household at two viewport widths. It does not test TLS, SD persistence or permissions on a physical device.

## Using the household

- **Admin** creates members, replaces lost keys and revokes access. Give each person their own random key privately. The device stores a digest of the member key. Copy the newly issued key before closing the dialog. Replacing a key also resets any password the member set.
- **Edit profile** in Admin or Care team lets the coordinator update any member's contact details and location. Members can edit only their own profile. Update both firmware and app files for coordinator edits.
- **Street address** is available alongside **Place name** on profiles and appointments. Enter the address manually, including city, state and ZIP. Address-only entries have a map search link. Pins use only the coordinates. If a location changes, update both fields. Existing place values remain unchanged.
- **Latitude, longitude** accepts a Google Maps coordinate pair such as `37.268, -79.941` in profiles and appointments. Clear the field and save to remove a pin. Existing coordinates load in the same field.
- **My profile** lets each person share a name, phone, email and optional place. **Care team** shows these details to all members.
- **Tasks** can be assigned, completed and reopened. Everyone can mark a task complete. Only the creator or coordinator can edit or remove the entry.
- **Appointments and availability** appear on the calendar together with dated tasks. Select a day to add an entry. Availability is a same-day window for the member entering it. Split overnight coverage into two days. Enter all times in the home's local time. Device clocks provide post timestamps.
- **Chat wall** broadcasts to everyone. Legacy board announcements without a recipient appear here after the firmware upgrade.
- **Message board** shows messages you sent or received. Choose **New message**, select one other person and enter a message. Use **Reply** to address the sender. Either participant can remove the post from both boards. This cannot recall external copies.
- **Delivery** defaults to the board alone. An email address enables **Message board + email**. A phone number without an extension enables **Message board + text**. CareNet cannot verify that a number accepts texts. Both options post to the board first, then open a draft in the device's email or messaging app. Review it and tap Send there. A cancelled draft leaves the post intact. If the app does not open, use 📨 (email) or 📲 (text) on the sent post without reposting. Draft support varies by device. There is no automatic delivery or receipt tracking.
- **Deployment** requires the updated CYD firmware and web files together. Back up the SD card first. The new direct-message operation fails on old firmware rather than posting publicly. Do not downgrade to old firmware with direct messages on the card, because older servers return all entries to every member.
- **Refresh**. Open pages poll about every eight seconds. Refresh after a connection failure before resubmitting. If two people save simultaneously, review the latest information and retry the rejected change.
- **Patient** is a single household designation. In Admin, open **Add user** or **Edit profile**, check **Patient** under the display name and save. Uncheck it and save to clear the designation. You can also choose **Set as patient** on any account, including the coordinator. It does not grant or remove permissions. Selecting a different patient replaces the previous selection. Revoking the patient clears the designation. The local preview starts with Sam as the patient and Morgan as the coordinator.
- The map centers on the patient's profile latitude and longitude. Without a patient or coordinates it keeps the location links and explains what is missing. The purple patient pin stays on top of overlapping pins.
- **Map** plots manually entered coordinates on a local north-up diagram. A place name or address alone is listed without a pin. Opening a map link sends that location to OpenStreetMap. No GPS tracking or automatic geocoding runs.
- Removing someone deletes their profile and availability, clears their assignments and keeps their other entries under “Former member”. A disconnected device may still display previously loaded information.

## Save to a phone or tablet

Tap **Add to calendar** below a dated appointment, task or availability entry to download an iCalendar (.ics) event. Times use the receiving calendar's local time. A date without a time becomes an all-day event. Only recorded end times are included. Tap **Save contact** on a profile or team card to download a vCard (.vcf) with the display name, phone, email, address and place when provided.

Open the file in your calendar or contacts app and confirm the import. Some browsers put it in Downloads. These are one-time copies. Changes and deletions in CareNet do not update saved copies. Choose the destination calendar or contacts account carefully on shared devices.

## Limits and privacy

This is a prototype for coordination. Do not rely on it for urgent communication, medicine administration, clinical records or safety monitoring. It has no emergency delivery, reminders, read receipts, compliance assessment or audit trail. Use fictional data until you have tested it on the device and reviewed your privacy needs.

All signed-in members share household records except direct board messages. The updated server filters those to the sender and recipient, including on the overview. The local demo filters visibility in the interface. Anyone with access to the browser storage can read the local data. Direct messages are stored in plain text on the SD card and backups. The device uses an HTTPS session cookie after the initial sign-in. Sign out on shared devices. There is no idle lockout. Protect the card physically. Configuration, TLS key, the household file and the previous backup are unencrypted on the card. Keep secrets and backups out of Git.

The current build limits the household to 12 accounts including the coordinator and 10 KiB of serialized household data. This is a small rolling organizer. Long chats use space quickly. Remove obsolete entries before the store fills. The server accepts requests up to 2048 bytes and is configured for three simultaneous HTTPS sockets. It is intended for light use.

The server writes `/carenet/house.tmp` before rotating `house.json` to `house.bak`. It recovers a missing main file from the backup. A malformed main file or a lone temporary file stops loading. Power down before removing the card, back up the whole folder and inspect it before restoring a known good file. A restored backup can reinstate old access keys, passwords and sessions. Replace keys after a restore.

## Before a household trial

Use two browsers with fictional data. Verify sign-in with different keys, coordinator edits and member self-service permissions, cross-device refresh, competing edits, a board restart, revoked access, a lost Wi-Fi connection and SD recovery. Confirm that the intended CYD can serve both clients reliably. If memory or TLS errors occur, stop the trial and check the serial console.

