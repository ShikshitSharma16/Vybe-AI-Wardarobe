# VYBE Design System & Brand Architecture

> **Permanent Future-Feature Rule:**  
> **Every future screen, feature, component, and enhancement — including Try-On Studio — MUST follow this centralized VYBE design system, consume tokens exclusively from `frontend/src/constants/vybe.ts`, and reuse shared components from `frontend/src/components/vybe/` wherever possible.**  
> Future developers and AI coding agents must consult this document before authoring or modifying any frontend UI.

---

## 1. Visual Identity ("Luxury + Subtle Futuristic")

VYBE pairs high-craft fashion editorial warmth (**Warm Ivory**, **Champagne**, **Warm Taupe**, **Atelier Olive**, **Cormorant Garamond** serif) with quiet, precision AI telemetry surfaces (**Obsidian**, **Soft Gold**, **JetBrains Mono**).

- **Image-First Principles:** Uploaded user garment photos and real retailer product cards lead every screen at 3:4 or 4:5 editorial proportions. Never replace real inventory thumbnails with fake AI fashion stock art.
- **Text-Minimal, Visual-First Rule:** If information can be communicated effectively through an image, icon, color swatch, temperature/weather icon, score badge, or concise label, do not display an explanatory paragraph (`"WHY THIS WORKS"`, rationale prose, long card subtitles, or item-reason sentences are omitted in UI; concise AI replies lead when visual outfit cards are present, while preserving full answers when detail is asked, plus all accessibility labels, validation notices, and legal consent disclosures).
- **Light-First Adaptive Balance:** Default flows live on Warm Ivory canvas (`#F7F3EB`); dark Obsidian (`#141513`) surfaces are used intentionally for AI concierge modules (Voice Studio, AI Classifier readout, Telemetry header cards).

---

## 2. Approved Logo & Branding System (`Concept B3 — Final Refined`)

- **Approved Identity:** **Concept B3 — Final Refined (The Hanger Monogram)**, uniting a continuous swept hanger hook, chamfered shoulders, integrated V-drape, and Champagne Gold (`#C5A675`) AI precision core.
- **Brand Name & Tagline:** `VYBE` · `Simple. Stylish. Smart.` (`VYBE_BRAND` in `frontend/src/constants/vybeTokens.ts`; never place the tagline inside square app launcher icons).
- **Approved Master SVG (Source of Truth):** `frontend/assets/brand/refinement-review/b3-final-refined.svg` (`240 × 240` `viewBox`, `stroke-width="12.5"` rounded caps/joins, `#C5A675` core pill `8 × 17`, zero gradients/shadows).
- **In-App Lockup Component:** `frontend/src/components/vybe/VybeBrandMark.tsx` (`compact`, `masthead`, and `hero` sizes) consumed by the Home masthead (`index.tsx`) and splash overlay (`VybeSplashOverlay.tsx`).

### Color Variants & Surface Pairing

| Surface Context | Background | Primary Mark Stroke | Accent Core | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Light UI (`tone="light"`)** | `#F7F3EB` / `#FFFDFA` | `#181916` | `#C5A675` | App headers, Home masthead, editorial cards |
| **Dark UI (`tone="dark"`)** | `#141513` | `#F7F3EB` | `#C5A675` | Launcher icon, splash screen, Obsidian AI containers |
| **Android Monochrome** | System wallpaper tint | `#FFFFFF` | `#FFFFFF` | Android 13+ themed adaptive icon foreground |

### Geometry, Clear Space & Minimum Size Rules

- **Aspect Ratio & Framing:** Maintain an exact **1:1 square** container aspect ratio (`resizeMode="contain"`). Never stretch, skew, rotate, crop, or add unapproved drop shadows, gradients, outlines, or extra lettering.
- **Clear Space:** Preserve at least **12–15%** breathing room around the outer `240 × 240` mark frame on in-app lockups, **~22%** margin on square icons (`icon.png`), and keep launcher ink strictly inside Android's central **66% adaptive safe zone**.
- **Minimum Size:** Render no smaller than **`16px`** (`vybe-mark-*` legible down to `16px` monochrome silhouette; **`24px+`** recommended whenever the `#C5A675` core and `VYBE` wordmark lockup must read clearly).

