import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { backgroundStyle, createBackgroundModule, figureBox, flicker, glyphFrame, makeParticles, makeSpecks,
  parseInstalledSettings, speckFrame } from "../implementation/web/runtime.ts";
import type { BackgroundTokens } from "../implementation/web/runtime.ts";
import * as original from "./original/background.ts";
import * as reference from "./reference/checks/reference.mjs";
import { backgroundColours as expectedColours } from "./reference/checks/consumers.mjs";

const helpers = {
  extraColour: reference.extraColour,
  colourOver: (colour: string, ground: string) => reference.hexOf(reference.over(colour, ground)),
  adjustLightness: (colour: string, delta: number) => reference.hexOf(reference.adjustLightness(colour, delta)),
};
const module = createBackgroundModule(helpers);
const look = (name = "daylight") => reference.resolveChecked(JSON.parse(readFileSync(
  new URL(`./reference/examples/${name}.tokens.json`, import.meta.url), "utf8"))) as BackgroundTokens;

class Target extends EventTarget {
  listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    super.addEventListener(type, callback, options);
    if (callback) {
      const set = this.listeners.get(type) ?? new Set();
      set.add(callback);
      this.listeners.set(type, set);
    }
  }
  override removeEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    super.removeEventListener(type, callback, options);
    if (callback) this.listeners.get(type)?.delete(callback);
  }
  count() { return [...this.listeners.values()].reduce((sum, callbacks) => sum + callbacks.size, 0); }
}

function browser() {
  let time = 0, identifier = 0, canvasId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const context = () => {
    const calls: unknown[][] = [];
    return { calls, globalAlpha: 1, fillStyle: "", font: "", textAlign: "", textBaseline: "",
      fillRect(...args: unknown[]) { calls.push(["fillRect", this.fillStyle, ...args]); },
      setTransform(...args: unknown[]) { calls.push(["setTransform", ...args]); },
      fillText(...args: unknown[]) { calls.push(["fillText", ...args]); },
      drawImage(source: { id?: number }, ...args: unknown[]) { calls.push(["image", source.id, ...args]); },
      translate(...args: unknown[]) { calls.push(["translate", ...args]); },
      rotate(...args: unknown[]) { calls.push(["rotate", ...args]); },
      scale(...args: unknown[]) { calls.push(["scale", ...args]); },
      save() {}, restore() {}, beginPath() {}, fill() {},
      arc(...args: unknown[]) { calls.push(["arc", ...args]); },
      createRadialGradient(...args: unknown[]) {
        calls.push(["gradient", ...args]);
        return { addColorStop(...stop: unknown[]) { calls.push(["stop", ...stop]); } };
      },
    };
  };
  class Canvas {
    id = ++canvasId;
    ownerDocument: unknown = document;
    isConnected = true;
    width = 1280;
    height = 800;
    context = context();
    getContext() { return this.context; }
    getBoundingClientRect() { return { top: 0, left: 0, right: 1280, bottom: 800 }; }
  }
  class Observer {
    disconnected = false;
    target: unknown;
    readonly callback: (entries: unknown[]) => void;
    constructor(callback: (entries: unknown[]) => void) { this.callback = callback; observers.push(this); }
    observe(target: unknown) { this.target = target; }
    disconnect() { this.disconnected = true; }
    fire(value: unknown = []) { if (!this.disconnected) this.callback(value as unknown[]); }
  }
  class Image {
    id = ++canvasId;
    src = "";
    naturalWidth = 100;
    naturalHeight = 200;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() { images.push(this); }
  }
  const observers: Observer[] = [], images: Image[] = [];
  const window = new Target() as Target & Record<string, any>;
  const document = new Target() as Target & Record<string, any>;
  const motion = new Target() as Target & { matches: boolean };
  motion.matches = false;
  Object.assign(window, { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 2,
    performance: { now: () => time }, matchMedia: () => motion, Image,
    IntersectionObserver: Observer, MutationObserver: Observer,
    requestAnimationFrame(callback: FrameRequestCallback) { frames.set(++identifier, callback); return identifier; },
    cancelAnimationFrame(id: number) { frames.delete(id); },
  });
  Object.assign(document, { defaultView: window, hidden: false, documentElement: {},
    createElement(tag: string) { assert.equal(tag, "canvas"); return new Canvas(); },
  });
  const canvas = new Canvas();
  function advance(milliseconds: number) {
    time += milliseconds;
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(time);
    }
  }
  return { window, document, motion, canvas, observers, images, frames, advance,
    canvasArgument: canvas as unknown as HTMLCanvasElement };
}

