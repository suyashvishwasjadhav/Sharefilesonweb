# PROJECT: LocalSend Web — Offline Browser-Based File Transfer

## Role

Act as a senior full-stack engineer and software architect. Build a complete, working, production-minded web application for transferring files between a Mac and an Android phone over a local Wi-Fi network without internet access and without installing an application on the receiving phone.

Do not merely create a UI mockup. Implement the actual backend, connection flow, QR pairing, file transfer, error handling, modular structure, testing instructions and documentation.

Inspect the existing workspace before making changes. If it already contains a project, preserve useful existing functionality. If it is empty, initialize the project cleanly.

Make practical engineering decisions independently. Do not stop after writing a plan or ask me to implement missing pieces.

---

# 1. PRODUCT VISION

Create a polished, minimal, fast website that allows nearby devices to exchange files using a browser.

The Mac runs a local Node.js server. The Android phone accesses that server using its browser. All file data must travel over the local network.

Core principles:

- No internet is required for pairing or transferring files after the local server has started.
- No file data is sent to a cloud provider.
- No authentication service, analytics service, hosted signaling service or external transfer API is required.
- Do not use Firebase, Supabase, AWS S3, Google Cloud Storage or any cloud storage service.
- The receiving Android phone must not need an installed application.
- Wi-Fi is the primary transport for actual file bytes.
- Bluetooth is not required for the MVP and must not be used as the main file-transfer transport.
- The server must be modular, maintainable and easy to extend.
- The visible interface should use the language of sending and receiving, never cloud uploading.

This project is initially a local-network application, not a publicly hosted file-sharing service.

## Required first-version workflow

1. Start the local application on the Mac.
2. The Mac displays a pairing screen with a QR code.
3. The QR code contains a local URL pointing to the Mac server and a short-lived pairing token.
4. Scan that code using the Android phone camera.
5. The phone opens the website in its browser.
6. The phone joins the active pairing session.
7. The Mac interface changes to “Phone connected.”
8. On the Mac, click “Select files.”
9. Choose one or more files using the operating-system file picker.
10. Display the selected filenames, file sizes and a remove option.
11. Click “Send.”
12. The phone displays an incoming-transfer notification inside the website.
13. The phone user can accept or decline the transfer.
14. If accepted, the transfer starts over the local Wi-Fi connection.
15. Show meaningful transfer progress and speed information whenever it can be measured accurately.
16. The received files are saved through the mobile browser's download mechanism, normally into the browser's Downloads location.
17. Display the resulting status clearly on both devices.

Do not claim that the application can silently write to an arbitrary Android directory. The browser must use its permitted download and file-access mechanisms.

---

# 2. REQUIRED TECHNOLOGY STACK

Use these technologies unless a genuine compatibility issue requires a documented alternative.

## Frontend

- React
- TypeScript with strict type checking
- Vite
- React Router, if multiple routes are needed
- Tailwind CSS or a clean CSS Modules architecture
- Lucide React for icons
- qrcode for QR-code generation

Create reusable components. Avoid putting all UI, networking and state logic into a single App.tsx file.

## Backend

- Node.js LTS
- TypeScript
- Express
- Socket.IO for connection state, pairing notifications and transfer status events
- Zod for request validation
- A streaming-capable upload implementation using Busboy or an equivalent disk-streaming solution
- Node.js filesystem and stream APIs for temporary file storage and downloads

Use a single local origin for the frontend and API in production mode. The phone must not depend on external API URLs, separate cloud services or public signaling servers.

## Development tools

- ESLint
- Prettier
- Vitest for frontend and backend unit tests where practical
- Supertest for HTTP API tests
- Playwright for browser tests where practical

Use npm unless the workspace already standardizes on another package manager.

Pin compatible dependency versions in the lockfile.

---

# 3. MODULAR PROJECT STRUCTURE

Create a clean structure similar to the following:

