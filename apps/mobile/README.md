# @loop/mobile

The LOOP contractor app (Expo / React Native), a thin client over `/api/v1`. See
[ADR 0015](../../docs/design-and-planning/adr/0015-contractor-app-stack.md).

## Requirements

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

## Acceptance check (11A)

1. Sign in; see your name and the badge that matches the web.
2. Kill and relaunch the app: still signed in.
3. Wait 15 minutes, then reload the home screen: it refreshes silently.
4. On the web, "Sign out everywhere": the app signs out on its next request.
5. Sign out in the app: you are back at sign-in.

Refresh-token reuse signing the app out is covered by the server integration test and the session unit tests.

## Privacy

The refresh token and a random install id are kept in the Keychain (this device only). The access token is held in
memory. No analytics or crash reporting is included until a DPIA decision. Never log tokens, emails or codes.
