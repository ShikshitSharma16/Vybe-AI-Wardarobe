# VYBE — Automatic Android Shopping Companion: Technical Feasibility Audit

**Project Root:** `D:\Projects\VYBE-AI-Wardrobe`  
**Target Device:** Samsung Galaxy A34 5G (Android 14+ / One UI)  
**Budget Constraint:** ₹0 (No paid APIs, no paid cloud AI, no Android Studio requirement)  
**Audit Mode:** Read-only feasibility & architecture design (zero production code modified)

---

## 1. Existing Architecture Findings

Inspection of the current repository confirms the following baseline:

| Layer | Current State in Repository | Implications for Shopping Companion |
|---|---|---|
| **Frontend Runtime** | `frontend/package.json`: Expo SDK `~57.0.30`, React Native `0.86.3`, React `19.2.3`, `expo-router` `~57.0.28`. Currently runs in **Expo Go** (`frontend/app.json` has **no** `android/` native project folder and **no** `expo-notifications` or custom native modules). | **Expo Go cannot execute `MediaProjection`, Android `ForegroundService`, or Google ML Kit native SDKs.** A native Android build (APK) is mandatory for this feature. |
| **Backend API & Auth** | `backend/src/index.js`: Express `^5.3.0` + Mongoose `^9.11.4` (MongoDB Atlas). Models: `Garment`, `Outfit`, `WearHistory`, `UserProfile`, `TryOnJob`. Context/auth via `resolveUserContext` (`x-user-id`). Wardrobe images hosted on Cloudinary. | Existing `Garment` records (`category`, `color`, `style`, `season`, `wearCount`) and `recommendationEngine.js` can be reused directly without duplicating the database. |
| **Local AI Service** | `ai-service/main.py`: FastAPI CPU ViT classifier (`models/clothing-classifier/best_model`), 6 classes (`pants -> trousers`, `shirt -> shirt`, `shoes -> shoes`, `shorts -> shorts`, `sweater -> sweater`, `top -> t-shirt`), 89.33% test accuracy (`final_test_results.json`), `CONFIDENCE_THRESHOLD = 0.65`. | **Insufficient alone** for shopping recognition: cannot read product titles, INR prices, brands, or distinguish `Trackpants`, `Kurta`, `Jacket`, `Blazer`, `Dress`, or `Watch`. Useful only as an optional secondary visual hint. |
| **Notifications** | No push or local notification library (`expo-notifications` or Android `NotificationManager`) is currently configured in `frontend/`. | A dismissible Android notification channel (`NotificationCompat` + `POST_NOTIFICATIONS`) must be added in the native companion layer. |
| **Device & Build Workflow** | Tested on Samsung Galaxy A34 5G via Expo Go; no local Android Studio / native Gradle setup in the repo. | **EAS Build Free Tier** (15 Android builds/month, `buildType: "apk"`) can compile a native Android APK in the cloud for ₹0 without Android Studio. |

---

## 2. Recommended Architecture Diagram

```mermaid
flowchart TD
    User["User taps Start Shopping Mode in Companion"] --> Consent["Android System MediaProjection Consent Dialog"]
    Consent -->|"User selects Myntra / Amazon / Flipkart / Chrome"| FGS["Android Foreground Service (mediaProjection + persistent notification)"]
    FGS --> VD["VirtualDisplay + ImageReader (throttled 1 frame / 1.5-2.0s)"]
    VD --> SecureCheck{"FLAG_SECURE or sensitive screen?"}
    SecureCheck -->|"Black frame / password / UPI / card screen"| Skip["Discard frame in RAM immediately"]
    SecureCheck -->|"Product page visible"| Diff{"Frame / Title Hash Changed?"}
    Diff -->|"Unchanged (idle or same product)"| Skip
    Diff -->|"New product detected"| MLKit["On-Device ML Kit Text Recognition v2 (OCR)"]
    MLKit --> Parser["On-Device Apparel & Price Parser (Title, Category, Color, INR Price)"]
    Parser -->|"Text-only DTO (no screenshot uploaded)"| Backend["VYBE Backend: POST /api/companion/evaluate"]
    Backend --> DB["MongoDB Wardrobe (Garment + recommendationEngine)"]
    DB --> Result["Match Score / Duplicate Alert / Gap Status"]
    Result --> Notif["Dismissible Android Notification (View in VYBE / Stop Shopping Mode)"]
    Notif -->|"User taps Stop"| Stop["mediaProjection.stop() + VirtualDisplay.release()"]
```

