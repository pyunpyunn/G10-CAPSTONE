# Standalone Android APK

## Latest local APK — version 2.0.0, build 80

Installable file: [`releases/RESQPERATION-build80.apk`](./releases/RESQPERATION-build80.apk).

- 24,493,965 bytes; built from the current mobile source.
- Version code 80; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `4E4FC9214ED7AB96C257549222B4A59D97B6321700F887285194C0CE9D8F0A1B`.
- Verification: TypeScript check, all 10 mobile map regression tests, signed offline Android release build, APK identity/version, signing certificate, non-debuggable, and release cleartext-policy checks passed. Physical-device installation and runtime behavior were not tested.

## Previous local APK — version 2.0.0, build 78

Installable file: [`releases/RESQPERATION-build78.apk`](./releases/RESQPERATION-build78.apk).

- 24,492,165 bytes; built from current `main` commit `96b966a`.
- Version code 78; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `A09B4E0A7B36F5605A1060ACC625BBB7AABBC6DD07377CABD2614A87E752ACFE`.
- Verification: TypeScript check, signed Android release build, APK identity/version, signing certificate, non-debuggable, and release manifest checks passed. Physical-device installation and runtime behavior were not tested.

## Previous local APK — version 2.0.0, build 77

Installable file: [`releases/RESQPERATION-build77.apk`](./releases/RESQPERATION-build77.apk).

- 24,493,689 bytes; built from current `main` commit `4d97ea4`.
- Version code 77; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `64216C07F6F9240902C71CDFF5045CDF0ED9DA8FBE8D291287C81038B257FD75`.
- Verification: TypeScript check, signed Android release build, APK identity/version, signing certificate, non-debuggable, and release manifest checks passed. Physical-device installation and runtime behavior were not tested.

## Previous local APK — version 2.0.0, build 76

Installable file: [`releases/RESQPERATION-build76.apk`](./releases/RESQPERATION-build76.apk).

- Built from fetched `origin/main` and local `main` commit `39ec6cdc3a9d683c5ada458fc661eff85ee6a9d0`.
- Version code 76; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified; non-debuggable and release manifest checks passed.
- SHA-256: `4C7245062E065AAFF6779E1965AEA0E1B110220DDDBECDDA617242543F8FDEA5`.
- Verification: TypeScript check, signed Android release build, APK identity/version, and signing certificate checks passed. Physical-device installation and runtime behavior were not tested.

## Previous local APK — version 2.0.0, build 69

Installable file: [`releases/RESQPERATION-build69.apk`](./releases/RESQPERATION-build69.apk).

- 24,453,441 bytes; version code 69; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `9E8A7FD172821C82666D635679054073ADC6B1AB23155EA56F7741BD2608AFCF`.
- Rescuer screens refresh after disaster broadcasts and app resume, with adaptive polling while the app is active. Only the selected tab's screen is mounted.
- Verification: TypeScript, rescuer-screen lint, 25 focused mobile regressions, signed Android release build, APK identity/version, and existing release certificate passed.

## Previous local APK — version 2.0.0, build 68

Installable file: [`releases/RESQPERATION-build68.apk`](./releases/RESQPERATION-build68.apk).

- 24,456,585 bytes; version code 68; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `4AC5E1788007A84D846F94923560350A3D69E542D139F57CBB004C02317C0576`.
- Android release builds prefer the configured HTTPS API routes, then try a validated saved **Server settings** address if those routes are unavailable.
- Ngrok DNS fallback bootstraps Cloudflare and Google DNS-over-HTTPS connections using their IP addresses. TLS certificate validation still checks the resolver hostnames, and API traffic still validates the original Ngrok hostname.
- The `RESQPERATION Ngrok Tunnel` Windows scheduled task starts and supervises Ngrok at sign-in, including on battery. No terminal needs to remain open; the laptop must be awake, online, and signed in to the configured Windows account.
- Verification: native Android release build, existing release signing certificate, TypeScript, 29 focused mobile tests, Android emulator install/login screen, and public API readiness passed. A physical phone login was not available to verify.

## Previous local APK — version 2.0.0, build 60

Installable file: [`releases/RESQPERATION-build60.apk`](./releases/RESQPERATION-build60.apk).