### Production Asset Locations

- App Launcher & iOS Icon: `frontend/assets/images/icon.png` (`1024 × 1024`, opaque `#141513`)
- Splash Emblem: `frontend/assets/images/splash-icon.png` (`512 × 512`, transparent Warm Ivory + Gold)
- Android Adaptive Icon Layers: `frontend/assets/images/android-icon-foreground.png` (`512 × 512`), `frontend/assets/images/android-icon-background.png` (`512 × 512`, `#141513`), `frontend/assets/images/android-icon-monochrome.png` (`432 × 432`)
- Web Favicon: `frontend/assets/images/favicon.png` (`48 × 48`, `#141513`)
- In-App Rasterized Marks (Expo Go safe): `frontend/assets/images/vybe-mark-light.png` & `frontend/assets/images/vybe-mark-dark.png` (`480 × 480`)
- Exploration & Historical Concepts (preserved intact): `frontend/assets/brand/` and `frontend/assets/brand/refinement-review/`

> **Strict Modification Rule:** Never alter the approved `b3-final-refined.svg` geometry, hook proportions, V-angle, stroke balance, or brand colors without explicit product owner approval.

---

## 3. Color Palette & Semantic Tokens

All color values live in `VybeColors` and `VybeAlpha` inside `frontend/src/constants/vybe.ts`. No raw hex or `rgba(...)` literals may be scattered across screens or components.

| Token | Hex | Role |
| :--- | :--- | :--- |
| `VybeColors.canvas` | `#F7F3EB` | Warm Ivory default screen background |
| `VybeColors.white` | `#FFFDFA` | Elevated primary cards & modals |
| `VybeColors.linen` | `#EDE7DC` | Secondary panels, image fallback containers |
| `VybeColors.obsidian` | `#141513` | Obsidian primary buttons & AI studio headers |
| `VybeColors.carbonVeil` | `#1C1E1A` | Dark surface sub-containers (Voice AI) |
| `VybeColors.champagne` | `#E8D9C3` | Warm metallic highlights & borders |
| `VybeColors.softGold` | `#C5A675` | AI cadence accents, luxury indicators, primary Voice CTA |
| `VybeColors.champagneBronze` | `#9A7B4F` | Eyebrow headings, active focus borders |
| `VybeColors.warmTaupe` | `#D8CEC0` | Tactile borders, linen dividers, switch off-tracks |
| `VybeColors.mutedSage` | `#899487` | Inactive tab icons, subdued secondary metadata |
| `VybeColors.atelierOlive` | `#333C2B` | Deep fashion accent badges & links |
| `VybeColors.ink` | `#181916` | High-contrast serif titles & primary labels |
| `VybeColors.charcoal` | `#343630` | Body prose & secondary copy |
| `VybeColors.hairline` | `#E2DDD2` | Subtle `hairlineWidth` / `1px` card outlines |
| `VybeColors.success` / `successBg` | `#1D633B` / `#E6F3EB` | Confirmed ownership & save banners |
| `VybeColors.warning` / `warningBg` | `#8A4B08` / `#FDF2DE` | Essential missing weather protection & fallback disclosures |
| `VybeColors.error` / `errorBg` | `#A6261B` / `#FCEBEA` | Validation failures, destructive actions |

---

## 4. Light & Dark Themes

