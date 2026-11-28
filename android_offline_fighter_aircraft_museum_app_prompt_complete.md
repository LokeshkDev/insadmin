# Android Offline Fighter Aircraft Museum Information App
## Complete Product, UI, Technical, and Development Specification

## 1. Project Overview

Build a dedicated **Android tablet application** for a refurbished fighter aircraft museum. The aircraft has six designated visitor-information locations, and each tablet is assigned to a specific location.

This is **not an e-book application**. It is an offline-first, interactive museum information and guidance experience that helps visitors understand the aircraft, its components, history, and technical details.

The app must be premium, clear, touch-friendly, aviation-themed, and specifically designed for horizontal Android tablets.

## 2. Target Platform and Orientation

- Android tablets only. Do not build an iOS or web visitor application.
- The application must **always run in landscape (horizontal) orientation**.
- Portrait orientation must never be shown in visitor screens, admin screens, settings, content pages, image views, or other app flows.
- Configure the Android main activity in `AndroidManifest.xml` with `android:screenOrientation="landscape"`.
- Ensure orientation remains landscape after app restart, navigation, opening images, and returning from other app screens.
- Build and test primarily on a landscape Android tablet emulator and actual target tablets.
- Support common landscape tablet resolutions, including:
  - 1280 × 800
  - 1920 × 1200
  - 2560 × 1600
- Use responsive tablet layouts that fit the actual display dimensions without clipping or unwanted overflow.
- Account for system bars, navigation areas, cutouts, and safe areas.
- Configure fullscreen / immersive kiosk presentation where appropriate.
- For kiosk deployment, use Android Lock Task Mode / device-owner configuration where supported and authorized.

## 3. Tablet-First UI and Design Direction

### Design principles

- Design specifically for a large horizontal touchscreen; do not create a mobile-first UI and simply stretch it.
- Use a premium, clean, distinctive aviation and museum visual style.
- Avoid generic template-style layouts, excessive decoration, unnecessary gradients, and AI-generated icons.
- Use restrained aviation-inspired colors, strong contrast, readable typography, and purposeful visual hierarchy.
- Use native or carefully designed vector aircraft artwork and markers.
- Use large touch targets suitable for museum visitors.
- Avoid tiny text, crowded screens, and unnecessary scrolling.
- Do not depend on hover interactions; the app is touch-first.
- Use consistent spacing, typography, button styles, and motion across all six tablets.

### Main visitor screen layout

Use a landscape split-screen layout:

- **Left panel — approximately 35–40% of screen width**
  - Display a large, clear fighter aircraft outline or silhouette.
  - Show six interactive location/component markers.
  - Clearly identify the tablet's assigned location.
  - Highlight the assigned aircraft region with a gentle pulse or blink animation.
  - The highlighted region must correspond accurately to the tablet's physical installation location.
- **Right panel — approximately 60–65% of screen width**
  - Show the selected location title.
  - Show information points/topics, history, technical details, descriptions, images, and captions.
  - Provide clear navigation between content points.
- **Bottom control area**
  - Prominent Play button.
  - Pause, Resume, Stop, and Replay controls.
  - Show the text currently being spoken.
- **Header**
  - Museum branding.
  - Aircraft/location title.
  - Language selector.
  - Offline status.
  - Content synchronization status and last-updated information.

Maintain a balanced composition across supported tablet sizes. Use adaptive constraints or responsive layout dimensions rather than fixed pixel positioning.

### Tablet interaction and accessibility

- Aircraft markers must be large enough to select comfortably by touch.
- Keep important controls within easy reach.
- Ensure text, images, captions, and audio controls remain visible and usable.
- Use readable font sizes and adequate contrast.
- Avoid excessive scrolling; use well-designed content panels or paginated information points where appropriate.
- Provide accessible labels for buttons and aircraft markers.
- Keep animations subtle and non-distracting.

## 4. Six Aircraft Locations and Assignment

- There are exactly six designated visitor-information locations.
- Each tablet is configured with one assigned location.
- On startup, the tablet must display its assigned location and the matching aircraft region.
- The administrator must be able to configure or change a tablet's assigned location.
- Each location can contain multiple sections and information points.
- The application must support a shared content model while allowing each tablet to open directly to its assigned location.
- A visitor may browse other locations only if the museum's configuration allows it; the assigned location must remain clearly indicated.

## 5. Aircraft Outline and Region Highlighting

- Display a clear aircraft outline/silhouette on the left side of the landscape UI.
- Include six selectable aircraft location/component targets.
- Each target must map to a defined region on the aircraft outline.
- When a location or guidance step is selected:
  - Highlight the corresponding aircraft region.
  - Use a gentle pulse or slow blink to draw attention.
  - Avoid rapid flashing or distracting animation.
  - Keep the selected region highlighted while its content or spoken guidance is active.