test("settings have checked defaults and preserve refused values", () => {
  assert.deepEqual(parseInstalledSettings(), { style: "rising", density: 100, speed: 100 });
  assert.deepEqual(parseInstalledSettings({ style: "{{style}}", density: "{{density}}", speed: "{{speed}}" }),
    parseInstalledSettings());
  assert.deepEqual(parseInstalledSettings({ style: "settling", density: "150", speed: "1" }),
    { style: "settling", density: 150, speed: 1 });
  for (const [name, value] of [["style", "missing"], ["density", 151], ["density", -1], ["density", "1.5"],
    ["density", true], ["speed", 0], ["speed", 201], ["speed", NaN]] as const) {
    assert.throws(() => parseInstalledSettings({ [name]: value }), error => {
      assert.equal((error as Error).name, "InvalidSettings");
      assert.equal((error as any).code, 1);
      assert.deepEqual((error as any).data, { name, value });
      return true;
    });
  }
  for (const style of ["rising", "settling"] as const) {
    for (const density of [0, 100, 150]) {
      assert.deepEqual(backgroundStyle({ style, density, speed: 125 }), {
        glowFromTop: style === "settling", speckUp: style === "rising", speed: 1.25,
        glyphOpacity: 0.2 + 0.003 * density, specks: Math.round(0.8 * density),
      });
    }
  }
});

test("drawing maths and seeded positions preserve the extracted implementation", () => {
  assert.deepEqual(makeParticles(), original.makeParticles());
  assert.deepEqual(makeSpecks(), original.makeSpecks());
  assert.deepEqual(makeParticles(0), []);
  assert.deepEqual(makeSpecks(0), []);
  for (const settings of [{ style: "rising", density: 100, speed: 100 }, { style: "settling", density: 150, speed: 70 }] as const) {
    const style = backgroundStyle(settings), prior = { ...style, suitAlpha: style.glyphOpacity } as any;
    for (const time of [0, 0.1, 1, 13, 30, 200]) {
      assert.equal(flicker(style, time), original.flicker(prior, time));
      for (const particle of makeParticles()) {
        assert.deepEqual(glyphFrame(particle, style, time, 0.7, 1280, 800), original.glyphFrame(particle, prior, time, 0.7, 1280, 800));
      }
      for (const speck of makeSpecks(12)) {
        assert.deepEqual(speckFrame(speck, style, time, 1280, 800), original.speckFrame(speck, prior, time, 1280, 800));
      }
    }
  }
  for (const at of ["tl", "bl", "br"] as const) {
    const front = { at, h: 0.8, maxW: 0.4 };
    assert.deepEqual(figureBox(front, 300, 500, 1280, 800), original.figureBox(front, 300, 500, 1280, 800));
  }
  for (const call of [() => makeParticles(-1), () => makeParticles(1, 0), () => makeSpecks(0.5), () => figureBox({ at: "tl", h: 1, maxW: 1 }, 0, 1, 1, 1)]) {
    assert.throws(call, RangeError);
  }
});

test("each look and a core-only look derive the background colours independently", () => {
  for (const name of ["night", "contrast-night", "daylight", "noir", "ivory", "sage"]) {
    const file = JSON.parse(readFileSync(new URL(`./reference/examples/${name}.tokens.json`, import.meta.url), "utf8"));
    for (const coreOnly of [false, true]) {
      const copy = structuredClone(file);
      if (coreOnly) {
        for (const path of reference.OPTIONAL) { const [group, role] = path.split("."); delete copy.colour[group][role]; }
        delete copy.colour.extra;
      }
      const tokens = reference.resolveChecked(copy);
      assert.deepEqual(module.backgroundColours(tokens), expectedColours(tokens));
    }
  }
});