`VybeThemes.light`, `VybeThemes.dark`, and `getVybeSurfaceTheme(mode)` define synchronized surface/text/border mappings with `app.json` configured to `"userInterfaceStyle": "light"` so native chrome matches VYBE's intentional light-first palette:
- **Light Mode (Default):** All primary tabs (`index.tsx`, `wardrobe.tsx`, `add.tsx`, `outfits.tsx`, `profile.tsx`, `garment/[id].tsx`, `history.tsx`).
- **Selective Obsidian AI Mode:** Used purposefully on `VoiceStylistPanel.tsx` (Voice Chat concierge), Home & Profile hero telemetry headers, AI Classifier readout (`add.tsx`), and Wear Ledger telemetry card (`history.tsx`). Always pair `VybeColors.obsidian` backgrounds with `VybeAlpha.goldBorder35` or `VybeAlpha.whiteLine14` for crisp edge definition.

---

## 5. Typography System

Loaded in `frontend/src/app/_layout.tsx` via `expo-font`, with safe platform fallbacks in `VybeFontFallbacks`:

- **Display / Editorial Serif (`CormorantGaramond`):** `heroDisplay` (33/38), `screenTitle` (28/33), `lookTitle` (22/27) — headlines, look titles, numeric metrics only.
- **Geometric UI Sans (`PlusJakartaSans`):** `sectionHeading`, `cardTitle`, `body`, `bodyMedium`, `supporting`, `bodySmall`, `label`, `caption`, `metadata`, `button` — all readable body prose, forms, alerts, consent text.
- **Technical Monospace (`JetBrainsMono`):** `eyebrow` (10px uppercase tracked), `telemetry` (match scores, badges), `price` (tabular INR pricing).
- **Android Readability Rules:** Avoid decorative fonts on prose < 13px; keep `maxFontSizeMultiplier={1.25}` on tightly bounded pills/buttons while permitting OS font scaling on multi-line copy.

---

## 6. Spacing System (4px Grid)

Defined in `VybeSpacing`:
- `xxs: 4`, `xs: 8`, `sm: 12`, `md: 16`, `lg: 24`, `xl: 32`, `xxl: 48`, `screenGutter: 18`.

---

## 7. Border Radii

Defined in `VybeRadii`:
- `xs: 6` (pills/tags/checkboxes), `sm: 10` (thumbs/mini cards), `md: 14` (inputs, garment tiles, inner callouts), `lg: 18` (cards & Voice studio), `xl: 24` (bottom sheets & dialogs), `pill: 999` (all CTAs & chips).

---

## 8. Elevation & Shadows

Defined in `VybeElevation`:
- `none`: flat borders.
- `subtleCard`: soft card lift (`opacity: 0.045`, `radius: 12`, Android `elevation: 2`).
- `elevatedHero`: Obsidian AI cards & hero panels (`opacity: 0.08`, `radius: 18`, `elevation: 4`).
- `atelierDock`: bottom tab bar lift (`elevation: 8`).
- `sheet`: modals and bottom sheets (`elevation: 12`).

---

## 9. Iconography Conventions

- **Single Icon Family:** All icons render exclusively through `AppIcon.tsx` mapped to `@expo/vector-icons/Ionicons` (no mixed Material/FontAwesome/Emoji icon fallbacks).
- **Standard Sizes (`VybeIconSizes`):** `xs: 14` (inline chips), `sm: 16` (buttons), `md: 20` (tab bar / nav), `lg: 24` (medallions & empty illustrations).

---

## 10. Component Library (`frontend/src/components/vybe/`)