- Support highlighting regions such as cockpit, nose, wings, fuselage, engine area, tail, or other museum-defined locations as applicable to the actual aircraft.
- Use accurate region mapping based on the actual aircraft layout, not arbitrary decorative markers.
- Highlight behavior must work offline.

## 6. Content Structure

Each aircraft location may contain:

- Location title and short introduction.
- Multiple sections or topics.
- Historical information.
- Technical specifications.
- Component descriptions.
- Images and captions.
- Audio narration / text-to-speech content.
- Related information points.
- Ordered directional guidance steps.

Example content hierarchy:

```text
Aircraft
└── Location
    ├── Introduction
    ├── Section
    │   ├── Information point
    │   ├── Text / technical details
    │   ├── Image / caption
    │   └── TTS narration
    └── Directional guidance
        ├── Step 1
        ├── Step 2
        └── Step 3
```

All content must be editable through the admin system and stored locally on the tablets after installation or synchronization.

## 7. Offline Text-to-Speech (TTS)

Use Android's native Text-to-Speech engine with offline voice data.

### Visitor controls

Provide:

- Play
- Pause
- Resume
- Stop
- Replay
- Next / previous information point, where appropriate

### TTS behavior

- Speak the current section or selected information point.
- Display the text currently being spoken.
- Keep the corresponding aircraft region highlighted while speaking.
- Support configurable speech rate and volume where appropriate.
- Support multiple languages through Android TTS language/voice availability.
- English is the initial language; additional languages can be configured.
- Do not require internet access for installed offline voice data.
- If a language's offline voice data is not installed, show a clear admin/user message and do not silently depend on online speech.

## 8. Spoken Directional Guidance

The administrator must be able to create and edit spoken guidance, for example:

- “On your left, you can see the battery.”
- “Behind you is the fuel filling point.”
- “The next component is located near the wing.”

Guidance requirements:

- Create multiple ordered guidance steps.
- Assign each step to a location, component, or aircraft region.
- Store the narration text locally.
- During playback, speak each step using Android TTS.
- Highlight the corresponding aircraft region for each step.
- Advance the highlight as the narration moves through the ordered steps.
- Allow Play, Pause, Resume, Stop, and Replay.
- Allow admin preview of each guidance step and its target highlight.
- Guidance must work fully offline.

## 9. Offline-First Architecture and Local Storage

The app must remain fully usable without internet after content has been installed or synchronized.

### Local data

- Use SQLite for structured content and metadata.
- Store images and media in Android local file storage.
- Store content text, location assignments, section ordering, TTS text, guidance steps, and version metadata locally.
- Do not use remote image URLs as the source for core visitor content.
- Do not require cloud APIs for reading content, viewing images, navigating, or offline TTS.
- Use local media paths or stable content identifiers in the database.

### Offline functionality

Without internet, visitors must be able to:

- Open the app and view the assigned location.
- Browse all installed content and images.
- Play installed offline TTS narration.
- Use directional guidance and aircraft highlighting.
- Navigate the app without network errors or loading placeholders.
- Restart the app and retain installed content.

## 10. Admin Panel and Content Management

Provide a secure admin interface for managing the museum content.

Admin features:

- Manage the six aircraft locations.
- Configure tablet/location assignment.
- Create, edit, delete, and reorder sections.
- Create, edit, delete, and reorder information points.
- Add and edit descriptions, history, technical details, and narration text.
- Upload and manage images and captions.
- Assign images to locations, sections, or information points.
- Create and edit ordered directional guidance steps.
- Assign each guidance step to an aircraft highlight target.
- Preview content and TTS.
- Preview aircraft region highlighting.
- Manage content versions and publish updates.
- View tablet sync status and last synchronized version.
- Validate content before publishing.

Admin access must be protected by secure authentication. Do not expose admin editing controls to normal visitors.

## 11. Online Content Synchronization

When internet is available:

- Tablets should securely check for published content updates.
- Download updated content and media.
- Store downloaded content locally.
- Show sync status, progress, errors, and last-updated timestamp.
- Support content versioning.
- Support incremental updates where practical.
- Verify package integrity before applying updates.
- Apply updates safely without corrupting the currently installed content.
- Preserve existing content until the new version is validated.
- Roll back to the previous content version if an update fails.
- Preserve visitor progress and tablet assignment when content updates.

Core visitor functionality must never depend on the online sync service being available.

## 12. Offline Content Updates

Provide a way to update tablets without internet.

### USB update

- Admin can export a versioned content package.
- Package includes structured content and required media.
- Tablet admin workflow imports the package from USB or supported local storage.
- Validate package version, integrity, and required files before installation.
- Apply updates safely and support rollback.

### Local Wi-Fi update

- Allow an admin device or local update server to distribute content over the museum's local Wi-Fi network.
- Internet access must not be required.
- Support updating all six tablets from the local network.
- Display progress and success/failure for each tablet.
- Ensure updates do not interrupt visitors currently using content, unless admin confirms.

### Package format