local-send-web/
  package.json
  package-lock.json
  tsconfig.json
  vite.config.ts
  README.md
  .gitignore
  .env.example

  src/
    client/
      main.tsx
      App.tsx
      routes/
        SenderPage.tsx
        ReceiverPage.tsx

      components/
        DevicePairing.tsx
        QRCodePanel.tsx
        ConnectionStatus.tsx
        FilePicker.tsx
        SelectedFilesList.tsx
        IncomingTransferDialog.tsx
        TransferQueue.tsx
        TransferProgress.tsx
        TransferHistory.tsx
        NetworkDiagnostics.tsx
        EmptyState.tsx
        ErrorBanner.tsx

      hooks/
        useConnection.ts
        usePairing.ts
        useTransfers.ts

      services/
        apiClient.ts
        socketClient.ts
        transferClient.ts

      styles/
        globals.css
        theme.css

      utils/
        formatBytes.ts
        formatSpeed.ts
        formatDuration.ts
        formatFilename.ts

    server/
      index.ts
      app.ts

      config/
        env.ts

      network/
        lanAddresses.ts
        pairingUrl.ts

      routes/
        healthRoutes.ts
        sessionRoutes.ts
        transferRoutes.ts

      services/
        sessionService.ts
        transferService.ts
        fileStorageService.ts
        cleanupService.ts

      sockets/
        socketServer.ts
        socketEvents.ts

      middleware/
        validateRequest.ts
        errorHandler.ts
        securityHeaders.ts

      types/
        session.ts
        transfer.ts

    shared/
      apiTypes.ts
      socketTypes.ts
      constants.ts

    tests/
      unit/
      integration/
      e2e/

  storage/
    .gitkeep

Adjust the structure sensibly if the implementation requires it, but preserve clear separation between UI components, application state, networking, transfer processing, storage and shared types.

The storage directory is for runtime data only. Do not commit transferred files to version control.

---

# 4. NETWORK AND OFFLINE ARCHITECTURE

## Local server

The Node.js server must listen on 0.0.0.0, not only 127.0.0.1, so other devices on the permitted local network can connect.

Use one configurable application port, defaulting to 4173.

The local server must:

- Serve the built frontend.
- Expose the pairing and transfer APIs.
- Handle WebSocket connections.
- Stream received file content to temporary disk storage.
- Stream files to the receiving phone.
- Delete expired temporary files.
- Expose a health-check endpoint.
- Report useful LAN URLs for the user to open.
- Shut down cleanly and clean up temporary resources when possible.

Create separate development and production commands, but provide a reliable production-build mode for real phone testing.

Example commands:

- npm run dev
- npm run build
- npm start
- npm run start:lan
- npm test
- npm run lint
- npm run typecheck

Ensure these commands actually work.

## LAN address discovery

Implement a network-address discovery module.

- Detect eligible private IPv4 addresses on the Mac.
- Exclude loopback and clearly unsuitable virtual interfaces.
- Do not assume every Mac uses the same network-interface name.
- Allow a manual LAN IP override through an environment variable.
- Show available candidate addresses when automatic discovery is ambiguous.
- Never advertise localhost or 127.0.0.1 as the phone's connection URL.

The QR code must contain a URL such as:

http://MAC_LAN_IP:4173/join?token=TEMPORARY_PAIRING_TOKEN

This is an example format, not a hardcoded IP address.

The application must generate the correct URL dynamically and verify that its chosen address is reachable where possible.

When the Mac changes networks or receives a new DHCP address, explain that the displayed pairing URL may need to be refreshed.

## Do not require the internet

Once the server is running, the following must not depend on internet access:

- Website rendering.
- QR-code generation.
- Pairing.
- Connection-state updates.
- File offers.
- File acceptance and rejection.
- Transfer initiation.
- File downloading.
- Transfer status display.
- Cleanup and expiry.

Bundle frontend assets, icons and styles locally. Do not fetch fonts, scripts, images or libraries from a CDN at runtime.

Do not configure a public WebRTC STUN/TURN server for this MVP. The initial transfer design should use local HTTP streaming and local signaling.

Do not implement cloud fallback behavior.

---

# 5. QR PAIRING AND SESSION MANAGEMENT

Generate a cryptographically random, temporary pairing token using Node.js crypto APIs.

Requirements:

- QR code contains the actual local URL, not a fake placeholder.
- Pairing tokens expire after a configurable period, defaulting to 10 minutes.
- The user can generate a new pairing code or QR code.
- A successfully paired receiver is clearly identified as connected.
- The sender can disconnect the receiver.
- The sender can revoke a session immediately.
- An expired or revoked token must not establish a new session.
- Only the intended paired browser session can receive transfer offers for that session.
- The application should support one receiving phone in the first version.
- Reconnection must be handled gracefully.
- A page reload must not silently create an unrelated session.
- Avoid logging full pairing tokens or other secrets.
- Display actionable errors when the URL cannot be reached.

The QR page must also display the local URL as selectable text, plus a copy-address button for manual entry.

Use Socket.IO for real-time pairing events and session updates. It must connect to the local server through the same origin.

Do not assume that joining a hotspot automatically opens the browser. The QR code or manually entered local URL is the supported entry mechanism.

