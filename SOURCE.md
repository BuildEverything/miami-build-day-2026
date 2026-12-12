# Source allowlist

Kindline source commit `a03ab9ceb53a1ce4cf5e5ef99dba5e49444f24ea` from the local checkout at `G:\dev\Kindline`. Extraction read only the blobs or portions listed below into a new repository. The source license was retained.

| Tracked source | Starter destination and adaptation |
| --- | --- |
| `LICENSE` | `LICENSE` copied |
| `web/package.json`, `web/package-lock.json`, `web/tsconfig.json` | Manifest and lock pruned to the retained web dependencies and Playwright added for the local journey. TypeScript configuration retained. |
| `web/src/components/viewport-shell.tsx`, `web/src/lib/pinned-scroll.ts` | Viewport frame and pinned-scroll helper |
| `web/src/components/chat/chat-shell.tsx`, `web/src/components/chat/chat-shell.module.css` | Reference for rebuilding the responsive shell around the inherited viewport frame and 761px sidebar breakpoint |
| `web/src/components/preview/primitives.tsx` | Adapted action and icon button primitives without brand, guides, or event recording |
| `web/src/lib/sidebar-split.ts`, `web/test/sidebar-split.test.mjs` | Sidebar width and storage math, with portable tests and a neutral preference key |
| `web/src/lib/composer-keys.ts` | Generic keyboard and composition logic |
| `web/src/lib/goal-suggestion.ts`, `web/src/lib/companion-talk-stream.ts` | Bounded line splitting and duplicate-key rejection from the first file. Used the second file's terminal-frame model to inform the new streaming transport. |
| `web/src/lib/auth/auth-secret.ts` | Optional auth secret helper with its original attribution |
| `packages/overture-core/web/map-style.js`, `packages/overture-core/web/test/map-style.test.js` | Optional map style and geometry functions, same-origin path validation, and corresponding tests |

The mock provider, OpenAI-compatible streaming adapter, typed word-count example, assistant UI wiring and browser journey were authored for this starter. The source providers combined service configuration and product-specific prompts, so the starter implements a neutral provider interface and an explicit opt-in adapter.

Customer state, product conversations and prompts, branding assets, production configuration, telemetry instrumentation, billing, CI and deployment wiring are outside this allowlist.