A practical package may contain:

- JSON content and metadata.
- Media files.
- Version manifest.
- Checksums or integrity metadata.
- Compatibility information.

The exact package format may be selected during implementation, but it must be documented and validated.

## 13. Suggested Technology Stack

Use a maintainable Android-first architecture.

Suggested technologies:

- **App UI:** React Native with Android-specific native modules as needed.
- **Local database:** SQLite.
- **Local media:** Android app file storage.
- **Speech:** Android native Text-to-Speech.
- **Admin and sync backend:** Node.js / Express or another maintainable secure API.
- **Database for server content:** MySQL or an appropriate relational database.
- **Content synchronization:** Versioned JSON + media package with integrity validation.
- **Android deployment:** APK or managed Android application installation.
- **Kiosk mode:** Android Lock Task Mode / device-owner configuration where supported.

The final architecture may be adjusted for reliability, but offline visitor functionality, landscape orientation, and tablet-first UI are mandatory.

## 14. Security and Reliability

- Protect admin access with authentication and authorization.
- Keep secrets out of the Android app source code and content packages.
- Use secure transport for online synchronization.
- Validate imported content and media.
- Prevent malformed packages from damaging installed content.
- Use atomic or staged update procedures.
- Keep a recoverable previous content version.
- Handle missing media, invalid content, and TTS errors gracefully.
- Do not block the visitor experience due to network or sync failures.

## 15. Recommended App Screens

1. Startup / assigned location screen.
2. Main aircraft outline + location content screen.
3. Location information point / section view.
4. Image and caption viewer.
5. Spoken directional guidance screen or panel.
6. Language selection.
7. Admin login.
8. Admin content management.
9. Tablet assignment and device configuration.
10. Online synchronization status.
11. USB / local Wi-Fi content import.
12. Content preview and TTS preview.
13. Kiosk / device information screen.

All screens must remain landscape and fit the target tablet dimensions.

## 16. UI Motion and Visual Behavior

- Use subtle transitions between information points.
- Aircraft region highlight should gently pulse or blink.
- Avoid fast flashing, excessive motion, or distracting effects.
- Keep the selected region visible and identifiable.
- Provide a static highlight fallback if animations are disabled or performance is limited.
- Use smooth, low-resource animations suitable for tablets running continuously in a museum.

## 17. Acceptance Criteria

The application is accepted only when all of the following are met:

### Orientation and tablet UI

- [ ] App always launches and remains in landscape orientation.
- [ ] Portrait orientation is never displayed.
- [ ] Main activity is configured for landscape in Android.
- [ ] All screens fit supported tablet resolutions without clipping or overflow.
- [ ] UI is designed specifically for landscape tablets, not stretched from a phone layout.
- [ ] Aircraft outline and content panel remain correctly aligned.
- [ ] Touch targets are comfortable and accessible.
- [ ] Fullscreen kiosk mode works in landscape orientation where configured.

### Aircraft and location behavior

- [ ] Exactly six location configurations are supported.
- [ ] Each tablet displays its assigned location.
- [ ] The correct aircraft region is highlighted for the assigned location.
- [ ] Highlight animation is gentle and non-distracting.
- [ ] Guidance steps highlight the correct aircraft region.

### Content and offline behavior

- [ ] All installed text and images are stored locally.
- [ ] App works without internet for all visitor reading and navigation.
- [ ] Offline TTS works with installed offline voice data.
- [ ] Spoken text is displayed while narration is playing.
- [ ] Play, Pause, Resume, Stop, and Replay work correctly.
- [ ] Directional guidance works offline.
- [ ] Content and media remain available after app restart.

### Admin and update behavior

- [ ] Admin can manage locations, sections, information points, images, captions, and narration.
- [ ] Admin can create ordered guidance steps and assign aircraft highlight targets.
- [ ] Online sync downloads and applies published updates.
- [ ] USB content import works without internet.
- [ ] Local Wi-Fi update works without internet.
- [ ] Content packages are validated before installation.
- [ ] Failed updates do not corrupt the currently installed content.
- [ ] Previous content can be restored if an update fails.
- [ ] Tablet assignment and visitor progress are preserved after updates.

## 18. Final Instructions for the Development IDE

Build a production-quality Android tablet application for a fighter aircraft museum using the requirements above.

Prioritize:

1. Landscape-only orientation.
2. Tablet-first responsive UI.
3. Accurate aircraft outline and six location highlights.
4. Fully offline visitor experience.
5. Native offline Text-to-Speech.
6. Spoken directional guidance with synchronized aircraft highlighting.
7. Secure admin content management.
8. Reliable online, USB, and local Wi-Fi content updates.
9. Kiosk-ready operation.
10. Premium, clean, distinctive aviation-themed visual design.

Do not deliver a generic e-book, mobile-first app, web app, or static prototype. The final application must be a reliable interactive museum guide designed for horizontal Android tablets and continuous offline operation.
