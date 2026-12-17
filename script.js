// A spiral galaxy set in type, seen aslant as a telescope shows one, turning
// half round in a twenty-second loop that runs on without a seam. Each cell of
// a grid is a character of JetBrains Mono picked for how much light falls on
// it and set in one of a few colours, with a soft glow over it all, as a
// screen gives off. The frame is wide, as a video for X or YouTube, and as
// large as the window allows; the grid is laid out on its shorter side, so the
// picture is the same at any size, only finer. It plays at thirty frames a
// second while it can be seen, and holds still for those who ask for less
// motion.

// --- chance and noise, the same every time for the same numbers

const TAU = Math.PI * 2;
const frac = (v) => v - Math.floor(v);

// a number from 0 to 1 for a whole number, the same every time
const hash = (n) => {
  let t = (n * 0x9e3779b9) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
  t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
  return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
};
const hash2 = (x, y, seed) => hash((x * 73856093) ^ (y * 19349663) ^ (seed * 83492791));

// a run of numbers from 0 to 1 from a seed
const random = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// smooth noise on a lattice, round on itself every `wrap` lattice steps across
// when given, so a strip of it tiles
function noise(x, y, seed, wrap = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const [xf, yf] = [x - xi, y - yi];
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = wrap ? ((xi % wrap) + wrap) % wrap : xi;
  const x1 = wrap ? (x0 + 1) % wrap : xi + 1;
  const a = hash2(x0, yi, seed);
  const b = hash2(x1, yi, seed);
  const c = hash2(x0, yi + 1, seed);
  const d = hash2(x1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// noise in octaves, each twice as fine and half as strong
function fbm(x, y, seed, octaves = 4, wrap = 0) {
  let [sum, amp, f, total] = [0, 0.5, 1, 0];
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * f, y * f, seed + o * 31, wrap ? wrap * f : 0);
    total += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / total;
}

// --- the grid of characters

const SPACE = 32;
// set between characters so the face never joins two into one (its
// ligatures make != a sign of its own and == a single bar): a space of no
// width, which keeps them apart in Chromium and WebKit alike
const APART = 0x200b;

// the characters' weight, and how strong a tight glow round them is
const [WEIGHT, BLOOM] = [700, 0.4];

// the face, as the page names it (--font-mono), and a promise it is in
const mono = () => getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "ui-monospace, Menlo, monospace";
const ready = () => document.fonts.load(`${WEIGHT} 40px ${mono()}`);

// the character for a share b of the light, from a ramp of them
const pick = (ramp, b) => ramp.charCodeAt(Math.max(0, Math.min(ramp.length - 1, Math.floor(b * ramp.length))));
// 0 below `from`, 1 past `to`, smoothly between
const rise = (v, from, to) => {
  const k = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
// the cell at a point in the scene's units, or -1 off the frame
const cellAt = (g, x, y) => {
  const c = Math.floor((g.cx + x * g.unit - g.left) / g.cw);
  const r = Math.floor((g.cy + y * g.unit - g.top) / g.ch);
  return c < 0 || r < 0 || c >= g.cols || r >= g.rows ? -1 : r * g.cols + c;
};
// a cell's twinkle, a whole number of times a loop, at a pace of its own
const twinkle = (i, p) => 0.5 + 0.5 * Math.sin(TAU * (p * (1 + (i % 3)) + hash(i * 7 + 1)));

// A scene laid out on a frame: its grid worked out once (cells across and
// down, a cell's size and where the first one starts in the frame's pixels,
// the frame's middle; the middle of each column and row in the scene's own
// units, 0 at the frame's middle and 1 half its shorter side away), then each
// moment the scene fills in each cell's character and colour and they are set
// in type, a row of each colour at a time, and the glow laid over: the frame
// shrunk small and stretched back over itself, which blurs it, once wide and
// once close round the characters.
function typeset(width, height, scene) {
  const family = mono();
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = `${WEIGHT} 100px ${family}`;
  const advance = probe.measureText("M").width / 100 || 0.6;
  const short = Math.min(width, height);
  const cw = short / scene.across;
  const size = cw / advance;
  const ch = size * 1.08;
  const cols = Math.floor(width / cw);
  const rows = Math.floor(height / ch);
  const [left, top, unit] = [(width - cols * cw) / 2, (height - rows * ch) / 2, short / 2];
  const g = {
    cols,
    rows,
    cw,
    ch,
    left,
    top,
    cx: width / 2,
    cy: height / 2,
    unit,
    x: Float32Array.from({ length: cols }, (_, c) => (left + (c + 0.5) * cw - width / 2) / unit),
    y: Float32Array.from({ length: rows }, (_, r) => (top + (r + 0.5) * ch - height / 2) / unit),
    char: new Uint16Array(cols * rows),
    tone: new Uint8Array(cols * rows),
  };
  const font = `${WEIGHT} ${size.toFixed(2)}px ${family}`;
  // a row's characters, each followed by a space of no width
  const line = Array.from({ length: cols * 2 }, (_, i) => (i % 2 ? APART : SPACE));
  const logo = document.createElement("canvas");
  logo.width = cols;
  logo.height = rows;
  const logoCtx = logo.getContext("2d", { willReadFrequently: true });
  const aspect = ch / cw;
  const portrait = width / height < 0.85;
  const logoText = portrait ? "FUNPAY" : "F U N P A Y";
  logoCtx.scale(aspect, 1);
  logoCtx.font = `${WEIGHT} ${Math.round(rows * (portrait ? 0.11 : 0.18))}px ${family}`;
  logoCtx.textAlign = "center";
  logoCtx.textBaseline = "top";
  logoCtx.fillStyle = "#fff";
  logoCtx.fillText(logoText, cols / (2 * aspect), Math.round(rows * 0.035), cols * 0.88 / aspect);
  const logoMask = logoCtx.getImageData(0, 0, cols, rows).data;
  let [logoTop, logoBottom, logoLeft, logoRight] = [rows, -1, cols, -1];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (logoMask[(r * cols + c) * 4 + 3] < 48) continue;
      logoTop = Math.min(logoTop, r);
      logoBottom = Math.max(logoBottom, r);
      logoLeft = Math.min(logoLeft, c);
      logoRight = Math.max(logoRight, c);
    }
  }
  const logoChars = new Uint16Array(cols * rows);
  logoChars.fill(SPACE);
  const logoTones = new Uint8Array(cols * rows);
  const logoLine = Array.from({ length: Math.max(0, logoRight - logoLeft + 1) * 2 }, (_, i) => (i % 2 ? APART : SPACE));

  const sheet = (k) => {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(width / k));
    c.height = Math.max(1, Math.round(height / k));
    return [c, c.getContext("2d")];
  };
  const [half, halfCtx] = sheet(4);
  const [haze, hazeCtx] = sheet(14);

  let fills = [];
  let filled = null;
  return (ctx, p) => {
    ctx.fillStyle = scene.ground;
    ctx.fillRect(0, 0, width, height);
    g.char.fill(SPACE);
    g.tone.fill(0);
    scene.shade(g, p);
    for (let r = logoTop; r <= logoBottom; r++) {
      for (let c = logoLeft; c <= logoRight; c++) {
        const i = r * cols + c;
        const alpha = logoMask[i * 4 + 3];
        if (alpha < 48) continue;
        const shimmer = twinkle(i, p);
        const shade = (alpha / 255) * (0.35 + shimmer * 0.65);
        const grain = hash(i * 41 + 17);
        const symbol = Math.floor(shade * (0.35 + grain * 0.65) * (FUNPAY_RAMP.length - 1));
        logoChars[i] = FUNPAY_RAMP.charCodeAt(symbol);
        logoTones[i] = alpha > 220 ? (shimmer > 0.72 ? COOL : ARM_OUT) : alpha > 120 ? ARM_OUT : FAINT;
      }
    }

    if (filled !== ctx) [fills, filled] = [scene.tones(ctx, width, height), ctx];
    ctx.font = font;
    ctx.textBaseline = "top";
    ctx.save();
    ctx.globalAlpha = 0.43 + 0.1 * Math.sin(TAU * 2 * p);
    for (let t = 0; t < fills.length; t++) {
      ctx.fillStyle = fills[t];
      for (let r = logoTop; r <= logoBottom; r++) {
        let any = false;
        for (let c = logoLeft; c <= logoRight; c++) {
          const i = r * cols + c;
          const code = logoTones[i] === t ? logoChars[i] : SPACE;
          if (code !== SPACE) any = true;
          logoLine[(c - logoLeft) * 2] = code;
        }
        if (any) ctx.fillText(String.fromCharCode(...logoLine), left + logoLeft * cw, top + r * ch);
      }
    }
    ctx.restore();

    for (let t = 0; t < fills.length; t++) {
      ctx.fillStyle = fills[t];
      for (let r = 0; r < rows; r++) {
        let any = false;
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const code = g.tone[i] === t ? g.char[i] : SPACE;
          if (code !== SPACE) any = true;
          line[c * 2] = code;
        }
        if (any) ctx.fillText(String.fromCharCode(...line), left, top + r * ch);
      }
    }

    for (const each of [halfCtx, hazeCtx, ctx]) {
      each.imageSmoothingEnabled = true;
      each.imageSmoothingQuality = "high";
    }
    halfCtx.drawImage(ctx.canvas, 0, 0, half.width, half.height);
    hazeCtx.drawImage(half, 0, 0, haze.width, haze.height);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = scene.glow;
    ctx.drawImage(haze, 0, 0, width, height);
    ctx.globalAlpha = BLOOM;
    ctx.drawImage(half, 0, 0, width, height);
    ctx.restore();

  };
}

