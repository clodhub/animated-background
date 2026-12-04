import type { Tokens } from "../../theme/web/index.ts";

export type BackgroundTokens = Tokens;

export interface ThemeHelpers {
  extraColour(tokens: BackgroundTokens, name: string): string | null;
  colourOver(colour: string, ground: string): string;
  adjustLightness(colour: string, delta: number): string;
}

export interface BackgroundSettings { style: "rising" | "settling"; density: number; speed: number }
export interface BackgroundStyle { glowFromTop: boolean; speckUp: boolean; speed: number; glyphOpacity: number; specks: number }
export interface BackgroundColours { fill: string; glyph: string; glow: string; speck: string; vignette: string; vignetteAlpha: number }
export interface Particle { x: number; y: number; period: number; phase: number; spin: number; sway: number; sprite: number }
export interface Speck { x: number; phase: number; period: number; size: number; wobble: number }
export interface GlyphFrame { x: number; y: number; size: number; alpha: number; rotation: number; sprite: number }
export interface SpeckFrame { x: number; y: number; radius: number; alpha: number }
export interface Front { at: "tl" | "bl" | "br"; h: number; maxW: number; flipX?: boolean; flipY?: boolean }
export interface Scene { back?: string; front?: string; anchor: number; fronts: Front[]; glyphs?: string }
export interface BackgroundOptions { scene?: Scene; figures?: boolean; settings?: BackgroundSettings }
export type BackgroundReason = "running" | "stopped" | "hidden" | "off-screen" | "detached" | "reduced-motion";
export interface BackgroundState { running: boolean; reason: BackgroundReason }
export interface BackgroundInstance {
  start(): void;
  stop(): void;
  setTokens(tokens: BackgroundTokens): void;
  setScene(scene: Scene): void;
  setFigures(figures: boolean): void;
  state(): BackgroundState;
  destroy(): void;
}
export interface BackgroundModule {
  installedSettings(): BackgroundSettings;
  backgroundStyle: typeof backgroundStyle;
  backgroundColours(tokens: BackgroundTokens): BackgroundColours;
  makeParticles: typeof makeParticles;
  makeSpecks: typeof makeSpecks;
  flicker: typeof flicker;
  glyphFrame: typeof glyphFrame;
  speckFrame: typeof speckFrame;
  figureBox: typeof figureBox;
  AnimatedBackground: new (canvas: HTMLCanvasElement, tokens: BackgroundTokens, options?: BackgroundOptions) => BackgroundInstance;
  BackgroundError: typeof BackgroundError;
}

export class BackgroundError extends Error {
  readonly code = 1;
  readonly data: { name: string; value: unknown };

  constructor(name: string, value: unknown) {
    super(`Invalid background setting ${name}`);
    this.name = "InvalidSettings";
    this.data = { name, value };
  }
}

function checkedSettings(value: BackgroundSettings): BackgroundSettings {
  if (!value || !["rising", "settling"].includes(value.style)) throw new BackgroundError("style", value?.style);
  if (!Number.isInteger(value.density) || value.density < 0 || value.density > 150) throw new BackgroundError("density", value.density);
  if (!Number.isInteger(value.speed) || value.speed < 1 || value.speed > 200) throw new BackgroundError("speed", value.speed);
  return { style: value.style, density: value.density, speed: value.speed };
}

export function parseInstalledSettings(values: Record<string, unknown> = {}): BackgroundSettings {
  const defaults: BackgroundSettings = { style: "rising", density: 100, speed: 100 };
  const result = { ...defaults };
  for (const name of ["style", "density", "speed"] as const) {
    const raw = values[name];
    if (raw === undefined || typeof raw === "string" && /^\{\{[A-Za-z][A-Za-z0-9]*\}\}$/.test(raw)) continue;
    if (name === "style") {
      if (raw !== "rising" && raw !== "settling") throw new BackgroundError(name, raw);
      result.style = raw;
    } else {
      const number = typeof raw === "number" ? raw : typeof raw === "string" && /^-?(?:0|[1-9]\d*)$/.test(raw) ? Number(raw) : NaN;
      const maximum = name === "density" ? 150 : 200;
      if (!Number.isInteger(number) || number < (name === "density" ? 0 : 1) || number > maximum) throw new BackgroundError(name, raw);
      result[name] = number;
    }
  }
  return result;
}

