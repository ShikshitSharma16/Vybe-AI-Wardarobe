# VYBE — AI-Slop UI Design Audit Log

**Project:** `D:\Projects\VYBE-AI-Wardrobe`  
**Scope:** `frontend/src/` (Read-only audit — no source files modified)  
**Date:** 2026-12-22  
**Goal:** Identify generic, noisy, or inconsistent "AI-generated UI" patterns and resolve them **one issue at a time**.

---

## Summary Metrics (`frontend/src/`)

| Pattern                                                                                         | Verified Count | Top Offenders                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | -------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sub-12px micro fonts (`8–11.5px`)                                                               |        **136** | `shopping-intelligence.tsx` (17×), `OutfitRecommendationCard.tsx` (14×), `TryOnCompletionPanel.tsx` (12×), `history.tsx` (10×), `tryon.tsx` (9×)                                    |
| Uppercase / tracked `eyebrow` & `telemetry` labels                                              |        **121** | App-wide (`VybeTypeScale.eyebrow`, `VybeTypeScale.telemetry`, `letterSpacing: 1.x`)                                                                                                 |
| `borderWidth:` box-inside-box borders                                                           |        **109** | `tryon.tsx` (10×), `StyleCheckModal.tsx` (9×), `OutfitRecommendationCard.tsx` (8×), `ShoppingMissingItemRow.tsx` (6×), `outfits.tsx` (6×), `shopping-intelligence.tsx` (6×)         |
| `VybeRadii.pill` (pill / chip soup)                                                             |         **87** | `(tabs)/index.tsx` (10×), `OutfitRecommendationCard.tsx` (10×), `TryOnCompletionPanel.tsx` (6×), `VoiceStylistPanel.tsx` (6×), `history.tsx` (5×), `shopping-intelligence.tsx` (5×) |
| Ad-hoc spacing math (`VybeSpacing.x + N`)                                                       |         **61** | `(tabs)/outfits.tsx`, `(tabs)/add.tsx`, `(tabs)/index.tsx`, `(tabs)/wardrobe.tsx`, `history.tsx`                                                                                    |
| Legacy misleading token names (`atelierOlive`, `champagne`, `softGold`, `sageMist`, `obsidian`) |        **332** | App-wide (actual palette is cool Studio Gallery Indigo/Slate)                                                                                                                       |
| `sparkles` icon cliché usages                                                                   |          **0** | _(Resolved — replaced with purpose-specific icons)_                                                                                                                                 |
| Hardcoded `borderRadius` literals                                                               |          **2** | `(tabs)/add.tsx:979` (`borderRadius: 3`), `(tabs)/add.tsx:1099` (`borderRadius: 6`)                                                                                                 |

---

## Findings & One-by-One Fix Queue

### [ ] Issue 2 (High) — Micro-Typography Spam (`136` declarations `< 12px`)

- **Observation:** There are **136** `fontSize` declarations between `8px` and `11.5px`. Worst offenders: `shopping-intelligence.tsx` (17×), `OutfitRecommendationCard.tsx` (14×), `TryOnCompletionPanel.tsx` (12×), `history.tsx` (10×), `tryon.tsx` (9×), `ShoppingMissingItemRow.tsx` (9×), `OutfitsAssistantThread.tsx` (8×).
- **Why it looks like AI slop:** AI-generated dashboards shrink secondary metadata down to 9–11px to squeeze more badges into cards, hurting readability and Android accessibility scaling.
- **Suggestion:** Establish a **hard `12px` floor** for readable UI copy (`11px` max only for rare tab bar labels or tiny numeric counters). Consolidate sizes into `VybeTypeScale` and remove noisy sub-12px micro-captions.

### [ ] Issue 3 (High) — Uppercase Tracked "Eyebrow" & "Telemetry" Overuse (`121` instances)

- **Observation:** `VybeTypeScale.eyebrow`, `VybeTypeScale.telemetry`, and wide `letterSpacing: 1.x` appear **121 times** across headings, modals, cards, badges, and pills (e.g., `STYLING DIALOGUE`, `CONSTRUCTIVE STYLE CRITIQUE`, `GARMENT OR LOOK PHOTOGRAPH`, `MATCH 100/100`).
- **Why it looks like AI slop:** Slapping wide-tracked ALL-CAPS labels on top of every section and inside every card is a textbook template-generator habit that creates robotic visual fatigue.
- **Suggestion:** Reserve uppercase eyebrows only for top-level structural anchors where they add genuine hierarchy. Convert card/modal/field micro-headers to clean sentence-case `label` or `caption` styles with normal tracking.

