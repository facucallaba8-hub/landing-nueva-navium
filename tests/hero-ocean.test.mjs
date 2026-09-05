import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../js/hero-ocean.js", import.meta.url), "utf8");

// Exercise lifecycle behavior without depending on a GPU in the test runner.
function setup({ reduced = false, supported = true, textureError = false } = {}) {
  const events = (extra = {}) => ({
    ...extra,
    listeners: {},
    addEventListener(name, fn) { this.listeners[name] = fn; },
    emit(name) { this.listeners[name]?.(); },
  });
  const pending = new Map();
  const classes = new Set();
  const draws = [];
  let nextFrame = 0;
  let intersection;
  let time = 0;
  const gl = new Proxy({
    NO_ERROR: 0,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getParameter: () => 4096,
    getError: () => textureError ? 1282 : 0,
    uniform1f: (_, value) => { time = value; },
    drawArrays: () => draws.push(time),
  }, { get: (target, key) => key in target ? target[key] : () => ({}) });
  const canvas = events({
    dataset: { image: "photo.jpg" },
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    closest: () => ({}),
    getContext: () => supported ? gl : null,
    getBoundingClientRect: () => ({ width: 1440, height: 820 }),
  });
  const button = events({ hidden: true });
  const preference = events({ matches: reduced });
  const document = events({
    hidden: false,
    querySelector: (selector) => selector.includes("toggle") ? button : canvas,
    createElement: () => ({ getContext: () => ({ drawImage() {} }) }),
  });
  class ResizeObserver { observe() {} disconnect() {} }
  class IntersectionObserver {
    constructor(callback) { intersection = callback; }
    observe() {} disconnect() {}
  }
  const window = events({
    matchMedia: () => preference,
    devicePixelRatio: 2,
    ResizeObserver,
    IntersectionObserver,
  });
  vm.runInNewContext(source, {
    document, window, ResizeObserver, IntersectionObserver,
    Image: class {
      naturalWidth = 5438;
      naturalHeight = 3625;
      set src(_) { this.onload(); }
    },
    requestAnimationFrame: (fn) => { pending.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame: (id) => pending.delete(id),
  });
  return {
    pending, button, canvas, classes, preference, document, draws,
    visible: (value) => intersection([{ isIntersecting: value }]),
    step(now) {
      const scheduled = [...pending.values()];
      pending.clear();
      scheduled.forEach((fn) => fn(now));
    },
  };
}

test("the pause control stops motion and resumes from the same time", () => {
  const app = setup();
  app.step(10);
  app.step(50);
  assert.ok(app.draws.at(-1) > 0);
  app.button.emit("click");
  assert.equal(app.pending.size, 0);
  assert.equal(app.button.textContent, "Reproducir animación");
  const lastTime = app.draws.at(-1);
  app.button.emit("click");
  app.step(10000);
  assert.equal(app.draws.at(-1), lastTime);
  app.step(10040);
  assert.ok(app.draws.at(-1) > lastTime);
  assert.ok(app.draws.at(-1) < lastTime + 0.1);
});

test("offscreen or hidden heroes stop rendering, and manual pause persists", () => {
  const app = setup();
  app.visible(false);
  assert.equal(app.pending.size, 0);
  app.visible(true);
  assert.equal(app.pending.size, 1);
  app.document.hidden = true;
  app.document.emit("visibilitychange");
  assert.equal(app.pending.size, 0);
  app.document.hidden = false;
  app.document.emit("visibilitychange");
  app.button.emit("click");
  app.visible(false);
  app.visible(true);
  assert.equal(app.pending.size, 0);
});

test("reduced motion prevents autoplay and responds to preference changes", () => {
  const app = setup({ reduced: true });
  assert.equal(app.pending.size, 0);
  assert.equal(app.button.hidden, true);
  app.preference.matches = false;
  app.preference.emit("change");
  assert.equal(app.pending.size, 1);
  app.preference.matches = true;
  app.preference.emit("change");
  assert.equal(app.pending.size, 0);
});

test("unsupported graphics, texture failure and context loss keep the photograph fallback", () => {
  for (const options of [{ supported: false }, { textureError: true }]) {
    const app = setup(options);
    assert.equal(app.pending.size, 0);
    assert.equal(app.button.hidden, true);
    assert.equal(app.classes.has("is-ready"), false);
  }
  const app = setup();
  app.canvas.emit("webglcontextlost");
  assert.equal(app.pending.size, 0);
  assert.equal(app.classes.has("is-ready"), false);
  assert.equal(app.button.hidden, true);
});