// --- the galaxy

// A spiral seen aslant. A round core of old yellow stars; a disc of light
// fading out from it, full all the way across, its light gathered into two
// arms of young blue stars that break and wander as real ones do, fainter arms
// between them, spurs off their outer edges, pink knots of new stars along
// them; dust dark down their inner edges and in patches, and across the core
// where the disc's near side passes in front of it; a halo of old stars round
// it. It turns half round in a loop, so the arms trade places, while the sky
// round it holds still, its stars twinkling, now and then a near one
// flashing. The disc is worked out once, in its own plane, in rings out from
// the middle and angles round half a turn (the other half the same), and each
// moment only looks it up. It is sized to fill the frame, lying along its
// longer side.

// how long a loop runs, in seconds
const SECONDS = 20;
// how tightly the arms wind: an arm's angle grows by this for each step out
// in which its distance from the middle grows e times
const WIND = 2.4;
const R0 = 0.12;
// how far the disc leans back from us: its width across as a share of its
// length; the core is rounder
const [TILT, ROUND] = [0.58, 0.82];
const RMAX = 1.35;
const [NR, NA] = [300, 600];
// the galaxy's characters by light: points and stars, with no dashes or
// commas, which run together into lines and hatching across it
const STARLIGHT = " .:+*x%#$@";
// a far galaxy's, along its length
const FARLIGHT = " .-=o";
const FUNPAY_RAMP = ".:+*x%#$@0123456789";
const [DIM, BRIGHT, CORE, BULGE, DISC_IN, DISC_MID, DISC_OUT, HOT, ARM, ARM_OUT, PINK, DUST, FAR, YOUNG] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
];
const [FAINT, WARM, COOL] = [14, 15, 16];

