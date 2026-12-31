# LedControl

LedControl is a custom ESP32-based controller for a 58-LED WS2812B RGB strip, built from scratch instead of using off-the-shelf firmware like WLED. It consists of three main parts: dual-core ESP32 firmware, an Expo (React Native) mobile app synced over Firebase Realtime Database, and a collection of Python desktop scripts that stream 60 FPS RGB frames directly to the ESP32 over local UDP for music visualization, keyboard reactivity, screen ambilight, and sim-racing telemetry.

The idea behind building every layer manually was to have full control over both the animations and the UI, and to be able to add specific features whenever needed—such as an F1 2020 start-light simulator, a film-score audio visualizer, a hardware Pomodoro timer, or album-art color matching from Windows media sessions.

---

## How the System Talks

The setup splits communication into two separate paths depending on latency requirements:

1. **Firebase Realtime Database (Mobile App & Voice Control):**
   The React Native app reads and updates a single `/led_status.json` node via REST `GET` and `PATCH` requests. The ESP32 keeps a persistent `FirebaseStream` open on that node, so changes from the phone (power, brightness, speed, solid colors, animations, gradients, Pomodoro settings, gyro, DJ triggers, Ping-Pong actions) arrive in roughly 200–300 ms from anywhere without port forwarding. SinricPro is also wired in on the ESP32 side for voice commands through Google Assistant / Gemini or Alexa, with a 2-second guard timer so Firebase sync does not immediately overwrite a voice command.

2. **Direct Local UDP on Port 4210 (Desktop Scripts):**
   Anything that needs 60 FPS frame updates (music FFT, ambilight, keyboard ripples, F1/ACC telemetry) skips the cloud completely. Once the ESP32 is switched into a streaming mode, the Python scripts send raw `174-byte` UDP packets (`58 LEDs x 3 bytes RGB`) directly to the ESP32's local IP address on port `4210`. Latency stays around 5–15 ms on a normal 2.4 GHz home Wi-Fi network.

---

## Screenshots

Place your captured screenshots inside `docs/screenshots/` using the exact filenames referenced below so GitHub renders them properly.

### Mobile App
<p align="center">
  <img src="docs/screenshots/mobile_home.png" width="200" alt="Home Screen" />
  <img src="docs/screenshots/mobile_colors.png" width="200" alt="Colors and Spectrum" />
  <img src="docs/screenshots/mobile_animations.png" width="200" alt="Animations Grid" />
  <img src="docs/screenshots/mobile_interactions.png" width="200" alt="Interactions Screen" />
</p>

<p align="center">
  <img src="docs/screenshots/mobile_active_modal.png" width="200" alt="Active Mode Sheet" />
  <img src="docs/screenshots/mobile_custom_gradient.png" width="200" alt="Custom 3-Color Gradient Modal" />
  <img src="docs/screenshots/mobile_pomodoro.png" width="200" alt="Pomodoro Settings Modal" />
</p>

### Desktop Control Panels
<p align="center">
  <img src="docs/screenshots/pc_music_gui.png" width="430" alt="Music and Cinema Visualizer Panel" />
  <img src="docs/screenshots/pc_keyboard_gui.png" width="430" alt="Keyboard and Mouse Reactive Panel" />
</p>

### Hardware
<p align="center">
  <img src="docs/screenshots/hardware_strip.jpg" width="760" alt="58-LED WS2812B Strip Setup" />
</p>

---

## Part 1: Hardware and ESP32 Firmware

### Components Used
- **Microcontroller:** ESP32 DevKit (dual-core Xtensa LX6, 2.4 GHz Wi-Fi)
- **LED Strip:** 58x WS2812B addressable RGB LEDs (`GRB` color order), wired to `GPIO 26`
- **Power Supply:** 5V 10A regulated power supply
- **Wiring:** Thick-gauge power wires for the 5V and GND rails, standard jumper wire for the GPIO data pin

### Power and Wiring Notes
At full-brightness white, WS2812B LEDs draw around 60 mA each—about 3.5 A across 58 LEDs. Early tests using a 12V 5A supply with a step-down buck converter caused noticeable flickering under heavy load. Switching to a dedicated **5V 10A power supply** solved the voltage drop completely and left comfortable thermal headroom.