### [ ] Issue 4 (High) — Box-in-Box Border Soup (`109` `borderWidth:` declarations)

- **Observation:** Nested borders are heavily concentrated in `tryon.tsx` (10×), `StyleCheckModal.tsx` (9×), `OutfitRecommendationCard.tsx` (8×), `ShoppingMissingItemRow.tsx` (6×), `(tabs)/outfits.tsx` (6×), and `shopping-intelligence.tsx` (6×).
- **Why it looks like AI slop:** Every inner container gets its own `1px` border + white/tinted fill inside another bordered card, creating "spreadsheet wireframe" clutter instead of calm editorial depth.
- **Suggestion:** Use **one** surface distinction per hierarchy level (tonal background shift **OR** hairline divider **OR** subtle shadow — never all three together). Strip redundant inner borders on thumbnails, rows, and chips inside cards.

### [ ] Issue 5 (Medium) — Pill / Chip Soup (`87` `VybeRadii.pill` instances)

- **Observation:** `VybeRadii.pill` is used **87 times**, heavily in `(tabs)/index.tsx` (10×), `OutfitRecommendationCard.tsx` (10×), `TryOnCompletionPanel.tsx` (6×), `VoiceStylistPanel.tsx` (6×), `history.tsx` (5×), `shopping-intelligence.tsx` (5×), and `OutfitsModeTabs.tsx` (5×).
- **Why it looks like AI slop:** Turning every tag, counter, status label, secondary button, icon button, and action into a full pill flattens visual hierarchy — nothing stands out as the primary action.
- **Suggestion:** Restrict full pills to true interactive toggles/chips and primary circular icon buttons. Use clean `VybeRadii.xs` / `VybeRadii.sm` or plain inline typography for passive metadata tags and counters.

### [ ] Issue 6 (Medium) — Ad-Hoc Spacing Arithmetic (`61` `VybeSpacing.x + N` expressions)

- **Observation:** Styles frequently invent half-steps like `VybeSpacing.xs + 2` (10px), `VybeSpacing.sm + 2` (14px), `VybeSpacing.xxs + 2` (6px), alongside raw literals (`paddingHorizontal: 9`, `11`, `14`, `2`).
- **Why it looks like AI slop:** Signals patched styling instead of a disciplined spacing grid.
- **Suggestion:** Snap to a clean **4pt/8pt spacing scale** by adding semantic steps only if genuinely needed (e.g., `6` or `10`), or rounding to `VybeSpacing.xxs` (4), `xs` (8), `sm` (12), `md` (16), `lg` (24), `xl` (32).

### [ ] Issue 7 (Medium) — Legacy Semantic Token Drift (`332` references)

- **Observation:** Token names still say `atelierOlive`, `sageMist`, `champagne`, `softGold`, and `obsidian` even though the app now uses the cool **Studio Gallery** Indigo/Slate palette (`#1E3A5F`, `#E8EEF5`, `#F6F7F9`).
- **Why it looks like AI slop:** Leftover rebrand naming confuses future edits and causes styling mismatches (e.g., comments still referencing "Warm Alabaster" and "Atelier" while rendering cool slate/white).
- **Suggestion:** Add semantic aliases (`accent`, `accentTint`, `surface`, `surfaceMuted`, `ink`, `inkStrong`) in `vybeTokens.ts` and gradually migrate screens off legacy Atelier names without breaking tests.

### [ ] Issue 8 (Medium) — Heavy Flat Dark Scrims on Concept C Discovery Tiles

- **Observation:** On `(tabs)/index.tsx`, the Style Discovery tiles (`My Wardrobe`, `AI Stylist`, `Inspiration`) use a solid rectangular `VybeAlpha.obsidianOverlay82` block at the bottom of the portrait photo rather than a smooth vertical gradient fade.
- **Why it looks like AI slop:** A hard dark rectangle slapped over photography creates an abrupt visual cut compared to modern fashion apps.
- **Suggestion:** Either use a subtle translucent bottom strip (`ivoryOverlay92` / clean frosted bar below the photo) or multi-step layered opacity fade views — without adding extra native dependencies.