test("construction draws a still frame and start/stop keep one animation and a paused clock", () => {
  const page = browser();
  const background = new module.AnimatedBackground(page.canvasArgument, look(), { scene: { anchor: 0.5, fronts: [], glyphs: "AB" } });
  assert.ok(page.canvas.context.calls.some(call => call[0] === "fillRect"));
  assert.deepEqual(background.state(), { running: false, reason: "stopped" });
  assert.equal(page.frames.size, 0);
  background.start();
  background.start();
  assert.equal(page.frames.size, 1);
  page.advance(1000);
  background.stop();
  assert.equal(page.frames.size, 0);
  const frame = structuredClone(page.canvas.context.calls.filter(call => call[0] === "arc").slice(-80));
  page.advance(100000);
  page.canvas.context.calls.length = 0;
  background.start();
  assert.deepEqual(page.canvas.context.calls.filter(call => call[0] === "arc"), frame);
  assert.equal(page.frames.size, 1);
  background.destroy();
  background.start();
  background.destroy();
  assert.equal(page.frames.size, 0);
  assert.deepEqual(background.state(), { running: false, reason: "stopped" });
});

test("hidden, off-screen, detached, page-hidden and reduced-motion states pause and resume", () => {
  const page = browser();
  const background = new module.AnimatedBackground(page.canvasArgument, look());
  background.start();
  const cases = [
    { reason: "hidden", change: (value: boolean) => { page.document.hidden = value; page.document.dispatchEvent(new Event("visibilitychange")); } },
    { reason: "off-screen", change: (value: boolean) => page.observers[0].fire([{ target: page.canvas, isIntersecting: !value }]) },
    { reason: "detached", change: (value: boolean) => { page.canvas.isConnected = !value; page.observers[1].fire(); } },
    { reason: "hidden", change: (value: boolean) => page.window.dispatchEvent(new Event(value ? "pagehide" : "pageshow")) },
    { reason: "reduced-motion", change: (value: boolean) => { page.motion.matches = value; page.motion.dispatchEvent(new Event("change")); } },
  ];
  for (const item of cases) {
    item.change(true);
    assert.deepEqual(background.state(), { running: false, reason: item.reason });
    assert.equal(page.frames.size, 0);
    page.advance(10000);
    item.change(false);
    assert.deepEqual(background.state(), { running: true, reason: "running" });
    assert.equal(page.frames.size, 1);
  }
  background.destroy();
  assert.ok(page.observers.every(observer => observer.disconnected));
  assert.equal(page.window.count(), 0);
  assert.equal(page.document.count(), 0);
  assert.equal(page.motion.count(), 0);
});

test("look changes redraw stopped frames, fade running ones and settle under reduced motion", () => {
  const page = browser();
  const background = new module.AnimatedBackground(page.canvasArgument, look());
  background.setTokens(look("night"));
  assert.equal(page.frames.size, 0);
  assert.ok(page.canvas.context.calls.some(call => call[0] === "fillRect" && call[1] === look("night").colour.surface.base));
  background.start();
  background.setTokens(look());
  assert.ok(page.canvas.context.calls.some(call => call[0] === "image"));
  page.observers[0].fire([{ target: page.canvas, isIntersecting: false }]);
  const before = page.canvas.context.calls.length;
  page.motion.matches = true;
  page.motion.dispatchEvent(new Event("change"));
  assert.ok(page.canvas.context.calls.length > before);
  page.canvas.context.calls.length = 0;
  background.setTokens(look("night"));
  assert.ok(!page.canvas.context.calls.some(call => call[0] === "image"));
  background.destroy();
});

test("late images redraw still frames, obsolete image loads cannot change the scene, and destroy keeps owner listeners", () => {
  const page = browser();
  let ownerResizes = 0;
  page.window.addEventListener("resize", () => ownerResizes++);
  const scene = { anchor: 0.5, fronts: [], back: "/first.png", glyphs: "ABCDEFGH" };
  const background = new module.AnimatedBackground(page.canvasArgument, look(), { scene });
  const obsolete = page.images[0].onload!;
  background.setScene({ ...scene, back: "/second.png" });
  page.canvas.context.calls.length = 0;
  obsolete();
  assert.equal(page.canvas.context.calls.length, 0);
  page.images[1].onload!();
  assert.ok(page.canvas.context.calls.some(call => call[0] === "image"));
  assert.throws(() => background.setScene({ anchor: 0.5, fronts: [], glyphs: "123456789" }));
  background.destroy();
  const before = page.canvas.context.calls.length;
  page.window.dispatchEvent(new Event("resize"));
  assert.equal(ownerResizes, 1);
  assert.equal(page.canvas.context.calls.length, before);
  assert.equal(page.window.count(), 1);
  assert.ok(page.images.every(image => image.onload === null && image.onerror === null));
});