- `ScreenContainer` — Safe-area-aware scroll/fixed shell capped at `VybeLayout.maxContentWidth` (`680`).
- `EditorialHeader` — Screen masthead pairing monospaced eyebrow, Cormorant serif title, subtitle, and `rightSlot`.
- `SectionCard` — Surface card supporting `'elevated' | 'linen' | 'obsidian' | 'hairline' | 'champagne'`.
- `VybeButton` — Accessible pill button (`primary`, `secondary`, `gold`, `olive`, `ghost`, `destructive`; `regular` 50dp / `compact` 44dp).
- `VybeTextInput` — Focused field/search box with clear action, optional eyebrow label, and dark/light tone.
- `ChipSelector` — Pill selector or editorial underline rail (`variant="pill" | "underline"`), enforcing `>= 44dp` tap height (`VybeLayout.touchTargetMin`).
- `GarmentCard` — 3:4 image-led archive tile with studio-matte `contentFit="contain"` framing, color swatch dot, wear count badge, and hanger fallback.
- `OutfitRecommendationCard` — Visual-first ensemble card with studio-matte `contentFit="contain"` garment frames, color swatch dots, match percentage badge, compact weather icon + wardrobe/missing/optional item pill chips (zero rationale paragraphs), authoritative coverage/shopping strip (`resolveOutfitShoppingPresentation`), and star rating drawer.
- `OutfitsModeTabs`, `OutfitsGenerateSection`, `OutfitsAssistantComposer`, `OutfitsAssistantThread`, `OutfitsSavedSection` — Decomposed Outfits Studio modules pairing visual cards with concise 1–2 sentence default Stylist replies (`assistantPresentation.ts` with optional `Full note` toggle when condensed and unclipped vertical thread flow).
- `ShoppingMissingItemRow` — On-demand live product discovery row using `VybeButton`, studio-matte `contain` thumbnails, budget tier badges, PDP vs listing badges, inline `ToastBanner` error notices, and retailer fallback pills.
- `VoiceStylistPanel` — Obsidian dark AI Voice Studio with Reanimated cadence waveform (`cancelAnimation` unmount cleanup) & `>= 44dp` Start/Stop/Interrupt controls.
- `WeatherContextStrip` — Live temperature, hourly outlook chips, `44dp` GPS/refresh controls, `VybeTextInput` + `VybeButton` collapsible city editor.
- `StyleCheckModal` & `BottomSheetModal` — Keyboard-safe, PanResponder swipe-to-dismiss bottom sheets with upload-first visual flow, progressive optional notes toggle (`VybeTextInput`), and privacy consent gates.
- `TryOnCompletionPanel` & `/tryon` — Atelier Ivory × Obsidian Virtual Try-On Studio pairing full-body model stage (`3:4` `contain` framing, `AI VIRTUAL TRY-ON PREVIEW` badge) with the 4-group Myntra-style completion & SerpApi shopping panel.
- `SkeletonLoader` (`HeroLookSkeleton`, `GarmentGridSkeleton`, `OutfitCardSkeleton`) — Reduced-motion-safe shimmer loading blocks.
- `EmptyStateCard` & `VybeIllustration` — Geometric empty/zero-result illustrations.
- `ConfirmationDialog`, `StatusBanner`, `ToastBanner`, `VybeBrandMark`, `VybeSplashOverlay`.

---

## 11. Repository Component Usage Examples

- **Masthead & Profile Avatar (`index.tsx`):** `<VybeBrandMark tone="light" size="masthead" showTagline />`
- **Wardrobe Search + Skeletons (`wardrobe.tsx`):** `<VybeTextInput leftIcon="search" value={searchQuery} onClear={() => setSearchQuery('')} />` paired with `<GarmentGridSkeleton count={6} />`.
- **Confirmation Prompts (`garment/[id].tsx`, `outfits.tsx`, `profile.tsx`):** `<ConfirmationDialog destructive ... />` replacing unstyled OS `Alert.alert` dialogs.
- **Voice AI Studio (`outfits.tsx`):** `<VoiceStylistPanel ... />` isolated from underlying `expo-audio` / `expo-speech` lifecycle handlers.

---

## 12. Image & Asset Guidelines

- Render user garment and retailer product photography via `expo-image` with `contentFit="contain"` inside studio-matte white/linen frames (`padding` + `hairline` border) so silhouettes, hems, and footwear never crop awkwardly, paired with `cachePolicy="memory-disk"` and `VybeMotion.fast` transitions.
- Every remote image container must track load errors (`onError`) and render a dignified linen hanger fallback (`AppIcon name="hanger"`).
- Keep vector illustrations lightweight via native styled Views (`VybeIllustration.tsx`) or tiny SVG/PNG assets without heavyweight libraries.

---

## 13. Animation & Interaction Rules

