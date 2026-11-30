# INS RAJALI Aircraft Museum Tablet App — UI/Animation Update Specification

## 1. Project context

Update the existing **Android-only offline aircraft museum application** for the refurbished aircraft museum.

- The app runs on Android tablets only; do not create an iOS or web visitor app.
- Keep the application **locked to landscape orientation** at all times.
- Support the existing tablet layouts and responsive sizing (1280×800, 1920×1200, and 2560×1600).
- Preserve the existing six designated visitor information locations/sections, location assignment, offline content, local media, audio guidance, admin content management, and kiosk/full-screen behavior.
- Use the existing project architecture and coding conventions. Do not rewrite the app or replace its navigation/data architecture unless necessary.

## 2. Asset usage — exact filenames

Use the supplied assets from the project asset folder. Keep filenames and capitalization exactly as written.

| Asset | Required usage |
|---|---|
| `32 photos/114.jpg` | Main app background image throughout the app, including section/content screens |
| `32 photos/TU PHOTO(25).jpg` | **Homepage-only** background image |
| `312 CREST.png` | App logo/crest displayed in the UI and application launcher icon |
| `aircraft.png` | Aircraft diagram shown on the left side after entering a section; use it as the section navigation/diagram visual |

### Asset rules

- Do not substitute stock images or generate replacement assets.
- Use `TU PHOTO(25).jpg` as the homepage background; do not use `114.jpg` on the homepage.
- Use `114.jpg` as the background for all other app screens. Apply a subtle dark/neutral overlay if needed for legibility, but preserve the image.
- Use `312 CREST.png` for the in-app crest/logo and prepare the appropriate launcher icon sizes from this same source.
- Keep the aircraft diagram contained and proportional. Do not stretch or distort it.
- Use image cropping/positioning that keeps the important aircraft subject visible on each supported tablet aspect ratio.

## 3. Homepage experience

Create a refined, minimal, museum-quality homepage. It should feel immersive and educational, not like a game or busy commercial app.

### 3.1 App-wide voice-over and narration — Dilip voice

Use one consistent voice identity throughout the **entire app**, including the homepage welcome, section introductions, educational narration, location prompts, image descriptions (when narration exists), and any other visitor-facing spoken guidance.

**Required voice profile:** `Dilip` — a younger-sounding male Indian English voice, with a natural Indian accent. Use the named synthetic TTS voice “Dilip” where available. Do not substitute a female, older, robotic, or non-Indian-accented voice without approval.

Homepage welcome script:

> “Welcome to I N S RAJALI.”

#### Voice asset sourcing and download

- Use the Narakeet Indian English voice directory to locate and preview **Dilip (Male, Younger, Indian English)**: https://www.narakeet.com/languages/
- Generate/download the required narration as audio files from the voice provider’s supported export workflow. Prefer MP3 for compact storage; use WAV only when required by the existing audio pipeline.
- The voice itself is a provider’s synthetic voice, not a request to imitate a real individual. Do not voice-clone a person.
- Before using generated audio in the museum app, verify the provider’s current export, offline-use, redistribution, and commercial/public-exhibition license terms. Obtain any required paid license. Do not scrape voice samples, extract protected model files, or bypass provider restrictions.
- If Dilip is not available for downloadable audio under acceptable terms, stop and report the limitation. Do not silently switch voice identity. Offer an approved alternative for review.

#### Offline audio package

- Store all approved, generated narration files locally in the app’s existing bundled audio/assets directory.
- Suggested organization (adapt to the existing project conventions):
  - `assets/audio/welcome_dilip.mp3`
  - `assets/audio/sections/<section-id>/intro_dilip.mp3`
  - `assets/audio/sections/<section-id>/narration_dilip.mp3`
  - `assets/audio/prompts/<prompt-id>_dilip.mp3`
- Keep a manifest mapping each content/section ID to its audio file, language, voice ID (`Dilip`), and script/version.
- The app must play these files fully offline. Do not make a network TTS request during a visitor session.
- Generate all voice-over files from the approved existing text/content. Preserve the museum’s wording and factual content exactly; do not invent or rewrite educational facts.
- If narration is currently produced dynamically, replace or configure it so all visitor-facing speech uses the approved Dilip voice consistently. Keep text-to-speech only as a fallback if explicitly approved and ensure it does not introduce a different voice unexpectedly.

#### Playback behavior

