# Dive Computer to OpenDiving

A standalone, single-account bridge. Open the page, put a supported Shearwater BLE computer in upload mode, and click **Connect & sync**. After you select it in the browser picker, the page downloads and decodes dives with `divecomputer-rs` Wasm and the server applies the resulting DiveJSON to OpenDiving. No scheduled jobs, scanning on page load, or automatic reconnects.

## Run with Docker Compose

1. Copy `.env.example` to `.env`. Set the OpenDiving base URL and an API key with `import:write` and `files:write`. Set a Hodor password and a strong random `HODOR_SECRET`.
2. Run `docker compose up --build -d` and open `http://localhost:3000` in a browser with Web Bluetooth (such as Chrome or Edge on a supported OS). Use a computer with Bluetooth enabled and physically near the dive computer.
3. For remote use, put an HTTPS reverse proxy in front of Hodor and set `HODOR_SECURE_COOKIE=true`. Compose binds only Hodor to loopback; the Bun service must not be exposed directly. Hodor gates access to the page and its same-origin upload endpoint; it does not handle Bluetooth or the OpenDiving key. Everyone with the Hodor password can import into the same configured OpenDiving account.

## Sync behavior

- The first version uses the Shearwater BLE downloader. Other device families and Bluetooth Classic are out of scope. A physical dive computer is needed to verify model compatibility.
- Each sync reads the device log again; OpenDiving matches repeated dives. **Retry import** sends the same payload with the same idempotency key without reconnecting. The pending payload is kept only in the open tab, not on disk.
- Dives that cannot be decoded are not uploaded. The page reports OpenDiving's import outcomes and refusals. The OpenDiving API key stays on the server.

## Development

Run `bun run assets`, `bun test`, then `OPENDIVING_URL=… OPENDIVING_API_KEY=… bun start` for local development without Hodor. There are no JS dependencies to install. The asset script and Docker build verify checksums for the two published `divecomputer-rs` browser artifacts and serve them locally. If upstream replaces those artifacts, update and verify both pins together before rebuilding.

## Cluster release prerequisites

The image workflow uses the same GHCR release workflow as `garmin2opendiving`. Publish the image and use its registry digest in the infrastructure repository; a local Docker image ID is not a deployable pin.

Provision a separate `divecomputer2opendiving` 1Password Secure Note with `OPENDIVING_API_KEY`, `HODOR_PASSWORD` and `HODOR_SECRET`. The cluster configuration should put HTTPS ingress in front of Hodor, with no route bypassing it. Use a single replica on `apps-01`, with no persistent volume or scheduled workload.