- **Durations (`VybeMotion`):** `instant: 120ms`, `fast: 180ms`, `normal: 260ms`, `slow: 360ms`.
- Always check `useReducedMotion()` (Reanimated) or `ReduceMotion.System` on entering/pulsing animations (`VybeSplashOverlay`, `SkeletonLoader`, `VoiceStylistPanel`, `ToastBanner`).
- Press feedback uses `opacity: 0.86` and `scale: VybeMotion.pressScale` (`0.98`). Avoid continuous decorative animations outside active Voice/Skeleton states.

---

## 14. Responsive Design

- Primary test target: **Samsung Galaxy A34 5G (`412 × 915` CSS dp, 1080 × 2340 px)** running Expo Go (Expo SDK 57).
- Content width is centered and bounded by `VybeLayout.maxContentWidth` (`680px`) so tablet/desktop web views retain magazine proportions cleanly.
- Use `useSafeAreaInsets()` via `ScreenContainer` (`edges`) and `KeyboardAvoidingView` on all form screens.

---

## 15. Accessibility Standards

- Minimum interactive target: `44dp` (`VybeLayout.touchTargetMin`) / `48dp` recommended primary controls.
- Every icon-only button, toggle, checkbox, and card carries explicit `accessibilityRole`, `accessibilityLabel`, and `accessibilityState` (`selected`, `checked`, `disabled`, `busy`).
- Text pairs enforce strong contrast (`#181916` on `#F7F3EB`, `#E8D9C3` on `#141513`).

---

## 16. Performance Guidelines

- Never mount unguarded continuous background timers/animations when components are idle or blurred.
- Use `FlatList` (`numColumns={2}`) in Wardrobe rather than unvirtualized wrap grids for catalog scaling.
- Avoid allocating inline gradient/style libraries where clean native Views + tokens render at 60fps on mid-range Android devices.

---

## 17. Screen Layout Conventions

- **Top-Level Tab Screens:** `ScreenContainer edges={['top']}` + `<EditorialHeader>` + logical cards (`16px` gap) cleanly scrolling above the tab dock.
- **Detail Stack Screens (`garment/[id]`, `history`):** Disable duplicate Expo Router native headers (`headerShown: false`) and render a single unified top back bar + Atelier editorial masthead.

---

## 18. Instructions for Future Features (e.g. Try-On Studio)

1. Read this guide and inspect `frontend/src/constants/vybe.ts` before creating any files.
2. Wrap the new route inside `ScreenContainer` and headline it with `EditorialHeader` (or top back bar for pushed routes).
3. Reuse `SectionCard`, `VybeButton`, `VybeTextInput`, `ChipSelector`, `BottomSheetModal`, `ConfirmationDialog`, `SkeletonLoader`, and `EmptyStateCard`.
4. Use `VybeThemes.dark` / `SectionCard variant="obsidian"` selectively only where high contrast improves AI/camera/preview focus (such as **Try-On Studio** live preview controls).
5. Add automated frontend tests verifying zero raw hex literals and preserving Expo Go SDK 57 compatibility.

---

## 19. Do's & Don'ts Examples

- **CORRECT:**
  - `backgroundColor: VybeColors.white, borderColor: VybeColors.hairline`
  - `<VybeButton label="Try On Look" icon="sparkles" variant="primary" onPress={...} />`
  - `<SkeletonBlock ... />` using `useReducedMotion()`
- **INCORRECT:**
  - `backgroundColor: '#ffffff'`, `borderColor: 'rgba(0,0,0,0.1)'` hardcoded inside screen `StyleSheet`s
  - Installing `react-native-svg` or UI-kit dependencies that break Expo Go workflow or inflate bundles
  - Displaying duplicate stack titles above an `EditorialHeader`
  - Using harsh OS `Alert.alert` popups or raw `<TextInput>` elements instead of `ConfirmationDialog`, `ToastBanner`, and `VybeTextInput`
  - Wrapping multi-turn chat transcripts inside nested fixed-`maxHeight` `ScrollView` containers that clip long replies