- On homepage entry, play “Welcome to I N S RAJALI.” once per fresh homepage visit/session; provide a replay/speaker control.
- Show the welcome text on screen as well as speaking it.
- Stop or fade out welcome audio before section narration starts. Never overlap welcome and section narration.
- Section play/pause, replay, and progress controls must use the bundled Dilip audio.
- When the visitor changes section, stop the previous section’s audio before starting another.
- Keep voice volume, loudness, and playback level consistent across the app. Use a natural, clear, moderate pace suitable for museum visitors; avoid excessively fast delivery or dramatic effects.
- Apply correct English pronunciation, word stress, sentence stress, intonation, and punctuation-aware phrasing. Emphasize important words naturally without sounding theatrical.
- Treat commas as brief phrase breaks and full stops as sentence-ending pauses, then continue reading the next sentence smoothly. Do not pronounce punctuation marks aloud.
- Requested punctuation pause values: comma = **0.025 seconds (25 ms)**; full stop/period = **0.03 seconds (30 ms)**. Keep these values configurable in one shared narration setting and apply consistently to every narration source.
- **Timing note for implementation:** 25–30 ms is extremely short and may not be perceptible as a natural speech pause. Preserve the requested values as the specified baseline, but make punctuation pause durations configurable so the developer/content team can tune them after listening tests (for example, a longer comma pause and sentence pause if needed). Do not change the requested baseline silently.
- If audio is generated as complete prerecorded files, ensure the voice provider’s punctuation/prosody controls are used during generation; do not try to insert playback gaps between individual characters. If narration is segmented, add the pause between phrase/sentence audio segments while preserving smooth joins and avoiding clicks.
- If an audio file is missing or fails to play, keep the screen usable, show a discreet audio-unavailable state, and log the missing asset for the developer.

### 3.2 Location-based section buttons

- Read the device’s configured/default museum location and the sections assigned to that location from the existing app configuration/content model.
- Display the applicable sections as large, easy-to-touch buttons/cards **over the homepage background image**.
- Each section button must include:
  - The section’s image or thumbnail, when configured.
  - A clear section caption/title.
  - A visible play button/icon to indicate that the section can be opened or its narration can be played.
- Only show sections applicable to the currently configured location. Do not hardcode the location or section list in the UI.
- If no location is configured, show a clear, calm setup/selection state using the existing location setup workflow. Do not silently show unrelated sections.
- Keep captions readable against the background using a subtle scrim or translucent panel.
- Use generous touch targets suitable for museum visitors and tablet use.
- Make each section’s **full image area a button**, not just a small separate button or caption. Tapping anywhere on the image/card must open that section and trigger its flight transition.
- Use a formal, refined museum/institutional card style: mostly square or subtly rounded corners (small radius only, approximately 2–4 dp; avoid pill shapes and large rounded cards), restrained borders or no visible border, and no heavy shadows.
- Let the section image be the main visual surface. Place the caption directly on the image in a deliberate, well-aligned caption area (for example, a subtle bottom gradient/scrim or a clean translucent caption strip) so the title feels naturally integrated with the image.
- Keep the caption readable and elegant, with consistent typography and alignment. Avoid floating labels, oversized play buttons, decorative outlines, and excessive UI chrome.
- Show a small, tasteful play affordance within the image/caption area. It must not compete with the caption; the whole card remains the primary touch target.
- Preserve each configured section image’s composition and focal point. Use appropriate image scaling/cropping per card and avoid stretching.
- Provide a subtle pressed/selected state (slight opacity or scale change) and a clear selected-section indication without a thick border or strong glow.

### 3.3 Homepage aircraft side-view location map

Add an aircraft-location visualization to the homepage **between the welcome/intro area and the related section buttons**.

#### Aircraft side-view and pinned locations
- Use the generated right-facing side-view aircraft image named `aircraft-sideview` (the aircraft side-profile asset created for this project). Add it to the app assets and reference its exact project path in the implementation.
- Display the side-view aircraft as a clean, contained visual on the homepage. Preserve its proportions; do not stretch, rotate, or crop away the aircraft.
- Overlay location pins at the configured museum locations/visitor stations associated with the aircraft. Pins must be positioned relative to the image using normalized coordinates or another responsive anchor method, so they remain correctly placed on different tablet resolutions.
- Each pin should have a short, readable location label or an accessible label. Keep pin styling formal and minimal.
- **Highlight the currently configured/default location** with a clear selected-pin treatment (for example, a restrained accent ring, filled pin, and/or subtle pulse). All other locations should remain visible but visually quieter.
- The current-location highlight must be driven by the app’s existing configured/default location data. Do not hardcode a specific location or assume the device’s GPS location.
- If the configured location cannot be resolved to a pin, show a neutral map state and a concise location-selection/setup prompt; do not highlight an arbitrary location.
- Keep pins and labels legible against the image. Avoid excessive glow, large markers, bouncing, or continuous distracting animation.
- Tapping a location pin may select that location only if the existing visitor workflow allows location switching. Otherwise, pins are informational and must not change the assigned location.