- Android release uses only the configured Ngrok HTTPS route; saved server settings and Tailscale/LAN routes are ignored. If unreachable, the screen shows the route hostname and network error.
- The `RESQPERATION Ngrok Tunnel` Windows scheduled task starts and supervises Ngrok at sign-in, including on battery. No terminal needs to remain open; the laptop must be awake, online, and signed in to the configured Windows account.
- Verification on the backend computer: Laravel readiness returned HTTP 200 through the public Ngrok URL. The public mobile login endpoint returned its expected HTTP 422 for a deliberately invalid diagnostic login. No Android device was attached for a physical login test.

## Previous local APK — version 2.0.0, build 57

Installable file: [`releases/RESQPERATION-build57.apk`](./releases/RESQPERATION-build57.apk).

- 22,587,429 bytes; version code 57; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `C87022F8B842A18679A6AAE506AAB90A243C72557D0CF9F8CD9AAB05885FD8EE`.
- Android now selects a ready HTTPS route conditionally: configured LAN HTTPS first, Tailscale HTTPS second, then Ngrok. Saved server addresses are fallback routes only.
- The Tailscale HTTPS URL is configured, but Tailscale Serve is still disabled by tailnet policy. Once an administrator enables Serve, run `tailscale serve --bg 8000`; the app can then use it without another APK build.
- No trusted LAN HTTPS endpoint exists yet, so phones on the same Wi-Fi use Ngrok until one is configured. The APK does not permit plain HTTP.
- Verification passed: TypeScript, all 144 mobile regression tests, implementation lint, production HTTPS route validation, signed Android release build, package/version checks, and existing release certificate verification. Public Ngrok readiness returned HTTP 200.
- A connected Android device was not available for a physical install/test.

## Previous local APK — version 2.0.0, build 56

Installable file: [`releases/RESQPERATION-build56.apk`](./releases/RESQPERATION-build56.apk).

- 22,587,173 bytes; version code 56; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `20FCBF77F8DE01A4F1B3EF4328924CC0214935B40B9B9806A2476DBC0388A266`.
- Android release builds now try configured HTTPS API routes (Ngrok first) before a saved **Server settings** address. A stale saved HTTP LAN address is ignored, so it cannot block Ngrok.
- Household and rescuer overview requests allow 30 seconds for cold-start sync over Ngrok.
- Verification passed: TypeScript, all 143 mobile regression tests, changed implementation lint, signed Android release build, package/version checks, and existing release certificate verification. Public Ngrok readiness returned HTTP 200.
- A connected Android device was not available for a physical install/test. The phone still needs internet, and the laptop, Laravel API, and Ngrok tunnel must be running; offline data is available only after the account has synced on that device.

## Previous local APK — version 2.0.0, build 55

Installable file: [`releases/RESQPERATION-build55.apk`](./releases/RESQPERATION-build55.apk).

- 22,587,149 bytes; version code 55; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `2356F983D335629D71E8DFB9898CD0B33FD107664578AD9E127C76CB11FC2B5C`.
- Household and rescuer overview requests now allow 30 seconds so cold-start data loads can complete over Ngrok instead of timing out at 12 seconds.
- The household initial-sync screen shows the API failure and clarifies that mobile internet works outside LAN/Tailscale when the laptop, Laravel API, and Ngrok tunnel are running.
- Verification passed: TypeScript, all 142 mobile tests, changed-file lint, signed Android release build, package/version checks, and existing release certificate verification. Public Ngrok readiness returned HTTP 200.
- A device still needs internet access to sync fresh data. Offline data is available only after that account has synced successfully on the device.

## Previous local APK — version 2.0.0, build 54

Installable file: [`releases/RESQPERATION-build54.apk`](./releases/RESQPERATION-build54.apk).

- 22,586,829 bytes; version code 54; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `5375198BE7D6A4B60DFB2529931783387AC938936011098665C2CD384FA53521`.
- Household and rescuer overview data is stored in the existing Redux store; the last synced account snapshot remains in local SQLite for offline startup.
- The backend migration `2026_10_29_000001_add_mobile_overview_indexes.php` adds idempotent indexes for household device recency and trusted-household feeds. Migration tests passed; the migration has **not** been run against the shared database.
- API server health probes allow 4 seconds; API calls allow 20 seconds to accommodate cold household overview queries. A saved server is tried before configured routes. Login POSTs can fail over after a connection loss; other writes are not replayed.
- Ngrok is the only configured API route in this APK. Tailscale Serve is disabled and no LAN HTTPS endpoint is configured, so neither is currently a working fallback.
- Verification passed: TypeScript, 27 mobile overview/Redux/transport tests, five backend index/schema/household tests (25 assertions), PHP formatting, signed Android release compilation, package/version checks, and existing release certificate verification.
- Physical-device login, offline startup, and route switching still require confirmation on the affected phones.

