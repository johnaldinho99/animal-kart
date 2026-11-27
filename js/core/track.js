// Track geometry.
//
// A track definition (js/data/tracks.js) describes the centre line as a "turtle" path
// of straights ({ s: length }) and arcs ({ t: degrees, r: radius }, positive = left).
// The path is integrated, the small closing error is spread along the lap, and the
// result is resampled into evenly spaced samples that everything else works with.
//
// World coordinates: y is up, the track lies in the x/z plane. The turtle works in
// "paper" coordinates (X right, Y up when seen from above) and z = -Y.

import { CONFIG } from '../config.js';
import { clamp, lerp, smoothstep, wrapAngle, headingOf } from './math.js';

const DEG = Math.PI / 180;
const SPACING = 2;
const SEARCH_WINDOW = 26;

/**
 * Integrates the turtle path into a dense polyline (about one point per unit).
 * `{ close: true }` ends the lap with a smooth curve back to the start.
 */
export function integratePath(def) {
  const pts = [];
  const scale = def.scale ?? 1;
  const th0 = (def.startHeading ?? 0) * DEG;
  let X = 0;
  let Y = 0;
  let th = th0;
  let turned = 0;
  pts.push({ X, Y, seg: 0 });
  def.path.forEach((seg, i) => {
    if (seg.close) {
      const sx = X;
      const sy = Y;
      const dist = Math.hypot(sx, sy);
      const d = dist * 0.4;
      const c1x = sx + Math.cos(th) * d;
      const c1y = sy + Math.sin(th) * d;
      const c2x = -Math.cos(th0) * d;
      const c2y = -Math.sin(th0) * d;
      const n = Math.max(4, Math.ceil(dist * 1.3));
      for (let k = 1; k <= n; k++) {
        const u = k / n;
        const v = 1 - u;
        X = v * v * v * sx + 3 * v * v * u * c1x + 3 * v * u * u * c2x;
        Y = v * v * v * sy + 3 * v * v * u * c1y + 3 * v * u * u * c2y;
        pts.push({ X, Y, seg: i });
      }
      turned += wrapAngle(th0 - th) / DEG;
      th = th0;
      return;
    }
    const arc = seg.t != null;
    const len = (arc ? Math.abs(seg.t) * DEG * seg.r : seg.s) * scale;
    const n = Math.max(2, Math.ceil(len));
    const dth = arc ? (seg.t * DEG) / n : 0;
    const chord = arc ? 2 * seg.r * scale * Math.sin(Math.abs(dth) / 2) : len / n;
    for (let k = 1; k <= n; k++) {
      th += dth / 2;
      X += Math.cos(th) * chord;
      Y += Math.sin(th) * chord;
      th += dth / 2;
      pts.push({ X, Y, seg: i });
    }
    if (arc) turned += seg.t;
  });
  return { pts, turned };
}

/** Smooth interpolation through keyframes [{s, v}] sorted by s. */
function keyframeValue(keys, s) {
  if (s <= keys[0].s) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (s <= b.s) {
      const span = b.s - a.s;
      return span <= 0 ? b.v : lerp(a.v, b.v, smoothstep(0, 1, (s - a.s) / span));
    }
  }
  return keys[keys.length - 1].v;
}

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

export class Track {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.theme = def.theme;
    this.laps = def.laps ?? 3;
    this.gravityMul = def.gravity ?? 1;

    const { pts, turned } = integratePath(def);
    this.netTurn = turned;

    // Spread the closing error along the lap so the loop meets itself.
    let cum = this._cumulative(pts);
    const lastP = pts[pts.length - 1];
    const ex = lastP.X - pts[0].X;
    const ey = lastP.Y - pts[0].Y;
    this.closureError = Math.hypot(ex, ey);
    const L0 = cum[cum.length - 1];
    for (let i = 0; i < pts.length; i++) {
      const f = cum[i] / L0;
      pts[i].X -= ex * f;
      pts[i].Y -= ey * f;
    }
    cum = this._cumulative(pts);
    const L = cum[cum.length - 1];
    this.length = L;

    // Arc-length range of each path segment.
    const segStart = [];
    const segEnd = [];
    for (let i = 0; i < pts.length; i++) {
      const sg = pts[i].seg;
      if (segStart[sg] == null) segStart[sg] = i === 0 ? 0 : cum[i - 1];
      segEnd[sg] = cum[i];
    }
    this.segStart = segStart;
    this.segEnd = segEnd;
    const segS = (i, at = 0) => segStart[i] + clamp(at, 0, 1) * (segEnd[i] - segStart[i]);
    this._segS = segS;