#### Related location section buttons below the aircraft
- Directly **below the aircraft side-view visualization**, display the section image buttons that belong to the currently configured/default location.
- Use the previously specified formal image-card design: minimal border or no border, small 2–4 dp corner radius, image-integrated caption, subtle play affordance, and the entire image/card area tappable.
- Populate the cards dynamically from the existing location-to-sections configuration. Do not hardcode section titles, images, or section counts.
- Keep the current location consistent between the highlighted pin and the section list. If the location changes through the supported workflow, update both together.
- Preserve the existing aircraft-flight transition when a visitor taps a section card. The aircraft should animate toward the selected section and then open that section’s content screen.
- On tablets with limited vertical space, make the homepage content area scrollable while keeping the welcome and location context easy to find. Do not shrink the aircraft or section cards to unreadable sizes.

### 3.3 Flight animation to a section

When a visitor touches a section card/button:

1. Give the selected card a subtle press response.
2. Animate the aircraft image moving smoothly toward the selected section’s visual marker/position, as if the aircraft is flying to that section.
3. Show the selected section’s destination/label during the flight transition.
4. On arrival, transition into the section content screen and reveal the section’s play/audio control.
5. The flight animation must be short, smooth, and purposeful. It must not feel like a game or distract from the educational content.

Use the existing aircraft visual where appropriate. The aircraft should follow a smooth path (for example, a short curved path) and settle precisely at the destination. Keep the aircraft’s scale and orientation stable unless a very subtle heading change is needed to follow the path.

## 4. Section/content screen

After opening a section, use the app’s established content layout.

### 4.1 Left-side aircraft diagram

- Display `aircraft.png` on the **left side** of the section screen.
- The diagram must remain proportional and fit within its panel.
- Highlight or indicate the currently selected section/location on the diagram using the existing location/marker model.
- The diagram/selected marker should update when the visitor navigates to another section.
- Do not use the previous/homepage aircraft artwork in place of `aircraft.png` on this screen.

### 4.2 Content panel and text reveal

- Keep the section’s existing educational text and content data unchanged.
- Reveal the text using a smooth, readable typewriter-style effect:
  - Characters/words appear progressively.
  - Use a consistent, comfortable pace; avoid rapid flickering.
  - Keep line wrapping stable and prevent layout jumping while text appears.
  - Do not restart the typewriter effect on every minor UI redraw.
- Provide an accessible **Show full text** action so visitors can immediately display the entire text.
- If the visitor changes section or exits the screen, cancel the previous text animation cleanly.
- Do not modify, paraphrase, or invent the museum’s factual content during the animation.

### 4.3 Audio/play controls

- Show a clear play/pause control for section narration.
- Include replay and audio progress/position if supported by the current player.
- Keep displayed text synchronized with the narration when the existing content/audio timing supports it.
- When narration is playing, do not run the welcome voice-over simultaneously.
- Keep controls large, high-contrast, and touch-friendly.

## 5. Screen transitions and image popups

Use simple, elegant motion across the app:

- Screen change: short fade plus slight slide (approximately 180–350 ms).
- Section card press: subtle scale/opacity response; no exaggerated bounce.
- Image popup/lightbox: fade in with a gentle scale-up; dim the background; provide a clear close button and tap-outside-to-close if appropriate.
- Image close: smooth fade/scale back to the source image.
- Aircraft flight: smooth easing, no jitter, no sudden jumps.
- Text reveal: smooth typewriter/word reveal, with stable layout.
- Avoid excessive parallax, constant background motion, flashing, vibration, or repeated shaking.
- Respect Android reduced-motion/accessibility settings where supported.

## 6. Animation and implementation guidance

Use the animation solution already present in the project if it is reliable. If the app needs an animation library, choose a maintained library compatible with the existing framework and Android version.