// where an arm's middle has wandered to, this far out
const wander = (s) => 0.45 * (fbm(s * 1.6, 0.5, 23, 2) - 0.5);

let spiral = null;
function spiralDisc() {
  if (spiral) return spiral;
  const light = new Float32Array(NR * NA);
  const dust = new Float32Array(NR * NA);
  const tone = new Uint8Array(NR * NA);
  for (let ri = 0; ri < NR; ri++) {
    const r = ((ri + 0.5) / NR) * RMAX;
    const s = Math.log(r / R0);
    // an arm's width across, in half turns; the disc's own light, falling
    // away outward
    const w = 0.13 + 0.06 * r;
    const disc = 0.75 * Math.exp(-r / 0.5);
    const drift = wander(s);
    for (let ai = 0; ai < NA; ai++) {
      const psi = ((ai + 0.5) / NA) * Math.PI;
      // the arm's own angle (a half turn is 1, an arm at 0) and how far
      // across it, its inner edge above 0; noise in these runs along the
      // arms, and comes round again each half turn
      const a = frac((psi - WIND * s) / Math.PI + drift);
      const d = frac(a + 0.5) - 0.5;
      const edge = 1 - rise(r, 0.82 + 0.2 * noise(a * 8, s * 2, 3, 8), 1.3);
      // the arms, broken in places along their length; fainter ones between
      // them; spurs, a more open spiral, five to a half turn, off their outer
      // edges
      const whole = 0.35 + 0.65 * rise(fbm(a * 6, s * 3.5, 29, 2, 6), 0.3, 0.6);
      const main = Math.exp(-((d / (d > 0 ? 0.75 * w : 1.3 * w)) ** 2)) * whole;
      const lesser =
        0.32 * Math.exp(-(((a - 0.5) / (0.9 * w)) ** 2)) * rise(r, 0.32, 0.55) * (0.3 + 0.7 * rise(fbm(a * 6, s * 3.5, 31, 2, 6), 0.35, 0.6));
      const f = frac(((psi - 0.8 * s) * 5) / Math.PI) - 0.5;
      const spur = 0.35 * Math.exp(-((f / 0.11) ** 2) - ((d + 1.8 * w) / w) ** 2) * rise(noise(a * 16, s * 6, 7, 16), 0.3, 0.7);
      const arm = Math.min(1.2, main + lesser + spur) * rise(r, 0.14, 0.3);
      // young stars in clumps, mostly along the arms
      const clump = fbm(a * 40, s * 14, 5, 3, 40);
      const knots = rise(noise(a * 96, s * 32, 17, 96), 0.7, 0.95);
      // dust: a lane down each arm's inner edge, patches through the inner disc
      const lane = Math.exp(-(((d - 0.55 * w) / (0.26 * w)) ** 2)) * whole * rise(r, 0.16, 0.3) * (1 - rise(r, 0.75, 1.1));
      const patch = rise(fbm(a * 22, s * 8, 13, 3, 22), 0.52, 0.7) * rise(r, 0.08, 0.2) * (1 - rise(r, 0.6, 1));
      const k = ri * NA + ai;
      light[k] = disc * edge * (0.3 + 2.2 * arm * (0.3 + 1.4 * clump) + 0.9 * knots * (arm + 0.2));
      dust[k] = Math.min(1, lane * (0.35 + 1.1 * fbm(a * 48, s * 16, 9, 3, 48)) + 0.55 * patch);
      tone[k] =
        arm > 0.45 ? (knots > 0.6 && r > 0.3 ? YOUNG : r < 0.4 ? HOT : r < 0.75 ? ARM : ARM_OUT) : r < 0.32 ? DISC_IN : r < 0.7 ? DISC_MID : DISC_OUT;
    }
  }
  return (spiral = { light, dust, tone });
}