## Previous local APK — version 2.0.0, build 53

Installable file: [`releases/RESQPERATION-build53.apk`](./releases/RESQPERATION-build53.apk).

- 22,586,549 bytes; version code 53; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `09FCE66E0FEF9582D14C6A8B51196002C1801DF01042BE14BF4E34BB162AA730`.
- API server health probes allow 4 seconds; API calls allow 20 seconds to accommodate the household overview's cold schema cache. A manually saved server is tried before configured routes. Login POSTs can fail over after a connection loss; other writes are not replayed.
- Ngrok is the only configured API route in this APK. Tailscale Serve is disabled and no LAN HTTPS endpoint is configured, so neither is currently a working fallback. Configure verified HTTPS URLs in the build environment and rebuild to activate them.
- Verification passed: mobile TypeScript check, all 10 focused API transport tests, four backend schema/household route tests (20 assertions), PHP syntax/format checks, signed release compilation, package/version checks, and existing release certificate verification. The configured ngrok readiness endpoint returned `{"status":"ready"}`.
- Local household overview service diagnostics returned HTTP 200 in about 15.5 seconds cold and 9 seconds warm. Physical-device login and route switching still require confirmation on the affected phones.

## Previous local APK - version 2.0.0, build 52

Installable file: [`releases/RESQPERATION-build52.apk`](./releases/RESQPERATION-build52.apk).

- 22,586,561 bytes; version code 52; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `B4581792253EBE2FE48A024B142D0BB1C4F1BBED9A281CA522FA499609A5002E`.
- Rescuer and household overview snapshots now use a server-and-account scope rather than the rotating access token, so verified sessions can reuse the last saved page after token rotation. A matching legacy token-scoped snapshot is migrated on successful session restoration; logout clears the active account's snapshots.
- An offline page is available only after that account has successfully loaded its overview on the device at least once. If no snapshot exists, connect once to sync; snapshots are local to that device and are not copied from the server.
- Build 52 currently has only the ngrok API route configured. Tailscale Serve is disabled by the tailnet administrator, and no LAN HTTPS endpoint is configured; these routes are not active fallbacks in this APK.
- Verification passed: TypeScript, all 138 mobile regression tests, signed release build, package/version checks, and existing release certificate verification. Public API readiness returned HTTP 200. Lint reports one pre-existing hook-dependency warning in `OfflineNavigationScreen.tsx`.
- Physical-device installation and offline/resume behavior still need confirmation on the affected phones.

## Previous local APK - version 2.0.0, build 50

Installable file: [`releases/RESQPERATION-build50.apk`](./releases/RESQPERATION-build50.apk).

- 22,584,969 bytes; version code 50; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `E78C3E7213DBFD5688F4D044D4024C53015CDF72D404D1E27CE23DE7AB1E8BA2`.
- Get code submits directly without requiring phone-field blur or a separate validation request. The backend verifies the registered number before sending.
- Resend wait is 60 seconds; confirmed gateway errors allow immediate retry. Duplicate taps cannot send concurrent requests. The OTP request timeout now exceeds the gateway timeout.
- OTP uses only SMS Gateway, never OneSignal or Semaphore. Operational push alerts remain enabled. Carrier arrival time cannot be guaranteed.
- Backend configuration cache was cleared on the running workspace server; public HTTPS readiness passed. Gateway configuration is present.
- Verification passed: 42 backend auth/alert tests (216 assertions), two recovery-screen interaction tests, TypeScript, signed release compilation, package/version checks, and non-debuggable/HTTPS manifest checks.
- Physical-device installation and live SMS testing were skipped at the user's request.

## Previous local APK — version 2.0.0, build 49

Installable file: [`releases/RESQPERATION-build49.apk`](./releases/RESQPERATION-build49.apk).