---

# 6. FILE SENDING AND RECEIVING

## Sender interface on the Mac

Display:

- Device connection status.
- A clear “Select files” button.
- A drag-and-drop area.
- One or more selected files.
- Filename, extension, type and size.
- A remove-from-queue button.
- Total selected size.
- A prominent “Send” button.
- A cancel action where appropriate.
- Transfer status, progress, speed and elapsed time when measurable.
- A readable error message if anything fails.

Allow multiple files to be selected and sent individually or as a clearly defined batch.

The file input must use the normal browser file picker. Never scan the Mac's filesystem without permission.

Do not read an entire large file into JavaScript memory just to transmit it.

## Receiver interface on Android

The mobile site must be responsive and usable on a small screen.

Display:

- Sender identity, such as “MacBook” when that name is available; otherwise “Connected device.”
- An incoming-transfer card.
- Filename and size.
- File type when available.
- Accept and Decline actions.
- Transfer progress or the correct waiting state.
- A download/save action when the content is ready.
- A meaningful confirmation that the browser download has started.

Do not require the mobile user to install an application, register an account or provide a cloud login.

Provide a fallback when a particular browser does not expose a preferred file-saving API. The standard browser download flow must remain usable.

## Transfer protocol

Implement the following local workflow:

1. The sender selects a file.
2. The sender sends a file-offer request containing metadata only.
3. The server validates the request and creates a temporary transfer record.
4. The receiver receives a real-time offer through Socket.IO.
5. The receiver accepts or declines.
6. If declined, no file-content request is sent. Mark the transfer as declined and release its temporary metadata.
7. If accepted, the sender transmits the file content to the local server using a streamed HTTP request.
8. The server writes the incoming bytes to a temporary file on the Mac without buffering the entire payload in memory.
9. After the server has verified that the content has arrived successfully, notify the receiving browser that the file is ready.
10. The receiver starts a download from the Mac's local server.
11. Return the appropriate content type, content length and sanitized Content-Disposition filename.
12. Record a transfer status that accurately represents what has happened.

Use opaque transfer identifiers and per-transfer authorization tokens.

Support cancellation, timeout, disconnection, failed requests and retrying a failed transfer where safe.

A download request being initiated is not the same as proof that the user has permanently saved the file. Do not display a false “Saved successfully” confirmation.

## Large-file requirements

This application must work with files much larger than typical chat attachments.

- Avoid readFile-style handling of complete payloads in memory.
- Use Node.js streams and pipeline where appropriate.
- Use disk-backed temporary storage.
- Apply backpressure correctly.
- Set configurable transfer-size limits.
- Default to a generous maximum, such as 20 GB, subject to available disk space.
- Reject files that exceed configured limits with a readable message.
- Check free storage space where practical.
- Handle disk-full errors.
- Handle aborted requests and disconnected clients.
- Sanitize filenames to prevent path traversal.
- Never let a user select an arbitrary filesystem path on the server.
- Delete completed, declined, canceled and expired temporary transfer files according to a documented retention policy.

Implement Range support for downloads if practical and safe, especially to improve recovery from interrupted downloads.

Do not promise unlimited file sizes.

---

# 7. TRANSFER SPEED AND PERFORMANCE

Wi-Fi is the primary transfer transport. Bluetooth is not necessary for the first version.

Implement transfer performance measurement in bytes per second based on actual byte counters and elapsed time.

Display human-readable speed in MB/s and Mbps, clearly distinguishing the units:

- 1 MB/s is approximately 8 Mbps.
- 60 MB/s is approximately 480 Mbps.

Use decimal MB/s consistently and document the conversion.

Requirements:

- Track real bytes transferred.
- Calculate speed using elapsed time.
- Update the display periodically without excessively rerendering the UI.
- Estimate remaining time when enough data has transferred.
- Show progress and errors without freezing the interface.
- Keep file transfer independent of unrelated UI activity.
- Test files of different sizes.
- Do not report theoretical Wi-Fi speed as actual transfer speed.
- Do not invent a guaranteed 60 MB/s target.

The performance goal is to make the application efficient enough to approach the practical throughput of the available local Wi-Fi network, subject to hardware and network conditions.

---

# 8. NETWORK DIAGNOSTICS

Provide a simple diagnostics panel that can be opened from the pairing screen.

Show:

- Server listening status.
- The currently advertised LAN URL.
- Port number.
- Pairing-session status.
- Whether the receiver is connected.
- Most recent connection error.
- Whether a transfer is active.
- A safe explanation of the network prerequisites.
- A copyable troubleshooting checklist.

