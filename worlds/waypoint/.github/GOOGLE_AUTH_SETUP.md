# Google Authentication setup

This doc describes how to enable **Google Sign-In** for the Waypoint app (Firebase Auth + Google provider) and how it fits with GitHub Actions and secrets.

## Overview

- **Web:** The app uses Firebase’s **signInWithPopup(GoogleAuthProvider)**. No extra client ID or secret is needed in the app; Firebase uses the OAuth client configured in your Firebase project.
- **iOS / Android:** The app uses the **google_sign_in** package and needs the **Web client ID** (OAuth 2.0 client ID of type “Web application”) so the Google id token is valid for your Firebase project. Pass it at build time via `--dart-define=GOOGLE_SIGN_IN_WEB_CLIENT_ID=...` (or from `.env` in local scripts).

## 1. Enable Google sign-in in Firebase

1. Open [Firebase Console](https://console.firebase.google.com/) → your project.
2. Go to **Authentication** → **Sign-in method**.
3. Click **Google** → turn **Enable** on → set **Project support email** → **Save**.
4. In the same dialog you’ll see **Web SDK configuration** with:
   - **Web client ID** (e.g. `123456789-xxx.apps.googleusercontent.com`)
   - **Web client secret** (you don’t put the secret in the Flutter app; Firebase uses it server-side.)

You’ll need the **Web client ID** for iOS/Android (see below). For web, no extra config is needed in the app.

## 2. Google Cloud Console (same project)

Firebase uses a Google Cloud project. Ensure the following:

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and select the **same project** as Firebase (same project ID).
2. **APIs & Services** → **Enabled APIs**: no extra API is required for basic Google Sign-In; Firebase Auth is enough.
3. **APIs & Services** → **Credentials**: you should see an **OAuth 2.0 Client ID** of type **Web client** (created when you enabled Google in Firebase). This is the **Web client ID** you use for mobile.

### Authorized origins (for web)

For **web**, Firebase Hosting uses your domains. Ensure in **Credentials** → your **Web client**:

- **Authorized JavaScript origins** include:
  - `https://<your-project>.web.app`
  - `https://<your-project>.firebaseapp.com`
  - Your custom domain(s), e.g. `https://waypoint.tours`, `https://www.waypoint.tours`
  - For local dev: `http://localhost` and `http://localhost:<port>` (e.g. `http://localhost:7357`)

If you use a second OAuth client for something else, add the same origins there if that client is used on web.

## 3. Android (optional, for Google Sign-In on device)

1. **Firebase Console** → **Project settings** → **Your apps** → Android app (package `com.thomascortebeeck.waypoint`).
2. Add your **SHA-1** fingerprint (debug and/or release). See [Authenticating Your Client](https://developers.google.com/android/guides/client-auth).
   - **From the project root**, get SHA-1 with the Gradle wrapper:
     - **Windows (PowerShell or cmd):** `cd android` then `.\gradlew.bat signingReport`
     - **macOS/Linux:** `cd android` then `./gradlew signingReport`
     - In the output, find **SHA-1** (and SHA-256) under the `debug` variant and add them in Firebase.
   - **Alternative:** In Android Studio, **Gradle** panel → **android** → **Tasks** → **android** → **signingReport**, or **Build** → **Generate Signed Bundle/APK** and view the key fingerprint for the debug keystore.
3. Download an updated `google-services.json` if needed and use it in `android/app/`.

No need to add a separate “Android” OAuth client for Google Sign-In if you use the Web client ID as `serverClientId` in the app (the app does this).

## 4. iOS (optional, for Google Sign-In on device)

1. **Firebase Console** → **Project settings** → **Your apps** → iOS app (bundle ID `com.thomascortebeeck.waypoint`).
2. Ensure **GoogleService-Info.plist** is in `ios/Runner/` (e.g. from `flutterfire configure` or from CI secret `GOOGLE_SERVICE_INFO_PLIST`).
3. If you use a custom URL scheme for Google Sign-In, it should be set in Xcode and in the Firebase/Google Cloud OAuth client. Often the default setup from FlutterFire is enough.

## 5. Passing the Web client ID (iOS/Android only)

The app reads the Web client ID from the environment at build time:

- **Name:** `GOOGLE_SIGN_IN_WEB_CLIENT_ID`
- **Value:** The **Web client ID** from Firebase Console → Authentication → Sign-in method → Google → Web SDK configuration (same as in Google Cloud Console → Credentials → Web client).

### Local development (mobile)

- **Option A:** Run with dart-define:
  ```bash
  flutter run --dart-define=GOOGLE_SIGN_IN_WEB_CLIENT_ID=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com
  ```
- **Option B:** Add to `.env` (gitignored) and use a script that passes it to `flutter run` (e.g. `--dart-define=GOOGLE_SIGN_IN_WEB_CLIENT_ID=$env:GOOGLE_SIGN_IN_WEB_CLIENT_ID` in PowerShell). You can add a line to `.env.example`:
  ```
  GOOGLE_SIGN_IN_WEB_CLIENT_ID=your_web_client_id.apps.googleusercontent.com
  ```

If the Web client ID is not set on iOS/Android, the Google Sign-In button will show “Google Sign-In is not configured.”

### CI (GitHub Actions)

- **Web deploy** (Firebase Hosting): Google Sign-In on web uses Firebase popup; **no** `GOOGLE_SIGN_IN_WEB_CLIENT_ID` is needed for the web build.
- **Android/iOS builds:** If your workflow builds an app that should support Google Sign-In on device, add a repo secret `GOOGLE_SIGN_IN_WEB_CLIENT_ID` and pass it in the build step, e.g.:
  ```
  flutter build apk --dart-define=GOOGLE_SIGN_IN_WEB_CLIENT_ID=${{ secrets.GOOGLE_SIGN_IN_WEB_CLIENT_ID }}
  ```
  Same for `flutter build ios` if you use dart-define there.

## 6. Security and secrets

- **Do not commit** the Web client secret or any private keys. Only the **Web client ID** is used in the app (and is not secret; it identifies your app to Google).
- Prefer **not** committing the Web client ID in repo if you want to restrict which builds can sign in (e.g. use GitHub Secrets and dart-define in CI).
- Document any new secret in [DEPLOYMENT_HOSTING.md](DEPLOYMENT_HOSTING.md) and [DEPLOYMENT_IOS_ANDROID.md](DEPLOYMENT_IOS_ANDROID.md) as in the table below.

## Quick checklist

| Step | Web | Android | iOS |
|------|-----|---------|-----|
| Enable Google in Firebase Auth | ✅ | ✅ | ✅ |
| Authorized JavaScript origins (Web client) | ✅ | — | — |
| SHA-1 in Firebase (Android app) | — | ✅ | — |
| GoogleService-Info.plist | — | — | ✅ |
| GOOGLE_SIGN_IN_WEB_CLIENT_ID (dart-define or env) | Not needed | Optional* | Optional* |

\* Optional for build; required at runtime for the Google Sign-In button to work on device. If not set, the button shows “Google Sign-In is not configured.”

## See also

- [Firebase: Federated identity & social sign-in (Flutter)](https://firebase.google.com/docs/auth/flutter/federated-auth)
- [DEPLOYMENT_HOSTING.md](DEPLOYMENT_HOSTING.md) — Web deploy and required secrets
- [DEPLOYMENT_IOS_ANDROID.md](DEPLOYMENT_IOS_ANDROID.md) — Mobile builds and secrets
- [.cursor/rules/security-secrets.mdc](../.cursor/rules/security-secrets.mdc) — Project rules for API keys and secrets