    // Height and width keyframes (a segment's y/w is the value at its end).
    const y0 = def.y0 ?? 0;
    const w0 = def.width ?? 9;
    const hKeys = [{ s: 0, v: y0 }];
    const wKeys = [{ s: 0, v: w0 }];
    def.path.forEach((seg, i) => {
      if (seg.y != null) hKeys.push({ s: segEnd[i], v: seg.y });
      if (seg.w != null) wKeys.push({ s: segEnd[i], v: seg.w });
    });
    hKeys.push({ s: L, v: y0 });
    wKeys.push({ s: L, v: w0 });

    // Uniform resampling.
    const n = Math.max(16, Math.round(L / SPACING));
    const ds = L / n;
    this.n = n;
    this.ds = ds;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.s = new Float32Array(n);
    this.hw = new Float32Array(n);
    this.seg = new Int16Array(n);
    let j = 0;
    for (let k = 0; k < n; k++) {
      const s = k * ds;
      while (j < pts.length - 2 && cum[j + 1] < s) j++;
      const span = cum[j + 1] - cum[j] || 1;
      const f = clamp((s - cum[j]) / span, 0, 1);
      this.x[k] = lerp(pts[j].X, pts[j + 1].X, f);
      this.z[k] = -lerp(pts[j].Y, pts[j + 1].Y, f);
      this.s[k] = s;
      this.y[k] = keyframeValue(hKeys, s);
      this.hw[k] = keyframeValue(wKeys, s);
      this.seg[k] = pts[j + 1].seg;
    }