- 22,585,413 bytes; version code 49; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `5773780665BF52A1F5F58711CB73F47B6D88B831BCBD87FBC619DB4A1276AD93`.
- Forgot-password sends its request immediately on tap, then disables resend and displays a five-minute countdown to reduce duplicate requests that could invalidate a code already in transit. The app cannot guarantee carrier/provider delivery time.
- Mobile TypeScript check and recovery-screen lint passed; backend auth/OTP tests passed (29 tests, 184 assertions).
- Android production build, APK identity and release-signature verification passed. Build 49 retains the existing signing identity so it updates earlier builds without uninstalling.
- Deploy the backend separately for SMS Gateway-only OTP delivery, then run `php artisan optimize:clear` on that server. Verify SMS delivery on physical devices; OTP requests must never produce app push notifications.

## Previous local APK — version 2.0.0, build 48

Installable file: [`releases/RESQPERATION-build48.apk`](./releases/RESQPERATION-build48.apk).

- 22,585,189 bytes; version code 48; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `A122086CE09A0E7F8540151C9B923D1E3023844067B6065CC9256FD5C0625E7A`.
- Password recovery uses only Android SMS Gateway, addressed to the verified registered phone number. OneSignal SMS and Semaphore OTP paths have been removed. Missing or failed gateway delivery returns an error without falling back to push or another SMS provider. OneSignal remains enabled for operational alerts.
- Mobile TypeScript check, mobile recovery-screen lint, web recovery-screen lint, and backend auth tests (29 tests, 179 assertions) passed.
- Android production build, APK identity and release-signature verification passed. Build 48 retains the existing signing identity so it updates earlier builds without uninstalling.
- Physical-device push/SMS delivery and password recovery remain to be verified.

## Previous local APK — version 2.0.0, build 47

Installable file: [`releases/RESQPERATION-build47.apk`](./releases/RESQPERATION-build47.apk).

- 22,584,813 bytes; version code 47; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `5762BF850F1114549B0B24F7E89BCB9592EF1B5286D69812033499CB89A61ADF`.
- Mobile and web password-recovery screens prevent duplicate sends while an SMS request is in flight and show a one-minute countdown after three code-send attempts. The backend change must also be running for account-scoped cooldowns and informational responses to requests during cooldown.
- Mobile TypeScript check, focused mobile auth/transport tests (19), web/mobile lint, and backend authentication tests (28 tests, 170 assertions) passed.
- Android production build, APK identity and release-signature verification passed. Build 47 retains the existing signing identity so it updates Build 21/45/46 without uninstalling.
- Physical-device SMS delivery and login remain to be verified.

## Previous local APK — version 2.0.0, build 46

Installable file: [`releases/RESQPERATION-build46.apk`](./releases/RESQPERATION-build46.apk).

- 22,584,069 bytes; version code 46; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified.
- SHA-256: `BBE7B084B0799504E92CBF56B609E16019DAAF2F9985C21495FA787B861BAAB0`.
- API routes are checked in order: the configured ngrok base URL first, followed by any configured HTTPS fallbacks. Ngrok is currently the only configured route.
- Mobile TypeScript checks and all seven focused transport tests passed. Android production build, APK identity and signing-certificate verification passed.
- Backend authentication feature tests passed (27 tests, 159 assertions). Accounts with unsupported legacy password values now receive password-reset guidance instead of an HTTP 500; those accounts must reset their password before they can sign in.
- Physical-device installation and login remain to be verified.

## Previous local APK — version 2.0.0, build 45

Installable file: [`releases/RESQPERATION-build45.apk`](./releases/RESQPERATION-build45.apk).

- 22,577,153 bytes; version code 45; package `com.kathlnbarro.resqperationmobile`; existing release signing certificate verified with APK Signature Scheme v2.
- Release API configuration requires HTTPS; previously saved HTTP API addresses are rejected in release mode. The packaged Android manifest explicitly disables cleartext traffic and the APK is not debuggable.
- TypeScript checks and all 130 mobile tests passed during release verification, including six transport-security tests. The earlier handoff reports 39 focused backend tests passing; backend tests were not rerun during artifact verification.
- SHA-256: `2B97935AEFD4A33C618C80CA898313F21F61E04C55FEC59BF668140FA8523AFD`.
- Physical-device installation, login, background location, dispatch alarms, and push delivery remain to be verified for this APK.
- The existing API listener was still bound to `0.0.0.0:8000` during verification. The new loopback startup default takes effect only after that service is safely restarted; this release verification did not restart it.

## Previous local APK — version 2.0.0, build 44

