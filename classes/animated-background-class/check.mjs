import { readFileSync } from "node:fs";
import { assert, load } from "./runtime.mjs";
import { backgroundColours } from "./consumers.mjs";
import "./theme-double.mjs";

const candidate = await load("web/index.ts");
const tokens = JSON.parse(readFileSync(new URL("./fixtures/tokens.json", import.meta.url), "utf8"));
let checks = 0;
const close = (actual, expected) => {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected)) {
    if (typeof value === "number") assert.ok(Math.abs(actual[key] - value) <= 1e-10 * Math.max(1, Math.abs(value)), key);
    else assert.equal(actual[key], value, key);
    checks++;
  }
};
for (const style of ["rising", "settling"]) for (const density of [0, 1, 50, 100, 150]) for (const speed of [1, 100, 200]) {
  close(candidate.backgroundStyle({ style, density, speed }), {
    glowFromTop: style === "settling", speckUp: style === "rising", speed: speed / 100,
    glyphOpacity: 0.2 + 0.003 * density, specks: Math.floor(0.8 * density + 0.5),
  });
}
for (const [name, value] of [["style", "invalid"], ["density", -1], ["density", 151], ["density", 1.5], ["speed", 0], ["speed", 201]]) {
  let error;
  try { candidate.backgroundStyle({ style: "rising", density: 100, speed: 100, [name]: value }); }
  catch (caught) { error = caught; }
  assert.equal(error?.name, "InvalidSettings");
  assert.equal(error?.code, 1);
  assert.deepEqual(error?.data, { name, value });
  checks += 3;
}
const settings = candidate.installedSettings();
assert.ok(["rising", "settling"].includes(settings.style));
assert.ok(Number.isInteger(settings.density) && settings.density >= 0 && settings.density <= 150);
assert.ok(Number.isInteger(settings.speed) && settings.speed >= 1 && settings.speed <= 200);
for (const token of tokens) {
  const original = structuredClone(token);
  assert.deepEqual(candidate.backgroundColours(token), backgroundColours(token));
  assert.deepEqual(token, original);
  checks += 2;
}
for (const count of [0, 1, 14, 120]) {
  const particles = candidate.makeParticles(count, 7), specks = candidate.makeSpecks(count);
  assert.equal(particles.length, count);
  assert.equal(specks.length, count);
  assert.deepEqual(candidate.makeParticles(count, 7), particles);
  assert.deepEqual(candidate.makeSpecks(count), specks);
  for (const particle of particles) {
    assert.ok(Object.values(particle).every(Number.isFinite));
    assert.ok(particle.period > 0 && Number.isInteger(particle.sprite) && particle.sprite >= 0 && particle.sprite < 7);
  }
  for (const speck of specks) assert.ok(Object.values(speck).every(Number.isFinite) && speck.period > 0);
  checks += 4;
}
const particle = { x: 0.3, y: -0.2, period: 19, phase: 0.23, spin: 7, sway: 0.63, sprite: 2 };
const speck = { x: 0.4, phase: 0.37, period: 23, size: 2.8, wobble: 1.3 };
const clamp = value => Math.min(1, Math.max(0, value));
for (const name of ["rising", "settling"]) {
  const style = candidate.backgroundStyle({ style: name, density: 100, speed: 100 });
  for (const time of [0, 1.25, 99]) for (const [width, height] of [[320, 640], [1920, 1080]]) {
    const light = name === "settling" ? 0.75 + 0.1 * Math.sin(time * 0.7)
      : 0.6 + 0.2 * Math.sin(time * 1.3) * Math.sin(time * 0.7);
    assert.ok(Math.abs(candidate.flicker(style, time) - light) < 1e-12);
    const z = 1 - ((time / particle.period + particle.phase) % 1), depth = 0.08 + z * 0.92;
    const size = width * 0.75 * (0.1 / depth);
    const x = width * (0.5 + particle.x / depth * 0.5 + 0.02 * Math.sin(time * 0.6 + particle.sway));
    const y = height * (0.5 + particle.y / depth * 0.5 + 0.015 * Math.sin(time * 0.8 + particle.sway * 2));
    const alpha = style.glyphOpacity * clamp((1 - z) * 4) * clamp(z * 5)
      * (0.6 + 0.4 * Math.min(light, 1.2)) * (1 - depth * 0.5);
    const frame = candidate.glyphFrame(particle, style, time, light, width, height, width * 0.75);
    if (x < -size || x > width + size || y < -size || y > height + size || alpha <= 0.01) assert.equal(frame, null);
    else close(frame, { x, y, size, alpha, rotation: particle.spin * (1 - z), sprite: particle.sprite });
    const phase = (time / speck.period + speck.phase) % 1, sy = style.speckUp ? 1 - phase : phase;
    close(candidate.speckFrame(speck, style, time, width, height), {
      x: (speck.x + 0.02 * Math.sin(time * 0.5 + speck.wobble)) * width, y: sy * height, radius: speck.size,
      alpha: (0.25 + 0.2 * Math.sin(time * 1.3 + speck.wobble)) * clamp(1 - Math.abs(sy - 0.5) * 1.2),
    });
    checks++;
  }
}
for (const at of ["tl", "bl", "br"]) {
  const scale = Math.min(0.6 * 640 / 240, 0.4 * 320 / 120), w = 120 * scale, h = 240 * scale;
  close(candidate.figureBox({ at, h: 0.6, maxW: 0.4 }, 120, 240, 320, 640),
    { x: at === "br" ? 320 - w : 0, y: at === "tl" ? 0 : 640 - h, w, h });
}
assert.equal(typeof candidate.AnimatedBackground, "function");
console.log(`${checks} independent background assertions passed`);