    this._buildFrames();
    this._buildEdges();
    this._buildFeatures();
  }

  _cumulative(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].X - pts[i - 1].X, pts[i].Y - pts[i - 1].Y));
    }
    return cum;
  }

  _buildFrames() {
    const { n } = this;
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.nx = new Float32Array(n); // right-hand normal
    this.nz = new Float32Array(n);
    this.heading = new Float32Array(n);
    this.curv = new Float32Array(n); // signed curvature, positive = left turn
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      let tx = this.x[b] - this.x[a];
      let tz = this.z[b] - this.z[a];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      this.tx[i] = tx;
      this.tz[i] = tz;
      this.nx[i] = -tz;
      this.nz[i] = tx;
      this.heading[i] = headingOf(tx, tz);
    }
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      this.curv[i] = wrapAngle(this.heading[b] - this.heading[a]) / (2 * this.ds);
    }
  }

  _buildEdges() {
    const { n, def } = this;
    const rawL = new Float32Array(n);
    const rawR = new Float32Array(n);
    this.voidL = new Uint8Array(n);
    this.voidR = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const sd = def.path[this.seg[i]] ?? {};
      const eL = sd.left ?? sd.edge ?? def.edge ?? 'wall';
      const eR = sd.right ?? sd.edge ?? def.edge ?? 'wall';
      const shL = sd.shoulderL ?? sd.shoulder ?? def.shoulder ?? 5;
      const shR = sd.shoulderR ?? sd.shoulder ?? def.shoulder ?? 5;
      this.voidL[i] = eL === 'void' ? 1 : 0;
      this.voidR[i] = eR === 'void' ? 1 : 0;
      rawL[i] = this.hw[i] + shL;
      rawR[i] = this.hw[i] + shR;
    }
    // Taper shoulder changes so the railing never steps sharply.
    const smooth = (raw) => {
      const out = new Float32Array(n);
      const R = 5;
      for (let i = 0; i < n; i++) {
        let m = Infinity;
        for (let k = -R; k <= R; k++) m = Math.min(m, raw[(i + k + n) % n]);
        out[i] = m;
      }
      const res = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = -R; k <= R; k++) sum += out[(i + k + n) % n];
        res[i] = sum / (2 * R + 1);
      }
      return res;
    };
    this.wallL = smooth(rawL);
    this.wallR = smooth(rawR);
  }

  _buildFeatures() {
    const { def } = this;
    const segS = this._segS;
    const L = this.length;
    const norm = (s) => ((s % L) + L) % L;
    this.itemRows = [];
    this.boostPads = [];
    this.patches = [];
    this.ramps = [];
    this.gaps = [];
    this.props = [];
    this.hazards = [];
    this.jumpPads = [];
    const span = (i, f, fallbackLen) => {
      const s0 = norm(segS(i, f.at ?? 0));
      const len = f.len ?? fallbackLen ?? this.segEnd[i] - this.segStart[i];
      return { s0, s1: norm(s0 + len), len };
    };
    def.path.forEach((seg, i) => {
      // Obstacles: rollers cross the road, blocks break, bumpers bounce you away.
      for (const h of asArray(seg.roller)) {
        this.hazards.push({ type: 'roller', s: norm(segS(i, h.at ?? 0.5)), period: h.period ?? null, phase: h.phase ?? 0, amp: h.amp ?? null });
      }
      for (const type of ['block', 'bumper']) {
        for (const h of asArray(seg[type])) {
          this.hazards.push({ type, s: norm(segS(i, h.at ?? 0.5)), lat: h.lat ?? 0, r: h.r ?? null });
        }
      }
      for (const j of asArray(seg.jumper)) {
        const sp = span(i, j, 5);
        const lat = j.lat ?? 0;
        const w = j.w ?? 2.6;
        this.jumpPads.push({ ...sp, lat, lat0: lat - w, lat1: lat + w, launch: j.launch ?? null });
      }
      for (const at of asArray(seg.items)) {
        const s = norm(segS(i, at));
        const hw = this.frameAt(s).hw;
        const count = def.itemBoxes ?? 5;
        const lats = [];
        for (let k = 0; k < count; k++) lats.push(lerp(-hw * 0.62, hw * 0.62, count === 1 ? 0.5 : k / (count - 1)));
        this.itemRows.push({ s, lats });
      }
      for (const b of asArray(seg.boost)) {
        const sp = span(i, b, 9);
        const w = b.w ?? 2.4;
        const lat = b.lat ?? 0;
        this.boostPads.push({ ...sp, lat0: lat - w, lat1: lat + w });
      }
      for (const kind of ['ice', 'mud']) {
        for (const p of asArray(seg[kind])) {
          const sp = span(i, p);
          const lat = p.lat ?? 0;
          const w = p.w ?? 20;
          this.patches.push({ ...sp, kind, lat0: lat - w, lat1: lat + w });
        }
      }
      if (seg.ramp) {
        const r = seg.ramp;
        const sp = span(i, r, 12);
        const lat = r.lat ?? 0;
        const w = r.w ?? 30;
        this.ramps.push({ ...sp, h: r.h ?? 2.5, lat0: lat - w, lat1: lat + w });
      }
      if (seg.gap) {
        this.gaps.push(span(i, seg.gap, 12));
      }
      for (const p of asArray(seg.prop)) {
        const pr = typeof p === 'string' ? { type: p } : p;
        this.props.push({ ...pr, ...span(i, pr) });
      }
    });
  }

  // ---- queries ---------------------------------------------------------

  wrapS(s) {
    const L = this.length;
    return ((s % L) + L) % L;
  }

  /** Signed shortest arc-length difference b - a. */
  deltaS(a, b) {
    const L = this.length;
    let d = b - a;
    if (d > L / 2) d -= L;
    else if (d < -L / 2) d += L;
    return d;
  }

  inSpan(s, sp) {
    s = this.wrapS(s);
    return sp.s0 <= sp.s1 ? s >= sp.s0 && s < sp.s1 : s >= sp.s0 || s < sp.s1;
  }

  /** Distance from the span start, assuming s is inside the span. */
  spanOffset(s, sp) {
    return this.wrapS(s - sp.s0);
  }

  _index(s) {
    const f = this.wrapS(s) / this.ds;
    const i = Math.floor(f) % this.n;
    return [i, f - Math.floor(f)];
  }

  /** Centre-line frame at arc length s. */
  frameAt(s) {
    const [i, t] = this._index(s);
    const j = (i + 1) % this.n;
    let tx = lerp(this.tx[i], this.tx[j], t);
    let tz = lerp(this.tz[i], this.tz[j], t);
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    return {
      x: lerp(this.x[i], this.x[j], t),
      y: lerp(this.y[i], this.y[j], t),
      z: lerp(this.z[i], this.z[j], t),
      tx, tz, nx: -tz, nz: tx,
      hw: lerp(this.hw[i], this.hw[j], t),
      heading: headingOf(tx, tz),
      i,
    };
  }

  /** World position at arc length s and lateral offset (positive = right). */
  pointAt(s, lateral = 0) {
    const f = this.frameAt(s);
    return { x: f.x + f.nx * lateral, y: f.y, z: f.z + f.nz * lateral, heading: f.heading, i: f.i };
  }

  heightAt(s) {
    const [i, t] = this._index(s);
    return lerp(this.y[i], this.y[(i + 1) % this.n], t);
  }

  /**
   * Nearest point on the centre line. `hint` is the previous sample index (local search),
   * `y` helps pick the right level where the track crosses itself.
   */
  project(x, z, hint = -1, y = null) {
    const n = this.n;
    let best = -1;
    let bestD = Infinity;
    let bestT = 0;
    const scan = (i) => {
      const j = i + 1 === n ? 0 : i + 1;
      const ax = this.x[i];
      const az = this.z[i];
      const exx = this.x[j] - ax;
      const ezz = this.z[j] - az;
      const len2 = exx * exx + ezz * ezz || 1;
      let t = ((x - ax) * exx + (z - az) * ezz) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + exx * t;
      const pz = az + ezz * t;
      let d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (y != null) {
        const dy = y - (this.y[i] + (this.y[j] - this.y[i]) * t);
        d += dy * dy * 3;
      }
      if (d < bestD) {
        bestD = d;
        best = i;
        bestT = t;
      }
    };
    if (hint >= 0) {
      for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k++) scan((hint + k + n) % n);
    }
    if (hint < 0 || bestD > 40 * 40) {
      for (let i = 0; i < n; i++) scan(i);
    }
    const i = best;
    const j = (i + 1) % n;
    const t = bestT;
    const cx = lerp(this.x[i], this.x[j], t);
    const cz = lerp(this.z[i], this.z[j], t);
    let tx = lerp(this.tx[i], this.tx[j], t);
    let tz = lerp(this.tz[i], this.tz[j], t);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    const lateral = (x - cx) * nx + (z - cz) * nz;
    return {
      i, t,
      s: this.wrapS(this.s[i] + t * this.ds),
      lateral,
      cx, cz,
      cy: lerp(this.y[i], this.y[j], t),
      tx, tz, nx, nz,
      hw: lerp(this.hw[i], this.hw[j], t),
      wallL: lerp(this.wallL[i], this.wallL[j], t),
      wallR: lerp(this.wallR[i], this.wallR[j], t),
      voidL: this.voidL[t < 0.5 ? i : j] === 1,
      voidR: this.voidR[t < 0.5 ? i : j] === 1,
      curv: lerp(this.curv[i], this.curv[j], t),
    };
  }

  surfaceAt(s, lateral, hw) {
    for (const p of this.patches) {
      if (lateral >= p.lat0 && lateral <= p.lat1 && this.inSpan(s, p)) return p.kind;
    }
    return Math.abs(lateral) <= hw ? 'road' : 'offroad';
  }

  onBoostPad(s, lateral) {
    for (const b of this.boostPads) {
      if (lateral >= b.lat0 && lateral <= b.lat1 && this.inSpan(s, b)) return true;
    }
    return false;
  }

  /** The jump pad under (s, lateral), or null. */
  jumpPadAt(s, lateral) {
    for (const j of this.jumpPads) {
      if (lateral >= j.lat0 && lateral <= j.lat1 && this.inSpan(s, j)) return j;
    }
    return null;
  }

  rampHeight(s, lateral) {
    for (const r of this.ramps) {
      if (lateral >= r.lat0 && lateral <= r.lat1 && this.inSpan(s, r)) {
        return r.h * clamp(this.spanOffset(s, r) / r.len, 0, 1);
      }
    }
    return 0;
  }

  inGap(s) {
    for (const g of this.gaps) if (this.inSpan(s, g)) return true;
    return false;
  }

  /** Ground height under a projected point, or null where there is no ground. */
  groundAt(p) {
    if (this.inGap(p.s)) return null;
    const m = CONFIG.physics.voidMargin;
    if (p.voidR && p.lateral > p.hw + m) return null;
    if (p.voidL && p.lateral < -(p.hw + m)) return null;
    return p.cy + this.rampHeight(p.s, p.lateral);
  }

  /** Largest |curvature| and the signed curvature with that magnitude in [s, s + dist]. */
  curvatureAhead(s, dist) {
    const [i0] = this._index(s);
    const steps = Math.max(1, Math.round(dist / this.ds));
    let maxAbs = 0;
    let signed = 0;
    for (let k = 0; k <= steps; k++) {
      const c = this.curv[(i0 + k) % this.n];
      if (Math.abs(c) > maxAbs) {
        maxAbs = Math.abs(c);
        signed = c;
      }
    }
    return { maxAbs, signed };
  }

  /** Sanity numbers used by the tests and the preview tool. */
  stats() {
    let maxCurv = 0;
    for (let i = 0; i < this.n; i++) maxCurv = Math.max(maxCurv, Math.abs(this.curv[i]));
    const overlaps = [];
    const { n } = this;
    const minSep = Math.ceil(60 / this.ds);
    for (let i = 0; i < n; i += 2) {
      for (let j = i + minSep; j < n; j += 2) {
        if (n - (j - i) < minSep) continue;
        const dy = Math.abs(this.y[i] - this.y[j]);
        if (dy >= 6) continue; // a bridge
        const d = Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]);
        // Railings (or the edge of a railless road) must not reach into each other.
        const reach = (k) => Math.min(
          this.voidL[k] ? this.hw[k] + 1.5 : this.wallL[k],
          this.voidR[k] ? this.hw[k] + 1.5 : this.wallR[k],
        );
        if (d < reach(i) + reach(j)) overlaps.push({ i, j, d: Math.round(d) });
      }
    }
    return {
      length: this.length,
      samples: n,
      closureError: this.closureError,
      netTurn: this.netTurn,
      minRadius: maxCurv > 0 ? 1 / maxCurv : Infinity,
      overlaps,
    };
  }
}