Two small hardware rules that matter a lot in practice:
- **Do not power the strip through thin jumper wires.** Thin wires heat up and drop voltage past 1–1.5 A. Only use a jumper wire for the data line (`GPIO 26 -> DIN`); run 5V and GND from the PSU to the strip with heavier wire.
- **Share ground.** Connect the PSU `GND` to both the LED strip `GND` and a `GND` pin on the ESP32. Without a common ground reference, WS2812B strips flicker randomly or show wrong colors.
- **Software Current Limit:** `wifiLed.ino` currently includes `FastLED.setMaxPowerInVoltsAndMilliamps(5, 600);` as a conservative safety default. If you are running on the full 5V 10A supply and want maximum brightness across all 58 LEDs, raise that limit (for example to `3500`–`5000` mA).

### Dual-Core Firmware Architecture (`esp32/wifiLed/wifiLed.ino`)
Running Wi-Fi, SSL/Firebase, and FastLED on a single core causes visible stutter whenever network packets arrive. To avoid that, the firmware splits work across both ESP32 cores using FreeRTOS:

- **Core 0 (`LEDEngine`, stack `6000`, priority `3`):** Drives FastLED via the hardware RMT peripheral (`FASTLED_ESP32_RMT`) at a locked 60 FPS using `vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(16))`. It never touches Wi-Fi or Firebase directly.
- **Core 1 (`loop`):** Handles `WiFi.setSleep(false)`, Firebase stream callbacks, SinricPro voice events, and non-blocking `WiFiUDP` reads on port `4210`, yielding with `vTaskDelay` instead of blocking `delay()`.

### Smooth Transitions and Boot Indicator
- **Cross-Fade Buffer:** Whenever power, mode, solid color, or active animation changes, `LEDEngine` copies the previous frame into `leds_secondary` and cross-fades it into the new frame (`T_FADEOUT`, stepping `blendAmount` by 10 per frame) so transitions never snap harshly.
- **Minimal Boot Sequence:** On startup, only the center 3 LEDs fade up in red while waiting up to 10 seconds for Wi-Fi. Once connected, those 3 LEDs shift smoothly from red to green and fade out into whatever mode was active.

### Built-in Firmware Modes
- **Solid Color (`MODE_SOLID`):** Static RGB color with brightness control.
- **21 Animations (`MODE_ANIMATION`):** `rainbow`, `breathing`, `breathing_spectrum` (organic exponential breath curve that drifts through pastel-balanced spectrum hues), `meteor`, `fire`, `duel`, `aurora`, `plasma`, `comet`, `wave`, `theater`, `larson`, `fireworks`, `converge`, `tetris`, `lightspeed`, `party`, `dualscan`, `palette`, `color_waves`, and `horizon`.
- **Preset & Custom Gradients (`MODE_GRADIENT`, `MODE_CUSTOM_GRADIENT`):** Six built-in 3-stop themes (`Cyberpunk`, `Miami Vice`, `Toxic`, `Ice & Fire`, `Deep Space`, `Gold Rush`) plus a 3-color custom gradient sent from the phone, with an optional flowing scroll animation.
- **Hardware Pomodoro Timer (`MODE_POMODORO`):** Tracks focus and break intervals directly on the ESP32 using `millis()`, so it keeps running even if the phone is locked or closed. All 58 LEDs light up in the chosen work color (default green) and extinguish proportionally one by one as focus time runs down. When work ends, the strip pulses 3 times in soft teal, then counts down the break across all 58 LEDs in a calm sky-blue tone, repeating for the configured number of rounds.
- **Interactive Modes:**
  - `MODE_GYRO`: Moves a light spot along the strip based on phone tilt (`tilt_x`).
  - `MODE_DJ`: Triggers one-shot effects (`explosion`, `strobe`, `wave_push`, `sparkle`) from the mobile soundboard.
  - `MODE_PING_PONG`: 1D Ping-Pong across all 58 LEDs in both single-player (with 2-hit `shield` and 5-second `slow_mo` power-ups, custom ball colors, and live hit counter) and 2-player room mode.
  - `MODE_AMBILIGHT`, `MODE_MUSIC`, `MODE_F1`: UDP `4210` receivers. `MODE_AMBILIGHT` blends incoming pixels softly (`64/255`) for comfortable screen lighting; `MODE_MUSIC` blends quickly (`200/255`) for crisp audio peaks; `MODE_F1` supports both 1-byte shift counts and full 174-byte RGB frames.