export function backgroundStyle(settings: BackgroundSettings): BackgroundStyle {
  const value = checkedSettings(settings);
  return { glowFromTop: value.style === "settling", speckUp: value.style === "rising",
    speed: value.speed / 100, glyphOpacity: 0.2 + 0.003 * value.density, specks: Math.round(0.8 * value.density) };
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function makeParticles(count = 14, glyphCount = 4): Particle[] {
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(glyphCount) || glyphCount < 1) {
    throw new RangeError("Particle and glyph counts must be non-negative and positive whole numbers");
  }
  return Array.from({ length: count }, (_, index) => {
    const next = random(index * 7919 + 13);
    return { x: next() * 1.6 - 0.8, y: next() * 1.4 - 0.7, period: 14 + next() * 12,
      phase: next(), spin: (next() - 0.5) * 30, sway: next() * 6.283, sprite: Math.floor(next() * glyphCount) };
  });
}

export function makeSpecks(count = 120): Speck[] {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("Speck count must be a non-negative whole number");
  return Array.from({ length: count }, (_, index) => {
    const next = random(index * 31 + 7);
    return { x: next(), phase: next(), period: 18 + next() * 20, size: 1.5 + next() * 2.5, wobble: next() * 6.283 };
  });
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function flicker(style: BackgroundStyle, time: number): number {
  return style.glowFromTop ? 0.75 + 0.1 * Math.sin(time * 0.7)
    : 0.6 + 0.2 * Math.sin(time * 1.3) * Math.sin(time * 0.7);
}

export function glyphFrame(particle: Particle, style: BackgroundStyle, time: number, light: number,
  width: number, height: number, sizeBase = width): GlyphFrame | null {
  const z = 1 - ((time / particle.period + particle.phase) % 1);
  const depth = 0.08 + z * 0.92;
  const x = width * (0.5 + particle.x / depth * 0.5 + 0.02 * Math.sin(time * 0.6 + particle.sway));
  const y = height * (0.5 + particle.y / depth * 0.5 + 0.015 * Math.sin(time * 0.8 + particle.sway * 2));
  const size = sizeBase * (0.1 / depth);
  if (x < -size || x > width + size || y < -size || y > height + size) return null;
  const alpha = style.glyphOpacity * clamp((1 - z) * 4) * clamp(z * 5)
    * (0.6 + 0.4 * Math.min(light, 1.2)) * (1 - depth * 0.5);
  return alpha <= 0.01 ? null : { x, y, size, alpha, rotation: particle.spin * (1 - z), sprite: particle.sprite };
}

export function speckFrame(speck: Speck, style: BackgroundStyle, time: number, width: number, height: number): SpeckFrame {
  const phase = (time / speck.period + speck.phase) % 1;
  const y = style.speckUp ? 1 - phase : phase;
  const x = speck.x + 0.02 * Math.sin(time * 0.5 + speck.wobble);
  const alpha = (0.25 + 0.2 * Math.sin(time * 1.3 + speck.wobble)) * clamp(1 - Math.abs(y - 0.5) * 1.2);
  return { x: x * width, y: y * height, radius: speck.size, alpha };
}

export function figureBox(front: Front, imageWidth: number, imageHeight: number, width: number, height: number) {
  if (!(imageWidth > 0) || !(imageHeight > 0)) throw new RangeError("Figure dimensions must be positive");
  const scale = Math.min(front.h * height / imageHeight, front.maxW * width / imageWidth);
  const w = imageWidth * scale, h = imageHeight * scale;
  return { x: front.at === "br" ? width - w : 0, y: front.at === "tl" ? 0 : height - h, w, h };
}

function sceneCopy(scene: Scene): Scene {
  if (!scene || !Number.isFinite(scene.anchor) || scene.anchor < 0 || scene.anchor > 1 || !Array.isArray(scene.fronts)
    || scene.glyphs !== undefined && (typeof scene.glyphs !== "string" || [...scene.glyphs].length > 8)
    || ["back", "front"].some(key => scene[key as "back" | "front"] !== undefined && typeof scene[key as "back" | "front"] !== "string")
    || scene.fronts.some(front => !front || !["tl", "bl", "br"].includes(front.at)
      || !Number.isFinite(front.h) || !Number.isFinite(front.maxW)
      || ["flipX", "flipY"].some(key => front[key as "flipX" | "flipY"] !== undefined && typeof front[key as "flipX" | "flipY"] !== "boolean"))) {
    throw new TypeError("Invalid background scene");
  }
  return structuredClone(scene);
}

function eased(progress: number, points: number[]): number {
  const [x1, y1, x2, y2] = points;
  const curve = (time: number, first: number, second: number) => 3 * (1 - time) ** 2 * time * first
    + 3 * (1 - time) * time ** 2 * second + time ** 3;
  let lower = 0, upper = 1;
  for (let index = 0; index < 24; index++) {
    const middle = (lower + upper) / 2;
    if (curve(middle, x1, x2) < progress) lower = middle;
    else upper = middle;
  }
  return curve((lower + upper) / 2, y1, y2);
}

const rgba = (colour: string, alpha: number) => `rgba(${[1, 3, 5].map(index => parseInt(colour.slice(index, index + 2), 16)).join(",")},${alpha})`;

export function createBackgroundModule(theme: ThemeHelpers, values: Record<string, unknown> = {}): BackgroundModule {
  const installedSettings = () => parseInstalledSettings(values);
  function backgroundColours(tokens: BackgroundTokens): BackgroundColours {
    const fill = tokens.colour.surface.base;
    const over = (colour: string) => theme.colourOver(colour, fill);
    return { fill,
      glyph: over(theme.extraColour(tokens, "backgroundGlyph") ?? tokens.colour.action.primary),
      glow: over(theme.extraColour(tokens, "backgroundGlow")
        ?? theme.adjustLightness(tokens.colour.action.primary, tokens.scheme === "dark" ? 0.1 : -0.1)),
      speck: over(theme.extraColour(tokens, "backgroundSpeck") ?? tokens.colour.text.primary),
      vignette: tokens.scheme === "dark" ? "#000000" : over(tokens.colour.text.primary),
      vignetteAlpha: tokens.scheme === "dark" ? 0.75 : 0.15 };
  }

  class AnimatedBackground {
    private readonly canvas: HTMLCanvasElement;
    private readonly context: CanvasRenderingContext2D;
    private readonly window: Window & typeof globalThis;
    private readonly document: Document;
    private readonly motion: MediaQueryList;
    private readonly intersection: IntersectionObserver;
    private readonly mutation: MutationObserver;
    private tokens: BackgroundTokens;
    private readonly style: BackgroundStyle;
    private scene: Scene;
    private figures: boolean;
    private colours: BackgroundColours;
    private particles: Particle[] = [];
    private readonly specks = makeSpecks();
    private sprites: HTMLCanvasElement[] = [];
    private back: HTMLImageElement | null = null;
    private front: HTMLImageElement | null = null;
    private images: HTMLImageElement[] = [];
    private imageVersion = 0;
    private requested = false;
    private running = false;
    private destroyed = false;
    private intersecting: boolean;
    private pageHidden = false;
    private elapsed = 0;
    private activeSince = 0;
    private frame: number | undefined;
    private previous: HTMLCanvasElement | null = null;
    private transitionStart = 0;
    private width = 1;
    private height = 1;

    constructor(canvas: HTMLCanvasElement, tokens: BackgroundTokens, options: BackgroundOptions = {}) {
      const context = canvas.getContext("2d");
      const window = canvas.ownerDocument.defaultView;
      if (!context || !window) throw new TypeError("A browser canvas with a two-dimensional drawing context is required");
      this.canvas = canvas;
      this.context = context;
      this.window = window;
      this.document = canvas.ownerDocument;
      this.tokens = structuredClone(tokens);
      this.colours = backgroundColours(this.tokens);
      this.style = backgroundStyle(options.settings ?? installedSettings());
      this.scene = sceneCopy(options.scene ?? { anchor: 0.5, fronts: [] });
      this.figures = options.figures ?? true;
      if (typeof this.figures !== "boolean") throw new TypeError("figures must be a boolean");
      this.motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const bounds = canvas.getBoundingClientRect();
      this.intersecting = bounds.bottom > 0 && bounds.right > 0 && bounds.top < window.innerHeight && bounds.left < window.innerWidth;
      this.intersection = new window.IntersectionObserver(entries => {
        const entry = entries.find(item => item.target === this.canvas);
        if (entry) { this.intersecting = entry.isIntersecting; this.reconcile(); }
      });
      this.mutation = new window.MutationObserver(() => this.reconcile());
      this.intersection.observe(canvas);
      this.mutation.observe(this.document.documentElement, { childList: true, subtree: true });
      this.document.addEventListener("visibilitychange", this.changed);
      window.addEventListener("pagehide", this.hidden);
      window.addEventListener("pageshow", this.shown);
      window.addEventListener("resize", this.resized);
      this.motion.addEventListener("change", this.changed);
      this.makeSprites();
      this.resize();
      this.loadImages();
    }

    start(): void {
      if (this.destroyed) return;
      this.requested = true;
      this.reconcile();
    }

    stop(): void {
      if (this.destroyed) return;
      this.requested = false;
      this.reconcile();
    }

    setTokens(tokens: BackgroundTokens): void {
      if (this.destroyed) return;
      const next = structuredClone(tokens);
      const colours = backgroundColours(next);
      this.beginTransition();
      this.tokens = next;
      this.colours = colours;
      this.makeSprites();
      this.draw();
    }

    setScene(scene: Scene): void {
      if (this.destroyed) return;
      const next = sceneCopy(scene);
      this.beginTransition();
      this.scene = next;
      this.makeSprites();
      this.loadImages();
      this.draw();
    }

    setFigures(figures: boolean): void {
      if (this.destroyed) return;
      if (typeof figures !== "boolean") throw new TypeError("figures must be a boolean");
      this.figures = figures;
      this.draw();
    }

    state(): BackgroundState {
      this.reconcile();
      const reason = this.reason();
      return { running: reason === "running", reason };
    }

    destroy(): void {
      if (this.destroyed) return;
      this.stop();
      this.destroyed = true;
      this.clearImages();
      this.previous = null;
      this.intersection.disconnect();
      this.mutation.disconnect();
      this.document.removeEventListener("visibilitychange", this.changed);
      this.window.removeEventListener("pagehide", this.hidden);
      this.window.removeEventListener("pageshow", this.shown);
      this.window.removeEventListener("resize", this.resized);
      this.motion.removeEventListener("change", this.changed);
    }

    private changed = () => this.reconcile();
    private hidden = () => { this.pageHidden = true; this.reconcile(); };
    private shown = () => { this.pageHidden = false; this.reconcile(); };
    private resized = () => { if (!this.destroyed) this.resize(); };

    private reason(): BackgroundReason {
      if (this.destroyed || !this.requested) return "stopped";
      if (!this.canvas.isConnected) return "detached";
      if (this.document.hidden || this.pageHidden) return "hidden";
      if (!this.intersecting) return "off-screen";
      if (this.motion.matches) return "reduced-motion";
      return "running";
    }

    private time(): number {
      return this.elapsed + (this.running ? Math.max(0, this.window.performance.now() - this.activeSince) : 0);
    }

    private reconcile(): void {
      if (this.destroyed) return;
      const running = this.reason() === "running";
      const redraw = this.motion.matches && this.previous !== null;
      if (redraw) this.previous = null;
      if (running === this.running) {
        if (redraw) this.draw();
        return;
      }
      if (this.running) {
        this.elapsed = this.time();
        if (this.frame !== undefined) this.window.cancelAnimationFrame(this.frame);
        this.frame = undefined;
      } else {
        this.activeSince = this.window.performance.now();
      }
      this.running = running;
      if (this.motion.matches) this.previous = null;
      this.draw();
      if (running) this.schedule();
    }

    private schedule(): void {
      if (!this.running || this.destroyed || this.frame !== undefined) return;
      this.frame = this.window.requestAnimationFrame(() => {
        this.frame = undefined;
        this.reconcile();
        if (!this.running || this.destroyed) return;
        this.draw();
        this.schedule();
      });
    }

    private resize(): void {
      this.width = Math.max(1, this.window.innerWidth);
      this.height = Math.max(1, this.window.innerHeight);
      const ratio = Math.min(2, this.window.devicePixelRatio || 1);
      this.canvas.width = Math.max(1, Math.floor(this.width * ratio));
      this.canvas.height = Math.max(1, Math.floor(this.height * ratio));
      this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.draw();
    }

    private beginTransition(): void {
      if (!this.running || this.motion.matches) { this.previous = null; return; }
      const previous = this.document.createElement("canvas");
      previous.width = this.canvas.width;
      previous.height = this.canvas.height;
      const context = previous.getContext("2d")!;
      context.drawImage(this.canvas, 0, 0);
      this.previous = previous;
      this.transitionStart = this.time();
    }

    private clearImages(): void {
      this.imageVersion++;
      for (const image of this.images) image.onload = image.onerror = null;
      this.images = [];
    }

    private loadImages(): void {
      this.clearImages();
      const version = this.imageVersion;
      this.back = this.front = null;
      const load = (url: string | undefined, target: "back" | "front") => {
        if (!url) return;
        const image = new this.window.Image();
        this.images.push(image);
        image.onload = () => {
          if (this.destroyed || version !== this.imageVersion) return;
          this[target] = image;
          this.draw();
        };
        image.onerror = () => {
          if (!this.destroyed && version === this.imageVersion) this.draw();
        };
        image.src = url;
      };
      load(this.scene.back, "back");
      load(this.scene.front, "front");
    }

    private makeSprites(): void {
      const glyphs = [...(this.scene.glyphs ?? "")];
      this.particles = glyphs.length ? makeParticles(14, glyphs.length) : [];
      this.sprites = glyphs.map(glyph => {
        const canvas = this.document.createElement("canvas");
        canvas.width = canvas.height = 256;
        const context = canvas.getContext("2d")!;
        context.fillStyle = this.colours.glyph;
        context.font = "220px serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(glyph, 128, 140);
        return canvas;
      });
    }

    private draw(): void {
      const context = this.context, width = this.width, height = this.height;
      const colours = this.colours, style = this.style, time = this.time() / 1000;
      context.globalAlpha = 1;
      context.fillStyle = colours.fill;
      context.fillRect(0, 0, width, height);
      if (this.back && this.back.naturalWidth && this.back.naturalHeight) {
        const scale = Math.max(width / this.back.naturalWidth, height / this.back.naturalHeight);
        context.drawImage(this.back, (width - this.back.naturalWidth * scale) / 2,
          (height - this.back.naturalHeight * scale) * this.scene.anchor, this.back.naturalWidth * scale, this.back.naturalHeight * scale);
      }
      const light = flicker(style, time);
      for (const particle of this.particles) {
        const frame = glyphFrame(particle, style, time * style.speed, light, width, height, Math.min(width, 600));
        if (!frame) continue;
        context.save();
        context.globalAlpha = frame.alpha;
        context.translate(frame.x, frame.y);
        context.rotate(frame.rotation * Math.PI / 180);
        context.drawImage(this.sprites[frame.sprite], -frame.size / 2, -frame.size / 2, frame.size, frame.size);
        context.restore();
      }
      for (const speck of this.specks.slice(0, style.specks)) {
        const frame = speckFrame(speck, style, time * style.speed, width, height);
        context.fillStyle = rgba(colours.speck, frame.alpha);
        context.beginPath();
        context.arc(frame.x, frame.y, frame.radius, 0, Math.PI * 2);
        context.fill();
      }
      const y = style.glowFromTop ? -height * 0.1 : height * 1.05;
      const glow = context.createRadialGradient(width / 2, y, 0, width / 2, y, height * 0.9);
      glow.addColorStop(0, rgba(colours.glow, 0.22 * light));
      glow.addColorStop(0.5, rgba(colours.glow, 0.08 * light));
      glow.addColorStop(1, rgba(colours.glow, 0));
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
      const vignette = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.75);
      vignette.addColorStop(0, rgba(colours.vignette, 0));
      vignette.addColorStop(1, rgba(colours.vignette, colours.vignetteAlpha));
      context.fillStyle = vignette;
      context.fillRect(0, 0, width, height);
      if (this.front && this.front.naturalWidth && this.front.naturalHeight && this.figures) {
        for (const front of this.scene.fronts) {
          const box = figureBox(front, this.front.naturalWidth, this.front.naturalHeight, width, height);
          context.save();
          context.translate(box.x + box.w / 2, box.y + box.h / 2);
          context.scale(front.flipX ? -1 : 1, front.flipY ? -1 : 1);
          context.drawImage(this.front, -box.w / 2, -box.h / 2, box.w, box.h);
          context.restore();
        }
      }
      if (this.previous) {
        const duration = this.tokens.motion.duration.long;
        const progress = duration > 0 ? clamp((this.time() - this.transitionStart) / duration) : 1;
        if (progress === 1 || this.motion.matches) this.previous = null;
        else {
          context.save();
          context.globalAlpha = 1 - eased(progress, this.tokens.motion.easing.standard);
          context.drawImage(this.previous, 0, 0, width, height);
          context.restore();
        }
      }
    }
  }

  return { installedSettings, backgroundStyle, backgroundColours, makeParticles, makeSpecks, flicker, glyphFrame,
    speckFrame, figureBox, AnimatedBackground, BackgroundError };
}
