// The winnowing field in the hero: the tagline drawn as a picture. A few thousand points
// drift from left to right and meet three screens. At each screen most fall away and
// fade; the ones that pass grow brighter; a handful arrive at the right.
//
// It is decoration. The canvas is hidden from assistive technology and the words that
// explain it are an ordinary list in the page. It makes no request and reads nothing
// about the visitor. WebGL is drawn with OGL (self-hosted in ../vendor/ogl.js). Where
// WebGL is missing, or the visitor asks for reduced motion, one still frame is drawn
// and nothing runs afterwards. The loop also stops whenever the hero is off screen or
// the tab is hidden.
import { animate } from "../vendor/motion.js";
import { Geometry, Mesh, Program, Renderer } from "../vendor/ogl.js";

const VERTEX = `
attribute vec4 seed;
uniform float uTime;
uniform float uIntro;
uniform float uDpr;
uniform vec3 uScreens;   // x of the three screens, 0..1 across the canvas
uniform vec2 uBand;      // top and bottom of the stream, 0..1 down the canvas
uniform vec2 uFade;      // the stream is dimmer left of this range, under the headline
uniform vec4 uEnd;       // centre x, centre y, width, height of where the last few gather
uniform vec2 uPointer;
varying float vAlpha;
varying float vHeat;

void main() {
  float speed = mix(0.045, 0.085, seed.y);
  float p = fract(seed.x + uTime * speed);
  // How many screens this point gets through: most stop at the first.
  float level = seed.z < 0.006 ? 3.0 : (seed.z < 0.085 ? 2.0 : (seed.z < 0.36 ? 1.0 : 0.0));
  float x = mix(-0.03, 1.05, p);
  float height = uBand.y - uBand.x;
  float y = mix(uBand.x, uBand.y, seed.w);
  y += sin(uTime * 0.5 + seed.x * 40.0) * 0.012 * height;

  float stopX = level < 0.5 ? uScreens.x : (level < 1.5 ? uScreens.y : (level < 2.5 ? uScreens.z : 2.0));
  float past = max(0.0, x - stopX);
  // Falling away after the screen that stops it.
  y += (past * past * 16.0 + past * 1.2) * height * (0.5 + seed.y);
  float px = x - past * 0.5;
  float alpha = 1.0 - smoothstep(0.0, 0.19, past);

  float crossed = step(uScreens.x, x) + step(uScreens.y, x) + step(uScreens.z, x);
  float passed = min(level, crossed);

  // The few that pass every screen gather at the right and fade as they arrive.
  if (level > 2.5) {
    float k = smoothstep(uScreens.z, 1.0, x);
    vec2 target = vec2(uEnd.x + (seed.x - 0.5) * uEnd.z, uEnd.y + (seed.w - 0.5) * uEnd.w);
    px = mix(px, target.x, k);
    y = mix(y, target.y, k);
    alpha *= 1.0 - smoothstep(0.9, 1.0, p);
  }

  alpha *= smoothstep(0.0, 0.05, p);
  alpha *= mix(0.14, 1.0, smoothstep(uFade.x, uFade.y, px));
  alpha *= mix(0.42, 1.0, passed / 3.0);
  alpha *= uIntro;

  px += uPointer.x * 0.006 * (seed.w - 0.5);
  y += uPointer.y * 0.02 * (seed.y - 0.5) * height;

  vAlpha = alpha;
  vHeat = passed / 3.0;
  gl_Position = vec4(px * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  gl_PointSize = (2.5 + passed * 1.3 + seed.y * 0.9) * uDpr;
}
`;

const FRAGMENT = `
precision highp float;
varying float vAlpha;
varying float vHeat;

void main() {
  float d = length(gl_PointCoord - 0.5);
  float disc = smoothstep(0.5, 0.32, d);
  vec3 cold = vec3(0.60, 0.64, 0.76);
  vec3 hot = vec3(0.90, 0.93, 0.98);
  gl_FragColor = vec4(mix(cold, hot, vHeat), 1.0) * (disc * vAlpha);
}
`;

/**
 * Draws the field into the hero's canvas and keeps it in step with the page's layout.
 */
class WinnowingField {
  static STILL_TIME = 41.5;

  constructor(canvas) {
    this.canvas = canvas;
    this.hero = canvas.closest(".hero");
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.intro = { value: 0 };
    this.visible = true;
    this.frame = 0;
    this.started = performance.now();
  }

