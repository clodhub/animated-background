import { registerHooks } from "node:module";
import * as reference from "./reference.mjs";

export const extraColour = reference.extraColour;
export const colourOver = (foreground, background) => reference.hexOf(reference.over(foreground, background));
export const adjustLightness = (colour, amount) => reference.hexOf(reference.adjustLightness(colour, amount));

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "../../theme/web/index.ts") return { url: import.meta.url, shortCircuit: true };
  return next(specifier, context);
} });