// clusters of new stars along the arms, each where it is in the disc's own
// plane: pink ones by the dust lanes, blue ones toward the arms' outer edges,
// a quarter of them on the fainter arms
let clusters = null;
function spiralClusters() {
  if (clusters) return clusters;
  const roll = random(53);
  return (clusters = Array.from({ length: 48 }, (_, n) => {
    const pink = n % 2 === 0;
    const lesser = n % 4 === 3;
    const r = (lesser ? 0.45 : 0.3) + (0.95 - (lesser ? 0.45 : 0.3)) * roll();
    const w = 0.13 + 0.06 * r;
    const d = pink ? (roll() * 0.5 - 0.2) * w : (roll() - 0.8) * w;
    const s = Math.log(r / R0);
    const psi = WIND * s - wander(s) * Math.PI + Math.PI * (d + (lesser ? 0.5 : 0));
    return { r, psi, b: (0.6 + 0.4 * roll()) * (1 - 0.3 * r), pink, beat: 1 + Math.floor(roll() * 2), phase: roll() };
  }));
}

// The galaxy's painter for a frame this size: a moment of it, p the share of
// the loop gone, from 0 up to 1.
function galaxy(width, height) {
  const [hw, hh] = [width / Math.min(width, height), height / Math.min(width, height)];
  // aslant across a square, more upright the taller the frame, more level
  // the wider; then as large as fits, the disc's edge just inside the frame
  // and the faint ends of its arms running off it
  const stretch = Math.min(1, (Math.max(hw, hh) - 1) / 0.78);
  const lean = -(Math.PI / 4) + (hh > hw ? -0.47 : 0.44) * stretch;
  const [ca, sa] = [Math.cos(lean), Math.sin(lean)];
  const [fx, fy] = [Math.hypot(ca, TILT * sa), Math.hypot(sa, TILT * ca)];
  const reach = Math.min(hw / fx, hh / fy) * 0.9;
  const { light, dust, tone } = spiralDisc();
  // from the disc's plane to the frame's, and back, in the scene's units
  const sky = (u, v) => [ca * u * reach - sa * v * reach * TILT, sa * u * reach + ca * v * reach * TILT];
  const plane = (x, y) => [(x * ca + y * sa) / reach, (-x * sa + y * ca) / (reach * TILT)];
  const roll = random(71);
  // a few near stars, their spikes out when they flare, off the disc's
  // brighter part; galaxies far beyond, small and dim, clear of it all
  const near = [];
  const far = [];
  for (let n = 0; n < 120 && (near.length < 3 || far.length < 6); n++) {
    const [x, y] = [(roll() * 2 - 1) * hw * 0.9, (roll() * 2 - 1) * hh * 0.9];
    const [angle, size, flat, b] = [(roll() - 0.5) * 0.7, 1.6 + roll() * 1.6, 0.25 + roll() * 0.35, 0.55 + roll() * 0.4];
    const out = Math.hypot(...plane(x, y));
    if (n % 2 === 0 && near.length < 3 && out > 0.8) near.push({ x, y, beat: 1 + Math.floor(roll() * 2), phase: roll() });
    else if (far.length < 6 && out > 1.4) far.push({ x, y, angle, size, flat, b });
  }
  // the sky's stars across the frame, each still where it is with its light
  // and colour, how often it twinkles in a loop and when, when a near one
  // flashes, once in a loop: the far ones many and faint, the near ones fewer
  // and brighter
  const mote = (close) => {
    const hue = roll();
    return {
      x: (roll() * 2 - 1) * hw,
      y: (roll() * 2 - 1) * hh,
      b: close ? 0.5 + 0.5 * roll() : 0.3 + 0.7 * roll(),
      tint: hue < 0.18 ? WARM : hue < 0.34 ? COOL : BRIGHT,
      beat: 1 + Math.floor(roll() * 3),
      phase: roll(),
      flash: roll(),
      near: close,
    };
  };
  const motes = [
    ...Array.from({ length: Math.round(64 * hw * hh) }, () => mote(false)),
    ...Array.from({ length: Math.round(20 * hw * hh) }, () => mote(true)),
  ];
  // each cell: how far out in the disc's plane, at what angle, on the
  // disc's near side or not, and the core's light, which does not turn
  // and a share of a step, its own, by which its character is pushed
  // up or down, so the light thins into scattered points, not bands; how
  // much of the galaxy's light it shows this moment, by its character's
  // step
  let [out, round, front, core, jitter] = [0, 0, 0, 0, 0].map(() => new Float32Array(0));
  let level = new Uint8Array(0);
  return typeset(width, height, {
    // Fewer cells on compact screens keep the animation responsive.
    across: Math.min(width, height) < 700 ? 72 : 96,
    ground: "#04050a",
    // how strongly the characters glow
    glow: 0.5,
    // stars dim and bright; the core's middle and its gold; the disc
    // between the arms from rose in to indigo out; the arms from white-hot
    // in to blue and violet out; pink knots; dust; far galaxies; young
    // stars; the faintest stars; near ones warm and cool
    tones: () => [
      "#4d5670",
      "#c9d4f2",
      "#fff6e6",
      "#ffcf8f",
      "#d6a6b4",
      "#8c93d8",
      "#5b61b3",
      "#e6eeff",
      "#a3bcff",
      "#7f8cf5",
      "#ff74b4",
      "#5e3b33",
      "#8c80c9",
      "#c4e6ff",
      "#2c3350",
      "#ffd6a8",
      "#a9c4ff",
    ],
    shade: (g, p) => {
      if (out.length !== g.char.length) {
        [out, round, front, core, jitter] = [0, 0, 0, 0, 0].map(() => new Float32Array(g.char.length));
        level = new Uint8Array(g.char.length);
        for (let r = 0; r < g.rows; r++) {
          for (let c = 0; c < g.cols; c++) {
            const i = r * g.cols + c;
            const [u, v] = plane(g.x[c], g.y[r]);
            out[i] = Math.hypot(u, v);
            round[i] = Math.atan2(v, u);
            front[i] = rise(v / Math.max(0.05, out[i]), 0, 0.6);
            const b = Math.hypot(u, (v * TILT) / ROUND);
            core[i] = 2.6 * Math.exp(-((b / 0.04) ** 0.85)) + 0.7 * Math.exp(-((b / 0.11) ** 1.1));
            jitter[i] = hash(i * 13 + 3) - 0.5;
          }
        }
      }
      const spin = p * Math.PI;
      for (let i = 0; i < g.char.length; i++) {
        // the disc, turned on by `spin`, looked up between its four
        // nearest points; its colour from the nearest
        let [disc, dark, t] = [0, 0, DISC_MID];
        if (out[i] < RMAX) {
          const fr = (out[i] / RMAX) * NR - 0.5;
          const fa = frac((round[i] + spin) / Math.PI) * NA - 0.5;
          const [r0, a0] = [Math.floor(fr), Math.floor(fa)];
          const [tr, ta] = [fr - r0, fa - a0];
          const [ra, rb] = [Math.max(0, r0) * NA, Math.min(NR - 1, r0 + 1) * NA];
          const [aa, ab] = [(a0 + NA) % NA, (a0 + 1) % NA];
          const at = (m) => {
            const one = m[ra + aa] + (m[ra + ab] - m[ra + aa]) * ta;
            const two = m[rb + aa] + (m[rb + ab] - m[rb + aa]) * ta;
            return one + (two - one) * tr;
          };
          [disc, dark, t] = [at(light), at(dust), tone[(tr < 0.5 ? ra : rb) + (ta < 0.5 ? aa : ab)]];
        }
        // the core shows through the dust behind it, not in front of it
        const l = (core[i] * (1 - 0.8 * dark * front[i]) + disc * (1 - 0.8 * dark)) * (0.94 + 0.12 * twinkle(i, p));
        const step = Math.floor((Math.log1p(l * 6) / Math.log1p(18)) * STARLIGHT.length + 0.9 * jitter[i]);
        if (step >= 1) {
          level[i] = Math.min(9, step);
          g.char[i] = STARLIGHT.charCodeAt(Math.min(STARLIGHT.length - 1, step));
          g.tone[i] = core[i] > disc * 1.3 ? (l > 1.7 ? CORE : BULGE) : dark > 0.5 && disc < 0.5 ? DUST : t;
          continue;
        }
        level[i] = 0;
        // the galaxy's halo of old stars, thickest near it and still with it
        if (hash(i * 31 + 7) < 0.07 * Math.exp(-Math.max(0, out[i] - 0.9) / 0.35) && twinkle(i, p) > 0.35) {
          g.char[i] = 46;
          g.tone[i] = DIM;
        }
      }
      // the far galaxies, where nothing nearer is
      for (const f of far) {
        const [fc, fr] = [Math.round((g.cx + f.x * g.unit - g.left) / g.cw - 0.5), Math.round((g.cy + f.y * g.unit - g.top) / g.ch - 0.5)];
        const [cos, sin] = [Math.cos(f.angle), Math.sin(f.angle)];
        for (let r = fr - 2; r <= fr + 2; r++) {
          for (let c = fc - 4; c <= fc + 4; c++) {
            if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) continue;
            const i = r * g.cols + c;
            if (level[i] > 0) continue;
            const [dx, dy] = [((g.x[c] - f.x) * g.unit) / g.cw, ((g.y[r] - f.y) * g.unit) / g.cw];
            const [m, n] = [(dx * cos + dy * sin) / f.size, (-dx * sin + dy * cos) / (f.size * f.flat)];
            const b = f.b * Math.exp(-2 * (m * m + n * n));
            if (b < 0.12) continue;
            g.char[i] = pick(FARLIGHT, b);
            g.tone[i] = FAR;
          }
        }
      }
      // the sky's stars, each still in its cell, twinkling in its own time,
      // a near one flashing for a moment once in a loop; over the sky and
      // the galaxy's faintest light but not its brighter
      for (const m of motes) {
        const flash = m.near ? Math.exp(-(((frac(p + m.flash) - 0.5) / 0.015) ** 2)) : 0;
        const b = Math.min(1, m.b * (0.6 + 0.4 * Math.sin(TAU * (p * m.beat + m.phase))) + flash);
        if (b < 0.15) continue;
        const i = cellAt(g, m.x, m.y);
        if (i < 0 || level[i] > 1) continue;
        g.char[i] = m.near ? (b > 0.78 ? 42 : b > 0.5 ? 43 : 46) : b > 0.85 ? 43 : 46;
        g.tone[i] = m.near ? (b > 0.62 ? m.tint : DIM) : b > 0.45 ? DIM : FAINT;
      }
      // the clusters, each in the cell it is over now, both arms' alike
      for (const k of spiralClusters()) {
        for (const half of [0, Math.PI]) {
          const angle = k.psi - spin + half;
          const i = cellAt(g, ...sky(k.r * Math.cos(angle), k.r * Math.sin(angle)));
          if (i < 0) continue;
          const b = k.b * (0.75 + 0.25 * Math.sin(TAU * (p * k.beat + k.phase)));
          g.char[i] = b > 0.6 ? 42 : 43;
          g.tone[i] = k.pink ? PINK : YOUNG;
        }
      }
      // the near stars over it all, their spikes out as they flare
      for (const s of near) {
        const i = cellAt(g, s.x, s.y);
        if (i < 0) continue;
        const b = 0.5 + 0.5 * Math.sin(TAU * (p * s.beat + s.phase));
        const [c, r] = [i % g.cols, Math.floor(i / g.cols)];
        const put = (dc, dr, char, t) => {
          if (c + dc < 0 || c + dc >= g.cols || r + dr < 0 || r + dr >= g.rows) return;
          g.char[i + dr * g.cols + dc] = char;
          g.tone[i + dr * g.cols + dc] = t;
        };
        put(0, 0, b > 0.55 ? 42 : 43, BRIGHT);
        if (b > 0.6) [-1, 1].forEach((k) => (put(k, 0, 45, BRIGHT), put(0, k, 124, DIM)));
        if (b > 0.85) [-2, 2].forEach((k) => put(k, 0, 45, DIM));
      }
    },
  });
}

