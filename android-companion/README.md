# Kotbari Dawah Companion (Android Capacitor App)

Privacy-preserving Android companion app for **Kotbari Dawah Movement – Dawah Tracking Portal**.
Reads **strictly aggregate** daily screen time (`UsageStatsManager` / `UsageEvents`), unlock/pickup counts, category totals (`social`, `video`, `games`, `islamic`, `other`), and top app minutes, then syncs via `POST /api/my-time/sync` using the member's Bearer JWT token.

> **Important:** Browser URLs, search history, chat/message content, notifications, keystrokes, screenshots, and location are **never** accessed or transmitted.
> Also note: AI Studio cannot compile Android APKs directly in the cloud workspace — follow the Android Studio steps below on your development machine.

---

## 1. Local Setup & Capacitor Sync

```bash
cd android-companion
npm install
npm run build
npx cap add android
```

Copy the native Android source & manifest snippets from `android-native/` into the generated `android/` folder:

1. Replace `android/app/src/main/AndroidManifest.xml` with `android-native/app/src/main/AndroidManifest.xml` (adds `PACKAGE_USAGE_STATS`, `INTERNET`, and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`).
2. Add `implementation 'androidx.work:work-runtime-ktx:2.9.1'` inside `android/app/build.gradle` `dependencies { ... }` (see `android-native/app/build.gradle`).
3. Copy all `.kt` files from `android-native/app/src/main/java/org/kotbaridawah/companion/` into `android/app/src/main/java/org/kotbaridawah/companion/`:
   - `MainActivity.kt`
   - `UsageStatsHelper.kt`
   - `UsageAccessPlugin.kt`
   - `ScreenTimeSyncWorker.kt`
4. Run:
   ```bash
   npm run cap:sync
   npx cap open android
   ```

---

## 2. Building & Sideloading a Release APK (Android Studio)

1. In Android Studio, choose **Build → Generate Signed Bundle / APK... → APK**.
2. Create or select a release `.jks` keystore (`keyAlias`, keystore & key passwords — store offline safely).
3. Build the `release` variant (`app-release.apk`).
4. Distribute to members for sideloading:
   - On Android phone, tap the downloaded `app-release.apk`, allow **Install unknown apps** if prompted, and install.
   - Open **Kotbari Dawah Companion** → enter Portal Server URL + member username/password → tap **Usage Access সেটিংস খুলুন** → enable **Kotbari Dawah Companion** → optionally allow Battery Optimization exemption for reliable 15-minute `WorkManager` syncs.

---

## 3. Google Play Store Compliance (`PACKAGE_USAGE_STATS`)

`android.permission.PACKAGE_USAGE_STATS` is a **restricted / special app access permission** reviewed carefully by Google Play:

1. **App Content → Sensitive Permissions / Usage Access Declaration**:
   - Declare clearly that the app's core functionality is voluntary self-monitoring & personal screen-time tracking within the member's Kotbari Dawah portal account.
   - Explain why `UsageStatsManager` is required (automated daily aggregate minutes & category totals without manual entry) and provide a short screencast demonstrating the Bengali **Permission Explainer** screen leading to Android's **Usage Access** settings.
2. **Data Safety & Privacy Policy**:
   - Host a public Privacy Policy URL linked in Play Console and inside the app.
   - State explicitly:
     - **Collected**: Daily total screen minutes, unlock count, category breakdown, top app names + minutes (only after explicit login + OS permission grant).
     - **Not Collected**: URLs, messages, notification text, keystrokes, audio, location.
     - **User Control & Deletion**: Members can pause sync anytime, revoke Usage Access in Android Settings, or permanently delete all synced data via **কম্প্যানিয়ন স্ক্রিন টাইম ডেটা মুছুন** (`DELETE /api/my-time/data`).