---

## Part 2: Mobile Application (`ledControl`)

The mobile app is built with **Expo SDK 58**, **React Native**, and **React Navigation** (bottom tabs), styled with the **Sora** font family on a dark, borderless surface hierarchy (`#08090C` background, `#111318` cards, `#181B22` interactive controls).

### State, Persistence, and Visual Details
- **Centralized State (`LedContext.js`):** Polls Firebase every 3 seconds, applies optimistic local updates immediately on interaction, and computes a dynamic `accentColor` from whatever is currently running on the strip (with `rainbow` pinned to `#00E5FF` so the UI does not turn solid red).
- **Local Storage (`AsyncStorage`):** Favorite animations (`@ledcontrol/favorites`), the last custom 3-color gradient (`@ledcontrol/custom_gradient`), user-saved custom scenes (`@ledcontrol/custom_scenes`), and Pomodoro preferences (`@ledcontrol/pomodoro`) are saved on the device so nothing resets on restart.
- **Live LED Strip Preview (`LedStripPreview.js`):** Renders 14 realistic SMD 5050 LED packages with soft left/right edge fade right on the Home screen, reflecting solid colors, gradients, and animated effects live.
- **Smooth Ambient Header Glow (`AmbientGlow.js`):** Every screen has a subtle top glow matching the active strip color. Rather than interpolating hex strings on the JS thread, it stacks two `LinearGradient` layers and cross-fades `opacity` over 420 ms with `useNativeDriver: true` so transitions stay smooth on mobile.
- **Floating Active Bar (`ActiveStatusBar.js`):** Sits above the bottom tab bar on every screen showing the current mode, brightness percentage, and a quick power toggle. Tapping it opens a slide-up control sheet with brightness, speed (when applicable), color picker (for color-customizable animations), quick tab shortcuts, and a bottom-centered power button.

### Screens
1. **Home (`HomeScreen.js`):**
   - Header with live connection indicator and round-trip latency in ms.
   - Main status card with power button and live `LedStripPreview`.
   - Global brightness slider.
   - **Quick Scenes & Custom Scene Saver:** Includes default presets (`Odak`, `Sinema`, `Yarış`, `Gece`) plus a **Save Scene** modal that summarizes the current mode, specific animation/color/gradient, brightness, and speed in 4 cards and lets you store it as a named one-tap scene.
   - **Quick Colors:** Single-tap row of 8 solid colors.
   - **Favorite Animations:** Synced directly with the star buttons on the Animations tab.
   - **Sleep Timer:** App-side countdown (`15m`, `30m`, `1h`) that sends a power-off command when time runs out.
   - **Pomodoro Focus Card & Modal:** Displays live phase, round (`Tur 1/4`), remaining time, and progress bar; tapping **Customize** opens a sheet with steppers for work time, break time, rounds, preset color dots, and a full spectrum picker.

2. **Colors (`ColorsScreen.js`):**
   - Two tabs: **Colors** and **White Tone** (`2200K–8000K` Kelvin presets).
   - Preset color swatches, an HSV spectrum bar (`ColorPicker.js`) that stays synced when a preset color is picked, global brightness slider right below the spectrum, preset gradient cards with flow-animation toggle and speed slider, and a tall slide-up **Custom 3-Color Gradient** builder with live preview, 3 color stop cards, quick color dots, and flow toggle.

3. **Animations (`AnimationsScreen.js`):**
   - Category filter chips (`Tümü`, `Temel`, `Atmosfer`, `Enerji`, `Dijital`).
   - 2-column grid of all 21 animations plus solid mode. Each card has a **star button** to pin it to Home favorites and a **tune button** that opens a slide-up sheet for brightness, speed, and color (for effects that support custom colors).