  /**
   * Where the screens, the stream and the gathering place are, as fractions of the
   * canvas. Read from the page, so the picture follows the layout at every width.
   */
  layout() {
    // The canvas fills the hero, so the hero's box is the canvas's box.
    const box = this.hero.getBoundingClientRect();
    const width = Math.max(1, box.width);
    const height = Math.max(1, box.height);
    const screens = [];
    for (const screen of this.hero.querySelectorAll(".screen")) {
      const rect = screen.getBoundingClientRect();
      screens.push((rect.left + rect.width / 2 - box.left) / width);
    }
    const band = this.hero.querySelector(".screens").getBoundingClientRect();
    const top = (band.top - box.top) / height;
    const bottom = (band.bottom - box.top) / height;
    const copy = this.hero.querySelector(".hero-copy").getBoundingClientRect();
    // Beside the headline on wide screens, the stream is dimmed under the words. When
    // the headline sits above the stream, nothing needs dimming.
    const beside = copy.bottom > band.top + 40 && copy.right < box.right - 80;
    const edge = (copy.right - box.left) / width;
    const last = screens[2] ?? 0.75;
    // The last few gather where the small group of points is drawn.
    const group = this.hero.querySelector(".constellation").getBoundingClientRect();
    return {
      width: width,
      height: height,
      screens: [screens[0] ?? 0.51, screens[1] ?? 0.63, last],
      band: [top + (bottom - top) * 0.1, bottom - (bottom - top) * 0.1],
      fade: beside ? [edge - 0.08, edge + 0.03] : [-1, -0.5],
      end: [(group.left + group.width / 2 - box.left) / width, (group.top + group.height / 2 - box.top) / height, (group.width / width) * 0.7, (group.height / height) * 0.6],
      count: width > 900 ? 2600 : 1300,
    };
  }

  static seeds(count) {
    // A small fixed generator, so the still frame is the same picture every time.
    let state = 20261206;
    const next = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const data = new Float32Array(count * 4);
    for (let index = 0; index < data.length; index += 1) {
      data[index] = next();
    }
    return data;
  }

  start() {
    let ok = false;
    try {
      ok = this.startWebgl();
    } catch {
      ok = false;
    }
    if (!ok) {
      this.drawStill();
      window.addEventListener("resize", () => this.drawStill());
      return;
    }
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(this.hero);
    this.resize();
    if (this.reduce.matches) {
      this.intro.value = 1;
      this.render(WinnowingField.STILL_TIME);
      return;
    }
    animate(0, 1, { duration: 1.8, delay: 0.25, ease: "easeOut", onUpdate: (value) => { this.intro.value = value; } });
    new IntersectionObserver((entries) => {
      this.visible = entries[0].isIntersecting;
      this.loop();
    }).observe(this.hero);
    document.addEventListener("visibilitychange", () => this.loop());
    this.hero.addEventListener("pointermove", (event) => {
      const box = this.hero.getBoundingClientRect();
      this.pointer.tx = ((event.clientX - box.left) / box.width) * 2 - 1;
      this.pointer.ty = ((event.clientY - box.top) / box.height) * 2 - 1;
    });
    this.hero.addEventListener("pointerleave", () => {
      this.pointer.tx = 0;
      this.pointer.ty = 0;
    });
    this.reduce.addEventListener("change", () => this.loop());
    this.loop();
  }

