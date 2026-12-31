# Kiln

An independent, offline Bluetooth companion for Dr. Dabber devices. Kiln opens directly to device discovery. No account, cloud service or LabLink browser is required.

**Hardware preview.** Switch GO connection is currently unresolved. The Android app has been tested in an emulator and the iPhone app has been installed and launched on a physical phone. Successful pairing, live measurements and automatic reconnection still need hardware confirmation.

[Android preview download](https://github.com/uncmatteth/kiln/releases) · [iPhone project](iOS/Kiln.xcodeproj) · [Pairing guide](https://drdabber.helpscoutdocs.com/article/142-app-troubelshooting)

<img src="Docs/Android.png" width="278" alt="Kiln on Android showing Find nearby devices">

## First connection

Wake the device, enable pairing and disconnect any other app using it. Choose **Find nearby devices**, grant Bluetooth access and select your device. Kiln remembers the verified accessory on this phone. It tries that device when launched and after an unexpected disconnect. Choose **Forget device** to remove that selection.

If no device appears, wait for the scan to finish and select **Show more Bluetooth devices**. This includes nearby connectable accessories with custom names. Only choose a device you recognize. Kiln checks its manufacturer and model before saving it. Keep the device on and idle. The + and − buttons held together for three seconds toggle pairing. A flash and vibration confirm the toggle. Scan after each change. Check that LabLink or another phone is not already connected.

## Compatibility

- Switch² is the intended control model. Kiln checks the model and manufacturer, subscribes to status and uses a clock sync and status request to refresh the device. Live readings and preset editors require valid notifications. A preset can change the target temperature and hold time for future use. The app waits for a matching reply before showing confirmation. If no reply comes, check the device before retrying.
- Switch GO discovery is experimental and read-only. Kiln can keep a basic Bluetooth connection to a verified GO without the Switch² data service. Battery level is available if the device offers the standard Battery Service. Live readings require compatible notifications. GO control commands are disabled.
- Use the device buttons to start or stop heating. Firmware updates, resets and remote heat activation are excluded.
- Do not rely on this preview for temperature or battery monitoring. The manufacturer cautions that third-party apps may affect warranty coverage.

## Build and test

Keep the Web folder next to Android and iOS. For Android, use Java 17, Gradle 8.11.1, Android SDK 36 and build tools 35.0.0. Run `gradle assemblePreview` in Android. The preview targets Android 8 or later and disables debugging. Gradle signs the preview with the local development certificate. Builds signed by different developers cannot update one another in place.

For iPhone, open iOS/Kiln.xcodeproj in Xcode, choose your own development team, set a unique bundle identifier if needed, and run on a provisioned iPhone with iOS 16 or later. Apple signing is required. The public repository does not include a personal provisioning profile or a signed iPhone download.

The Tests folder contains the browser flow test for Node with Playwright and Chromium, plus independent Java and Swift checks for the native command filters. Run `node Tests/flow.cjs` with Playwright available. The test sends simulated events to each bridge. It does not exercise the radio.

Protocol references include the [public Switch 2 interoperability project](https://glama.ai/mcp/servers/nidamen/drdabber-switch2-mcp/tree) and [Dr. Dabber’s connection instructions](https://drdabber.com/pages/app-installation). Kiln is unaffiliated with Dr. Dabber.
