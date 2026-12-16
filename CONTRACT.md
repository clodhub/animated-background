# Animated background component

## Purpose and facilities
A separate theme-coloured canvas or native background with application-supplied scene artwork.

Facilities: `animated-background` (Theme-coloured motion and still-frame backgrounds).

## User inputs
`style`: rising or settling; `density`: 0 to 150; `speed`: 1 to 200.

- `style` (string, slug; optional; default `rising`)
- `density` (integer; optional; default `100`)
- `speed` (integer; optional; default `100`)

## Artefacts and dependencies
`component.json` maps every `implementation/` source into `components/animated-background/`:

- `implementation/android/src/main/java/com/clodhub/background/AnimatedBackground.kt` -> `components/animated-background/android/src/main/java/com/clodhub/background/AnimatedBackground.kt`
- `implementation/android/src/main/java/com/clodhub/background/BackgroundInstalled.kt` -> `components/animated-background/android/src/main/java/com/clodhub/background/BackgroundInstalled.kt`
- `implementation/android/src/main/java/com/clodhub/background/BackgroundMath.kt` -> `components/animated-background/android/src/main/java/com/clodhub/background/BackgroundMath.kt`
- `implementation/apple/Sources/AnimatedBackgroundView.swift` -> `components/animated-background/apple/Sources/AnimatedBackgroundView.swift`
- `implementation/apple/Sources/BackgroundInstalled.swift` -> `components/animated-background/apple/Sources/BackgroundInstalled.swift`
- `implementation/apple/Sources/BackgroundMath.swift` -> `components/animated-background/apple/Sources/BackgroundMath.swift`
- `implementation/web/index.ts` -> `components/animated-background/web/index.ts`
- `implementation/web/package.json` -> `components/animated-background/web/package.json`
- `implementation/web/runtime.ts` -> `components/animated-background/web/runtime.ts`
- `implementation/web/settings.ts` -> `components/animated-background/web/settings.ts`

Dependencies: none.
`tools.lock.json` pins verification tools: node 26.14, python3 3.12, swiftc 6.4, xcrun 72, kotlinc 2.4, java 26.0. Licence: `Apache-2.0` (`LICENCE`, `NOTICE`).

## Provided interfaces
- `interfaces/animated-background.json` defines `animated-background` (com.clodhub/animated-background) version 1.0.0.

## Required interfaces
- `theme` (com.clodhub/theme) version 2.0.0, supplied by the recipe or application.

## Integration
Connect theme 2.0.0. Create AnimatedBackground with the canvas and resolved tokens, then start it. Stop or destroy it when the screen closes.

## Visual definition and connected examples
`visual/definition.json` maps its ports to the provided and required interfaces. `visual/examples/connected.json` connects the component to an illustrative application consumer. Both image formats and a text description are retained under `visual/output/`.

## Infrastructure
Local rendering; no account or service.

## Verification
Package tests cover settings, drawing mathematics, theme-derived colours, paused clocks, reduced-motion signals, off-screen views and cleanup. Independent shared checks cover its public contract.

- `node --test tests/web.test.ts` (web, required-local; tools: node 26.14)

## Scenarios and presentation
Change the theme without changing the application scene. Reduced motion retains a still frame.

## Updates and removal
Files-only updates; no persistent data.