Installable file: [`releases/RESQPERATION-build44.apk`](./releases/RESQPERATION-build44.apk).

- 22,577,265 bytes; version code 44; package `com.kathlnbarro.resqperationmobile`; existing release signature verified.
- The rescuer and household offline fallback views display `OFFLINE MODE`.
- TypeScript checks and all 124 mobile tests passed. Release APK identity, non-debuggable status, and signing certificate were verified.
- SHA-256: `3349219A03E6B6D21F59A0D5A92DEDED3B337A0D1842E7C59D0E4F93A2AF2829`.

## Build 42 notes — version 1.0.0

Local file: [`releases/RESQPERATION-build42.apk`](./releases/RESQPERATION-build42.apk).

- 22,574,181 bytes; version code 42; existing release signature verified.
- Restored native map mounting across Android lifecycle changes; the embedded rescuer map uses a TextureView inside its scroll container.
- Undownloaded map packs no longer replace the street-map style. A failed saved style falls back to the street map.
- Preserved Expo's reflection-loaded `RNHeadlessAppLoader` in the release shrinker. Build 41 logged ClassNotFoundException for this removed class; build 42 retains it and the error was absent during the emulator check.
- Dispatch actions reuse GPS saved within 30 seconds. New GPS acquisition has an eight-second timeout. Navigation overview/bootstrap requests run concurrently.
- 122 mobile tests and TypeScript checks passed. Build 42 was installed in the Android emulator; navigation map rendering and background/resume were checked. Map-tab mounting and style fallback have component regression tests. Authenticated field operations, heat and performance on the user's physical phone remain unverified.
- SHA-256: `E71B460732163D805ADD4E11E0F8E53C3150D1CD56C650DE2867FA2AD6F8BAAA`.

## Previous local APK — version 1.0.0, build 40

Local copy: [`releases/RESQPERATION-build40.apk`](./releases/RESQPERATION-build40.apk).

- Download: **22,492,501 bytes**.
- Package: `com.kathlnbarro.resqperationmobile`; version code **40**; not debuggable.
- APK Signature Scheme v2 verification passed using the existing release certificate.
- SHA-256:
  `88E0F8951C7A029ABBC0BC15EA02E0EB23E4E7EFB58743FFFC1BFD51C519DA98`.
- Evacuation-center vehicle routes now use the same OSRM road-routing service as
  dispatch routes; successful center routes are cached locally and reused when
  the rescuer's origin and center destination remain nearby. The backend change
  must be deployed for this routing behavior to be available.
- The MapLibre map is released while its screen is unfocused; route rendering is
  capped at 800 points on the center map and 1,200 points in dispatch
  navigation. GPS sampling and HQ uploads remain movement/time limited. Route
  refresh requests are cancelled when navigation is left.
- TypeScript checks, focused map/cache/GPS tests, rescuer/household login-flow
  tests, backend login/navigation tests, production APK build, and APK identity
  and signing-certificate verification passed. Physical device performance and
  live routing still need to be checked on target phones.

## Historical GitHub release — version 1.0.0, build 6


