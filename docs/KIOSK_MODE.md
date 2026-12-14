# NEXUS iPad 24/7 Kiosk Mode & Guided Access Manual

This manual details how to configure an Apple iPad (5th Generation, 2017, iPadOS 16.x) to operate 24 hours a day, 7 days a week as a dedicated NEXUS Command Center.

---

## 1. Hardware Setup & Physical Mounting

1. **Power Supply:** Use an Apple 12W / 20W USB-C or Lightning power adapter connected to a surge-protected outlet or UPS.
2. **Charging Cable:** Use an MFi-certified right-angle braided Lightning cable to minimize connector strain.
3. **Mounting:** Use an angled aluminum desktop dock or magnetic wall mount with open ventilation to allow passive cooling for the A9 SoC.
4. **Thermal Considerations:** Avoid direct sunlight; operate in ambient room temperature (18°C - 26°C).

---

## 2. iPadOS System Configuration

### A. Disable Auto-Lock
1. Open **Settings** → **Display & Brightness**.
2. Set **Auto-Lock** to **Never**.

### B. Configure Guided Access (Kiosk Lockdown)
Guided Access prevents accidental app closures, gestures, or unauthorized navigation.
1. Open **Settings** → **Accessibility** → **Guided Access**.
2. Toggle **Guided Access** to **On**.
3. Tap **Passcode Settings** → **Set Guided Access Passcode** (use a secure master passcode).
4. Enable **Display Auto-Lock** → Set to **Never**.

### C. Add NEXUS PWA to Home Screen
1. Open Safari and navigate to `http://<nexus-lan-ip>:3000/`.
2. Tap the **Share** button (box with upward arrow).
3. Tap **Add to Home Screen**.
4. Name the icon **NEXUS** and tap **Add**.
5. Launch NEXUS from the home screen icon (this opens the app in standalone fullscreen mode without Safari browser chrome).
6. Triple-click the iPad **Home Button** to initiate Guided Access.
7. Tap **Start** in the top right corner. The iPad is now permanently locked into NEXUS.

---

## 3. Built-In Kiosk Features

### A. Screen Wake Lock
NEXUS automatically requests the Web Screen Wake Lock API (`navigator.wakeLock.request('screen')`) on boot. If the screen wake lock is interrupted by an OS event, the watchdog automatically re-acquires it.

### B. Night Dimmer Protocol
To prevent retina LCD image retention (burn-in) and minimize power consumption during sleep hours:
- Between **23:00 and 07:00**, the display automatically dims via the `kiosk-night-mode` CSS filter.
- Tapping anywhere or clicking the **Moon (🌙)** icon toggles Night Mode on demand.

### C. Privacy Kiosk Masking
When visitors are near or the screen is unattended:
- Click the **Eye (👁️)** icon on the top bar or use the Stream Deck toggle to blur all revenue, contracts, and financial metrics (`.financial-mask`).
- A quick tap toggles the view back to revealed mode.

### D. Security PIN Lock
- Tapping the **Lock (🔒)** button brings up the numeric PIN overlay.
- Default Master PIN: `1337` (configurable via `KIOSK_PIN` environment variable).
- Entering the 4-digit PIN restores active dashboard controls.