Possible implementation direction (choose only what matches the project):
- **Native Android / Jetpack Compose:** Compose animation APIs (`AnimatedVisibility`, `AnimatedContent`, `animate*AsState`, and path/offset animation as appropriate); use Lottie for authored vector animations if already included.
- **React Native:** Reanimated for smooth UI/path transitions and Lottie for small vector animations if compatible with the project.
- **Other existing framework:** use its native animation primitives first.

Do not add multiple animation libraries for the same purpose. Keep animations GPU-friendly and avoid re-rendering the entire screen every animation frame.

## 7. Homepage and section visual style

- Simple, neat, minimal, premium educational/museum style.
- Use the aircraft and supplied photography as the primary visual elements.
- Maintain consistent spacing, typography, and color contrast.
- Use restrained motion only to guide attention and communicate navigation.
- Keep all important text and controls legible over the backgrounds.
- Do not add unnecessary badges, decorative icons, extra content, or unrelated UI.

## 8. Offline behavior and reliability

- All homepage assets, section images, aircraft diagram, welcome voice-over/TTS, and section narration must be available offline.
- Cache/preload the homepage background and crest so the homepage appears without a loading flash.
- If a section thumbnail is missing, show a clean fallback card using its title; do not crash.
- If TTS/audio is unavailable, keep the welcome text and section content usable and show a discreet audio-unavailable state.
- Ensure animations can be interrupted safely when the visitor presses Back, selects another section, or the app returns to the homepage.
- Keep kiosk/full-screen mode and the existing offline content model intact.

## 9. Accessibility and visitor usability

- Touch targets should be comfortably sized for tablet visitors.
- Provide labels/content descriptions for logo, section buttons, play/pause, replay, close, and image controls.
- Ensure sufficient text contrast over photos.
- Do not rely on animation alone to communicate the selected section; always show its title/label.
- Allow visitors to skip the typewriter effect and show the full text.
- Keep the app landscape-only, including popup/lightbox and any setup screen.

## 10. Acceptance criteria

The update is complete when all of the following are verified:

1. The app remains Android tablet-only and locked to landscape.
2. Homepage background is exactly `32 photos/TU PHOTO(25).jpg`.
3. All non-homepage screens use `32 photos/114.jpg` as their background.
4. `312 CREST.png` is used as the in-app logo and launcher icon source.
5. Homepage plays “Welcome to I N S RAJALI.” offline, with a replay control and no continuous replay.
6. Homepage section buttons are populated from the configured/default location and assigned sections, not hardcoded.
7. Each section button has a caption and play affordance.
8. Touching a section triggers a smooth aircraft flight transition to that section.
9. The section screen displays `aircraft.png` on the left with the current section/location indicated.
10. Section text appears with a smooth typewriter effect and can be shown immediately in full.
11. Section narration controls work offline and do not overlap the welcome audio.
12. Screen changes and image popups use restrained, smooth transitions without shaking or jitter.
13. All animations can be interrupted safely, and kiosk/offline functionality remains intact.
14. The app is tested on the supported tablet resolutions and the provided assets are not stretched.
15. All visitor-facing voice-over uses the approved younger male Indian English `Dilip` voice consistently throughout the app.
16. Welcome and section narration are bundled as approved local audio files and play without internet access.
17. The IDE implementation verifies voice-provider licensing/export rights and reports any unavailable or unlicensed audio rather than silently substituting another voice.
18. Narration uses correct pronunciation, word/sentence stress, and natural punctuation phrasing; comma and full-stop pause baselines are configurable and set to 0.025 s and 0.03 s respectively.
19. Homepage section cards have a formal minimal style with small corner radius, image-integrated captions, and the complete image/card surface is tappable.

20. Homepage includes the right-facing `aircraft-sideview` image with responsive pinned location markers.
21. The configured/default location is highlighted on the aircraft side-view using existing location data; no arbitrary location is selected.
22. The related section image buttons appear directly below the aircraft visual and match the previously specified formal minimal card design.
23. The highlighted location and section buttons remain synchronized and update together through the existing supported location workflow.

## 11. IDE implementation instruction

Inspect the existing codebase and asset folders first. Locate the current homepage, location/section configuration, audio/TTS service, section content screen, image viewer, and aircraft diagram component. Implement this specification by extending those existing components and preserving the current data model. Do not create duplicate screens or hardcoded sample sections. After implementation, run the available build/tests and report any missing asset paths or framework-specific limitations.