// --- on the page

const FPS = 30;

const stage = document.querySelector(".stage");
const canvas = stage.querySelector("canvas");
const ctx = canvas.getContext("2d", { alpha: false });
const still = matchMedia("(prefers-reduced-motion: reduce)");

let paint = null;
let made = "";
let face = false;
// seconds played
let clock = 0;

// Fill the stage at its own aspect ratio and pixel density (twice at most).
function fit() {
  if (!face) return;
  const [bw, bh] = [stage.clientWidth, stage.clientHeight];
  if (bw <= 0 || bh <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, bw < 700 ? 1.5 : 2);
  canvas.style.width = `${bw}px`;
  canvas.style.height = `${bh}px`;
  const [width, height] = [Math.round(bw * dpr), Math.round(bh * dpr)];
  const key = `${width}x${height}`;
  if (key !== made || !paint) {
    canvas.width = width;
    canvas.height = height;
    paint = galaxy(width, height);
    made = key;
  }
  draw();
}
function draw() {
  if (!paint) return;
  ctx.imageSmoothingEnabled = false;
  paint(ctx, frac(clock / SECONDS));
}

// the frames, at the loop's own rate, while it plays and can be seen
let [raf, last, seen] = [0, 0, true];
const tick = (now) => {
  raf = requestAnimationFrame(tick);
  const fps = stage.clientWidth < 700 ? 24 : FPS;
  if (last && now - last < 1000 / fps - 3) return;
  if (last) clock += Math.min(0.1, (now - last) / 1000);
  last = now;
  draw();
};
function update() {
  const live = !!paint && seen && !document.hidden && !still.matches;
  if (live && !raf) {
    last = 0;
    raf = requestAnimationFrame(tick);
  } else if (!live && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
    draw();
  }
}

new IntersectionObserver(([entry]) => {
  seen = !!entry?.isIntersecting;
  update();
}).observe(stage);
new ResizeObserver(fit).observe(stage);
document.addEventListener("visibilitychange", update);
still.addEventListener("change", update);
// a face that comes in late sets the grid afresh, measured in it
document.fonts.addEventListener("loadingdone", () => {
  made = "";
  fit();
});

// once the face is in: the first frame, faded up, and the loop
Promise.resolve()
  .then(ready)
  .catch(() => {})
  .then(() => {
    face = true;
    fit();
    update();
    canvas.dataset.in = "";
  });
