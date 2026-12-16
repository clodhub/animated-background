# Animated background instructions

## For the agent
Connect a theme 2.0.0 provider; application code supplies scenes rather than theme names.

- Select package `pkg:clod/com.clodhub/animated-background` version `0.1.0`.
- Settings to configure:
  - `style` (string, slug; optional; default `rising`)
  - `density` (integer; optional; default `100`)
  - `speed` (integer; optional; default `100`)
- Connect the provided `animated-background` (com.clodhub/animated-background 1.0.0) to the consumer that needs it.
- Supply `theme` (com.clodhub/theme 2.0.0) from the component that provides it.
- No accounts or keys are needed.

## For the developer
Destroy browser backgrounds on screen removal. Native views use the surrounding scene state.

## How to check
From the component directory:

- `node --test tests/web.test.ts` (web, required-local; tools: node 26.14)
- `python3 -m clod review <digest> --store STORE --policy POLICY --trusted --allow-network` runs the packaged checks.
