# Deploy Farm Supervisor & Farm Worker APKs (Free)

This guide explains how to build **free Android APKs** for both apps.

> **Do NOT use** `expo build:android` — that command is deprecated and will fail. Use **EAS Build** instead.

## Prerequisites

1. **Expo account** (free): [expo.dev/signup](https://expo.dev/signup)
2. **EAS CLI**: `npm install -g eas-cli` (or use `npx eas` — no install needed)
3. **Login**: `eas login`

## Option A: Cloud Build (Free Tier)

Expo's free plan includes **30 builds/month** for Android.

### Build Farm Supervisor APK

```bash
cd Farm-supervisor
npm run build:apk
```

### Build Farm Worker APK

```bash
cd worker
npm run build:apk
```

After each build completes, you'll get a **download link** for the APK. Share this link to install on devices (no Play Store needed).

---

## Option B: Local Build (100% Free, No Quota)

Build APKs on your machine with **no cloud quota**.

**Requirements:**
- [Android Studio](https://developer.android.com/studio) installed
- Android SDK & NDK configured

### Build locally

```bash
# Farm Supervisor
cd Farm-supervisor
npm run build:apk:local

# Farm Worker
cd worker
npm run build:apk:local
```

APKs will be saved in the project directory.

---

## Before First Build

1. **Login to EAS** (one-time):
   ```bash
   eas login
   ```

2. **Configure project** (one-time per app):
   ```bash
   cd Farm-supervisor
   eas build:configure
   ```
   Repeat for `worker` if prompted.

3. **Ensure assets exist**: Both apps need `assets/images/` with:
   - `icon.png`
   - `android-icon-foreground.png`
   - `android-icon-background.png`
   - `android-icon-monochrome.png`
   - `splash-icon.png`
   - `favicon.png`

---

## Production: Backend URL

The **Worker app** connects to the Farm-supervisor backend. For production:

1. Deploy the backend (e.g. [Railway](https://railway.app), [Render](https://render.com), or your server)
2. Update `worker/constants/config.ts`:
   ```ts
   export const API_BASE_URL = 'https://your-backend.com/api';
   ```
3. Rebuild the Worker APK

---

## App Details

| App | Package ID | Name |
|-----|------------|------|
| Supervisor | `com.farm.supervisor` | Farm Supervisor |
| Worker | `com.farm.worker` | Farm Worker |

---

## Troubleshooting

- **"No Expo account"**: Run `eas login` and create a free account
- **"Android SDK not found"** (local build): Install Android Studio and run `eas build:configure`
- **Build fails**: Check that all `assets/images/*` files exist in each app