  startWebgl() {
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) {
      return false;
    }
    this.renderer = new Renderer({ canvas: this.canvas, alpha: true, antialias: false, depth: false, dpr: this.dpr });
    const gl = this.renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    this.canvas.style.width = "";
    this.canvas.style.height = "";
    const shape = this.layout();
    this.count = shape.count;
    this.program = new Program(gl, {
      vertex: VERTEX,
      fragment: FRAGMENT,
      transparent: true,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uIntro: { value: 0 },
        uDpr: { value: this.dpr },
        uScreens: { value: shape.screens },
        uBand: { value: shape.band },
        uFade: { value: shape.fade },
        uEnd: { value: shape.end },
        uPointer: { value: [0, 0] },
      },
    });
    // Light adds up where points overlap, which is what makes the survivors glow.
    this.program.setBlendFunc(gl.ONE, gl.ONE);
    const geometry = new Geometry(gl, { seed: { size: 4, data: WinnowingField.seeds(this.count) } });
    this.mesh = new Mesh(gl, { mode: gl.POINTS, geometry: geometry, program: this.program });
    return true;
  }

  resize() {
    const shape = this.layout();
    this.renderer.setSize(shape.width, shape.height);
    // The renderer writes a pixel size on the element; the stylesheet's 100% should rule.
    this.canvas.style.width = "";
    this.canvas.style.height = "";
    const uniforms = this.program.uniforms;
    uniforms.uScreens.value = shape.screens;
    uniforms.uBand.value = shape.band;
    uniforms.uFade.value = shape.fade;
    uniforms.uEnd.value = shape.end;
    if (this.reduce.matches || !this.running()) {
      this.render(this.reduce.matches ? WinnowingField.STILL_TIME : this.time());
    }
  }

  time() {
    return (performance.now() - this.started) / 1000 + WinnowingField.STILL_TIME;
  }

  running() {
    return this.visible && !document.hidden && !this.reduce.matches;
  }

  render(time) {
    const uniforms = this.program.uniforms;
    uniforms.uTime.value = time;
    uniforms.uIntro.value = this.intro.value;
    uniforms.uPointer.value = [this.pointer.x, this.pointer.y];
    this.renderer.render({ scene: this.mesh });
  }

  loop() {
    cancelAnimationFrame(this.frame);
    if (!this.running()) {
      return;
    }
    const tick = () => {
      this.pointer.x += (this.pointer.tx - this.pointer.x) * 0.05;
      this.pointer.y += (this.pointer.ty - this.pointer.y) * 0.05;
      this.render(this.time());
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /**
   * One still frame on a plain 2D canvas, for browsers without WebGL. It follows the
   * same rules as the shader, at one fixed moment.
   */
  drawStill() {
    const shape = this.layout();
    const context = this.canvas.getContext("2d");
    if (!context) {
      return;
    }
    this.canvas.width = Math.round(shape.width * this.dpr);
    this.canvas.height = Math.round(shape.height * this.dpr);
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    context.clearRect(0, 0, shape.width, shape.height);
    context.globalCompositeOperation = "lighter";
    const seeds = WinnowingField.seeds(shape.count);
    const smooth = (from, to, value) => {
      const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
      return t * t * (3 - 2 * t);
    };
    const bandHeight = shape.band[1] - shape.band[0];
    for (let index = 0; index < shape.count; index += 1) {
      const [sx, sy, sz, sw] = seeds.subarray(index * 4, index * 4 + 4);
      const p = (sx + WinnowingField.STILL_TIME * (0.045 + 0.04 * sy)) % 1;
      const level = sz < 0.006 ? 3 : (sz < 0.085 ? 2 : (sz < 0.36 ? 1 : 0));
      const x = -0.03 + 1.08 * p;
      let y = shape.band[0] + bandHeight * sw;
      const stopX = level < 3 ? shape.screens[level] : 2;
      const past = Math.max(0, x - stopX);
      y += (past * past * 16 + past * 1.2) * bandHeight * (0.5 + sy);
      let px = x - past * 0.5;
      let alpha = 1 - smooth(0, 0.19, past);
      const crossed = shape.screens.filter((screen) => x >= screen).length;
      const passed = Math.min(level, crossed);
      if (level === 3) {
        const k = smooth(shape.screens[2], 1, x);
        px += (shape.end[0] + (sx - 0.5) * shape.end[2] - px) * k;
        y += (shape.end[1] + (sw - 0.5) * shape.end[3] - y) * k;
      }
      alpha *= smooth(0, 0.05, p) * (0.14 + 0.86 * smooth(shape.fade[0], shape.fade[1], px)) * (0.42 + 0.58 * (passed / 3));
      if (alpha < 0.02) {
        continue;
      }
      const heat = passed / 3;
      const radius = (2.2 + passed * 1.2 + sy * 0.8) / 2;
      context.fillStyle = `rgba(${Math.round(153 + 77 * heat)}, ${Math.round(163 + 74 * heat)}, ${Math.round(194 + 56 * heat)}, ${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(px * shape.width, y * shape.height, radius, 0, Math.PI * 2);
      context.fill();
    }
  }
}

const canvas = document.querySelector("#field");
if (canvas) {
  new WinnowingField(canvas).start();
}
