# Adding a beta version to the Apple Store (TestFlight)

After creating an **Apple Developer account**, use **TestFlight** to distribute beta builds to testers. When you’re ready for public release, you submit the same app from App Store Connect for App Store review.

Your app uses bundle ID **`com.thomascortebeeck.waypoint`** and display name **Waypoint**. Keep these consistent in App Store Connect and Xcode.

---

## TestFlight vs Distribution — Do I need to complete Distribution first?

**No.** You do **not** need to complete the Distribution page (screenshots, description, “Add for Review”) to use TestFlight.

- **TestFlight** only needs a **build uploaded** from Xcode. If you see “No Builds” or “Submit a build to start testing,” it means no IPA has been uploaded yet. Upload a build (steps 3–4 below); after processing it appears under TestFlight and you can add testers.
- **Distribution** (“1.0 Prepare for Submission”) is for **releasing on the public App Store**. Fill that in and use “Add for Review” only when you want the app to go live on the store.

**Order:** Upload build → TestFlight gets the build → add testers. Complete Distribution later when you’re ready for public release.

---

## 1. App Store Connect — Register the app

1. Go to [App Store Connect](https://appstoreconnect.apple.com) and sign in with your Apple Developer account.
2. Open **My Apps** → **+** (or **Add App**) → **New App**.
3. Fill in:
   - **Platforms:** iOS
   - **Name:** Waypoint (or the name you want on the store)
   - **Primary Language:** your choice (e.g. English)
   - **Bundle ID:** select **`com.thomascortebeeck.waypoint`**
     - If it’s not in the list, create it first in the [Developer portal](#2-apple-developer-portal--bundle-id-and-capabilities) (see step 2 below).
   - **SKU:** e.g. `waypoint-ios` (unique identifier for your records)
   - **User Access:** Full Access (or limit if you use a team)
4. Click **Create**. You’ll land on the app’s **App Store** tab; you can leave the store listing for later.

---

## 2. Apple Developer portal — Bundle ID and capabilities

1. Go to [Apple Developer → Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list).
2. **Identifiers** → **+** to add an identifier.
3. Choose **App IDs** → **App** → Continue.
4. **Description:** e.g. `Waypoint iOS`.
5. **Bundle ID:** **Explicit** → `com.thomascortebeeck.waypoint` (must match `ios/Runner.xcodeproj`).
6. Enable any **Capabilities** your app uses (e.g. Sign in with Apple, Push Notifications, Associated Domains). Match what you enable in Xcode.
7. Register. The Bundle ID will then appear in App Store Connect when creating the app.

---

## 3. Build and archive in Xcode (on a Mac)

1. **Open the project:**  
   From the Waypoint repo root, open **`ios/Runner.xcworkspace`** in Xcode (not the `.xcodeproj`).

2. **Signing:**
   - Select the **Runner** project in the navigator → **Runner** target → **Signing & Capabilities**.
   - Check **Automatically manage signing**.
   - **Team:** your Apple Developer team.
   - **Bundle Identifier:** `com.thomascortebeeck.waypoint` (should already be set).

3. **Scheme and destination:**
   - Scheme: **Runner**.
   - Destination: **Any iOS Device (arm64)** (no simulator — archiving requires a device destination).

4. **Archive:**
   - Menu: **Product** → **Archive**.
   - Wait for the archive to finish. The **Organizer** window opens with your archive.

5. **Version and build number (optional but recommended):**
   - In the project, **Runner** target → **General** → **Version** (e.g. `1.0.0`) and **Build** (e.g. `1`).  
   - Or set via Flutter: in `pubspec.yaml`, `version: 1.0.0+1` (name+build). Then archive again so the uploaded build has the right build number.

---

## 4. Upload to TestFlight

1. In **Organizer**, select the archive you just created.
2. Click **Distribute App**.
3. **Destination:** **App Store Connect** → Next.
4. **Distribution:** **Upload** → Next.
5. **Options:** leave defaults (e.g. upload symbols, manage version and build automatically) → Next.
6. **Automatically manage signing** if offered → Next.
7. Review and click **Upload**. Wait until the upload completes.

---

## 5. TestFlight — Build processing and testers

1. In [App Store Connect](https://appstoreconnect.apple.com) → **My Apps** → **Waypoint** (or your app name).
2. Open the **TestFlight** tab.
3. Wait for the build to appear and for status to change from “Processing” to **Ready to submit** (often 5–30 minutes). If the build is missing, wait a bit and refresh; first build can take longer.

4. **Internal testing (up to 100 testers, no review):**
   - **TestFlight** → **Internal Testing** → **+** to create a group (e.g. “Internal team”).
   - Add testers by email (they must be in your App Store Connect **Users and Access** with at least **App Manager** or **Developer** role, or **Admin**).
   - Select the build and enable the group. Testers get an email and install via the TestFlight app.

5. **External testing (up to 10,000 testers, first build per build number needs Beta App Review):**
   - **TestFlight** → **External Testing** → **+** to create a group.
   - Add testers by email (no need to be in Users and Access).
   - For the **first** external build, you must submit for **Beta App Review** (similar to App Store review; provide test account and notes if needed). After approval, testers get the invite and install via TestFlight.

---

## 6. When you’re ready for the App Store (production)

1. In App Store Connect → **Waypoint** → **App Store** tab.
2. Create a **new version** (e.g. 1.0.0) and fill in:
   - Screenshots, description, keywords, privacy policy URL, etc.
   - **Build:** select the build you uploaded (or a newer one from TestFlight).
3. Complete **Pricing and Availability**, **App Privacy**, and **App Review Information**.
4. Submit for **App Review**. After approval, the app goes live on the App Store.

---

## Checklist summary

| Step | Where | Action |
|------|--------|--------|
| 1 | App Store Connect | Create app with bundle ID `com.thomascortebeeck.waypoint` |
| 2 | Developer portal | Register Bundle ID and capabilities if not already |
| 3 | Xcode (Mac) | Signing → Any iOS Device → Product → Archive |
| 4 | Xcode Organizer | Distribute App → App Store Connect → Upload |
| 5 | App Store Connect → TestFlight | Wait for processing → add Internal/External testers |
| 6 | App Store Connect → App Store | When ready: add version, build, metadata → Submit for Review |

---

## Troubleshooting

- **“No accounts with App Store Connect access”**  
  Sign in to Xcode with your Apple ID: **Xcode** → **Settings** → **Accounts** → **+** → Apple ID. Use the same account that has the Developer role in App Store Connect.

- **“Bundle ID not found” in App Store Connect**  
  Create the App ID in [Identifiers](https://developer.apple.com/account/resources/identifiers/list) first (step 2), then create the app again in App Store Connect.

- **“Missing compliance” or export / encryption**  
  In App Store Connect → TestFlight → build → answer the **Export Compliance** and **Encryption** questions (e.g. “No” if you don’t use custom encryption). Required before testers can install.

- **Google Maps / Firebase on device**  
  For the map and auth to work on device, ensure **Google Maps API key** is set (e.g. in `ios/Runner/AppDelegate.swift`) and, if you use Google Sign-In, **GoogleService-Info.plist** is in `ios/Runner/`. See [DEPLOYMENT_IOS_ANDROID.md](DEPLOYMENT_IOS_ANDROID.md) and [GOOGLE_AUTH_SETUP.md](GOOGLE_AUTH_SETUP.md).

---

## See also

- [DEPLOYMENT_IOS_ANDROID.md](DEPLOYMENT_IOS_ANDROID.md) — Local iOS/Android setup, CI, and secrets
- [Apple: TestFlight](https://developer.apple.com/testflight/)
- [App Store Connect Help](https://help.apple.com/app-store-connect/)