4. **Interactions (`InteractionsScreen.js`):**
   - Cards and bottom-sheet modals for **F1 / ACC Telemetry**, **Music Rhythm**, **Ambilight**, **Keyboard / Mouse Reactive**, **DJ Soundboard**, **Tilt Sensor** (with a live inclination angle gauge), **Shake to Randomize** (with shake animation feedback), and **1D Ping-Pong** (single-player and 2-player controls with ball color picker and power-up triggers).
   - Sensor listeners guard against web platforms so the app can also be previewed in a browser with `npx expo start --web`.

---

## Part 3: Desktop Telemetry and Reactive Scripts (`esp32/*.py`)

All five Python scripts run on Windows and send raw `174-byte` RGB frames to `ESP32_IP:4210` at 60 FPS.

### 1. `music_send.py` — Audio Visualizer, Cinema Mode, and Album Art Sync
Captures system audio via `sounddevice` (using Windows **Stereo Mix** or a loopback input) and runs real-time NumPy FFT analysis in a worker thread while exposing a dark **Tkinter control panel**.

- **Control Panel Features:**
  - Scrollable left column with **35 visualization modes** grouped into 5 categories (`Cinema & Spectrum`, `Atmosphere & Flow`, `Bass & Energy`, `Wave & Motion`, `Effects & Rhythmic`), each with a short description.
  - Center column with live FPS, currently playing track title, live 58-LED canvas preview, 3-band frequency meters (`Bass 20–100 Hz`, `Mid / Vocal 250–2000 Hz`, `Treble / Hi-Hat 3.5–12 kHz`), overall RMS bar, dynamic **AGC (Automatic Gain Control)** toggle, bass-hit (`GÜM`) indicator with hit counter, and an **ESP32 Music Mode** button that patches Firebase directly (reading the URL automatically from `ledControl/.env` or `esp32/wifiLed/config.h`) so you do not have to grab your phone.
  - Right column with color palettes (`album`, `space`, `cyberpunk`, `aurora`, `sunset`, `vaporwave`, `fire`, `ocean`, `forest`, `party`, `rainbow`, `dynamic`, `piano_keys`, and solid colors).
- **Notable Audio Modes:**
  - `cinema`: Built specifically for film scores (like *Interstellar*, *Oppenheimer*, *Batman*, or *2001*) where dynamics swing from quiet solo strings/piano to full orchestra. Uses a sliding `4096-point` FFT (`28 Hz–8500 Hz`, ~10.7 Hz resolution), `log1p` compression, 35th-percentile spectral contrast masking so inactive LEDs stay dark between instruments, frequency-dependent sustain decay (longer tail on pipe organ/cello, faster on chimes/violins), RMS volume brightness scaling, and a 5-stop saturated cinematic spectrum (`Crimson -> Orange -> Gold -> Violet -> Cyan`) when `dynamic` is selected.
  - `gravcentric`: Center-out VU meter with simulated gravity decay and a lingering peak-hold pixel.
  - `three_band`: Layers mid/vocal breathing in the background, bass expansion in the center, and treble sparkles on the outer edges simultaneously.
  - `freq_split`: Splits the strip into 3 dedicated zones (left Bass, center Mid, right Treble).
  - `dancing_flames`, `calm_ambient`, `beat_drop`, `piano`, `vu_meter`, `elastic_center`, `ripple`, `dna`, `plasma`, and 20+ classic reactive modes.
- **Live Album Cover Color Sync (`album` palette):** A background `asyncio` thread polls Windows Media Session (`winrt-Windows.Media.Control`) every 1.5 seconds. Whenever the song changes in Spotify, YouTube/browser, or another Windows media app, it decodes the thumbnail with Pillow, filters out dull dark/gray pixels, extracts the 3 most vivid dominant colors, and applies them live across the LED strip.

### 2. `keyboard_ripple.py` — Keyboard and Mouse Reactive Lighting
Uses `pynput` to listen globally for keystrokes and mouse clicks with minimal CPU overhead (`<1%`) and maps each key horizontally (`0–57`) according to its physical QWERTY position (left keys like `Q/A/Z/Shift` light the left end, `G/H/Space` light the middle, `P/Enter/Arrows` light the right). Key-repeat suppression is enabled by default so holding `W` in games does not flood the strip.

