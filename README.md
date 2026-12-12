# Assistant Platform Starter

A local-first assistant workspace extracted from Kindline for practice and future apps. Keep it outside the Miami Build Day submission. Only use it in the event if the organizer explicitly allows prebuilt starters.

## Launch

From PowerShell on Thome with Node 24.18.1 or later in the 24.x series:

```powershell
Set-Location G:\dev\assistant-platform-starter
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Open http://127.0.0.1:4317. Select the sample sentence or enter a message. The default provider emits incremental text and runs a deterministic word-count tool. Conversations live in the open page and reset on reload.

## Add the first feature

Start with the conversation view in `src/components/chat.tsx`. Add message and tool result types in `src/lib/contracts.ts`, pure tool logic in `src/lib/tools.ts`, and a result view in `Turn`. The API route in `src/app/api/chat/route.ts` handles request limits, provider selection, streaming and generic errors. The example tool is invoked by the mock adapter. Real-model tool calling requires an explicit dispatcher and input validation for each permitted tool.

The optional modules under `src/optional` include an auth credential helper, device preference storage, and a MapLibre style and geometry helper using same-origin data paths. Wire them into an app when needed. The starter has no active login, persistent chat store, map renderer, or imported map data.

## Opt into a real provider later

Copy `.env.example` to the ignored `.env.local`. Set `ASSISTANT_PROVIDER=openai-compatible`, `ASSISTANT_ALLOW_NETWORK=1`, `ASSISTANT_API_URL` to the full streaming Chat Completions endpoint, and `ASSISTANT_MODEL`. Add `ASSISTANT_API_KEY` if the endpoint needs it, then restart Next. The adapter accepts HTTPS and loopback HTTP and sends the conversation to the configured endpoint. Ordinary startup uses the deterministic mock. Before exposing the route or using a billable provider with other users, add authentication and request quotas suitable for that app.

## Checks

- `npm test` exercises the API route, stream parsing, provider with injected fetch, sidebar math, and maps.
- `npm run typecheck` checks TypeScript.
- `npx playwright install chromium` installs the test browser if needed. `npm run test:e2e` starts an isolated loopback Next instance and forces mock mode for the desktop and phone journey. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an existing Chromium.
- `npm run build` and `npm start` are available for local build and serve.

See [source allowlist](SOURCE.md) for the pinned commit and extraction details.