---

## 3. Complete End-to-End Workflow

1. **Explicit Activation:** The user opens the Android Shopping Companion (or Shopping Mode screen) and taps **Start Shopping Mode**.
2. **System Consent & App Picker:** Android displays the OS-level `MediaProjectionManager.createScreenCaptureIntent()` dialog. On Android 14+ (Samsung Galaxy A34 5G), the user selects **A single app** (Myntra, Amazon, Flipkart, or Chrome).
3. **Foreground Service Notification:** Immediately after consent, Android starts a `FOREGROUND_SERVICE_MEDIA_PROJECTION` service with a persistent notification containing **Pause** and **Stop** actions.
4. **Throttled Frame Sampling:** `VirtualDisplay` writes to an `ImageReader` at scaled resolution (e.g., 720p max width). A timer samples at most **1 frame every 1.5–2.0 seconds** (only while the display is active) and immediately closes/discards `Image` buffers after in-memory processing—**zero screenshots are saved to disk**.
5. **Change & Sensitive-Screen Filtering:**
   - Frames that are solid black (`FLAG_SECURE` on payment/checkout/DRM screens) or contain password/OTP/card/UPI keywords (`CVV`, `Card Number`, `UPI PIN`, `Enter Password`) are **dropped immediately before any parsing or network call**.
   - A lightweight perceptual hash + normalized OCR title check prevents re-evaluating the same product while the user reads reviews or scrolls slowly.
6. **On-Device OCR & Attribute Extraction:** Google ML Kit Text Recognition extracts visible text blocks locally. An on-device parser extracts product title, INR price (`₹`), brand keywords, garment category (e.g., `Shirt`, `T-shirt`, `Trousers`, `Trackpants`, `Jacket`, `Shoes`, `Kurta`), and color tokens.
7. **Text-Only Wardrobe Comparison:** Only the lightweight structured text payload (`{ title, price, category, color, appSource }`)—never a screenshot—is sent to VYBE's existing backend (`POST /api/companion/evaluate`), which checks `Garment` inventory for:
   - **Already Owned / Near-Duplicate** warning (same category + color).
   - **Outfit Gap Match** (e.g., fills a missing essential from recent recommendations or pairs with owned pieces).
8. **Dismissible Notification:** The companion posts a local dismissible notification summarizing the insight (e.g., *"Matches 3 owned bottoms · You already own 2 Black T-shirts"*), with a deep link to open VYBE Outfits/Wardrobe.
9. **Immediate Termination:** Tapping **Stop** in the notification or app calls `mediaProjection.stop()`, releases `VirtualDisplay` and `ImageReader`, and terminates the foreground service.

---

## 4. Android Permissions and API Requirements

Per official Android documentation (`developer.android.com`) for **Android 14 (API 34)+** (which covers the Samsung Galaxy A34 5G):

- **Manifest Permissions:**
  - `android.permission.FOREGROUND_SERVICE`
  - `android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION`
  - `android.permission.POST_NOTIFICATIONS` (runtime permission on Android 13+ / API 33+)
  - `android.permission.INTERNET` (for text-only call to VYBE backend)
- **Service Declaration:**
  - `<service android:foregroundServiceType="mediaProjection" android:exported="false" />`
  - Must call `ServiceCompat.startForeground(..., ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)` **after** receiving the `MediaProjection` consent result and **before** `createVirtualDisplay()`.
- **Android 14+ Behavioral Rules:**
  - **Per-session consent:** Each `MediaProjection` token can be used **once**; stopping Shopping Mode requires a fresh `createScreenCaptureIntent()` prompt on the next start.
  - **Resize handling:** Must register `MediaProjection.Callback` (`onCapturedContentResize(width, height)` and `onCapturedContentVisibilityChanged(isVisible)`) to handle single-app window resizing, split-screen, or rotation cleanly.
  - **No `AccessibilityService`:** Zero `BIND_ACCESSIBILITY_SERVICE` usage.
  - **No `SYSTEM_ALERT_WINDOW`:** Dismissible notifications eliminate the need for floating overlay permissions.

---

## 5. Chrome Compatibility