- **12 Effects (scrollable left panel):** `ripple`, `shockwave`, `mirror_wave`, `spark`, `meteor`, `lightning`, `confetti`, `rain`, `heatmap`, `wpm_bar`, `center_burst`, and `ambient_pulse`.
- **Dark Control Panel:** Live 58-LED preview, last pressed key, typing speed (`keys/sec`) and total press counter, sliders for wave speed, fade length, and ambient floor brightness, toggles for mouse clicks and key repeat, 5 multi-color palettes plus a system color picker (`colorchooser`) for both the effect color and an **independent ambient background color**.

### 3. `f1_send_telemetry.py` — F1 2020 / 2021 / 2022 UDP Telemetry
Listens on UDP port `20777` and unpacks `Motion (ID 0)`, `Session (ID 1)`, `LapData (ID 2)`, `Event (ID 3)`, `CarTelemetry (ID 6)`, and `CarStatus (ID 7)`:
- **5 Red Start Lights (`STLG` / `LGOT`):** Divides the 58 LEDs into five 10-LED red pods separated by 2 dark LEDs (`0–9`, `12–21`, `24–33`, `36–45`, `48–57`). Frames are sent immediately when `STLG` packets arrive and snap off the exact millisecond `LGOT` fires.
- **Flags & Pit Lane:** Any active yellow marshal zone (`Session` packet), car yellow flag (`CarStatus`), Safety Car, or VSC turns the entire strip into a yellow sine wave. Entering the pit lane (`m_pitStatus`) or activating the pit limiter (`m_pitLimiterStatus`) switches the strip to a cyan sine wave.
- **Active Driving Layout:** Left 12 LEDs (`0–11`) display red brake pressure, right 12 LEDs (`46–57`) display green throttle, and the center 32 LEDs (`13–44`) show a symmetrical Green → Red → Purple RPM bar with a full-strip white shift flash at 98%+ RPM.
- **Wheel Lockup, ERS, and DRS:** If any wheel speed (`m_wheelSpeed` from Motion packet) drops below 65% of vehicle speed while braking above 30 km/h, both pedal sides blink bright red. Engaging ERS (`Hotlap`/`Overtake`) overrides both sides with a yellow sine wave; DRS turns the whole strip into a green sine wave (or mixed green/yellow sine wave when both DRS and ERS are active).

### 4. `acc_send_telemetry.py` — Assetto Corsa Competizione Telemetry
Reads `acpmf_physics`, `acpmf_graphics`, and `acpmf_static` directly from Windows Shared Memory via `mmap` and `ctypes` (`from_buffer_copy`) at 60 Hz:
- Center 38 LEDs (`10–47`) render an outside-in Green → Yellow → Red RPM bar calibrated between `84%` and `96%` of `maxRpm` (matching GT3 steering wheel behavior after upshifts) with a white shift flash at `96%+`.
- Left 10 LEDs show brake pressure and blink red when `ABS` engages; right 10 LEDs show throttle and blink yellow when `TC` intervenes; entering the pit lane flashes the entire strip white.

### 5. `ambilight_send.py` — Screen Color Synchronization
Captures the primary `1920x1080` monitor using `mss`, resizes the frame down to `58x1` RGB using OpenCV `INTER_AREA` column averaging, and streams the 174-byte color array to the ESP32 at ~60 FPS.

---

## Step-by-Step Setup Guide

If you want to build and run this project on your own hardware, follow the steps below in order.

### Step 1: Wire the Hardware
1. Connect the **5V 10A PSU** `+5V` and `GND` outputs to the WS2812B strip `5V` and `GND` pads using thick-gauge wire.
2. Connect a wire from the PSU `GND` to an ESP32 `GND` pin (common ground).
3. Connect **ESP32 `GPIO 26`** (`LED_PIN` in `wifiLed.ino`) to the strip's `DIN` pad.
4. Power the ESP32 via USB (or regulated 5V).

