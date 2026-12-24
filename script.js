/* ============================================================
   TULIP BOUQUET — ASCII GENERATIVO
   Port fiel de tulip_bouquet.py a Canvas 2D:
   - Geometría original (tulipanes, papel, lazo, hojas, sprays)
   - Mosaico sólido por celda (CELL_FILL 0.56) x color
   - Rayos de luz, polvo dorado y pétalos flotantes
   - Sin HUD inferior
   - Optimización: atlas de glifos + relleno por tramos
   ============================================================ */
(function () {
  'use strict';

  const CFG = {
    SEED: 7,
    TULIPS: [
      [0.05, -1.05], [-1.00, -0.85], [0.98, -0.72],
      [-1.60, -0.15], [1.55, -0.15], [-0.52, -0.20],
      [0.55, -0.15], [-1.12, 0.62], [1.08, 0.66],
      [0.08, 0.62], [-0.45, 1.25], [0.62, 1.30]
    ],
    TULIP_HEIGHT: 1.24,
    TULIP_WIDTH: 1.16,
    DEW_PER_PETAL: 3,
    LEAF_COUNT: 20,
    SPRAY_COUNT: 40,
    BLOSSOMS_PER_SPRAY: 11,

    TURN_ANGLE: -22.77,
    SWAY: 0.05,
    LEAN: 4.570,
    BREATH: 0.22,
    CAMERA_TILT: 20.0,
    CAMERA_DISTANCE: 17.0,
    VIEW_WIDTH: 5.7,
    CENTER_HEIGHT: -0.55,

    SUN_SHADOW: 0.30,
    SUN_SHIFT: -0.891,
    DUST_COUNT: 70,
    DUST_SIZE: 24,
    RAY_LIGHT: 0.30,

    PETAL_COUNT: 30,
    PETAL_SIZE: [0.17, 0.30],

    LINE_HEIGHT: 0.95,
    CELL_FILL: 0.56,
    BRIGHTNESS: 1.55,
    OUTLINE: 0.52,
    OCCLUSION: 0.62,
    TRANSLUCENCY: 0.42
  };

  const C = {
    PETAL_PINK: [246, 112, 146],
    PETAL_DEEP: [206, 30, 86],
    PETAL_PALE: [255, 230, 226],
    PETAL_BASE: [244, 226, 170],

    STEM: [112, 150, 70],
    LEAF_LIGHT: [116, 160, 66],
    LEAF_DARK: [22, 56, 26],
    TWIG: [116, 136, 60],

    BLOSSOMS: [[255, 246, 224], [255, 246, 224], [236, 150, 168], [188, 196, 134]],

    PAPER_LIGHT: [250, 228, 196],
    PAPER_DARK: [150, 108, 76],

    RIBBON_LIGHT: [255, 176, 180],
    RIBBON_DARK: [176, 78, 92],

    SUN: [255, 232, 198],
    SHADE: [228, 184, 170],
    DUST: [255, 206, 130],
    RAY: [255, 176, 104],
    ANTHER: [92, 62, 40],
    PISTIL: [222, 218, 132]
  };

  const EMPTY_M = 0, TULIP_M = 1, STEM_M = 2, LEAF_M = 3,
        BLOSSOM_M = 4, PAPER_M = 5, RIBBON_M = 6, PETAL_M = 7;

  const TOKENS = [
    [' ', ' ', ' '],
    ['(;)', 'tulip()', 'tulip{}bloom()'],
    ['|;', 'stem|', 'stem()'],
    [';,', 'leaf;', 'leaf()'],
    ['*', '*o', '@*'],
    [':;', 'wrap=', 'paper[]='],
    ['=-', 'bow()', 'ribbon[]'],
    ['~', 'petal', 'petal']
  ];

  const TAU = Math.PI * 2;
  const KNOT = [0.0, -2.30, 0.0];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randRange(rng, lo, hi) { return lo + rng() * (hi - lo); }
  function normalize(v) {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function smoothstep(lo, hi, x) {
    const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  }
  function mixC(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function isVec3(v) {
    return Array.isArray(v) && v.length === 3 && typeof v[0] === 'number';
  }
  function bezier(points, n) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t;
      const u2 = u * u, t2 = t * t;
      const w0 = u2 * u, w1 = 3 * u2 * t, w2 = 3 * u * t2, w3 = t2 * t;
      out[i] = [
        w0 * points[0][0] + w1 * points[1][0] + w2 * points[2][0] + w3 * points[3][0],
        w0 * points[0][1] + w1 * points[1][1] + w2 * points[2][1] + w3 * points[3][1],
        w0 * points[0][2] + w1 * points[1][2] + w2 * points[2][2] + w3 * points[3][2]
      ];
    }
    return out;
  }
  function resample(path, n) {
    const out = new Array(n);
    const m = path.length - 1;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * m;
      const i0 = Math.floor(t), i1 = Math.min(m, i0 + 1), f = t - i0;
      out[i] = [
        path[i0][0] * (1 - f) + path[i1][0] * f,
        path[i0][1] * (1 - f) + path[i1][1] * f,
        path[i0][2] * (1 - f) + path[i1][2] * f
      ];
    }
    return out;
  }
  function pathLength(path) {
    let s = 0;
    for (let i = 1; i < path.length; i++) {
      s += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
    }
    return s;
  }
  function sheetNormals(grid) {
    const rows = grid.length, cols = grid[0].length;
    const nrm = new Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      const r0 = Math.max(0, r - 1), r1 = Math.min(rows - 1, r + 1);
      for (let c = 0; c < cols; c++) {
        const c0 = Math.max(0, c - 1), c1 = Math.min(cols - 1, c + 1);
        const du = [
          grid[r1][c][0] - grid[r0][c][0],
          grid[r1][c][1] - grid[r0][c][1],
          grid[r1][c][2] - grid[r0][c][2]
        ];
        const dv = [
          grid[r][c1][0] - grid[r][c0][0],
          grid[r][c1][1] - grid[r][c0][1],
          grid[r][c1][2] - grid[r][c0][2]
        ];
        nrm[r * cols + c] = normalize(cross(du, dv));
      }
    }
    return nrm;
  }
  function tube(path, radius, spacing) {
    const n = Math.max(3, Math.floor(pathLength(path) / spacing));
    const center = resample(path, n);
    const profile = Array.isArray(radius) ? radius : [radius];
    const rr = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const pt = t * (profile.length - 1);
      const i0 = Math.floor(pt), i1 = Math.min(profile.length - 1, i0 + 1), f = pt - i0;
      rr[i] = profile[i0] * (1 - f) + profile[i1] * f;
    }
    let maxR = 0;
    for (let i = 0; i < n; i++) if (rr[i] > maxR) maxR = rr[i];
    const m = Math.max(6, Math.floor(TAU * maxR / spacing));

    const tangent = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      tangent[i] = normalize([
        center[b][0] - center[a][0],
        center[b][1] - center[a][1],
        center[b][2] - center[a][2]
      ]);
    }

    const pts = new Array(n * m);
    const nrms = new Array(n * m);
    for (let i = 0; i < n; i++) {
      const tng = tangent[i];
      const side = normalize(cross(tng, [0.31, 0.22, 0.92]));
      const up = cross(side, tng);
      for (let j = 0; j < m; j++) {
        const a = (j / m) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const nx = side[0] * ca + up[0] * sa;
        const ny = side[1] * ca + up[1] * sa;
        const nz = side[2] * ca + up[2] * sa;
        const idx = i * m + j;
        pts[idx] = [
          center[i][0] + nx * rr[i],
          center[i][1] + ny * rr[i],
          center[i][2] + nz * rr[i]
        ];
        nrms[idx] = [nx, ny, nz];
      }
    }
    return { pts, nrms };
  }
  function domeHeight(x, z) { return 1.55 - 0.24 * x * x - 0.62 * z; }
  function flowerFrame(axis, spin) {
    const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const side = normalize(cross(ref, axis));
    const other = cross(side, axis);
    const c = Math.cos(spin), s = Math.sin(spin);
    const X = [c * side[0] + s * other[0], c * side[1] + s * other[1], c * side[2] + s * other[2]];
    const Y = axis;
    const Z = [c * other[0] - s * side[0], c * other[1] - s * side[1], c * other[2] - s * side[2]];
    return [X, Y, Z];
  }
  function applyFrame(v, frame) {
    return [
      v[0] * frame[0][0] + v[1] * frame[0][1] + v[2] * frame[0][2],
      v[0] * frame[1][0] + v[1] * frame[1][1] + v[2] * frame[1][2],
      v[0] * frame[2][0] + v[1] * frame[2][1] + v[2] * frame[2][2]
    ];
  }
  function polyfit(xs, ys, degree) {
    const m = degree + 1, n = xs.length;
    const A = [], b = [];
    for (let i = 0; i < m; i++) {
      A.push(new Array(m).fill(0));
      b.push(0);
      for (let j = 0; j < m; j++) for (let k = 0; k < n; k++) A[i][j] += Math.pow(xs[k], i + j);
      for (let k = 0; k < n; k++) b[i] += ys[k] * Math.pow(xs[k], i);
    }
    for (let i = 0; i < m; i++) {
      let maxRow = i;
      for (let k = i + 1; k < m; k++) if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];
      for (let k = i + 1; k < m; k++) {
        const f = A[k][i] / A[i][i];
        for (let j = i; j < m; j++) A[k][j] -= f * A[i][j];
        b[k] -= f * b[i];
      }
    }
    const coef = new Array(m);
    for (let i = m - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < m; j++) sum -= A[i][j] * coef[j];
      coef[i] = sum / A[i][i];
    }
    return coef;
  }
  function polyval(coef, x) {
    let r = 0;
    for (let i = coef.length - 1; i >= 0; i--) r = r * x + coef[i];
    return r;
  }

  class PointCloud {
    constructor() {
      this.basePos = [];
      this.opening = [];
      this.nrm = [];
      this.nrmOpen = [];
      this.color = [];
      this.material = [];
      this.item = [];
      this.bend = [];
      this.items = [];
    }
    addItem(kind) {
      const id = this.items.length;
      this.items.push({
        kind,
        openBase: 1.0,
        open: 1.0,
        openPhase: Math.random() * TAU,
        lean: [0, 0, 0],
        leanPhase: Math.random() * TAU
      });
      return id;
    }
    add(offset, local, nrm, color, material, opened, nrmOpen, keep) {
      const N = nrm.length;
      const offsetScalar = typeof offset === 'number';
      const localScalar = typeof local === 'number';
      const offsetFlat = offsetScalar || isVec3(offset);
      const localFlat = localScalar || isVec3(local);
      const offsetVec = offsetScalar ? [0, 0, 0] : offset;
      const localVec = localScalar ? [0, 0, 0] : local;
      const colorFlat = isVec3(color);

      const isBend = material === TULIP_M || material === STEM_M ||
                     material === LEAF_M || material === BLOSSOM_M;
      const itemId = this.items.length - 1;

      for (let i = 0; i < N; i++) {
        if (keep && !keep[i]) continue;

        const ox = offsetFlat ? offsetVec[0] : offset[i][0];
        const oy = offsetFlat ? offsetVec[1] : offset[i][1];
        const oz = offsetFlat ? offsetVec[2] : offset[i][2];

        const lx = localFlat ? localVec[0] : local[i][0];
        const ly = localFlat ? localVec[1] : local[i][1];
        const lz = localFlat ? localVec[2] : local[i][2];

        this.basePos.push(
          KNOT[0] + ox + lx,
          KNOT[1] + oy + ly,
          KNOT[2] + oz + lz
        );

        if (opened) {
          this.opening.push(opened[i][0] - lx, opened[i][1] - ly, opened[i][2] - lz);
        } else {
          this.opening.push(0, 0, 0);
        }

        this.nrm.push(nrm[i][0], nrm[i][1], nrm[i][2]);

        if (nrmOpen) {
          this.nrmOpen.push(nrmOpen[i][0], nrmOpen[i][1], nrmOpen[i][2]);
        } else {
          this.nrmOpen.push(nrm[i][0], nrm[i][1], nrm[i][2]);
        }

        if (colorFlat) {
          this.color.push(color[0], color[1], color[2]);
        } else {
          this.color.push(color[i][0], color[i][1], color[i][2]);
        }

        this.material.push(material);
        this.item.push(itemId);

        let b = 0;
        if (isBend) {
          let h = oy / 4.0;
          h = Math.max(0, Math.min(1.3, h));
          b = h * h;
        }
        this.bend.push(b);
      }
    }
    finalize() {
      this.basePos = new Float32Array(this.basePos);
      this.opening = new Float32Array(this.opening);
      this.nrm = new Float32Array(this.nrm);
      this.nrmOpen = new Float32Array(this.nrmOpen);
      this.color = new Float32Array(this.color);
      this.material = new Uint8Array(this.material);
      this.item = new Uint16Array(this.item);
      this.bend = new Float32Array(this.bend);
      this.n = this.material.length;
    }
    positions(outPos, outOpened) {
      const N = this.n;
      const base = this.basePos, open = this.opening, bend = this.bend;
      const item = this.item, items = this.items;
      for (let i = 0; i < N; i++) {
        const itm = items[item[i]];
        const o = itm.open;
        const b = bend[i];
        const lx = itm.lean[0], ly = itm.lean[1], lz = itm.lean[2];

        outPos[i * 3]     = base[i * 3]     + open[i * 3]     * o + lx * b;
        outPos[i * 3 + 1] = base[i * 3 + 1] + open[i * 3 + 1] * o + ly * b;
        outPos[i * 3 + 2] = base[i * 3 + 2] + open[i * 3 + 2] * o + lz * b;
        outOpened[i] = o;
      }
    }
  }

  class Bouquet {
    constructor(spacing) {
      this.spacing = spacing;
      this.pc = new PointCloud();
      this.rng = mulberry32(CFG.SEED);
      this.grain = mulberry32(CFG.SEED + 2);

      this._paper();
      this._ribbon();
      for (const [x, z] of CFG.TULIPS) this._tulip([x, domeHeight(x, z), z]);
      for (let k = 0; k < CFG.LEAF_COUNT; k++) this._leaf(k);
      for (let k = 0; k < CFG.SPRAY_COUNT; k++) this._spray(k);

      for (const itm of this.pc.items) {
        const ang = this.rng() * TAU;
        itm.openBase = 1.0 - CFG.BREATH * (0.5 - 0.5 * Math.cos(CFG.LEAN + ang * 0.3));
        itm.open = itm.openBase;
        itm.lean = [
          CFG.SWAY * Math.sin(2 * CFG.LEAN + ang),
          0,
          CFG.SWAY * Math.cos(CFG.LEAN + ang)
        ];
      }

      this.pc.finalize();
    }

    _paper() {
      const sp = this.spacing, pc = this.pc;
      const layers = [[5, 0.5], [7, 0.1]];

      for (let layer = 0; layer < 2; layer++) {
        const [corners, turn] = layers[layer];
        pc.addItem(PAPER_M);

        const nA = Math.floor(TAU * 2.6 / sp);
        const nS = Math.floor(5.8 / sp);
        const grid = new Array(nS);
        const colors = new Array(nS);
        const keep = new Array(nS * nA);

        for (let sIdx = 0; sIdx < nS; sIdx++) {
          const s = sIdx / (nS - 1);
          grid[sIdx] = new Array(nA);
          colors[sIdx] = new Array(nA);
          for (let aIdx = 0; aIdx < nA; aIdx++) {
            const a = (aIdx / nA) * TAU - Math.PI;
            const side = Math.abs(a) / Math.PI;
            const wedge = Math.abs((((a / TAU * corners + turn) % 1) + 1) % 1 * 2 - 1);
            const limit = 0.35 + 0.50 * smoothstep(0.0, 0.55, side) +
                          0.10 * smoothstep(0.5, 1.0, side);
            const q = s * (limit + 0.12 * wedge * smoothstep(0.05, 0.3, side) - 0.05 * layer);
            const fold = Math.sin(a * 9 + 1.4 * layer) + 0.5 * Math.sin(a * 16 + 2.0);
            const lip = smoothstep(0.80, 1.0, s) * (1.0 - smoothstep(0.35, 0.75, side));

            let r = 0.30 + 2.35 * Math.pow(q, 0.80) +
                    0.10 * layer * smoothstep(0.1, 0.5, q) + 0.14 * lip;
            r += 0.055 * fold * smoothstep(0.0, 0.2, q) * (1 - 0.6 * q);
            const y = 5.0 * q - 0.16 * lip * lip;

            grid[sIdx][aIdx] = [r * Math.sin(a), y, r * Math.cos(a)];

            let tone = 0.66 + 0.16 * fold * (1 - 0.6 * q) + 0.10 * s -
                       0.35 * Math.exp(-Math.pow(q / 0.07, 2));
            let col = mixC(C.PAPER_DARK, C.PAPER_LIGHT, tone);
            col = mixC(col, [255, 244, 216], 0.8 * smoothstep(0.975, 0.99, s));
            colors[sIdx][aIdx] = col;

            const hidden = layer === 1 && side > 0.62 && s < 0.80;
            keep[sIdx * nA + aIdx] = !hidden;
          }
        }

        const flat = new Array(nS * nA);
        const flatCol = new Array(nS * nA);
        for (let i = 0; i < nS; i++) for (let j = 0; j < nA; j++) {
          flat[i * nA + j] = grid[i][j];
          flatCol[i * nA + j] = colors[i][j];
        }

        pc.add(0, flat, sheetNormals(grid), flatCol, PAPER_M, null, null, keep);
      }

      // Cono inferior
      pc.addItem(PAPER_M);
      const nA = Math.floor(TAU * 1.4 / sp);
      const nS = Math.floor(2.5 / sp);
      const grid = new Array(nS);
      const colors = new Array(nS);
      const keep = new Array(nS * nA);
      for (let sIdx = 0; sIdx < nS; sIdx++) {
        const s = sIdx / (nS - 1);
        grid[sIdx] = new Array(nA);
        colors[sIdx] = new Array(nA);
        for (let aIdx = 0; aIdx < nA; aIdx++) {
          const a = (aIdx / nA) * TAU;
          const fold = Math.sin(a * 7) + 0.5 * Math.sin(a * 12 + 1.0);
          const r = (0.30 + 0.72 * Math.sin(Math.PI / 2 * Math.pow(s, 0.8))) *
                    (1 + 0.10 * fold * (1 - 0.4 * s));
          grid[sIdx][aIdx] = [r * Math.sin(a), -1.75 * s + 0.05 * fold * s, r * Math.cos(a)];
          const tone = 0.55 + 0.26 * fold + 0.15 * s;
          colors[sIdx][aIdx] = mixC(C.PAPER_DARK, C.PAPER_LIGHT, tone);
          keep[sIdx * nA + aIdx] = Math.cos(a) > -0.55;
        }
      }
      const flat = new Array(nS * nA), flatCol = new Array(nS * nA);
      for (let i = 0; i < nS; i++) for (let j = 0; j < nA; j++) {
        flat[i * nA + j] = grid[i][j];
        flatCol[i * nA + j] = colors[i][j];
      }
      pc.add(0, flat, sheetNormals(grid), flatCol, PAPER_M, null, null, keep);
    }

    _ribbon() {
      const sp = this.spacing, pc = this.pc;
      pc.addItem(RIBBON_M);

      const nA = Math.floor(TAU * 0.5 / sp);
      const nH = Math.max(6, Math.floor(0.30 / sp));
      const grid = new Array(nH), colors = new Array(nH);
      for (let i = 0; i < nH; i++) {
        const h = (i / (nH - 1)) * 2 - 1;
        grid[i] = new Array(nA); colors[i] = new Array(nA);
        for (let j = 0; j < nA; j++) {
          const a = (j / nA) * TAU;
          grid[i][j] = [0.40 * Math.sin(a), 0.13 * h, 0.40 * Math.cos(a)];
          const tone = 0.6 + 0.3 * Math.cos(h * 7);
          colors[i][j] = mixC(C.RIBBON_DARK, C.RIBBON_LIGHT, tone);
        }
      }
      const flat = new Array(nH * nA), flatCol = new Array(nH * nA);
      for (let i = 0; i < nH; i++) for (let j = 0; j < nA; j++) {
        flat[i * nA + j] = grid[i][j]; flatCol[i * nA + j] = colors[i][j];
      }
      pc.add(0, flat, sheetNormals(grid), flatCol, RIBBON_M);

      const front = [0, 0.02, 0.46];
      for (const sign of [-1, 1]) {
        const loop = bezier([
          [0, 0, 0], [sign * 1.25, 0.95, 0.20],
          [sign * 1.75, -0.70, 0.34], [0, 0, 0.10]
        ], 80);
        const tail = bezier([
          [0, 0, 0.05], [sign * 0.35, -0.50, 0.42],
          [sign * 0.50, -1.15, 0.75], [sign * 1.05, -2.05, 0.80]
        ], 60);

        for (const [path, width] of [[loop, 0.14], [tail, 0.15]]) {
          const n = Math.floor(pathLength(path) / sp * 1.2);
          const t = new Array(n);
          for (let i = 0; i < n; i++) t[i] = i / (n - 1);
          const center = resample(path, n);
          const across = normalize([0.8, 0, 0.5]);
          const vN = Math.max(7, Math.floor(2 * width / sp * 1.2));
          const gridR = new Array(n), colorsR = new Array(n);

          for (let i = 0; i < n; i++) {
            gridR[i] = new Array(vN); colorsR[i] = new Array(vN);
            const w = width * (0.35 + 0.65 * smoothstep(0, 0.2, t[i]));
            for (let j = 0; j < vN; j++) {
              const v = (j / (vN - 1)) * 2 - 1;
              gridR[i][j] = [
                front[0] + center[i][0] + across[0] * w * v,
                front[1] + center[i][1] + across[1] * w * v,
                front[2] + center[i][2] + across[2] * w * v
              ];
              const tone = Math.max(0, Math.min(1,
                0.55 + 0.35 * Math.sin(9 * t[i] + sign) + 0.25 * Math.pow(Math.abs(v), 4)
              ));
              colorsR[i][j] = mixC(C.RIBBON_DARK, C.RIBBON_LIGHT, tone);
            }
          }
          const flatR = new Array(n * vN), flatColR = new Array(n * vN);
          for (let i = 0; i < n; i++) for (let j = 0; j < vN; j++) {
            flatR[i * vN + j] = gridR[i][j]; flatColR[i * vN + j] = colorsR[i][j];
          }
          pc.add(0, flatR, sheetNormals(gridR), flatColR, RIBBON_M);
        }
      }

      const ballN = 900;
      const ballPts = new Array(ballN), ballNrm = new Array(ballN), ballCol = new Array(ballN);
      for (let i = 0; i < ballN; i++) {
        const v = normalize([this.grain() * 2 - 1, this.grain() * 2 - 1, this.grain() * 2 - 1]);
        ballNrm[i] = v;
        ballPts[i] = [front[0] + v[0] * 0.15, front[1] + v[1] * 0.14 + 0.02, front[2] + v[2] * 0.10 + 0.08];
        ballCol[i] = C.RIBBON_LIGHT;
      }
      pc.add(0, ballPts, ballNrm, ballCol, RIBBON_M);
    }

    _stem(end, radius, color, material) {
      const endR = [end[0] - KNOT[0], end[1] - KNOT[1], end[2] - KNOT[2]];
      const path = bezier([
        [0, 0, 0],
        [endR[0] * 0.15, endR[1] * 0.35, endR[2] * 0.15],
        [endR[0] * 0.75, endR[1] * 0.68, endR[2] * 0.75],
        endR
      ], 40);
      const { pts, nrms } = tube(path, radius, this.spacing);
      this.pc.add(pts, 0, nrms, color, material);
      return path;
    }

    _tulip(base) {
      const rng = this.rng, pc = this.pc;
      pc.addItem(TULIP_M);

      const size = randRange(rng, 0.88, 1.10);
      const deep = randRange(rng, 0.0, 0.55);
      const loose = randRange(rng, 0.35, 1.0);

      const path = this._stem(base, 0.055, C.STEM, STEM_M);
      const pathEnd = path[path.length - 1];
      const pathPrev = path[path.length - 6];
      const axisBase = normalize([
        pathEnd[0] - pathPrev[0], pathEnd[1] - pathPrev[1], pathEnd[2] - pathPrev[2]
      ]);
      const axis = normalize([
        axisBase[0] + randRange(rng, -0.2, 0.2),
        axisBase[1] + randRange(rng, -0.2, 0.2),
        axisBase[2] + 0.12
      ]);
      const frame = flowerFrame(axis, rng() * TAU);

      const knots = [0.0, 0.14, 0.42, 0.75, 1.0];
      const closedProfile = [0.04, 0.25, 0.35, 0.27, 0.08];
      const openedTarget = [0.04, 0.29, 0.43, 0.41, 0.35];
      const openedProfile = closedProfile.map((v, i) => v + loose * (openedTarget[i] - v));

      const closedCoef = polyfit(knots, closedProfile, 4);
      const openedCoef = polyfit(knots, openedProfile, 4);

      const nS = Math.floor(1.25 * CFG.TULIP_HEIGHT / this.spacing);
      const nU = Math.floor(1.15 / this.spacing);

      for (let petal = 0; petal < 6; petal++) {
        const outer = petal % 2 === 0;
        const turn = randRange(rng, -0.10, 0.10);
        const tall = randRange(rng, 0.93, 1.06);
        const lean = randRange(rng, -0.03, 0.05);
        const wave = rng() * TAU;

        const gridClosed = new Array(nS);
        const gridOpened = new Array(nS);
        const colors = new Array(nS);

        for (let sIdx = 0; sIdx < nS; sIdx++) {
          const s = sIdx / (nS - 1);
          gridClosed[sIdx] = new Array(nU);
          gridOpened[sIdx] = new Array(nU);
          colors[sIdx] = new Array(nU);

          for (let uIdx = 0; uIdx < nU; uIdx++) {
            const u = (uIdx / (nU - 1)) * 2 - 1;
            const outline = Math.pow(Math.sin(Math.PI * (0.15 + 0.62 * s)), 0.65) *
                            Math.pow(1 - Math.pow(s, 6), 0.55);
            const angle = TAU * petal / 6 + turn + (62 * Math.PI / 180) * outline * u;

            const rClosed = polyval(closedCoef, s) * CFG.TULIP_WIDTH;
            const rOpened = polyval(openedCoef, s) * CFG.TULIP_WIDTH;
            const widthFactor = (outer ? 1.07 : 0.90) + 0.060 * u - 0.07 * u * u;
            const height = CFG.TULIP_HEIGHT * tall * s * (outer ? 1.0 : 1.04);

            const make = (profile, isOpened) => {
              const flare = isOpened ? loose : 0.0;
              let r = profile * widthFactor;
              r += lean * flare * s * s;
              r += 0.020 * Math.exp(-Math.pow(u / 0.10, 2)) * Math.sin(Math.PI * s);
              r += 0.010 * Math.cos(u * 11) * Math.sin(Math.PI * s);
              r += (0.012 * Math.sin(5 * u + wave) * Math.abs(u) + 0.05 * flare * (1 - u * u)) * Math.pow(s, 5);
              const h = height - 0.035 * flare * Math.pow(s, 6);
              return [r, h];
            };

            const [rc, hc] = make(rClosed, false);
            const [ro, ho] = make(rOpened, true);

            gridClosed[sIdx][uIdx] = applyFrame(
              [rc * Math.cos(angle) * size, hc * size, rc * Math.sin(angle) * size], frame
            );
            gridOpened[sIdx][uIdx] = applyFrame(
              [ro * Math.cos(angle) * size, ho * size, ro * Math.sin(angle) * size], frame
            );

            const border = 0.70 + 0.07 * Math.sin(17 * s + wave) +
                           0.05 * Math.sin(31 * s + 2 * wave * Math.sign(u)) -
                           0.30 * smoothstep(0.55, 1.0, s);
            const flame = smoothstep(border + 0.20, border - 0.22, Math.abs(u));

            let col = mixC(C.PETAL_PALE, C.PETAL_PINK, flame * (0.55 + 0.45 * smoothstep(1.0, 0.6, s)));
            const heart = Math.exp(-Math.pow(u / (0.48 - 0.22 * s), 2)) * smoothstep(0.98, 0.40, s);
            col = mixC(col, C.PETAL_DEEP, Math.min(1, 0.72 * heart + deep * 0.45 * flame));
            const vein = Math.pow(0.5 + 0.5 * Math.cos(u * 14 * (1 - 0.2 * s) + 0.5 * Math.sin(5 * s + wave)), 3);
            col = mixC(col, C.PETAL_DEEP, 0.30 * vein * flame);
            col = mixC(col, C.PETAL_PALE, 0.35 * Math.exp(-Math.pow(u / 0.07, 2)) *
                                    smoothstep(0.95, 0.5, s) * smoothstep(0.1, 0.3, s));
            col = mixC(col, C.PETAL_BASE, 0.85 * smoothstep(0.22, 0.02, s));

            if (!outer) {
              const dark = 0.92 - 0.34 * smoothstep(0.35, 0.95, Math.abs(u)) *
                                 smoothstep(0.98, 0.70, s);
              col = [col[0] * dark, col[1] * dark, col[2] * dark];
            }

            if (outer) {
              for (let d = 0; d < CFG.DEW_PER_PETAL; d++) {
                const ds = (s - randRange(rng, 0.25, 0.85)) * CFG.TULIP_HEIGHT;
                const du = (u - randRange(rng, -0.7, 0.7)) * 0.42;
                const drop = randRange(rng, 0.026, 0.040);
                const darkF = 1 - 0.30 * Math.exp(-(Math.pow(ds + 0.9 * drop, 2) + du * du) / (drop * drop));
                col = [col[0] * darkF, col[1] * darkF, col[2] * darkF];
                const lightF = 0.92 * Math.exp(-(ds * ds + du * du) / Math.pow(0.75 * drop, 2));
                col = mixC(col, [255, 255, 255], lightF);
              }
            }
            colors[sIdx][uIdx] = col;
          }
        }

        const flatC = new Array(nS * nU), flatO = new Array(nS * nU), flatCol = new Array(nS * nU);
        for (let i = 0; i < nS; i++) for (let j = 0; j < nU; j++) {
          flatC[i * nU + j] = gridClosed[i][j];
          flatO[i * nU + j] = gridOpened[i][j];
          flatCol[i * nU + j] = colors[i][j];
        }

        pc.add(pathEnd, flatC, sheetNormals(gridClosed), flatCol, TULIP_M,
               flatO, sheetNormals(gridOpened));
      }

      for (let j = 0; j < 7; j++) {
        const out = [Math.cos(TAU * j / 6), 0, Math.sin(TAU * j / 6)];
        const scale = j === 6 ? 0 : 0.13;
        const ox = out[0] * scale, oz = out[2] * scale;
        const tall = j === 6 ? 0.46 : 0.50;
        const line = [
          [ox * 0.4, 0, oz * 0.4],
          [ox, tall * 0.5, oz],
          [ox * 1.15, tall, oz * 1.15]
        ].map(p => applyFrame([p[0] * size, p[1] * size, p[2] * size], frame));

        const radius = j === 6 ? [0.05, 0.05, 0.07] : [0.014, 0.018, 0.036];
        const { pts, nrms } = tube(line, radius, this.spacing);
        const cols = new Array(pts.length);
        for (let i = 0; i < pts.length; i++) {
          const t = i / pts.length;
          cols[i] = j === 6 ? C.PISTIL : (t > 0.45 ? C.ANTHER : C.PISTIL);
        }
        pc.add(pathEnd, 0, nrms, cols, STEM_M);
      }
    }

    _leaf(k) {
      const rng = this.rng, pc = this.pc;
      const azimuth = TAU * k * 0.618;
      const reach = randRange(rng, 0.7, 1.75);
      const x = reach * Math.sin(azimuth);
      const z = reach * Math.cos(azimuth) * 0.8;
      const end = [
        x, domeHeight(x, z) - randRange(rng, 0.0, 0.55), z
      ].map((v, i) => v - KNOT[i]);

      pc.addItem(LEAF_M);

      const path = resample(bezier([
        [0, 0, 0],
        [end[0] * 0.2, end[1] * 0.35, end[2] * 0.2],
        [end[0] * 0.6, end[1] * 0.75, end[2] * 0.6],
        end
      ], 60), Math.floor(5.0 / this.spacing));

      const nS = path.length;
      const nV = Math.floor(0.55 / this.spacing);
      const out = normalize([x, 0, z]);
      const side = normalize(cross([0, 1, 0], out));
      const sideR = normalize([
        side[0] + randRange(rng, -0.5, 0.5) * out[0],
        side[1] + randRange(rng, -0.5, 0.5) * out[1],
        side[2] + randRange(rng, -0.5, 0.5) * out[2]
      ]);

      const grid = new Array(nS), colors = new Array(nS);
      for (let sIdx = 0; sIdx < nS; sIdx++) {
        const t = sIdx / (nS - 1);
        const width = randRange(rng, 0.17, 0.25) *
                      Math.pow(Math.sin(Math.PI * Math.pow(t, 1.5)), 0.8);
        grid[sIdx] = new Array(nV); colors[sIdx] = new Array(nV);
        for (let vIdx = 0; vIdx < nV; vIdx++) {
          const v = (vIdx / (nV - 1)) * 2 - 1;
          grid[sIdx][vIdx] = [
            path[sIdx][0] + sideR[0] * width * v + out[0] * 0.10 * v * v,
            path[sIdx][1] + sideR[1] * width * v + out[1] * 0.10 * v * v,
            path[sIdx][2] + sideR[2] * width * v + out[2] * 0.10 * v * v
          ];
          const tone = 0.20 + 0.60 * t - 0.30 * Math.exp(-Math.pow(v / 0.16, 2)) +
                       0.12 * Math.cos(v * 16);
          colors[sIdx][vIdx] = mixC(C.LEAF_DARK, C.LEAF_LIGHT, tone);
        }
      }
      const flat = new Array(nS * nV), flatCol = new Array(nS * nV);
      for (let i = 0; i < nS; i++) for (let j = 0; j < nV; j++) {
        flat[i * nV + j] = grid[i][j]; flatCol[i * nV + j] = colors[i][j];
      }
      pc.add(0, flat, sheetNormals(grid), flatCol, LEAF_M);
    }

    _spray(k) {
      const rng = this.rng, pc = this.pc;
      const azimuth = TAU * k * 0.618;
      const reach = 1.85 * Math.sqrt((k + 0.5) / CFG.SPRAY_COUNT);
      let x = reach * Math.sin(azimuth);
      let z = reach * Math.cos(azimuth) * (Math.cos(azimuth) > 0 ? 0.55 : 0.85);
      if (z > 0) x *= 0.82;
      const lift = (z < -0.3) ? 0.75 + 0.35 * rng() : 0.30 * rng() + 0.42;
      const end = [x, domeHeight(x, z) + lift, z];

      pc.addItem(BLOSSOM_M);
      const path = this._stem(end, 0.014, C.TWIG, STEM_M);
      const blossomColor = C.BLOSSOMS[Math.floor(rng() * C.BLOSSOMS.length)];

      const ballN = Math.max(30, Math.floor(0.10 / (this.spacing * this.spacing)));
      const ballNrm = new Array(ballN);
      for (let i = 0; i < ballN; i++) {
        ballNrm[i] = normalize([this.grain() * 2 - 1, this.grain() * 2 - 1, this.grain() * 2 - 1]);
      }

      for (let j = 0; j < CFG.BLOSSOMS_PER_SPRAY; j++) {
        const root = path[Math.floor(path.length * randRange(rng, 0.80, 0.99))];
        const dir = normalize([rng() * 2 - 1, rng() * 2 - 1 + 0.9, rng() * 2 - 1]);
        const dist = randRange(rng, 0.16, 0.44);
        const tip = [root[0] + dir[0] * dist, root[1] + dir[1] * dist, root[2] + dir[2] * dist];

        const twigN = Math.max(4, Math.floor(0.5 / this.spacing));
        const twigPath = resample([[root[0], root[1], root[2]], tip], twigN);
        const twigNrm = new Array(twigN);
        for (let i = 0; i < twigN; i++) twigNrm[i] = [0, 0.5, 0.8];
        const twigCol = [C.TWIG[0] * 0.9, C.TWIG[1] * 0.9, C.TWIG[2] * 0.9];
        pc.add(0, twigPath, twigNrm, twigCol, STEM_M);

        const ballSize = randRange(rng, 0.032, 0.054);
        const ballFramed = new Array(ballN);
        for (let i = 0; i < ballN; i++) {
          ballFramed[i] = [
            tip[0] + ballNrm[i][0] * ballSize,
            tip[1] + ballNrm[i][1] * ballSize,
            tip[2] + ballNrm[i][2] * ballSize
          ];
        }
        const shadeF = randRange(rng, 0.85, 1.05);
        const colF = [blossomColor[0] * shadeF, blossomColor[1] * shadeF, blossomColor[2] * shadeF];
        pc.add(0, ballFramed, ballNrm, colF, BLOSSOM_M);
      }
    }
  }

  class Petals {
    constructor() {
      this.ROWS = 13;
      this.COLS = 10;
      this.rng = mulberry32(CFG.SEED + 3);
      const n = CFG.PETAL_COUNT;
      this.size = new Float32Array(n);
      this.home = new Float32Array(n);
      this.depth = new Float32Array(n);
      this.baseLevel = new Float32Array(n);
      this.axisArr = new Array(n);
      this.angleArr = new Float32Array(n);

      const sVals = [], uVals = [];
      for (let i = 0; i < this.ROWS; i++) sVals.push(i / (this.ROWS - 1));
      for (let j = 0; j < this.COLS; j++) uVals.push((j / (this.COLS - 1)) * 2 - 1);

      const shape = [];
      for (let i = 0; i < this.ROWS; i++) {
        const s = sVals[i];
        const width = 0.40 * Math.pow(Math.sin(Math.PI * (0.10 + 0.82 * s)), 0.7);
        for (let j = 0; j < this.COLS; j++) {
          const u = uVals[j];
          shape.push([width * u, 0.16 * u * u + 0.22 * Math.pow(s - 0.5, 2), s - 0.5]);
        }
      }
      this.shape = shape;
      const tmpGrid = [];
      for (let i = 0; i < this.ROWS; i++) tmpGrid.push(shape.slice(i * this.COLS, (i + 1) * this.COLS));
      this.normal = sheetNormals(tmpGrid);

      for (let i = 0; i < n; i++) {
        this.size[i] = randRange(this.rng, CFG.PETAL_SIZE[0], CFG.PETAL_SIZE[1]);
        const side = i % 2 === 0 ? 1 : -1;
        this.home[i] = side * Math.pow(randRange(this.rng, 0.2, 1.0), 0.6) * CFG.VIEW_WIDTH * 0.52;
        this.depth[i] = i % 4 === 0 ? 2.7 : -3.2;
        this.baseLevel[i] = (i * 0.618) % 1.0;
        this.axisArr[i] = normalize([
          this.rng() * 2 - 1, this.rng() * 2 - 1, this.rng() * 2 - 1
        ]);
        this.angleArr[i] = this.rng() * TAU;
      }
    }

    points(time) {
      const n = CFG.PETAL_COUNT;
      const pts = [], nrm = [];
      for (let i = 0; i < n; i++) {
        const level = (this.baseLevel[i] + time * 0.025) % 1.0;
        const y = 5.7 - 11.6 * level;
        const x = this.home[i], z = this.depth[i];
        const sLo = smoothstep(0.0, 0.03, level);
        const sHi = smoothstep(1.0, 0.97, level);
        const size = this.size[i] * sLo * sHi;
        const fadeX = 1 - smoothstep(0.2, -0.5, x) * smoothstep(-4.0, -4.7, y);
        if (size * fadeX < 0.01) continue;

        const axis = this.axisArr[i];
        const ang = this.angleArr[i] + time * 0.3;
        const ca = Math.cos(ang), sa = Math.sin(ang);

        const rot = (v) => {
          const kv = cross(axis, v);
          const kdotv = dot(axis, v) * (1 - ca);
          return [
            v[0] * ca + kv[0] * sa + axis[0] * kdotv,
            v[1] * ca + kv[1] * sa + axis[1] * kdotv,
            v[2] * ca + kv[2] * sa + axis[2] * kdotv
          ];
        };

        for (let j = 0; j < this.shape.length; j++) {
          const rv = rot(this.shape[j]);
          pts.push([
            x + rv[0] * size * fadeX,
            y + rv[1] * size * fadeX,
            z + rv[2] * size * fadeX
          ]);
          nrm.push(rot(this.normal[j]));
        }
      }
      return { pts, nrm };
    }
  }

  class Scene {
    constructor(width, height, cellW, cellH, focal) {
      this.cellW = cellW;
      this.cellH = cellH;
      this.cols = Math.ceil(width / cellW);
      this.rows = Math.ceil(height / cellH);
      this.cx = width / 2;
      this.cy = height / 2;
      this.focal = focal;

      const spacing = 0.97 * cellW / this.focal * CFG.CAMERA_DISTANCE;
      this.spacing = spacing;

      this.bouquet = new Bouquet(spacing);
      this.petals = new Petals();

      this.totalPoints = this.bouquet.pc.n + this.petals.shape.length * CFG.PETAL_COUNT;
      this.posBuf = new Float32Array(this.totalPoints * 3);
      this.openedBuf = new Float32Array(this.totalPoints);
      this.cellBuf = new Int32Array(this.totalPoints);
      this.depthBuf = new Float32Array(this.totalPoints);
      this.insideBuf = new Uint8Array(this.totalPoints);

      const totalCells = this.cols * this.rows;
      this.cellR = new Float32Array(totalCells);
      this.cellG = new Float32Array(totalCells);
      this.cellB = new Float32Array(totalCells);
      this.cellCount = new Float32Array(totalCells);
      this.cellMaterial = new Uint8Array(totalCells);
      this.cellAssigned = new Uint8Array(totalCells);
      this.nearDepth = new Float32Array(totalCells);

      this.view = this._buildView();
    }

    _buildView() {
      const yaw = CFG.TURN_ANGLE * Math.PI / 180;
      const tilt = CFG.CAMERA_TILT * Math.PI / 180;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cx = Math.cos(tilt), sx = Math.sin(tilt);
      const Y = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
      const X = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
      const R = [[0,0,0],[0,0,0],[0,0,0]];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        R[i][j] = X[i][0]*Y[0][j] + X[i][1]*Y[1][j] + X[i][2]*Y[2][j];
      }
      // CORREGIDO: devolver R directamente (como pitch @ yaw en Python)
      return R;
    }

    render(time) {
      const W = this.cols, H = this.rows;
      const totalCells = W * H;
      const focal = this.focal;
      const cx = this.cx, cy = this.cy;
      const cw = this.cellW, ch = this.cellH;
      const view = this.view;

      const items = this.bouquet.pc.items;
      for (const itm of items) {
        itm.open = itm.openBase + 0.06 * Math.sin(time * 1.3 + itm.openPhase);
        itm.lean[0] = CFG.SWAY * Math.sin(time * 0.7 + itm.leanPhase);
        itm.lean[1] = 0;
        itm.lean[2] = CFG.SWAY * Math.cos(time * 0.7 + itm.leanPhase);
      }

      const N = this.bouquet.pc.n;
      this.bouquet.pc.positions(this.posBuf, this.openedBuf);

      const pData = this.petals.points(time);
      const pBase = N;
      const pCount = pData.pts.length;
      for (let i = 0; i < pCount; i++) {
        const idx = pBase + i;
        this.posBuf[idx * 3] = pData.pts[i][0];
        this.posBuf[idx * 3 + 1] = pData.pts[i][1];
        this.posBuf[idx * 3 + 2] = pData.pts[i][2];
        this.openedBuf[idx] = 1.0;
      }

      const totalN = N + pCount;
      const basePos = this.posBuf;
      const cellBuf = this.cellBuf;
      const depthBuf = this.depthBuf;
      const insideBuf = this.insideBuf;

      const v00 = view[0][0], v01 = view[0][1], v02 = view[0][2];
      const v10 = view[1][0], v11 = view[1][1], v12 = view[1][2];
      const v20 = view[2][0], v21 = view[2][1], v22 = view[2][2];
      const CAM_DIST = CFG.CAMERA_DISTANCE;
      const CENTER_H = CFG.CENTER_HEIGHT;

      for (let i = 0; i < totalN; i++) {
        const px = basePos[i * 3], py = basePos[i * 3 + 1], pz = basePos[i * 3 + 2];
        const rx = px * v00 + py * v01 + pz * v02;
        const ry = px * v10 + py * v11 + pz * v12;
        const rz = px * v20 + py * v21 + pz * v22;
        const depth = CAM_DIST - rz;

        if (depth <= 0.15) {
          insideBuf[i] = 0; cellBuf[i] = 0; depthBuf[i] = depth;
          continue;
        }
        const scale = focal / depth;
        const sx = cx + scale * rx;
        const sy = cy - scale * (ry - CENTER_H);
        const col = Math.floor(sx / cw), row = Math.floor(sy / ch);
        if (col >= 0 && col < W && row >= 0 && row < H) {
          insideBuf[i] = 1; cellBuf[i] = row * W + col;
        } else {
          insideBuf[i] = 0; cellBuf[i] = 0;
        }
        depthBuf[i] = depth;
      }

      const near = this.nearDepth;
      for (let i = 0; i < totalCells; i++) near[i] = Infinity;
      for (let i = 0; i < totalN; i++) {
        if (insideBuf[i]) {
          const c = cellBuf[i];
          if (depthBuf[i] < near[c]) near[c] = depthBuf[i];
        }
      }

      const solidFront = [], looseFront = [];
      for (let i = 0; i < totalN; i++) {
        if (insideBuf[i] && depthBuf[i] <= near[cellBuf[i]] + 0.045) {
          if (i < pBase) solidFront.push(i);
          else looseFront.push(i);
        }
      }

      const cellR = this.cellR, cellG = this.cellG, cellB = this.cellB, cellCount = this.cellCount;
      for (let i = 0; i < totalCells; i++) {
        cellR[i] = 0; cellG[i] = 0; cellB[i] = 0; cellCount[i] = 0;
      }

      const pc = this.bouquet.pc;
      const KL = normalize([-0.62, 0.55, 0.56]);
      const klx = KL[0], kly = KL[1], klz = KL[2];
      const opened = this.openedBuf;
      const nrmArr = pc.nrm, nrmOpenArr = pc.nrmOpen, colorArr = pc.color, materialArr = pc.material;

      const shadeR = new Float32Array(solidFront.length);
      const shadeG = new Float32Array(solidFront.length);
      const shadeB = new Float32Array(solidFront.length);
      const shadeMaterial = new Uint8Array(solidFront.length);

      const AMBIENT = [0, 0.50, 0.42, 0.36, 0.66, 0.42, 0.50, 0.60];
      const SHINE = [0, 0.10, 0.08, 0.12, 0.05, 0.08, 0.40, 0.10];

      for (let k = 0; k < solidFront.length; k++) {
        const i = solidFront[k];
        const px = basePos[i * 3], py = basePos[i * 3 + 1], pz = basePos[i * 3 + 2];
        const o = opened[i];

        let nx = nrmArr[i * 3] + (nrmOpenArr[i * 3] - nrmArr[i * 3]) * o;
        let ny = nrmArr[i * 3 + 1] + (nrmOpenArr[i * 3 + 1] - nrmArr[i * 3 + 1]) * o;
        let nz = nrmArr[i * 3 + 2] + (nrmOpenArr[i * 3 + 2] - nrmArr[i * 3 + 2]) * o;

        const rnx = nx * v00 + ny * v01 + nz * v02;
        const rny = nx * v10 + ny * v11 + nz * v12;
        const rnz = nx * v20 + ny * v21 + nz * v22;

        const vx = -px, vy = -py, vz = CAM_DIST - pz;
        const vlen = Math.hypot(vx, vy, vz) || 1;
        const vnx = vx / vlen, vny = vy / vlen, vnz = vz / vlen;

        const facing = rnx * vnx + rny * vny + rnz * vnz;
        let nxf = rnx, nyf = rny, nzf = rnz;
        if (facing < 0) { nxf = -nxf; nyf = -nyf; nzf = -nzf; }

        const diffuse = Math.max((nxf * klx + nyf * kly + nzf * klz + 0.30) / 1.30, 0);

        const hx = klx + vnx, hy = kly + vny, hz = klz + vnz;
        const hlen = Math.hypot(hx, hy, hz) || 1;
        const mirror = Math.max((nxf * hx + nyf * hy + nzf * hz) / hlen, 0);

        const mat = materialArr[i];
        const shine = SHINE[mat], ambient = AMBIENT[mat];

        let through = 0;
        if (mat === TULIP_M || mat === PETAL_M || mat === LEAF_M) {
          through = Math.max(-(nxf * klx + nyf * kly + nzf * klz), 0) * CFG.TRANSLUCENCY;
        }

        const across = px * 0.80 + py * 0.60 - pz * 0.25 + CFG.SUN_SHIFT;
        const sun = smoothstep(-0.35, 0.35, Math.sin(across * 1.55 + 0.9) + 0.45);

        const lightFactor = (ambient + (1.12 - ambient) * diffuse + through) *
                            (1.0 - CFG.SUN_SHADOW * (1.0 - sun));
        const sunColor = mixC(C.SHADE, C.SUN, sun);

        const cr = colorArr[i * 3] * lightFactor * sunColor[0] / 255;
        const cg = colorArr[i * 3 + 1] * lightFactor * sunColor[1] / 255;
        const cb = colorArr[i * 3 + 2] * lightFactor * sunColor[2] / 255;

        const spec = 255 * shine * sun * Math.pow(mirror, 20);

        shadeR[k] = cr + spec;
        shadeG[k] = cg + spec;
        shadeB[k] = cb + spec;
        shadeMaterial[k] = mat;
      }

      for (let k = 0; k < solidFront.length; k++) {
        const i = solidFront[k], c = cellBuf[i];
        cellR[c] += shadeR[k]; cellG[c] += shadeG[k]; cellB[c] += shadeB[k];
        cellCount[c] += 1;
      }

      // Pétalos flotantes
      for (const i of looseFront) {
        const c = cellBuf[i];
        cellR[c] += 246; cellG[c] += 112; cellB[c] += 146;
        cellCount[c] += 1;
      }

      for (let c = 0; c < totalCells; c++) {
        if (cellCount[c] > 0) {
          cellR[c] /= cellCount[c]; cellG[c] /= cellCount[c]; cellB[c] /= cellCount[c];
        }
      }

      const cellMaterial = this.cellMaterial, cellAssigned = this.cellAssigned;
      for (let c = 0; c < totalCells; c++) { cellMaterial[c] = 0; cellAssigned[c] = 0; }

      for (let k = 0; k < solidFront.length; k++) {
        const i = solidFront[k], c = cellBuf[i];
        if (!cellAssigned[c] && depthBuf[i] <= near[c] + 1e-6) {
          cellMaterial[c] = shadeMaterial[k];
          cellAssigned[c] = 1;
        }
      }
      for (const i of looseFront) {
        const c = cellBuf[i];
        if (!cellAssigned[c]) { cellMaterial[c] = PETAL_M; cellAssigned[c] = 1; }
      }

      const contact = new Float32Array(totalCells).fill(1.0);
      for (let r = 1; r < H - 1; r++) {
        for (let c = 1; c < W - 1; c++) {
          const idx = r * W + c;
          const d = near[idx];
          if (!isFinite(d)) continue;
          let minN = d;
          const a = near[idx - 1], b = near[idx + 1], u = near[idx - W], dn = near[idx + W];
          if (a < minN) minN = a;
          if (b < minN) minN = b;
          if (u < minN) minN = u;
          if (dn < minN) minN = dn;
          const shadow = smoothstep(0.02, 0.85, d - minN);
          contact[idx] = 1 - CFG.OCCLUSION * 0.5 * shadow;
        }
      }

      const finalR = new Float32Array(totalCells);
      const finalG = new Float32Array(totalCells);
      const finalB = new Float32Array(totalCells);

      for (let c = 0; c < totalCells; c++) {
        let r = cellR[c] * CFG.BRIGHTNESS * contact[c];
        let g = cellG[c] * CFG.BRIGHTNESS * contact[c];
        let b = cellB[c] * CFG.BRIGHTNESS * contact[c];
        const maxV = Math.max(r, g, b);
        if (maxV > 255) { const f = 255 / maxV; r *= f; g *= f; b *= f; }
        finalR[c] = Math.max(0, r);
        finalG[c] = Math.max(0, g);
        finalB[c] = Math.max(0, b);
      }

      return { cellR: finalR, cellG: finalG, cellB: finalB, cellMaterial, cols: W, rows: H };
    }
  }

  class Renderer {
    constructor() {
      this.canvas = document.getElementById('canvas');
      this.ctx = this.canvas.getContext('2d');

      this.maskCanvas = document.createElement('canvas');
      this.maskCtx = this.maskCanvas.getContext('2d');

      this.sceneCanvas = document.createElement('canvas');
      this.sceneCtx = this.sceneCanvas.getContext('2d');

      this.tintCanvas = document.createElement('canvas');
      this.tintCtx = this.tintCanvas.getContext('2d');

      this.glyphAtlas = null;
      this.glyphSide = 0;
      this.activeIdx = null;

      this.resize();
      window.addEventListener('resize', () => this.resize());
      this._buildRays();
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;

      const pw = Math.floor(this.width * this.dpr);
      const ph = Math.floor(this.height * this.dpr);

      this.canvas.width = pw;
      this.canvas.height = ph;
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.maskCanvas.width = pw;
      this.maskCanvas.height = ph;

      this.sceneCanvas.width = pw;
      this.sceneCanvas.height = ph;

      // Encuadre fiel al diseño 1080x1920 del script Python
      const designW = Math.min(this.width, this.height * 0.85);
      const focal = designW * CFG.CAMERA_DISTANCE / CFG.VIEW_WIDTH;

      // ~150 columnas de ancho como en Python (CHAR_SIZE 9 en 1080px)
      const cellW = Math.max(4, designW / 150);
      const cellH = cellW * CFG.LINE_HEIGHT;
      this.cellW = cellW;
      this.cellH = cellH;

      this.scene = new Scene(this.width, this.height, cellW, cellH, focal);
      this.tintCanvas.width = this.scene.cols;
      this.tintCanvas.height = this.scene.rows;
      this.tintImageData = this.tintCtx.createImageData(this.scene.cols, this.scene.rows);

      this.activeIdx = new Int32Array(this.scene.cols * this.scene.rows);
      this._buildGlyphAtlas();
    }

    _buildGlyphAtlas() {
      const fontCss = Math.max(6, Math.round(this.cellH * 1.15));
      const fontDevice = fontCss * this.dpr;
      const side = Math.max(8, Math.ceil(fontDevice * 2.0));
      this.glyphSide = side;

      const chars = new Set();
      for (const group of TOKENS) {
        for (const token of group) {
          for (const ch of token) {
            if (ch !== ' ') chars.add(ch);
          }
        }
      }

      const atlas = {};
      const alpha = (1 - CFG.CELL_FILL).toFixed(2);
      for (const ch of chars) {
        const c = document.createElement('canvas');
        c.width = side;
        c.height = side;
        const g = c.getContext('2d');
        g.font = `bold ${fontDevice}px Consolas, "Courier New", monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = `rgba(255,255,255,${alpha})`;
        g.fillText(ch, side / 2, side / 2);
        atlas[ch] = c;
      }
      this.glyphAtlas = atlas;
    }

    _buildRays() {
      const rw = 108;
      const rh = Math.max(1, Math.round(rw * this.height / this.width));
      const canvas = document.createElement('canvas');
      canvas.width = rw;
      canvas.height = rh;
      const rctx = canvas.getContext('2d');
      const img = rctx.createImageData(rw, rh);
      const aspect = this.height / this.width;

      for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
          const nx = x / rw, ny = (y / rh) * aspect;
          const angle = Math.atan2(ny + 0.20, nx + 0.25);
          const dist = Math.hypot(nx + 0.25, ny + 0.20);
          const fade = smoothstep(2.0, 0.25, dist);
          const halo = Math.exp(-(Math.pow(nx - 0.5, 2) / 0.16 + Math.pow(ny - 0.72, 2) / 0.30));
          const shafts = 0.5 + 0.28 * Math.sin(angle * 23 - 0.891) +
                         0.22 * Math.sin(angle * 41 + 0.851);
          const beams = Math.pow(Math.max(0, shafts), 2) * fade;
          const glow = CFG.RAY_LIGHT * (0.75 * beams + 0.55 * halo);

          const idx = (y * rw + x) * 4;
          img.data[idx]     = Math.min(255, glow * C.RAY[0] + 5);
          img.data[idx + 1] = Math.min(255, glow * C.RAY[1] + 5);
          img.data[idx + 2] = Math.min(255, glow * C.RAY[2] + 5);
          img.data[idx + 3] = 255;
        }
      }
      rctx.putImageData(img, 0, 0);
      this.rayCanvas = canvas;
    }

    draw(time) {
      const ctx = this.ctx;
      const W = this.width, H = this.height;
      const dpr = this.dpr;
      const cw = this.cellW, ch = this.cellH;

      const result = this.scene.render(time);
      const { cellR, cellG, cellB, cellMaterial, cols, rows } = result;

      // 1. Tint por celda (nearest neighbor como pygame.transform.scale)
      const td = this.tintImageData.data;
      const total = cols * rows;
      for (let i = 0; i < total; i++) {
        td[i * 4]     = Math.round(cellR[i]);
        td[i * 4 + 1] = Math.round(cellG[i]);
        td[i * 4 + 2] = Math.round(cellB[i]);
        td[i * 4 + 3] = 255;
      }
      this.tintCtx.putImageData(this.tintImageData, 0, 0);

      // 2. Mask: relleno base por tramos + glifos desde atlas
      const mctx = this.maskCtx;
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mctx.globalCompositeOperation = 'source-over';
      mctx.fillStyle = '#000000';
      mctx.fillRect(0, 0, W, H);

      const fillByte = Math.round(255 * CFG.CELL_FILL);
      mctx.fillStyle = `rgb(${fillByte},${fillByte},${fillByte})`;
      mctx.beginPath();

      const activeIdx = this.activeIdx;
      let activeCount = 0;

      for (let r = 0; r < rows; r++) {
        let runStart = -1;
        const rowBase = r * cols;
        for (let c = 0; c < cols; c++) {
          const idx = rowBase + c;
          const rr = cellR[idx], gg = cellG[idx], bb = cellB[idx];
          let active = false;
          if (rr + gg + bb >= 6) {
            const light = rr * 0.30 + gg * 0.59 + bb * 0.11;
            if (light >= 6) {
              active = true;
              activeIdx[activeCount++] = idx;
            }
          }
          if (active) {
            if (runStart < 0) runStart = c;
          } else if (runStart >= 0) {
            mctx.rect(runStart * cw, r * ch, (c - runStart) * cw + 0.5, ch + 0.5);
            runStart = -1;
          }
        }
        if (runStart >= 0) {
          mctx.rect(runStart * cw, r * ch, (cols - runStart) * cw + 0.5, ch + 0.5);
        }
      }
      mctx.fill();

      // Glifos con atlas (device pixels, sin fillText por celda)
      if (activeCount > 0 && this.glyphAtlas) {
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.globalCompositeOperation = 'lighter';
        mctx.imageSmoothingEnabled = false;

        const atlas = this.glyphAtlas;
        const side = this.glyphSide;
        const half = side / 2;

        for (let k = 0; k < activeCount; k++) {
          const idx = activeIdx[k];
          const light = cellR[idx] * 0.30 + cellG[idx] * 0.59 + cellB[idx] * 0.11;
          const mat = cellMaterial[idx];
          const brightness = (light > 52 ? 1 : 0) + (light > 118 ? 1 : 0);
          const token = TOKENS[mat][brightness];
          const r = Math.floor(idx / cols);
          const c = idx - r * cols;
          const ch2 = token[(c + 5 * r) % token.length];
          const sprite = atlas[ch2];
          if (!sprite) continue;

          const dx = Math.round((c * cw + cw / 2) * dpr - half);
          const dy = Math.round((r * ch + ch / 2) * dpr - half);
          mctx.drawImage(sprite, dx, dy);
        }
      }

      // 3. Scene = tint * mask (BLEND_RGB_MULT)
      const sctx = this.sceneCtx;
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
      sctx.fillStyle = '#000000';
      sctx.fillRect(0, 0, W, H);
      sctx.imageSmoothingEnabled = false;
      sctx.drawImage(this.tintCanvas, 0, 0, W, H);
      sctx.globalCompositeOperation = 'multiply';
      sctx.drawImage(this.maskCanvas, 0, 0, W, H);
      sctx.globalCompositeOperation = 'source-over';

      // 4. Fondo con rayos + escena (BLEND_RGB_MAX -> lighten)
      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, W, H);
      if (this.rayCanvas) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.rayCanvas, 0, 0, W, H);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighten';
      ctx.drawImage(this.sceneCanvas, 0, 0, W, H);
      ctx.restore();

      // 5. Polvo dorado
      this._drawDust(ctx, W, H, time);
    }

    _drawDust(ctx, W, H, time) {
      const scale = Math.min(W, H) / 1080;
      const size = Math.max(8, Math.round(CFG.DUST_SIZE * scale));
      ctx.font = `${size}px Consolas, "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const rng = mulberry32(CFG.SEED + 1);

      for (let i = 0; i < CFG.DUST_COUNT; i++) {
        const baseX = rng(), baseY = rng(), phase = rng() * TAU, glow = rng();
        const x = baseX * W + Math.sin(time * 0.3 + phase) * 20;
        const y = baseY * H + Math.cos(time * 0.2 + phase) * 15;
        const shine = Math.pow(0.5 + 0.5 * Math.sin(time * 0.8 + phase), 2);
        const alpha = 0.15 + 0.5 * shine;
        ctx.fillStyle = `rgba(255, 206, 130, ${alpha})`;
        const ch = glow < 0.33 ? '.' : glow < 0.66 ? '+' : '*';
        ctx.fillText(ch, x, y);
      }
    }
  }

  const renderer = new Renderer();

  function animate(now) {
    try {
      renderer.draw(now / 1000);
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

})();