### [ ] Issue 9 (Medium) — Sub-44dp Touch Targets on Compact Controls

- **Observation:** Multiple interactive pills, icon buttons, and chips define `height: 30–38` without `minHeight: 44` or `hitSlop` (e.g., `shopping-intelligence.tsx` 5×, `(tabs)/index.tsx` 5×, `OutfitsAssistantThread.tsx` 3×, `StyleCheckModal.tsx` 3×, `OutfitsAssistantComposer.tsx` 3×, `(tabs)/wardrobe.tsx` 3×).
- **Why it looks like AI slop:** Prioritizes compact screenshot appearance over comfortable real-thumb usability on Android devices.
- **Suggestion:** Keep visual shapes sleek, but ensure every tappable control meets `44dp` via `minHeight` or `hitSlop`.

### [ ] Issue 10 (Low) — Overuse of Serif Bold on Tiny UI Elements

- **Observation:** `CormorantGaramond_700Bold` (`VybeFonts.serifBold`) is used on small `16px–19px` circular profile initials (`(tabs)/index.tsx:839`, `(tabs)/profile.tsx:229`, `edit-profile.tsx:227`) and card-level prices/titles.
- **Why it looks like AI slop:** High-contrast display serifs lose legibility and look gimmicky below `20px`.
- **Suggestion:** Reserve `serifBold` / `serifSemiBold` for display titles (`>= 22px`). Use `VybeFonts.sansSemiBold` for avatar initials, compact buttons, and dense card headers.

### [ ] Issue 11 (Low) — Redundant Raw Radii & Leftover Robotic Copy

- **Observation:** `(tabs)/add.tsx` still has 2 hardcoded `borderRadius` literals (`line 979: borderRadius: 3`, `line 1099: borderRadius: 6`). `StyleCheckModal.tsx` still shows technical-sounding eyebrow copy (`CONSTRUCTIVE STYLE CRITIQUE`, `GARMENT OR LOOK PHOTOGRAPH`, `Linked Outfit: ... (N wardrobe items)`).
- **Why it looks like AI slop:** Hardcoded literals bypass tokens, and verbose system-like descriptions make modals feel like internal dev forms.
- **Suggestion:** Swap raw radii to `VybeRadii.xs` and tighten modal copy to concise, natural fashion-app phrasing (e.g., `Style Check`, `Add photo`, `From your look`).

### [ ] Issue 12 (Low) — Unused/Noisy Tab Center Add Pill Contrast Ring

- **Observation:** `(tabs)/_layout.tsx:162–175` wraps the center **Add** pill with a `1px` `softGold` (`#B8864B`) border around a dark `#111214` pill — the last remaining gold-border vestige in the navigation chrome.
- **Why it looks like AI slop:** Clashes slightly with the cool Indigo/Slate Studio Gallery aesthetic and feels like a leftover template accent.
- **Suggestion:** Remove the gold ring and use a clean solid `VybeColors.obsidian` pill (active: `VybeColors.atelierOlive`) with subtle elevation.

---

## Suggested Fix Order (One by One)

1. **Issue 12:** Clean up gold border on center Add tab pill.
2. **Issue 11:** Fix raw `borderRadius` literals in `add.tsx` and tighten `StyleCheckModal` copy.
3. **Issue 2:** Raise sub-12px micro-fonts to a readable floor (`OutfitRecommendationCard`, `shopping-intelligence`, `TryOnCompletionPanel`, etc.).
4. **Issue 3:** Dial back uppercase tracked `eyebrow` / `telemetry` labels (`121` instances).
5. **Issue 4:** De-noise nested `borderWidth` box-in-box clutter (`tryon`, `StyleCheckModal`, `OutfitRecommendationCard`).
6. **Issue 5:** Reduce `VybeRadii.pill` overuse on passive tags/counters.
7. **Issue 9:** Add `hitSlop` / `minHeight` for `<44dp` touch targets.
8. **Issue 6:** Normalize `VybeSpacing.x + N` ad-hoc arithmetic.
9. **Issue 8:** Refine Concept C Discovery tile label scrim (soft bottom fade or clean surface bar).
10. **Issue 10:** Switch small `16–19px` serif initials/labels to `sansSemiBold`.
11. **Issue 7:** Introduce clean Studio Gallery semantic token aliases in `vybeTokens.ts`.