### Step 2: Set Up Firebase Realtime Database (Free Spark Plan)
1. Open the [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. **Enable Anonymous Authentication** (required because `wifiLed.ino` authenticates with `Firebase.signUp(&config, &auth, "", "")`):
   - Go to **Build > Authentication** and click **Get started**.
   - Open the **Sign-in method** tab, click **Anonymous**, toggle **Enable**, and click **Save**.
3. **Create the Realtime Database:**
   - Go to **Build > Realtime Database** and click **Create Database**.
   - Pick a region and start in **Test mode** for initial testing.
   - Copy the **Database URL** (for example, `https://your-project-default-rtdb.firebaseio.com/`).
4. **Copy Your Web API Key:**
   - Open **Project settings > General** (gear icon at top left) and copy the **Web API Key**.
5. **Optional Initial Data (`/led_status`):**
   You can create an initial `/led_status` object in the Realtime Database Data tab:
   ```json
   {
     "power": false,
     "brightness": 255,
     "speed": 128,
     "mode": "solid",
     "active_animation": "rainbow",
     "color": { "r": 0, "g": 229, "b": 255 }
   }
   ```
6. **Security Rules Reminder:** Test mode rules expire after 30 days. Restrict read/write permissions in the **Rules** tab once your setup is working.

### Step 3: Set Up SinricPro Voice Control (Optional)
1. Sign up at [SinricPro](https://sinric.pro/) and add a **Smart Light** device.
2. Copy the **App Key**, **App Secret**, and **Device ID**. If you do not plan to use voice control, leave placeholders in `config.h` or comment out the SinricPro lines in `wifiLed.ino`.

### Step 4: Flash the ESP32 Firmware
1. Open `esp32/wifiLed/wifiLed.ino` in **Arduino IDE**.
2. Install the **esp32** board package (Boards Manager) and these libraries (Library Manager):
   - `FastLED`
   - `Firebase Arduino Client Library for ESP8266 and ESP32`
   - `SinricPro`
   - `ArduinoJson`
3. Copy `esp32/wifiLed/config.example.h` to `esp32/wifiLed/config.h` and fill in your **2.4 GHz** Wi-Fi SSID/password, Firebase URL/API Key, and SinricPro keys.
4. Go to **Tools > Partition Scheme** and select **Huge APP (3MB No OTA/1MB SPIFFS)**. The default partition is too small for Firebase SSL + SinricPro.
5. Upload the sketch and open **Serial Monitor (`115200` baud)** to check the ESP32's local IP address (for example, `192.168.1.32`). Reserving this IP for your ESP32's MAC address in your router's DHCP settings keeps it from changing after reboots.

### Step 5: Run the Mobile App
1. Install dependencies and create your local environment file:
   ```bash
   cd ledControl
   npm install
   cp .env.example .env
   ```
2. Edit `ledControl/.env` and paste your Firebase Realtime Database URL (without a trailing slash):
   ```env
   EXPO_PUBLIC_FIREBASE_URL=https://your-project-default-rtdb.firebaseio.com
   ```
3. Start the app:
   ```bash
   npx expo start
   ```
4. Scan the QR code using **Expo Go (SDK 58)** on your phone, or press `w` to open the web preview.

### Step 6: Run the Desktop Scripts
1. Install Python dependencies (Python 3.10+ on Windows):
   ```bash
   cd esp32
   pip install -r requirements.txt
   ```
2. Open the script you want to run and set `ESP32_IP` to the IP address printed by your ESP32.
3. Extra notes per script:
   - **`music_send.py`:** Enable **Stereo Mix** (or a loopback device) as your default Windows recording input so `sounddevice` hears desktop audio. You can switch the ESP32 to music mode directly from the **ESP32 Müzik Modunu Aç** button inside the panel.
   - **`f1_send_telemetry.py`:** In F1 2020/2021/2022 **Settings > Telemetry Settings**, enable **UDP Telemetry**, set **UDP Port** to `20777`, and set **UDP Format** to your game year. Select **F1 / ACC Telemetry** in the mobile app.
   - **`acc_send_telemetry.py`:** No in-game setting is required—ACC exposes Windows Shared Memory automatically while driving. Select **F1 / ACC Telemetry** in the mobile app.
   - **`keyboard_ripple.py` / `ambilight_send.py`:** Select **Keyboard / Mouse Reactive** or **Ambilight** in the mobile app, then run the script:
     ```bash
     python keyboard_ripple.py
     ```
