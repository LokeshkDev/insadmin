# ✈️ Navy Aircraft Museum — Android Tablet App

An offline-first, interactive museum information system for a refurbished 4-engine fighter aircraft. Designed for landscape Android tablets deployed at 6 visitor stations around the aircraft.

---

## Project Structure

```
navyAircraft/
├── app/          ← React Native 0.74 (TypeScript) Android app
├── backend/      ← Node.js + Express + MongoDB admin API
└── README.md
```

---

## Quick Start

### 1. Backend (Admin API + Content CMS)

```bash
cd backend
cp .env.example .env        # Edit MONGODB_URI, JWT_SECRET, ADMIN_PASSWORD
npm install
npm run dev                 # Starts on http://localhost:3001
```

> Requires MongoDB running locally (`mongod`) or update `MONGODB_URI` to your Atlas connection string.

### 2. React Native App (Visual Studio Code — No Android Studio Needed)

You do **not** need Android Studio IDE. You only need the lightweight Android Command-Line Tools (`sdkmanager` + `adb`) and Java 17 (already installed).

1. Run the one-time setup script in PowerShell:
   ```powershell
   .\scripts\setup-vscode-android.ps1
   ```
2. Restart VS Code so it picks up `ANDROID_HOME`.
3. Connect an Android tablet via USB (with **USB Debugging** enabled) and run via **VS Code Tasks** (`Ctrl+Shift+P` → `Tasks: Run Task`):
   - `Backend: Start Dev Server`
   - `App: Start Metro Bundler`
   - `App: Run on Android (USB / Emulator)` (or `App: Build Debug APK` to generate the `.apk`)

> Alternatively, use VS Code's **Run and Debug** panel (`F5`) with `Debug Android (React Native)` or `Debug Backend (Node.js)`.

### 3. Browser Preview (before building the APK)

Preview the app UI in your desktop browser first, then build/install the APK once you're happy with it:

```bash
cd app
npm install
npm run web          # opens http://localhost:5173 automatically
```

The preview runs the real app through `react-native-web`, with browser shims for the native-only modules (Realm, TTS, filesystem, storage, pickers). Content uses the offline seed data. Narration plays through the browser's speech synthesis.

To do a production-style build of the preview (optional):

```bash
cd app
npm run web:build
npm run web:preview  # serves the built bundle
```

When the preview looks good, build the Android APK the usual way:

```bash
cd app/android
.\gradlew.bat assembleDebug --max-workers=1
# APK: app/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 6 Aircraft Stations

| Station ID   | Name                        | Location on Aircraft          |
|--------------|-----------------------------|-------------------------------|
| `cockpit`    | Cockpit & Avionics          | Forward fuselage, top         |
| `nose`       | Nose Cone & Radar           | Forward tip, radome           |
| `wingPort`   | Port Wing & Engines 1–2     | Left side, 2 engine nacelles  |
| `wingStbd`   | Starboard Wing & Engines 3–4| Right side, 2 engine nacelles |
| `fuselage`   | Fuselage & Propulsion       | Centre body                   |
| `tail`       | Tail Section & Arrestor Hook| Rear empennage                |

---

## App Features

- **Landscape-only** — locked to horizontal orientation on all Android tablets
- **4-engine jet SVG** — interactive top-down aircraft silhouette with 6 tappable regions
- **Blink-on-tap** — regions blink when selected, assigned station pulses continuously
- **Offline TTS** — Android native Text-to-Speech with Play/Pause/Resume/Stop/Replay
- **Realm (MongoDB Embedded)** — fully offline local document store
- **Admin panel** — PIN-protected CRUD for all content, guidance, images
- **Content sync** — online HTTPS, USB file import, local Wi-Fi distribution
- **Guidance steps** — spoken directional navigation with region highlighting

---

## Backend API

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/login` | Admin login → JWT |
| GET | `/api/locations` | List 6 aircraft locations |
| GET/POST/PUT/DELETE | `/api/sections` | Section management |
| GET/POST/PUT/DELETE | `/api/info-points` | Info point CRUD |
| POST | `/api/images/upload` | Upload image |
| GET/POST/PUT/DELETE | `/api/guidance` | Guidance step CRUD |
| GET | `/api/sync/check` | Version check for tablets |
| GET | `/api/sync/package/:version` | Download content ZIP |
| POST | `/api/publish` | Build & publish content package |

---

## Content Package Format (ZIP)

```
content_package_v{timestamp}.zip
├── manifest.json        ← version, generatedAt, checksum
├── content.json         ← all locations + sections + infoPoints
├── guidance.json        ← guidance steps per location
├── translations.json    ← multilingual strings
└── media/               ← image files
```

---

## Android Setup Notes

1. Install [Android Studio](https://developer.android.com/studio)
2. Set `ANDROID_HOME=C:\Users\Lokesh\AppData\Local\Android\Sdk`
3. Add to PATH: `%ANDROID_HOME%\platform-tools`
4. Open `app/android/` in Android Studio
5. Build → Generate Signed APK for tablet deployment

### Kiosk Mode (Deployment)

- Set `android:screenOrientation="landscape"` (already done in `AndroidManifest.xml`)
- Enable Android Lock Task Mode via device owner policy for production kiosk use
- Configure assigned station via Admin → Device Settings on each tablet

---

## Environment Variables (Backend)

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3001` | Server port |
| `MONGODB_URI` | `mongodb://localhost:27017/navy_aircraft_museum` | MongoDB connection |
| `JWT_SECRET` | — | Long random secret (change this!) |
| `JWT_EXPIRES_IN` | `8h` | JWT expiry |
| `UPLOAD_DIR` | `./uploads` | Image upload directory |
| `PACKAGES_DIR` | `./packages` | Content package output directory |
| `ADMIN_EMAIL` | `admin@museum.local` | First admin account email |
| `ADMIN_PASSWORD` | — | First admin account password (change this!) |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Android App | React Native 0.74 (TypeScript, bare workflow) |
| App State | Zustand |
| Local DB | MongoDB Realm (Realm React Native SDK v12) |
| Navigation | React Navigation v6 |
| SVG Aircraft | react-native-svg |
| Text-to-Speech | react-native-tts (Android native TTS) |
| Backend | Node.js + Express + TypeScript |
| Backend DB | MongoDB (Mongoose) |
| Auth | JWT (bcryptjs) |
| Package Export | archiver (ZIP) + SHA-256 checksum |