[Download the signed APK from GitHub](https://github.com/pyunpyunn/G10-CAPSTONE/releases/download/v1.0.0-build6/RESQPERATION.apk)

Local copy: `releases/RESQPERATION.apk`.

The build 6 release details below are retained as historical documentation;
build 45 above is the latest local APK.

- Download: **24,303,289 bytes (24.3 MB / 23.18 MiB)**.
- Previous development APK: 227,634,757 bytes; this release is **89.3% smaller**.
- Uncompressed APK contents: 55,542,553 bytes; installed size also includes
  Android extraction, compiled code, application data and caches.
- Embedded Hermes bundle: 3,571,080 bytes. arm64-v8a only; minimum SDK 24
  (Android 7.0), target SDK 36.
- APK Signature Scheme v2 verification passed. Android manifest is not
  debuggable and declares no Expo dev launcher. Native OneSignal receivers,
  notification permission and Firebase messaging service are present.
- SHA-256:
  `ac968ae871baf84e84066c658b8e28a2b18b2658c09918cb66f99167d3dcc91c`.
- [EAS build record](https://expo.dev/accounts/kathlnbarro/projects/frontend-mobile/builds/baa938bc-c3a4-48a5-9b40-62a5c5442969).

The GitHub Release hosts the APK independently of the Expo artifact's expiry.

One installed RESQPERATION app supports both household and rescuer accounts.
The account role selects the existing console after login. The production build
embeds JavaScript, Hermes bytecode, fonts and UI assets. Expo Go, a QR scan and
Metro are not required on the phone. Expo remains the build framework.

## Build and install

```powershell
cd C:\backend\G10CAPSTONE\resqperation-system\frontend-mobile
npm ci
npm run check
npm run build:android
```

EAS signs the release APK using this project's existing remote signing key and
provides an installation/download URL when the build finishes. Install the APK
from that URL and allow Android's install-from-this-source prompt. Subsequent
updates must use the same signing key. Do not distribute the private key.

Optional USB installation:

```powershell
adb install -r .\releases\RESQPERATION.apk
```

Google Play uses an Android App Bundle rather than this downloadable APK:

```powershell
npm run build:android:store
```

## API hosting

**Updated:** See [automatic API connection fallback](./TAILSCALE_LAN.md). Build
21 contains API readiness probing, but its production configuration includes
only the ngrok URL; it has no configured Tailscale or LAN fallback. The mobile
client now probes the base URL first, followed by fallback URLs in the order
listed in `EXPO_PUBLIC_API_FALLBACK_URLS`.

The current Tailscale Serve feature is disabled by the tailnet administrator,
and the backend has no HTTPS listener on its LAN address. Release APKs reject
HTTP API URLs. Add these routes only after valid, phone-trusted HTTPS endpoints
are available and tested. All routes must reach the same Laravel backend and
database. Never expose the database port or embed Laravel secrets or the
OneSignal REST API key into the app.

## OneSignal

- App ID: `bc6266ac-90a4-4bfe-b4d5-59c57939e7a5` (matches the backend).
- Native OneSignal SDK and production plugin configuration remain enabled.
- Login associates the existing household/rescuer user ID with OneSignal;
  notification permission and subscription registration use the existing flows.
- Android notification permission must be allowed. Google Play Services and
  OneSignal's configured FCM platform credentials are required.
- The OneSignal API accepted the backend credentials during validation; existing
  delivery history included a successful recipient. This is not a delivery test
  from the newly built APK. Verify foreground/background delivery on a phone
  using a test account before broad distribution.
- Subscription changes and app foreground refresh registration; the former
  unconditional 30-second subscription polling timer was removed.
- Keep the existing backend queues/scheduler running for queued dispatch push,
  reminders and broadcasts. A reachable API alone does not run queued jobs.

## Size and device support

- arm64-v8a only, Android 7.0+; **32-bit-only Android phones cannot install it**.
  Low-end hardware support still needs a real-device check. Build a separate
  armeabi-v7a variant if the device fleet includes 32-bit phones.
- Hermes, R8 code minification and resource shrinking are enabled. Native
  libraries are compressed in the APK; Android extracts them during install, so
  installed storage usage is higher than the APK download size.
- Expo dev client/launcher was removed. All existing application dependencies
  needed for maps, radio/audio, photos, QR, push and navigation were preserved.
- Direct icon imports exclude unused font families: export assets fell from
  **47 to 30**; Hermes bundle from **5.88 MB to 5.59 MB** in local export checks.
- Build upload excludes backend/web code, secrets, native build folders and
  generated resources: **690 MB → 702 KB**. This is source-upload size, not APK
  size. The generated native project is rebuilt from `app.config.js` in EAS.
- No mandatory secondary application-resource download or OTA update is added.
  API data, photos and online map tiles still need network access. Offline map
  packs remain an explicit optional Wi-Fi download and are not bundled into APK.
- APK measurements are recorded above. RAM,
  startup and battery usage require a physical low-spec device; no phone was
  attached to this build workspace.

## Validation and backend prerequisite

`npm run check` passed. The 10 existing/new map, geometry and pack-download tests
passed. Android production export passed. Backend auth/navigation tests passed
(14 tests, 72 assertions). Public API live/readiness checks returned HTTP 200.

The four navigation migrations 000030–000033 were applied to `resq_local` because
the device-bound rescuer login requires their tables. New string foreign-key
columns now inherit their parent MySQL collations. Unrelated pending migrations
were not applied. Offline route/tile deployment still has the prerequisites
documented in `../docs/OFFLINE_NAVIGATION_PROGRESS.md`.
