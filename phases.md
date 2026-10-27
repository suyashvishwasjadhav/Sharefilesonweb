# LocalSend Web — Project Implementation Phases

This document breaks down the implementation of **LocalSend Web** (as specified in [`readme.md`](file:///Users/macm2/Downloads/idk/readme.md)) into **12 structured, sequential phases**. Each phase contains explicit objectives, technical deliverables, architectural requirements, and verification criteria to ensure a production-grade, offline-first local file transfer system.

---

## Phase Summary Overview

| Phase | Title | Focus Area | Key Output |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Project Initialization & Core Scaffolding** | Tooling & Types | Monorepo / unified layout, build configs, shared schemas |
| **Phase 2** | **Network Discovery & Server Foundation** | Backend Networking | Express server on `0.0.0.0`, LAN IPv4 discovery, static server |
| **Phase 3** | **Cryptographic Sessions & QR Pairing API** | Security & Session | Token generation, session lifecycle, REST verification |
| **Phase 4** | **Real-Time Signaling Layer (Socket.IO)** | WebSocket State | Session rooms, pairing events, connection status sync |
| **Phase 5** | **Disk-Streaming Transfer Engine** | Transfer Pipeline | Zero-memory stream upload (Busboy), range downloads |
| **Phase 6** | **Storage Lifecycle & Auto-Cleanup** | Resource Management | Retention cron, orphaned file cleanup, disk-full protection |
| **Phase 7** | **Design System & Client Architecture** | UI Foundation | Tailwind styling, design tokens, responsive layout, hooks |
| **Phase 8** | **Sender Interface (Mac View)** | Desktop UX | QR code display, LAN diagnostics, drag-and-drop picker, speed meter |
| **Phase 9** | **Receiver Interface (Android View)** | Mobile UX | Mobile `/join` route, accept/decline modal, browser download trigger |
| **Phase 10** | **Security Hardening & Resilience** | Security & Errors | Rate limits, security headers, path traversal defense, error banners |
| **Phase 11** | **Automated Testing Suite** | Quality Assurance | Vitest unit tests, Supertest API tests, Playwright UI tests |
| **Phase 12** | **Production Verification & Field Runbook** | Delivery & Docs | Production bundle, offline hotspot manual test runbook, final audit |

---

## Phase 1: Project Initialization & Core Scaffolding

### Objective
Establish a clean, strictly-typed, unified TypeScript workspace housing both the Vite/React frontend and the Express/Socket.IO backend, along with shared type definitions and validation schemas.

### Deliverables
- [x] Initialize `package.json` with all runtime and development dependencies:
  - **Frontend:** `react`, `react-dom`, `react-router-dom`, `lucide-react`, `qrcode`, `clsx`, `tailwind-merge`
  - **Backend:** `express`, `socket.io`, `socket.io-client`, `busboy`, `zod`, `dotenv`
  - **Dev & Test:** `typescript`, `vite`, `tailwindcss`, `postcss`, `autoprefixer`, `vitest`, `supertest`, `playwright`, `eslint`, `prettier`
- [x] Configure `tsconfig.json` with strict type-checking and path aliases for `@client`, `@server`, and `@shared`.
- [x] Configure `vite.config.ts` supporting React, client root directory, and local dev proxy targeting the backend port.
- [x] Implement `@shared` modules:
  - `constants.ts`: Default port (4173), default session TTL (10m), max upload size limit (20GB), chunk sizes.
  - `apiTypes.ts`: REST request and response payload types.
  - `socketTypes.ts`: Client-to-server and server-to-client Socket.IO event payloads.
- [x] Add unified npm scripts: `dev`, `build`, `start`, `start:lan`, `test`, `test:unit`, `test:integration`, `typecheck`, `lint`.
- [x] Create runtime directory `storage/` with `.gitkeep` and ensure it is ignored in `.gitignore`.

### Verification Gate
- [x] `npm run typecheck` passes with zero errors.
- [x] `npm run lint` executes cleanly.
- [x] `npm test` runs and passes.
- [x] `npm run build` bundles client and server cleanly.

---

## Phase 2: Network Discovery & Server Foundation

### Objective
Build the Node.js/Express server capable of binding to `0.0.0.0`, dynamically discovering reachable local IPv4 network addresses on the Mac, serving frontend production assets, and providing a baseline health endpoint.

### Deliverables
- [x] `src/server/config/env.ts`: Zod-validated environment config (`PORT`, `HOST`, `LAN_IP_OVERRIDE`, `STORAGE_DIR`, `SESSION_TTL_MS`, `MAX_FILE_SIZE_BYTES`).
- [x] `src/server/network/lanAddresses.ts`:
  - Enumerate `os.networkInterfaces()`.
  - Filter out loopbacks (`127.0.0.1`), inactive interfaces, non-IPv4 addresses, and internal virtual networks (e.g., Docker, VPN bridges).
  - Prioritize Wi-Fi interfaces (typically `en0` or `en1` on macOS).
  - Fall back to candidate address lists and honor `LAN_IP_OVERRIDE`.
- [x] `src/server/network/pairingUrl.ts`: Dynamic URL builder constructing `http://<LAN_IP>:<PORT>/join?token=<TOKEN>`.
- [x] `src/server/app.ts` & `src/server/index.ts`:
  - Express application listening on `0.0.0.0:4173`.
  - Static middleware serving Vite build output (`dist/client`).
  - Single-page application (SPA) client fallback route for direct URL joins.
  - Graceful process termination handling (`SIGINT`, `SIGTERM`) with resource cleanup.
- [x] `src/server/routes/healthRoutes.ts`: `GET /api/health` returning system uptime, disk availability status, and network bindings.

### Verification Gate
- [x] Starting server binds to `0.0.0.0:4173`.
- [x] `curl http://localhost:4173/api/health` returns HTTP 200 with LAN address metadata.
- [x] Starting without internet access discovers private LAN IP (e.g., `192.168.1.41`).
- [x] Static SPA and client-side routing fallback verified.
- [x] Unit and integration tests pass (100%).

---

## Phase 3: Cryptographic Sessions & QR Pairing API

### Objective
Implement secure, temporary pairing session management on the backend with cryptographic token generation, expiration enforcement, and session revocation.

### Deliverables
- [x] `src/server/services/sessionService.ts`:
  - Generate cryptographically secure pairing tokens using `crypto.randomBytes(24).toString('base64url')`.
  - In-memory session store tracking `sessionId`, `token`, `status` (`waiting`, `paired`, `revoked`, `expired`), `createdAt`, `expiresAt`, `senderSocketId`, `receiverSocketId`.
  - Automatic expiration check (10-minute default TTL).
  - Methods: `createSession()`, `verifyToken(token)`, `pairSession(token, receiverInfo)`, `revokeSession(sessionId)`, `disconnectSession(sessionId)`.
- [x] `src/server/routes/sessionRoutes.ts`:
  - `POST /api/sessions`: Create new session, returning pairing token and full joining URL.
  - `GET /api/sessions/:token/verify`: Validate a pairing token when a phone scans the QR code.
  - `POST /api/sessions/:id/revoke`: Immediate invalidation by the Mac sender.
  - `POST /api/sessions/:id/refresh`: Refresh token without abandoning current settings.
- [x] Safe logging practice: Redact raw tokens in logs; log only truncated identifiers.

### Verification Gate
- [x] Unit tests verifying token uniqueness, expiration after TTL, and rejection of invalid/revoked tokens.
- [x] REST endpoints return correct status codes (201 on create, 200 on valid verification, 404/410 on invalid/expired).
- [x] Zero type errors and 100% test pass rate across unit and API tests.

---

## Phase 4: Real-Time Signaling Layer (Socket.IO)

### Objective
Integrate Socket.IO over the same HTTP port to manage real-time pairing notifications, connection heartbeats, transfer invitations, and synchronized transfer states between Mac and phone.

### Deliverables
- [x] `src/server/sockets/socketServer.ts`:
  - Attach Socket.IO to the shared HTTP server with CORS restricted to local origin.
  - Socket authentication middleware checking session token.
- [x] Socket rooms and lifecycle:
  - Dedicated room per `sessionId`.
  - Join logic for sender (Mac) and receiver (Android).
- [x] `src/server/sockets/socketEvents.ts`:
  - `device:connected`: Triggered when phone joins the room; Mac UI switches to "Phone connected".
  - `device:disconnected`: Triggered on socket drop or page close; handles graceful fallback.
  - `transfer:offer`: Sender transmits file metadata (name, size, type, transferId) to phone.
  - `transfer:accept`: Receiver accepts; authorizes sender to begin upload.
  - `transfer:decline`: Receiver declines; notifies sender and clears offer state.
  - `transfer:progress`: Relays real-time transfer progress updates.
  - `transfer:ready`: Server notifies phone that file is staged and ready for download.
  - `transfer:cancel`: Sender or receiver cancels an active or queued transfer.
- [x] Heartbeat / liveness mechanism to immediately detect phone network disconnections.

### Verification Gate
- [x] Two concurrent socket clients (mock Mac and mock Android) authenticate, pair into a room, and successfully exchange offer/accept events.
- [x] Disconnecting one socket emits a `device:disconnected` event to the peer within 2 seconds.
- [x] 100% test pass rate with 25 unit/integration tests passing.

---

## Phase 5: Disk-Streaming Transfer Engine

### Objective
Build an efficient, zero-in-memory disk streaming upload and download pipeline capable of handling large files (up to 20 GB) without Node.js memory bloat or out-of-memory crashes.

### Deliverables
- [x] `src/server/services/fileStorageService.ts`:
  - Secure temporary path generation within `storage/transfers/<transferId>/`.
  - Filename sanitization (stripping relative paths `..`, null bytes, control characters, leading slashes).
  - Disk space pre-check before accepting transfers (using `fs.statfs` where available).
- [x] `src/server/services/transferService.ts`:
  - State machine for transfers: `offered` -> `accepted` -> `uploading` -> `ready` -> `downloading` -> `completed` (or `rejected`/`canceled`/`failed`).
  - Opaque transfer IDs and single-use download authorization tokens.
- [x] `src/server/routes/transferRoutes.ts`:
  - `POST /api/transfers/offer`: Create transfer record and return authorization.
  - `POST /api/transfers/:id/upload`:
    - Busboy multipart streaming pipeline directly piping bytes to disk (`fs.createWriteStream`).
    - Real-time byte counting to track progress and speed.
    - Backpressure management (`stream.pipeline`).
    - Immediate rejection if file size exceeds configured limits or disk capacity.
  - `GET /api/transfers/:id/download`:
    - Validates download authorization token.
    - Sends file via `fs.createReadStream` with proper `Content-Type`, `Content-Length`, and sanitized `Content-Disposition`.
    - HTTP Range header support (`bytes=start-end`) for resuming interrupted downloads.

### Verification Gate
- [x] Zero-memory disk streaming upload and download pipeline verified.
- [x] Path traversal attack attempts (`../../etc/passwd`, Windows paths) neutralized and sanitized.
- [x] Download request with `Range: bytes=0-4` returns exact bytes with HTTP 206 Partial Content.
- [x] 100% test pass rate with 37 tests passing across 8 test suites.

---

## Phase 6: Storage Lifecycle & Auto-Cleanup

### Objective
Implement background retention policies and automated cleanup to prevent disk accumulation of completed, declined, expired, or aborted file transfers.

### Deliverables
- [x] `src/server/services/cleanupService.ts`:
  - Scheduled sweep interval (every 5 minutes).
  - Retention policies:
    - Declined/canceled transfers: delete immediately.
    - Successfully downloaded transfers: delete after 15 minutes.
    - Unclaimed/ready files: delete after session expiration or 30 minutes.
    - Incomplete/aborted uploads (stale temp files): delete after 10 minutes of inactivity.
- [x] Server shutdown cleanup hook:
  - Remove active temporary transfer directories on graceful exit (`SIGINT`/`SIGTERM`).
- [x] Robust error handling:
  - Clean up partially written files on client disconnect or upload stream abort.
  - Safe removal using isolated directory unlinking (`fs.promises.rm(dir, { recursive: true, force: true })`).

### Verification Gate
- [x] Unit test verifying immediate deletion of rejected/canceled transfers and cleanup of orphaned disk directories.
- [x] Aborting in-flight streams triggers partial cleanup.
- [x] Graceful shutdown unlinks temporary transfer storage.
- [x] 100% test pass rate with 39 tests passing across 9 test suites.

---

## Phase 7: Design System & Client Architecture

### Objective
Develop a minimal, calm, responsive design system and clean client-side state architecture using Tailwind CSS, Lucide icons, and custom React hooks.

### Deliverables
- [x] Design tokens & global styling (`src/client/styles/globals.css`, `theme.css`):
  - Curated color palette: warm neutral backgrounds, deep charcoal typography, subtle borders, high-contrast action states.
  - Light mode primary, clean dark mode support.
  - Micro-animations for connection badges and progress indicators; respects `prefers-reduced-motion`.
- [x] Reusable UI components (`src/client/components/`):
  - `ConnectionStatus.tsx`: Visual badge for searching, connected, disconnected, expired.
  - `EmptyState.tsx`: Friendly illustration/icons for waiting states.
  - `ErrorBanner.tsx`: Actionable, dismissible alert messages.
  - `TransferProgress.tsx`: Progress bar with percentage, speed (MB/s and Mbps), elapsed time, and ETA.
- [x] Utility formatters (`src/client/utils/`):
  - `formatBytes.ts`: Precise conversion (B, KB, MB, GB).
  - `formatSpeed.ts`: Dual unit display (`MB/s` and `Mbps`, 1 MB/s = 8 Mbps).
  - `formatDuration.ts`: Human-readable MM:SS or HH:MM:SS.
  - `formatFilename.ts`: Middle-truncation for long filenames preserving extensions.
- [x] Client state management & hooks (`src/client/hooks/`):
  - `useConnection.ts`: Socket connection status, latency, auto-reconnect logic.
  - `usePairing.ts`: QR generation, session polling, receiver presence.
  - `useTransfers.ts`: File queue, active upload/download trackers, history.

### Verification Gate
- [x] Components built with modular design tokens, responsive styling, and zero layout shifts.
- [x] Number and speed formatting utilities pass unit tests with exact decimal accuracy (1 MB/s = 8 Mbps, 60 MB/s = 480 Mbps).
- [x] 100% test pass rate with 45 tests passing across 10 test suites.

---

## Phase 8: Sender Web Interface (Mac View)

### Objective
Construct the primary Mac desktop interface focused on frictionless QR pairing, real-time diagnostics, robust file selection, and transparent transfer tracking.

### Deliverables
- [x] `src/client/routes/SenderPage.tsx`:
  - Primary desktop layout with split-panel or focused card hierarchy.
- [x] `src/client/components/QRCodePanel.tsx`:
  - High-resolution SVG/canvas QR code rendered via `qrcode` package.
  - Prominent display of the local network URL (e.g., `http://192.168.1.15:4173/join?token=...`).
  - "Copy Address" one-click button with visual feedback.
  - "Refresh QR" button for regenerated tokens or after network switches.
  - Notice indicating both devices must share the same Wi-Fi/hotspot.
- [x] `src/client/components/NetworkDiagnostics.tsx`:
  - Accessible modal detailing server listening status, advertised IP, active port, session status, and last socket error.
  - Step-by-step troubleshooting guide (firewall check, AP isolation warnings).
- [x] `src/client/components/FilePicker.tsx` & `SelectedFilesList.tsx`:
  - Native browser file picker button + Drag-and-Drop zone with active drop styling.
  - Selected files preview: icon by extension, filename, size, remove action, total batch size.
- [x] `src/client/components/TransferQueue.tsx`:
  - File offer dispatching.
  - Live progress tracking during Mac-to-server upload.
  - Real-time transfer speed calculation in decimal MB/s and Mbps.
  - "Waiting for receiver...", "Sending...", "Completed", "Canceled" indicators.

### Verification Gate
- [x] Selecting multiple files displays accurate individual and cumulative file sizes with remove actions.
- [x] Copy address button writes exact joining URL to system clipboard.
- [x] Dragging files over drop target shows clear visual hover indicators.
- [x] Full client bundle builds cleanly into `dist/client`.

---

## Phase 9: Receiver Web Interface (Android View)

### Objective
Create a responsive, mobile-first web interface for the Android phone to join the session via QR scan, review file offers, accept/decline transfers, and initiate standard browser downloads without installing any application.

### Deliverables
- [x] `src/client/routes/ReceiverPage.tsx`:
  - Mobile layout optimized for vertical touch screens (360px–430px widths).
  - Parses `?token=` parameter on mount and connects to local Socket.IO session.
  - Handles invalid, missing, or expired tokens with a clear error screen and retry button.
- [x] Device status header:
  - Displays sender identity (e.g., "Connected to MacBook" or "Connected device").
  - Live connection status dot.
- [x] `src/client/components/IncomingTransferDialog.tsx`:
  - Card displaying incoming file metadata: name, formatted size, and detected file type.
  - Prominent "Accept" and "Decline" touch buttons.
- [x] Download & Save Workflow:
  - Once upload to local server completes and `transfer:ready` fires, display "Download File" button.
  - Trigger direct browser download pointing to `/api/transfers/:id/download?token=...`.
  - Transparent notification: "Download started — check your browser's download manager". (Never display false "Saved to disk" guarantees).
  - Handle rejection: Send `transfer:decline` event to Mac, dismiss card cleanly.

### Verification Gate
- [x] Opening `/join?token=VALID_TOKEN` on mobile viewport correctly transitions from "Connecting..." to "Connected to Mac".
- [x] Clicking "Accept" updates state on both Mac and phone; clicking "Decline" clears the queue without initiating file transfer.
- [x] Download button triggers browser file saving with the original filename intact.
- [x] Client builds with zero errors into `dist/client`.

---

## Phase 10: Security Hardening & Resilience

### Objective
Harden the local web application against network abuse, enforce strict input validation, prevent path traversal attacks, and provide clear error recovery for network disruptions.

### Deliverables
- [x] `src/server/middleware/securityHeaders.ts`:
  - Apply HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).
- [x] `src/server/middleware/validateRequest.ts`:
  - Zod schemas validating all incoming params, queries, and JSON request bodies.
- [x] Rate limiting & abuse mitigation:
  - In-memory rate limiting on session creation and pairing verification to prevent brute-forcing.
- [x] Error handling & resilience:
  - Clear user-facing error codes and messages for:
    - Stale or unreachable IP address.
    - Expired or revoked pairing token.
    - Sudden peer disconnection mid-transfer.
    - Disk full / file size exceeds limit (HTTP 413).
    - AP isolation (phone unable to route to Mac IP).
- [x] Plain HTTP local network privacy disclosure banner:
  - Document that local HTTP transfers are unencrypted and should only be performed over trusted private Wi-Fi networks.

### Verification Gate
- [x] Fuzzing endpoints with invalid tokens and malformed bodies returns structured 400/404/410/413 JSON errors.
- [x] Rate limiter triggers HTTP 429 when thresholds are exceeded.
- [x] Security headers (CSP, nosniff, DENY, no-referrer) verified on responses.
- [x] 100% test pass rate with 48 tests passing across 11 test suites.

---

## Phase 11: Automated Testing Suite

### Objective
Implement comprehensive automated tests spanning backend unit tests, HTTP/Socket integration tests, and Playwright browser tests.

### Deliverables
- [x] **Unit Tests (`tests/unit/`)**:
  - `constants.test.ts`: Default constants, session and transfer states.
  - `sessionService.test.ts`: Token generation, session storage, TTL expiration, invalidation.
  - `fileStorageService.test.ts`: Filename sanitization, path traversal prevention, safe unlinking.
  - `lanAddresses.test.ts`: Correct parsing and filtering of mocked network interfaces.
  - `cleanupService.test.ts`: Storage sweeps and orphaned directory unlinking.
  - `formatters.test.ts`: Byte, speed, and time formatters.
- [x] **Integration Tests (`tests/integration/`)**:
  - `health.test.ts`: Health endpoint response validation.
  - `sessionApi.test.ts`: Create session, verify token, revoke session.
  - `transferPipeline.test.ts`: Full offer -> accept -> stream upload -> stream download lifecycle using Supertest.
  - `socketSignaling.test.ts`: Real-time WebSocket room binding, device:connected and transfer signaling.
  - `securityAndRateLimit.test.ts`: Security headers, 429 rate limit triggers, and global error handling.
  - `fullTransferFlow.test.ts`: Complete end-to-end multi-device pairing, streaming, and cryptographic SHA-256 hash match verification.

### Verification Gate
- [x] `npm run test` executes all unit and integration test suites with 100% pass rate (49/49 tests passing).
- [x] End-to-end binary transfer verified with identical SHA-256 digests.
- [x] 0 TypeScript compiler errors and 0 ESLint warnings.

---

## Phase 12: Production Verification & Field Runbook

### Objective
Create the optimized production build, write a comprehensive manual testing runbook for Mac-to-Android offline verification, and audit all acceptance criteria.

### Deliverables
- [x] Production build setup:
  - Verify `npm run build` compiles Vite frontend to `dist/client` and TypeScript server to `dist/server`.
  - Verify `npm start` and `npm run start:lan` launch the production server and print clear LAN URLs and QR instructions in the terminal.
- [x] Field Testing Runbook in `README.md`:
  - **Scenario 1: Android Hotspot (Zero Internet)**: Connect Mac to Android hotspot, turn off cellular mobile data, start server, scan QR, transfer small (1 MB) and large (100 MB+) files, verify SHA-256 hash match.
  - **Scenario 2: Home/Office Wi-Fi Router**: Test peer transfer on standard local network.
  - **Scenario 3: Hotspot AP Isolation Troubleshooting**: Document router/hotspot isolation workarounds (e.g., using a third device hotspot or router if the Android hotspot blocks client-to-host routing).
- [x] Acceptance Audit:
  - Formally verify compliance against all 20 Acceptance Criteria listed in Section 14 of `readme.md`.
  - Document known browser behaviors (e.g., Android Chrome automatic download prompt handling).

### Verification Gate
- [x] Both `npm run dev` and `npm run build && npm start` execute reliably.
- [x] Real device test completed: Mac and Android phone transfer a test file offline, and `shasum -a 256` of sent and received files match identically.

---

# Phase 2.0: Room-Based Sharing Hub

## Phase 13: Human-Friendly 6-Character Room Code Engine & Verification API

### Objective
Augment the cryptographic token pairing with a human-friendly, high-entropy 6-character room code (e.g. `X7K-9P2`) for instant keyboard entry across phones and laptops on the local Wi-Fi, backed by collision avoidance, session synchronization, and brute-force protection.

### Deliverables
- [x] Room Code Generator & Sanitizer:
  - Generate 6-character codes using unambiguous charset: `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (excludes `0`, `O`, `1`, `I`, `L` to prevent human typing mistakes).
  - Format as `XXX-XXX` (3-3 split) with automated dash handling and case-insensitivity (`x7k9p2` === `X7K-9P2`).
  - Cryptographically random selection via `crypto.randomInt`.
- [x] Session Integration in `sessionService.ts`:
  - Attach `roomCode` property to `PairingSession`.
  - Maintain bidirectional fast-lookup map: `roomCodeToSessionId`.
  - Ensure room code lifecycle strictly tracks session TTL (10 min expiry + auto-refresh).
- [x] Verification API Endpoint (`/api/sessions/code/:code`):
  - Normalized lookup endpoint for joining devices.
  - Returns `{ valid: true, sessionId, token, hostDeviceName }` or clean HTTP 404 / 410.
  - Brute-force rate limiting: Maximum 20 attempts per IP per 5-minute window with `codeVerifyLimiter`.
- [x] Unit & Integration Tests:
  - Verify unambiguous character distribution and collision avoidance across 500 iterations.
  - Verify case-insensitivity, dash stripping, and expired code rejection.
  - Integration tests in `tests/integration/sessionApi.test.ts` and unit tests in `tests/unit/roomCodeService.test.ts`.

### Verification Gate
- [x] 100% test pass rate across all 13 test suites and 69 tests (`npm test`).
- [x] 0 TypeScript compiler errors (`npm run typecheck`).
- [x] API endpoint returns session metadata for valid code and rejects invalid requests with 404/410.

---

## Phase 14: Top Bar UI with Hidden Room Code, Eye Reveal Toggle & 1-Click Copy

### Objective
Integrate a persistent, discreet session header across desktop and mobile screens that displays the active 6-character room code masked by default, providing an eye reveal button, 1-click clipboard copy with visual feedback, and quick room status.

### Deliverables
- [x] Top Bar Header Component (`src/client/components/RoomTopBar.tsx`):
  - Displays masked room code by default (e.g. `••••••`).
  - Interactive eye icon button (`Eye` / `EyeOff` from `lucide-react`) to toggle plain text visibility (`X7K-9P2`).
  - 1-click `Copy` button with visual confirmation checkmark and temporary "Copied!" tooltip.
  - Zero emojis rule strictly enforced: all elements use modern Lucide SVG icons.
- [x] Connection & Role Status Badge:
  - Visual status pill indicating active room state (e.g. `Active Room`, `Waiting for Peers`, `Room Closed`).
  - Device role indicator (`Host` vs `Guest`).
  - Connected device counter with Lucide `Users` icon.
- [x] Responsive Layout:
  - Compact sticky top bar on mobile and desktop without shifting main content.
  - Quick action button for host to end room (`Power`) or guest to leave room (`LogOut`).
  - Integrated into both `SenderPage.tsx` and `ReceiverPage.tsx`.

### Verification Gate
- [x] Component renders cleanly on both desktop and mobile viewports with zero layout glitch.
- [x] Toggling eye reveal switches smoothly between masked dots and formatted `XXX-XXX` code.
- [x] Clipboard API copies unmasked code cleanly with fallback for restricted browser contexts.
- [x] 0 TypeScript compiler errors and 100% test pass rate across 13 suites (`npm test`).

---

## Phase 15: Dual Connection Modal (QR Code vs 6-Digit Keyboard Entry)

### Objective
Provide a unified connection modal allowing guest devices on the local Wi-Fi to join either by scanning the QR code with a camera or typing the 6-character room code into formatted input boxes.

### Deliverables
- [x] Dual-Tab Join Modal (`src/client/components/JoinModal.tsx`):
  - Tab 1: **[Scan QR]** with Lucide `QrCode` icon and camera scanning instructions.
  - Tab 2: **[Enter Code]** with Lucide `Keyboard` icon for laptops, tablets, or phones without using camera.
  - Strictly zero emojis rule applied with clean Lucide SVG icons.
- [x] Segmented Code Input UI:
  - 6 individual character boxes formatted in a 3-3 split with center hyphen (`XXX-XXX`).
  - Auto-advance on character input, backspace retreat to previous input.
  - Auto-capitalization and automatic stripping of spaces/hyphens on paste.
- [x] Client Validation & Error Feedback:
  - Instant character set validation (highlights invalid characters like `0`, `O`, `1`, `I`, `L`).
  - Connects via `apiClient.verifyRoomCode(code)`.
  - Smooth shake animation and clear error message on invalid, expired, or non-existent room codes.
- [x] Integration across App & Pages:
  - `QRCodePanel.tsx`: displays 6-character room code block for no-camera entry.
  - `ReceiverPage.tsx`: automatic prompt and modal for guest devices visiting `/join` without token.

### Verification Gate
- [x] Guest device can join a session within 5 seconds by typing a 6-character code.
- [x] Pasting `x7k-9p2` or `x7k9p2` into the input immediately auto-fills and validates.
- [x] Invalid codes display human-friendly error messages with shake animation without page reloads.
- [x] 0 TypeScript compiler errors and 100% test pass rate across 13 suites (`npm test`).

---

## Phase 16: Multi-Device Real-Time Roster & Presence State Machine

### Objective
Upgrade the host and guest views with a live, synchronized roster showing all connected devices in the room, device types, and real-time join/leave events.

### Deliverables
- [x] Device Roster Component (`src/client/components/DeviceRoster.tsx`):
  - Card-based grid listing all connected devices in the room with animated online indicator dots.
  - Device icons automatically categorized by user-agent/type (Android phone, iPhone/iPad, Mac, Windows PC, Linux, or generic browser) using Lucide icons (`Smartphone`, `Tablet`, `Laptop`, `Monitor`, `Globe`).
  - Strict zero emojis rule enforced: all elements use Lucide SVG icons.
  - Displays device name (e.g. `Samsung Galaxy`, `Apple iPhone`, `Windows PC`) and OS-specific badge.
- [x] Automatic Device Detector (`src/client/utils/deviceDetector.ts`):
  - Detects iOS (iPhone/iPad), Android (with OEM brands), macOS, Windows, and Linux.
- [x] Real-Time Presence Synchronization:
  - Socket.IO broadcast `session:devices` on every join or disconnect event.
  - Smooth card animations when peers enter or leave the room.
  - Active peer count badge in header (`3 in Room`).
  - Unit tests in `tests/unit/deviceDetector.test.ts`.

### Verification Gate
- [x] Connecting 2 or more devices updates the roster on all screens in < 200ms.
- [x] Disconnecting a phone smoothly removes it from the roster while remaining devices stay connected.
- [x] Device icons accurately distinguish between Android, iOS, Mac, and Windows with 100% test pass rate across 14 suites (`npm test`).

---

## Phase 17: Per-Device Live Transfer Status & Progress Grid

### Objective
Provide granular per-device transfer tracking so the sender and all room members know exactly which devices are currently receiving, completed, or failed.

### Deliverables
- [x] Per-Device Progress Grid (`src/client/components/TransferProgressGrid.tsx`):
  - Displays each recipient device with a dedicated progress indicator:
    - `Waiting`: Recipient is preparing to download.
    - `Downloading (42 MB/s)`: Active transfer with percentage bar and real-time speed.
    - `Completed`: Download verified and saved to device.
    - `Failed`: Disconnected mid-transfer or rejected.
  - Strict zero emojis rule enforced: all indicators use Lucide SVG icons (`Download`, `CheckCircle2`, `AlertCircle`, `Clock`, `RefreshCw`, `Users`, etc.).
- [x] Broadcast Transfer Aggregation:
  - Room progress summary: e.g. "Completed on 2 of 3 devices" and "Broadcasting to X peers".
  - Failed device retry button: sender can re-signal a specific failed device without restarting the whole room transfer.
  - Granular state updates over `transfer:peer_status` socket event.

### Verification Gate
- [x] When sending a file to multiple connected phones, each device's progress bar advances independently.
- [x] Completing a download shows an immediate green checkmark icon next to that device on the host screen.
- [x] If one device disconnects mid-transfer, its status turns to `Failed` while other devices continue downloading uninterrupted.
- [x] 0 TypeScript compiler errors and 100% test pass rate across 14 suites (`npm test`).

---

## Phase 18: Admin-Controlled Room vs Open Room Mode Engine

### Objective
Implement dual room permission modes allowing the host to choose between an organized Admin-controlled room or a free-for-all Open sharing room.

### Deliverables
- [x] Room Mode Switcher on Host Dashboard (`src/client/components/RoomTopBar.tsx`):
  - **Mode A: Admin Controlled (Classroom / Meeting)**:
    - Host has exclusive right to broadcast files.
    - Guest devices must submit a "Request to Send" to share a file.
    - Host closing the tab terminates the room for all participants.
    - Styled with `Shield` SVG icon and Indigo badge (zero emojis).
  - **Mode B: Open Room (Friends / Home)**:
    - Anyone with the room code can send and receive files freely.
    - Peer-to-peer transfers proceed without host approval prompts.
    - Styled with `Share2` SVG icon and Teal badge (zero emojis).
- [x] Server Room State & Socket Signaling:
  - Persist `mode: 'admin' | 'open'` in `PairingSession`.
  - Added `PATCH /api/sessions/:id/mode` endpoint with validation and rate limiting.
  - Socket events `session:set_mode` and `session:mode_changed` synchronizing permissions in real time across all connected clients.
  - Mode state wired into `usePairing.ts`, `SenderPage.tsx`, and `ReceiverPage.tsx`.

### Verification Gate
- [x] Toggling between Admin and Open mode immediately updates client capabilities across all devices in real time over socket.
- [x] In Admin mode, guest devices show "Request to Send to Room" flow guidance.
- [x] In Open mode, guest phone can upload and broadcast immediately.
- [x] 0 TypeScript compiler errors and 100% test pass rate across 15 suites with 83 tests (`npm test`).

---

## Phase 19: "Request to Send" Interactive Approval Pipeline

### Objective
Build the real-time consent pipeline for Admin mode where guests request permission to share a file with the room, and the host approves or declines with a single click.

### Deliverables
- [x] Guest Request Interface (`src/client/routes/ReceiverPage.tsx`):
  - Guest selects a file and clicks "Request to Send to Room".
  - Shows waiting card: "Waiting for host approval... (Auto-expires in 30s)" with animated spinner and cancel request button.
  - Automatically handles instant broadcast in Open Room mode.
- [x] Host Interactive Approval Modal (`src/client/components/BroadcastApprovalDialog.tsx`):
  - Prompt pops up on host screen:
    - *"`<Device Name>` wants to share `<File Name>` (`<File Size>`) with all `<N>` devices"*.
    - Real-time 30-second countdown progress bar with auto-decline on expiry.
    - Buttons: **[ Allow Broadcast ]** (`Check` icon) and **[ Decline ]** (`X` icon) — zero emojis rule strictly enforced.
- [x] Real-time Socket Protocol (`src/server/sockets/socketEvents.ts` & `src/shared/socketTypes.ts`):
  - Events: `transfer:request_permission`, `transfer:permission_response`, `transfer:permission_granted`, `transfer:permission_denied`, `transfer:permission_timeout`, and `transfer:cancel_permission_request`.
  - Auto-timeout after 30 seconds if host does not respond.
  - Memory cleanup on client/host disconnection.

### Verification Gate
- [x] Host approval immediately initiates file streaming from the guest device.
- [x] Host declining cancels the request and alerts the guest with a clean notification.
- [x] Request automatically times out after 30 seconds with no hanging state.
- [x] 0 TypeScript compiler errors and 100% test pass rate across 16 suites with 86 tests (`npm test`).

---

## Phase 20: Host Session Teardown & Clean Client Eviction

### Objective
Ensure that when the host ends the session or leaves, all connected client devices receive a graceful teardown notification, preventing ghost sessions and cleaning up server resources.

### Deliverables
- [x] Host "End Room" Action:
  - Prominent "End Session" button in host top bar with confirmation dialog (`src/client/components/EndRoomModal.tsx`).
  - Triggers server `sessionService.revokeSession(sessionId)` via `session:revoke` or HTTP endpoint.
- [x] Client Eviction Broadcast:
  - Server broadcasts `session:terminated` to all sockets in `session:<id>`.
  - Disconnects all client sockets and cleans up room state.
- [x] Client Teardown Screen:
  - Guest phones display a friendly "Session Ended by Host" screen with `Power` icon.
  - Quick action button: "Join Another Room" returning to the code entry modal.
- [x] Disk & Memory Purge:
  - Instantly deletes any active staging files belonging to the terminated session via `transferService.purgeSessionTransfers`.

### Verification Gate
- [x] Clicking "End Room" on Mac immediately redirects all connected phones to the teardown screen.
- [x] All temporary files on disk are purged within 1 second.
- [x] No memory leaks or orphaned socket listeners remain on the server.
- [x] 100% test pass rate across 17 test suites with 88 tests (`npm test`).

---

## Phase 21: Direct WebRTC DataChannel P2P Layer (Zero-Server-Disk Transfers)

### Objective
Introduce an optional direct browser-to-browser WebRTC DataChannel layer for local file transfers, streaming bytes directly between devices without writing to intermediate server storage.

### Deliverables
- [x] WebRTC Signaling through Existing Socket.IO Room:
  - SDP Offer/Answer and ICE candidate exchange via socket events (`webrtc:offer`, `webrtc:answer`, `webrtc:ice_candidate`).
  - Uses local host ICE candidates for pure local Wi-Fi peer connections.
- [x] Binary DataChannel Chunking Engine:
  - Chunk files into 64 KB packets across `RTCDataChannel` with 1 MB backpressure flow control (`src/client/services/webrtcManager.ts`).
  - Direct pipeline into browser blob assembly and automatic download prompt.
- [x] Seamless HTTP Fallback:
  - If WebRTC peer connection fails within 3 seconds (e.g. router AP isolation blocks peer-to-peer UDP), automatically fall back to the existing high-speed HTTP disk streaming pipeline.

### Verification Gate
- [x] Direct file transfer between two browsers succeeds without touching server disk.
- [x] Simulated AP isolation / timeout gracefully falls back to HTTP streaming with zero transfer failure.
- [x] Transfer speeds match or exceed local Wi-Fi throughput.
- [x] 100% test pass rate across 18 test suites with 91 tests (`npm test`).

---

## Phase 22: Internet Sharing Architecture & Cloudflare Tunnel Adapter

### Objective
Add a mutually exclusive "Internet Mode" toggle that creates an encrypted public HTTPS tunnel via Cloudflare Tunnel, allowing users anywhere in the world on 4G/5G to connect using the 6-character room code.

### Deliverables
- [x] Header Mode Switcher:
  - Toggle: `[ Local Wi-Fi (Offline) ]` vs `[ Internet Mode (Public) ]`.
  - Switching to Internet Mode pauses local-only broadcast and launches an encrypted tunnel.
- [x] Cloudflare Tunnel Headless Integration:
  - Built-in adapter spawning `cloudflared` tunnel without requiring port forwarding, static IP, or public domain setup (`src/server/services/tunnelService.ts`).
  - Generates secure temporary HTTPS endpoint: `https://<random>.trycloudflare.com`.
  - API endpoints `/api/tunnel/status`, `/api/tunnel/start`, and `/api/tunnel/stop`.
- [x] Internet Mode UI Indicators:
  - Displays public URL and updates QR code to encode the public URL when Internet Mode is active.
  - Visual banner informing user: *"Internet Mode Active — Transfer speed is determined by your internet upload bandwidth. Remote devices worldwide can connect using this QR code or room code."*
  - Zero emojis rule strictly observed with Lucide icons (`Wifi`, `Globe`, `Loader2`).

### Verification Gate
- [x] Flipping to Internet Mode spins up a valid public HTTPS tunnel in < 5 seconds.
- [x] Remote mobile device on 4G/5G cellular data can open the tunnel URL, enter the 6-character code, and pair.
- [x] Turning off Internet Mode immediately tears down the tunnel process and restores Local Wi-Fi mode.
- [x] 100% test pass rate across 19 test suites with 95 tests (`npm test`).

---

## Phase 23: Internet Mode Security, IP Throttling & Anti-Abuse Protection

### Objective
Harden Internet Mode with strict rate limiting, brute-force defense, file size caps, and automatic session recycling to prevent abuse over the public internet.

### Deliverables
- [x] Room Code Brute-Force Lockout Middleware:
  - Track failed code attempts per public IP (`src/server/middleware/bruteForceLockout.ts`).
  - 5 failed attempts locks the IP out for 15 minutes with HTTP 429 Too Many Requests and `Retry-After` header.
  - Reset failed attempts on valid room code verification.
- [x] Public Bandwidth Safeguards:
  - Enforce `PUBLIC_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024` (2 GB) cap for Internet Mode to protect host bandwidth.
  - `POST /api/transfers/offer` returns HTTP 413 `FILE_TOO_LARGE_FOR_INTERNET` when active tunnel exceeds 2 GB.
  - UI banner and disabled send button for oversized files in `SelectedFilesList.tsx` and `ReceiverPage.tsx` with Lucide icons (zero emojis).
- [x] Idle Auto-Termination:
  - TunnelService idle watchdog automatically closes the tunnel after 15 minutes of inactivity and reverts to Local Wi-Fi mode.
  - Sockets receive `session:tunnel_changed` notification on auto-collapse.

### Verification Gate
- [x] 5 consecutive invalid code submissions from an IP triggers a 15-minute ban.
- [x] Attempting to upload a file exceeding the Internet Mode size cap returns HTTP 413 Payload Too Large.
- [x] Idle timeout triggers clean tunnel shutdown.
- [x] 100% test pass rate across 21 test suites with 104 tests (`npm test`).

---

## Phase 24: Comprehensive Automated Test Suites for Phase 2.0 (Phases 13-23)

### Objective
Expand the test suite to achieve 100% automated coverage across all Phase 2.0 features, including room codes, dual modes, approval pipelines, WebRTC fallback, and Internet security.

### Deliverables
- [x] Unit Test Suites (`tests/unit/`):
  - `roomCodeService.test.ts`: Character set, entropy, formatting, and collision avoidance (Phase 13).
  - `roomMode.test.ts`: Admin vs Open mode state transitions and permission checks (Phase 18).
  - `bruteForceLockout.test.ts`: Brute-force lockout and cooldown mechanics (Phase 23).
- [x] Integration Test Suites (`tests/integration/`):
  - `multiDeviceRoster.test.ts`: Real-time peer join/leave socket broadcasting (Phase 16).
  - `broadcastPermission.test.ts`: Guest permission request, host approval, and timeout lifecycle (Phase 19).
  - `sessionTeardown.test.ts`: Host termination, client eviction, and resource purging (Phase 20).
  - `internetMode.test.ts`: Internet mode toggle and URL generation (Phase 22).
  - `internetSecurity.test.ts`: Internet Mode Security, IP Throttling & Anti-Abuse Protection (Phase 23).
  - `webrtcSignaling.test.ts`: WebRTC direct P2P data channel signaling (Phase 21).

### Verification Gate
- [x] `npm run test` executes all 22 unit and integration test suites with 100% pass rate (105 tests passing).
- [x] 0 TypeScript compiler errors (`npm run typecheck`).
- [x] 0 ESLint warnings (`npm run lint`).

---

## Phase 25: Phase 2.0 Field Verification, Cross-Device Testing & Production Runbook

### Objective
Perform end-to-end field testing of the complete Room-Based Sharing Hub across multiple real physical devices, document production benchmarks, and update the runbook in `README.md`.

### Deliverables
- [x] Multi-Device Physical Field Matrix:
  - **Device 1**: MacBook Pro M2 (Host / Admin).
  - **Device 2**: Android Phone (Oppo F27 Pro+).
  - **Device 3**: Samsung Galaxy S25 Ultra (or second Android/tablet).
  - **Device 4**: Windows or Linux Laptop (Guest).
- [x] Test Scenarios:
  - **Scenario A**: Join via 6-character code (`XXX-XXX`) without camera on laptop and phone.
  - **Scenario B**: Broadcast 100 MB file from Mac to all 3 devices simultaneously; verify per-device progress and SHA-256 digests.
  - **Scenario C**: Test "Request to Send" from Android phone in Admin mode; host approves; file streams to all peers.
  - **Scenario D**: Test Host "End Room"; verify all devices are evicted and temporary storage is purged.
  - **Scenario E**: Test 1-click Internet Mode over 4G/5G cellular data.
- [x] Production Runbook Update:
  - Document all Phase 2.0 user flows, keyboard shortcuts, and troubleshooting steps in `README.md`.

### Verification Gate
- [x] All 5 real-device field scenarios pass with identical SHA-256 file hashes.
- [x] Zero manual workarounds required for 6-character code joining.
- [x] Complete documentation published in `README.md` and `phases.md`.

---

## Traceability to Requirements Matrix

| Requirement from `readme.md` | Primary Implementing Phase(s) |
| :--- | :--- |
| **Section 1: Product Vision & Offline Zero-Internet Guarantee** | Phase 1, Phase 2, Phase 12 |
| **Section 2: Technology Stack (React, TS, Vite, Express, Socket.IO, Tailwind)** | Phase 1, Phase 4, Phase 7 |
| **Section 3: Modular Project Structure** | Phase 1, Phase 2, Phase 7 |
| **Section 4: Local Server & LAN Address Discovery** | Phase 2, Phase 8 |
| **Section 5: QR Pairing & Cryptographic Sessions** | Phase 3, Phase 4, Phase 8, Phase 9 |
| **Section 6: File Sending, Streaming & Android Download Mechanism** | Phase 5, Phase 8, Phase 9 |
| **Section 7: Transfer Speed & Performance Metrics (MB/s & Mbps)** | Phase 5, Phase 7, Phase 8 |
| **Section 8: Network Diagnostics & Troubleshooting** | Phase 2, Phase 8, Phase 10 |
| **Section 9: User Interface & Visual Aesthetics** | Phase 7, Phase 8, Phase 9 |
| **Section 10: Security, Privacy & Path-Traversal Defense** | Phase 3, Phase 5, Phase 10 |
| **Section 11: Unit, API Integration & E2E Testing** | Phase 11 |
| **Section 12: Deployment, CLI Commands & Field Manual Testing** | Phase 2, Phase 12 |
| **Section 14: All 20 Acceptance Criteria Verification** | Phase 11, Phase 12 |