Create a health endpoint, for example GET /api/health.

Network errors should distinguish between:

- Server unavailable.
- Incorrect or stale IP address.
- Invalid or expired pairing token.
- Browser disconnected.
- Transfer rejected.
- File size exceeded.
- Insufficient disk space.
- Transfer timed out.
- Transfer canceled.
- Connection reset.
- Download started but completion could not be verified.

Do not promise that every Android hotspot permits the hotspot-owning phone to access services on a connected laptop. Detect or document this limitation and supply a testing fallback using a router or a third device's hotspot.

---

# 9. USER INTERFACE AND VISUAL DESIGN

Create a polished, modern interface that feels like a focused native utility rather than an admin dashboard.

Visual direction:

- Minimal, calm and premium.
- Light background by default, with an optional dark theme if it can be implemented cleanly.
- Deep charcoal typography.
- Subtle borders and restrained shadows.
- Rounded but not excessively pill-shaped components.
- Generous spacing.
- Clear hierarchy.
- Large QR-code presentation on the Mac.
- Strong visual distinction between connected, waiting, sending, receiving, complete and failed states.
- Responsive layout for desktop and mobile.
- Good keyboard navigation and accessible focus states.
- Respect reduced-motion preferences.
- Smooth, restrained animations only.
- Use icons for clarity, not decoration.
- No excessive gradients, giant marketing hero sections or unnecessary dashboard widgets.

Use reusable design tokens for color, spacing, typography, border radius and shadows.

The Mac interface should make the QR code and file-sending workflow the primary focus.

The mobile interface should make accepting and saving an incoming file effortless.

Every button must perform its advertised function.

Provide empty states, loading states, error states, offline states, disconnected states, expired-session states and success/waiting states.

Never use fake file-transfer data or pretend an operation succeeded.

---

# 10. SECURITY AND PRIVACY

This application runs a local service that exposes file-transfer endpoints to other devices on the network. Treat it as a network service, not a toy demo.

Implement:

- Cryptographically strong random pairing tokens.
- Short-lived sessions.
- Per-session and per-transfer authorization.
- Request validation with Zod.
- Maximum request sizes and configurable file limits.
- Rate limiting for pairing and offer creation.
- Path-traversal protection.
- Safe filename handling.
- No arbitrary filesystem browsing.
- No arbitrary command execution.
- No public network tunneling.
- No internet-facing listener by design.
- No analytics or telemetry.
- No cloud upload.
- No untrusted HTML rendering from filenames.
- No secrets embedded in source code.
- Automatic expiration and cleanup.
- Safe handling of partial files.
- Security headers appropriate to a local web application.
- Clear warnings about sharing on untrusted networks.

The service should listen on all necessary interfaces for LAN accessibility but restrict functionality to valid sessions and the intended local workflow.

Document an important limitation: plain HTTP on a local network does not provide transport encryption. Random pairing tokens are not a substitute for encryption. The first version should be used on a trusted local network, with explicit disclosure of this limitation.

Do not claim end-to-end encryption for the HTTP relay architecture.

Document how a later HTTPS/WebRTC implementation could add encrypted direct transfer without making public signaling services a requirement.

---

# 11. TESTING REQUIREMENTS

Create unit tests, integration tests and manual device-testing instructions.

## Unit tests

Test:

- Pairing-token generation and expiration.
- Session lifecycle.
- Filename sanitization.
- Byte formatting.
- Transfer status transitions.
- File-size validation.
- Transfer authorization.
- Cleanup behavior.
- Network-address filtering.

## API integration tests

Test:

- Health endpoint.
- Session creation.
- QR join URL generation.
- Valid and invalid pairing tokens.
- Expired sessions.
- Offer creation.
- Accept and decline actions.
- File-content upload.
- Download authorization.
- Invalid transfer IDs.
- Oversized files.
- Canceled and interrupted transfers.
- Temporary-file cleanup.

Use isolated temporary directories in tests. Never test destructive cleanup against arbitrary user directories.

## Browser tests

Test:

- QR-code panel rendering.
- Sender file selection.
- Incoming-transfer dialog.
- Acceptance and decline.
- Waiting, sending, download-ready and failed states.
- Disconnection and reconnection.
- Mobile viewport layout.
- Expired pairing URLs.

Do not use mock successful API calls as the only proof that real transfers work.

## Real-world manual tests

Document and test the actual scenario:

A. Run the application on a Mac.

B. Connect the Mac to the Android phone's hotspot.