- **Supported:** Under Android 14+ single-app screen sharing, the user can select **Google Chrome** in the `MediaProjection` picker. Android captures Chrome's rendered window (excluding system status/navigation bars) as the user navigates across Myntra, Ajio, Amazon, Flipkart, or brand websites.
- **Limitations in Chrome:**
  - Tabs or checkout flows marked `FLAG_SECURE` (e.g., banking/3DS/UPI/Incognito where configured) render as blank/black frames and are automatically skipped.
  - Dynamic web banners, sticky headers, and cookie popups can introduce OCR noise compared to structured native product detail pages.
  - Single-app capture remains bound to Chrome if the user switches to a different app (e.g., WhatsApp), preventing accidental capture of unrelated apps.

---

## 6. On-Device Recognition Options (₹0)

| Component | Recommended Option | Cost | Why It Fits |
|---|---|---|---|
| **OCR (Titles, Prices, Brands)** | **Google ML Kit Text Recognition v2** (`com.google.android.gms:play-services-mlkit-text-recognition` unbundled, or `com.google.mlkit:text-recognition` bundled) | **₹0** | Official offline on-device OCR; **~260 KB** APK impact (unbundled via Play Services) or **~4 MB** per ABI (bundled). Latency ~40–120 ms per frame on Galaxy A34. |
| **Category & Color Extraction** | **On-device keyword/regex taxonomy + lightweight dominant-color histogram** on the central product image region | **₹0** | Covers all VYBE `WARDROBE_CATEGORIES` (`Trackpants`, `Jacket`, `Blazer`, `Kurta`, `Formal Shoes`, etc.) and `₹` prices without downloading large models. |
| **Existing 6-Class Classifier (`ai-service`)** | **Optional fallback only** (not primary) | **₹0** | VYBE's ViT model (`ai-service/main.py`) only knows 6 classes (`pants`, `shirt`, `shoes`, `shorts`, `sweater`, `top`) and requires cropping + sending a small product thumbnail to the local server—unnecessary for most OCR-identifiable products. |
| **Paid APIs / Cloud Vision (Gemini, GPT-4V)** | **Rejected** | N/A | Violates zero-cost and privacy constraints (no uploading screen captures to external LLMs). |

---

## 7. Privacy and Google Play Policy Considerations

- **Local-First Processing:** All `VirtualDisplay` bitmaps stay strictly in volatile memory on the Samsung Galaxy A34 5G and are recycled immediately after OCR.
- **Zero External Image Uploads:** Full-screen captures are **never** uploaded to Gemini, OpenAI, Cloudinary, or VYBE's backend. Only extracted text metadata (`title`, `category`, `color`, `price`) is sent to the user's authenticated VYBE backend.
- **Sensitive Screen Guard:** Drop frames immediately when:
  - Pixel variance indicates a `FLAG_SECURE` black frame.
  - OCR detects payment/credential terms (`password`, `cvv`, `card number`, `upi`, `otp`, `netbanking`, `checkout`).
- **Google Play Policy (`mediaProjection`):**
  - If distributed via Google Play Store (rather than personal/academic sideloading), Google Play requires a **Foreground Service App Content declaration** in Play Console justifying why `mediaProjection` is core to the feature, plus a **demonstration video** showing explicit user activation.
  - Never start `mediaProjection` from `BOOT_COMPLETED` or background triggers.

---

## 8. Estimated Memory, Storage, and Processing Requirements

| Resource | Estimated Footprint (Samsung Galaxy A34 5G) | Notes |
|---|---|---|
| **App Storage (APK)** | **~25–40 MB** (standalone lightweight Kotlin companion) or **+4 MB** (bundled ML Kit) / **+260 KB** (unbundled ML Kit) | Far smaller than bundling PyTorch/TFLite models on-device. |
| **Runtime RAM** | **~60–110 MB** during active Shopping Mode | Single `ImageReader` buffer (720p RGBA) + ML Kit Latin text recognizer. |
| **CPU / Battery** | **Low–Moderate** (throttled 1 frame per 1.5–2.0s; skipped when `isVisible == false` or hash unchanged) | Stops completely (`0%` background CPU) when user taps Stop or exits Shopping Mode. |

---

## 9. Free Deployment and Build Strategy

