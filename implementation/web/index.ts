import * as theme from "../../theme/web/index.ts";
import { createBackgroundModule } from "./runtime.ts";
import { settings } from "./settings.ts";
export * from "./runtime.ts";
const bound = createBackgroundModule(theme, settings);
export const installedSettings = bound.installedSettings;
export const backgroundColours = bound.backgroundColours;
export const AnimatedBackground = bound.AnimatedBackground;