C. Disable mobile data so the test has no internet dependency.

D. Start the built application in LAN mode.

E. Display the detected Mac LAN address.

F. Scan the pairing QR code using the phone camera.

G. Confirm that the phone browser opens the local URL.

H. Confirm that the phone appears as connected on the Mac.

I. Select a small image on the Mac and send it.

J. Accept the offer on the phone and download the file.

K. Open the received file and verify that it is intact.

L. Repeat with a 100 MB file and a larger file, subject to available storage.

M. Compare expected and actual file sizes, verify content integrity using hashes, and record the actual observed transfer speed.

N. Repeat after turning mobile data off and confirming that no internet connection is available.

O. Test cancellation, rejection, invalid pairing tokens, interrupted connections and reconnecting.

P. Test on the same router without internet access if possible.

Q. If the phone cannot reach the laptop through its own hotspot, repeat using another access point or router and record the topology limitation.

Do not call a test “offline” merely because the website has no cloud storage. Verify that the actual file transfer succeeds with internet unavailable.

---

# 12. DEPLOYMENT AND RUNNING

The primary deployment target is the user's own Mac acting as a local server.

Create a README that contains:

- Prerequisites.
- Installation steps on macOS.
- Environment configuration.
- Development mode.
- Production build.
- LAN mode.
- How to find the Mac's LAN IP.
- How to open the local application from Android.
- How to handle the macOS firewall prompt.
- Troubleshooting steps.
- How to stop the server.
- Temporary-file storage location.
- Data-retention and privacy behavior.
- Known browser limitations.
- The distinction between offline local hosting and online public hosting.

Use npm scripts rather than requiring users to remember complicated commands.

Provide a command that starts the application and prints useful LAN URLs. If multiple interfaces are found, display them rather than silently selecting a potentially incorrect interface.

Ensure the receiver can use the generated QR code from a real phone.

Do not require deployment to Vercel, Netlify, or another hosting service for local offline testing.

An optional future public landing page may be hosted elsewhere, but it must not be confused with the local file-transfer service.

---

# 13. FUTURE EXTENSIONS — DO NOT BLOCK THE MVP

Keep the architecture extensible for:

- Direct WebRTC DataChannel transfers.
- Optional Bluetooth-assisted discovery.
- Multiple receiving devices.
- Transfer history.
- Folder archives or ZIP transfers.
- Resume after interrupted transfer.
- Local encryption for files at rest.
- Trusted devices.
- Optional native Mac companion.
- Authorized macOS sleep management.
- Platform-specific native integrations.

Do not implement system-level trackpad blocking, keyboard interception, arbitrary filesystem access or screen locking in this version. Such features need a separate, explicitly authorized native component and appropriate operating-system permissions.

Do not build these future features before the real local file transfer works.

---

# 14. ACCEPTANCE CRITERIA

The MVP is finished only when all of the following are true:

1. The application runs locally on a Mac.
2. The built frontend is served by the local backend.
3. The server advertises a usable local network address.
4. The QR code contains a valid local joining URL.
5. An Android phone can scan it and open the website without internet.
6. The phone can join the correct pairing session.
7. The Mac recognizes the connected receiver.
8. The Mac user can choose files and send an offer.
9. The phone can accept or reject that offer.
10. An accepted file transfers over the local network.
11. The phone can download and open the received file.
12. The transferred file's contents match the original.
13. The transfer does not rely on a cloud service or public signaling server.
14. Large files are streamed without loading the entire payload into memory.
15. Errors, cancellations and expired sessions are handled cleanly.
16. Unit and API tests pass.
17. The README explains how to repeat the test on a real Android phone.
18. No major feature is represented only by a nonfunctional mockup.
19. No operation falsely claims that a file has been saved when the browser's save operation cannot be verified.
20. The complete project uses modular, maintainable source files rather than a single-file implementation.

---

# 15. REQUIRED FINAL DELIVERABLE

After implementation:

1. Show the complete project tree.
2. Summarize the architecture and actual data path.
3. List the commands needed to install, build and start the application.
4. Give the exact steps for connecting an Android phone to the local Mac server.
5. Explain how the QR code URL is generated.
6. Describe what is stored temporarily on the Mac.
7. Report the tests that were actually executed and their results.
8. Identify untested features and known limitations honestly.
9. Do not claim that offline transfer works until it has been verified through tests.

Start by inspecting the workspace, then implement the working MVP in modular files. Prioritize a reliable real-world local transfer over visual polish, and finish the actual transfer and testing workflow before adding future extensions.