- **Preserve Expo Go Unchanged:** Keep the existing `D:\Projects\VYBE-AI-Wardrobe\frontend` Expo Go workflow 100% intact for daily VYBE development.
- **Recommended Strategy — Separate Lightweight Android Companion APK (or EAS APK):**
  1. **Option A (Recommended for cleanest isolation): Standalone Lightweight Kotlin Companion APK (`vybe-companion`)** or **Expo Dev/Companion APK via EAS Build Free Tier**:
     - **EAS Build Free Tier** provides **15 free Android builds/month** (45-min timeout, zero overage charges) and outputs an installable `.apk` (`"android": { "buildType": "apk" }` in `eas.json`) **without installing Android Studio** on Windows.
     - Alternative for pure Kotlin companion: GitHub Actions free Linux runner (`ubuntu-latest` with Android SDK preinstalled) builds the `.apk` for **₹0** with zero local Android Studio setup.
  2. **Communication with VYBE:** Both the companion APK and existing VYBE Expo Go app point to the same VYBE backend (`API_URL` + `x-user-id`), and notification taps deep-link (`frontend://outfits` / `frontend://wardrobe`) into VYBE.

---

## 10. Technical Blockers and Realistic Limitations

1. **Expo Go Incompatibility (Hard Blocker for Expo Go):** Cannot run inside Expo Go; requires a native Android APK build.
2. **Android 14+ Single-Session Consent:** Users must tap through the Android system "Share screen / Single app" dialog every time they start Shopping Mode (OS security rule—cannot be bypassed).
3. **`FLAG_SECURE` & Anti-Capture Screens:** Payment gateways, UPI apps, and some DRM/protected views return black frames; product recognition pauses automatically on those screens.
4. **OCR Accuracy on Image-Heavy Feeds:** Feeds/grids showing only thumbnails without visible product titles/prices cannot be reliably parsed via OCR alone; works best on Product Detail Pages (PDPs) where title, category, and `₹` price are visible.
5. **6-Class Classifier Gap:** Existing `ai-service` cannot classify subcategories (`Trackpants` vs `Trousers`, `Kurta`, `Watch`, `Jacket`), so OCR + rule taxonomy must carry category detection.

---

## 11. Exact Implementation Phases and Verification Steps

- **Phase 1 — Native Android Companion Prototype (Kotlin + ML Kit + MediaProjection)**
  - Implement `MediaProjectionManager` single-app picker, `FOREGROUND_SERVICE_MEDIA_PROJECTION`, `VirtualDisplay` + `ImageReader` (1.5s throttle), `FLAG_SECURE` & keyword filter, ML Kit Text Recognition, and dismissible `NotificationCompat` controls (`Pause` / `Stop`).
  - *Verification:* Sideload APK via EAS / GitHub Actions onto Samsung Galaxy A34 5G; verify persistent notification, single-app capture on Myntra/Amazon/Flipkart/Chrome, zero disk writes, and immediate stop.
- **Phase 2 — Backend Wardrobe Matching Endpoint (`backend/`)**
  - Add `POST /api/companion/evaluate` accepting text-only `{ title, price, category, color, sourceApp }` and reusing `Garment` + `recommendationEngine.js` to return duplicate warnings and outfit pairing scores.
  - *Verification:* Automated Node tests (`node --test`) mocking Myntra/Amazon/Flipkart/Chrome parsed payloads against owned `Garment` records.
- **Phase 3 — Deep-Link & End-to-End Device Acceptance**
  - Wire notification tap -> VYBE Outfits/Wardrobe deep link (`scheme: "frontend"`).
  - *Verification:* Browse a product on Myntra and Chrome on Galaxy A34 5G; confirm notification updates within ~2–3s on product change, ignores scroll jitter, skips checkout/UPI screens, and stops cleanly.

---

## 12. Definitive GO / NO-GO Recommendation

- **Inside Expo Go:** **NO-GO** — Expo Go lacks `MediaProjection`, `FOREGROUND_SERVICE_MEDIA_PROJECTION`, and ML Kit native bindings.
- **As a Separate Native Android Companion APK (built via EAS Build Free Tier or GitHub Actions):** **CONDITIONAL GO** — Achievable at **₹0 cost**, without Android Studio, while keeping the existing VYBE Expo Go app untouched, **provided** the team accepts:
  1. Installing a separate `.apk` on the Samsung Galaxy A34 5G alongside Expo Go.
  2. Android 14's mandatory per-session system screen-share consent prompt.
  3. Best-effort OCR recognition focused on Product Detail Pages (with automatic skip on `FLAG_SECURE` / payment screens).
