# @loop/mobile

The LOOP contractor app (Expo / React Native), a thin client over `/api/v1`. See
[ADR 0015](../../docs/design-and-planning/adr/0015-contractor-app-stack.md).

## iOS requirements

- A Mac with Xcode and the iOS simulator.
- A development build (`pnpm ios`), not Expo Go.

## Run

From the repository root:

```bash
pnpm install
docker compose up -d
pnpm db:migrate && pnpm db:seed
pnpm build          # the app reads the built output of the shared packages
pnpm dev            # API on :3000, plus web and admin
```

Then, in `apps/mobile`:

```bash
cp .env.example .env
pnpm ios            # first run: generates ios/ and builds the development app
pnpm start          # later runs: just the JavaScript server
```

- The simulator reaches the API at `http://localhost:3000`. A physical device needs your Mac's LAN IP in
  `EXPO_PUBLIC_API_BASE_URL`.
- "New to LOOP?" opens `/join` on the API origin. With `pnpm dev` the website is on its own port, so set
  `EXPO_PUBLIC_WEB_BASE_URL` to it.
- The seed creates no contractor you can sign in as: register one through the web join flow first, then read the
  sign-in code from Mailpit (`http://localhost:8025`).
- `ios/` and `android/` are generated from `app.config.ts` and are not committed.
- There is no `build` script: store builds go through EAS or Xcode, and the production image excludes the app.

## Android

Android is a second build of the same code ([11D plan](../../docs/design-and-planning/phases/phase-11d-android-app-plan.md)).
It builds on Windows, macOS or Linux.

Requirements:

- Android Studio (for the SDK) and an emulator, or a device with USB debugging.
- JDK 17, which React Native 0.88 requires. Point `JAVA_HOME` at it.
- `ANDROID_HOME` set to the Android SDK folder.

Start the API as above, then, in `apps/mobile`:

```bash
cp .env.example .env
pnpm android                          # first run: generates android/ and builds the development app
pnpm start                            # later runs: just the JavaScript server
adb reverse tcp:3000 tcp:3000         # lets the emulator or a USB device use http://localhost:3000
```

- Without `adb reverse`, the emulator reaches your machine at `http://10.0.2.2:3000`, so put that in
  `EXPO_PUBLIC_API_BASE_URL`.
- Only debug builds allow plain HTTP. Release builds must point at HTTPS.
- Android push needs `GOOGLE_SERVICES_JSON`, the path to the environment's Firebase config file (11D H2). Never commit
  that file. Without it the app builds with Android push switched off.

## Acceptance check (11A)

The five checks apply to iOS and Android.

1. Sign in; see your name and the badge that matches the web.
2. Kill and relaunch the app: still signed in.
3. Wait 15 minutes, then reload the home screen: it refreshes silently.
4. On the web, "Sign out everywhere": the app signs out on its next request.
5. Sign out in the app: you are back at sign-in.

Refresh-token reuse signing the app out is covered by the server integration test and the session unit tests.

## Privacy

The refresh token and a random install id are kept in the Keychain (this device only). The access token is held in
memory. On Android the token store is excluded from backups. No analytics or crash reporting is included until a DPIA decision. Never log tokens, emails or codes.
