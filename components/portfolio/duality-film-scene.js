/*
 * The homepage's 3D film: one character, two worlds. A single WebGL renderer draws the research
 * scene and the software scene with one shared camera and joins them along a slanted edge.
 * Everything on screen is a pure function of scroll, so scrolling back rewinds it.
 * Loaded on demand by duality-film.tsx, which owns the scroll shell and all text.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  mergeVertices,
  mergeGeometries,
} from "three/addons/utils/BufferGeometryUtils.js";

/**
 * @param {HTMLElement} root the .film section
 * @param {{ shell: { read(): { i: number, o: number, p: number }, jump: boolean }, signal: AbortSignal,
 *   onReady?: () => void, onLost?: () => void, onEdge?: (x: number) => void }} options
 */
export async function createFilm(
  root,
  { shell, signal, onReady, onLost, onEdge },
) {
  const CREAM = "#f4f1e8",
    DEEP = "#1a2f6b",
    WARM = "#ea9254",
    ESP = "#2c1711",
    GLOW = "#ffd08a",
    NAVY = "#1f3163"; // fixed on purpose: the site's colour picker must not reach the film
  const fontOf = (name, fallback) =>
    getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
  const V = (x, y, z) => new THREE.Vector3(x, y, z),
    C = (c) => new THREE.Color(c);
  const { lerp, clamp, smoothstep } = THREE.MathUtils,
    { sin, cos, PI, sqrt, abs, exp, atan2, max, min, floor } = Math;
  let seed = 7;
  const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    rr = (a, b) => a + (b - a) * rnd();

  const $ = (q) => root.querySelector(q),
    stage = $(".film-stage"),
    sciEl = $(".film-sci"),
    engEl = $(".film-eng");
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: "high-performance",
  });
  let raf = 0;
  const watchers = [],
    watch = (o) => (watchers.push(o), o);
  // Free the GPU when the page changes, so repeated visits never pile up contexts.
  function dispose() {
    cancelAnimationFrame(raf);
    watchers.forEach((o) => o.disconnect());
    for (const sc of scenes)
      sc.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [o.material].flat())
          if (m) {
            m.map?.dispose();
            m.dispose();
          }
      });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
  const scenes = [];
  renderer.domElement.addEventListener(
    "webglcontextlost",
    () => {
      if (!signal.aborted) onLost?.();
    },
    { signal },
  );
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.setClearColor(0x000000, 0);
  const pm = new THREE.PMREMGenerator(renderer);
  const envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);

  /* ---------- geometry helpers ---------- */
  // Parametric surface, u across, v up; smooth across a closed seam.
  function surf(nu, nv, fn, col) {
    const p = [],
      c = [],
      ix = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = fn(i / nu, j / nv);
        p.push(q.x, q.y, q.z);
        if (col) {
          const k = col(q, i / nu, j / nv);
          c.push(k.r, k.g, k.b);
        }
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i,
          b = a + 1,
          d = a + nu + 1;
        ix.push(a, b, d, b, d + 1, d);
      }
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    if (col) g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(ix);
    g = mergeVertices(g, 1e-5);
    g.computeVertexNormals();
    return g;
  }
  // Tapered tube. rad(t) -> [across-normal, across-binormal]; ref(point) fixes the flat side.
  function tube(pts, rad, { n = 24, m = 12, ref, ridge = 0, col } = {}) {
    const cv = new THREE.CatmullRomCurve3(pts),
      fr = [];
    let last = null;
    for (let j = 0; j <= n; j++) {
      const c = cv.getPoint(j / n),
        T = cv.getTangent(j / n);
      let N = ref
        ? ref(c).clone()
        : last
          ? last.clone()
          : abs(T.y) < 0.9
            ? V(0, 1, 0)
            : V(1, 0, 0);
      N.addScaledVector(T, -N.dot(T)).normalize();
      last = N;
      fr.push([c, N, T.clone().cross(N)]);
    }
    return surf(
      m,
      n,
      (u, v) => {
        const [c, N, B] = fr[Math.round(v * n)],
          a = u * 2 * PI,
          [r1, r2] = [].concat(rad(v)),
          k = 1 + ridge * cos(a * 5);
        return c
          .clone()
          .addScaledVector(N, cos(a) * r1 * k)
          .addScaledVector(B, sin(a) * (r2 ?? r1) * k);
      },
      col,
    );
  }
  // Modelling clay: matte, a soft sheen at grazing angles, faint hand-pressed unevenness.
  const clayShader = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vClay;varying float vClayS;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvClay=position;vClayS=length(modelMatrix[0].xyz);",
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
    varying vec3 vClay;varying float vClayS;
    float ch(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float cn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);
      return mix(mix(mix(ch(i),ch(i+vec3(1,0,0)),f.x),mix(ch(i+vec3(0,1,0)),ch(i+vec3(1,1,0)),f.x),f.y),mix(mix(ch(i+vec3(0,0,1)),ch(i+vec3(1,0,1)),f.x),mix(ch(i+vec3(0,1,1)),ch(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
    {float h=(cn(vClay*8.)*.0055+cn(vClay*42.+7.)*.0007)*vClayS;vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);
    vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2);normal=normalize(abs(dt)*normal-g);}`,
      );
  };
  const mat = (color, rough = 0.8, o = {}) => {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      roughness: max(rough, 0.68),
      envMapIntensity: 0.6,
      sheen: 0.08 + 0.42 * C(color).getHSL({}).l,
      sheenRoughness: 0.55,
      sheenColor: C(color).lerp(C("#fff"), 0.35),
      ...o,
    });
    m.onBeforeCompile = clayShader;
    m.customProgramCacheKey = () => "clay";
    return m;
  };
  function mesh(g, m, x = 0, y = 0, z = 0, shadow = true) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = shadow;
    return o;
  }
  const box = (w, h, d, r, m, x, y, z) =>
    mesh(
      new RoundedBoxGeometry(w, h, d, 3, min(r, w / 2.01, h / 2.01, d / 2.01)),
      m,
      x,
      y,
      z,
    );
  const ball = (r, m, x, y, z, s = [1, 1, 1]) => {
    const o = mesh(new THREE.SphereGeometry(r, 28, 20), m, x, y, z);
    o.scale.set(...s);
    return o;
  };

  /* ---------- head: straight-sided, boxy skull above the ears; slim jaw below ---------- */
  const A = 0.372,
    B = 0.51,
    D = 0.4;
  const ringR = (n) => sqrt(max(0, 1 - Math.pow(abs(n), n < 0 ? 5 : 5.5)));
  const low = 0.43; // the face below the ears is shorter than the skull above
  const wid = (n) => (n < 0 ? 1 - 0.49 * Math.pow(-n, 1.1) : 1 - 0.02 * n); // lean cheeks: nearly straight from ear to chin
  const sq = (n) =>
    2 + 0.9 * smoothstep(n, -0.15, 0.4) + 0.35 * smoothstep(-n, 0.4, 0.8); // plan view: squared at the forehead, blunt at the chin
  // Below the ears the front of the face stays forward while the back sweeps in: that is the jawline.
  const front = (n) => (n < 0 ? D - 0.02 * n * n : D),
    ease = (u) => (u < 0.7 ? u : 0.7 + 0.15 * (1 - (1 - (u - 0.7) / 0.3) ** 2)),
    rear = (n) => (n < 0 ? -D + 0.54 * Math.pow(ease(-n), 3) : -D); // easing off rounds the tip
  const mid = (n) => (front(n) + rear(n)) / 2,
    half = (n) => (front(n) - rear(n)) / 2;
  const chin = (x, n) =>
    0.026 * exp(-((x / 0.13) ** 2) - ((n + 0.72) / 0.16) ** 2);
  const headAt = (n, t, k = 1) => {
    const m = sq(n),
      q =
        (ringR(n) * k) /
        Math.pow(Math.pow(abs(sin(t)), m) + Math.pow(abs(cos(t)), m), 1 / m),
      x = sin(t) * q * A * wid(n);
    return V(
      x,
      n * (n < 0 ? low : B) * k,
      mid(n) + cos(t) * q * half(n) + chin(x, n) * smoothstep(cos(t), 0, 0.7),
    );
  };
  const face = (x, y, o = 0) => {
    const n = y / (y < 0 ? low : B),
      R = ringR(n),
      s = x / (A * wid(n) * R),
      m = sq(n);
    return V(
      x,
      y,
      mid(n) +
        Math.pow(max(0, 1 - Math.pow(abs(s), m)), 1 / m) * R * half(n) +
        chin(x, n) +
        o,
    );
  };
  const SKIN = "#e2ad88",
    HAIR = "#65361e",
    DARK = "#211a1c";

  function buildHead() {
    // few, chunky, rounded shapes; the glasses and the sweep of hair carry the likeness
    const G = new THREE.Group(),
      skin = mat(SKIN),
      hair = mat(HAIR, 0.8),
      dark = mat(DARK, 0.7),
      base = C(SKIN),
      stub = C("#a5745a");
    G.add(
      mesh(
        surf(
          72,
          64,
          (u, v) => headAt(-cos(v * PI), (u - 0.5) * 2 * PI),
          (q) =>
            base
              .clone()
              .lerp(
                stub,
                (0.6 * smoothstep(-q.y, 0.12, 0.27) +
                  (q.z > 0
                    ? 0.4 *
                      exp(-((q.x / 0.12) ** 2 + ((q.y + 0.165) / 0.028) ** 2))
                    : 0)) *
                  smoothstep(q.z, -0.05, 0.2),
              ),
        ),
        mat("#fff", 0.8, { vertexColors: true, sheenColor: C("#ffd9c2") }),
      ),
    );
    G.add(
      ball(0.05, skin, 0, -0.075, face(0, -0.075).z + 0.022, [0.95, 0.9, 1]),
    );
    for (const s of [-1, 1]) {
      const e = ball(0.085, skin, s * 0.385, -0.02, -0.02, [0.5, 1, 0.72]);
      e.rotation.z = -s * 0.14;
      G.add(e);
    }
    const ring = mesh(
      new THREE.TorusGeometry(0.026, 0.0095, 12, 28),
      mat("#d9a441", 0.68),
      0.412,
      -0.118,
      0.012,
    );
    ring.rotation.y = 0.9;
    G.add(ring);
    const eyes = [],
      glint = new THREE.MeshBasicMaterial({ color: "#fff" });
    for (const s of [-1, 1]) {
      const g = new THREE.Group(),
        q = face(s * 0.142, 0.012);
      g.position.copy(q);
      g.rotation.y = s * 0.3;
      g.add(
        ball(0.034, dark, 0, 0, 0.002, [0.86, 1.12, 0.5]),
        ball(0.0085, glint, 0.01, 0.015, 0.0175, [1, 1, 0.5]),
      );
      eyes.push(g);
      G.add(g);
      G.add(
        mesh(
          tube(
            [
              face(s * 0.07, 0.15, 0.014),
              face(s * 0.145, 0.166, 0.018),
              face(s * 0.225, 0.146, 0.014),
            ],
            (t) => {
              const k = Math.pow(sin(PI * clamp(t, 0.02, 0.98)), 0.35);
              return [0.02 * k, 0.026 * k];
            },
            { n: 24, m: 14 },
          ),
          hair,
        ),
      );
      // chunky round frames
      const f = new THREE.Group();
      f.position.set(s * 0.147, 0.008, face(0.147, 0.01).z + 0.05);
      f.rotation.y = s * 0.14;
      f.add(mesh(new THREE.TorusGeometry(0.113, 0.0145, 18, 64), dark));
      G.add(f);
      G.add(
        mesh(
          tube(
            [
              V(s * 0.258, 0.03, face(0.147, 0.01).z + 0.03),
              V(s * 0.36, 0.036, 0.21),
              V(s * 0.4, 0.036, 0.02),
            ],
            () => 0.0125,
            { n: 24, m: 12 },
          ),
          dark,
        ),
      );
    }
    const gz = face(0.147, 0.01).z + 0.06;
    G.add(
      mesh(
        tube(
          [V(-0.042, 0.03, gz), V(0, 0.046, gz + 0.012), V(0.042, 0.03, gz)],
          () => 0.0125,
          { n: 14, m: 12 },
        ),
        dark,
      ),
    );
    // one simple open smile
    const mx = 0.098,
      top = (u) => -0.218 + 0.024 * u * u,
      bot = (u) => top(u) - 0.056 * sqrt(max(0, 1 - u * u)),
      strip = (a, b, o, w = 1) =>
        surf(40, 10, (u, v) => {
          const k = (u * 2 - 1) * w;
          return face(k * mx, lerp(b(k), a(k), v), o);
        });
    G.add(
      mesh(strip(top, bot, 0.004), mat("#33201f", 0.8), 0, 0, 0, false),
      mesh(
        strip(
          (u) => top(u) - 0.003,
          (u) => top(u) - 0.038 * sqrt(max(0, 1 - u * u)),
          0.009,
          0.93,
        ),
        mat("#fbf5ea", 0.7),
        0,
        0,
        0,
        false,
      ),
    );

    // hair: a thick cap and a handful of fat rolled locks swept from a side part
    const geos = [],
      line0 = (t) => {
        const a = abs(t);
        return a < 0.6
          ? 0.5
          : a < 1.35
            ? lerp(0.5, 0.12, smoothstep(a, 0.6, 1.35))
            : a < 1.9
              ? lerp(0.12, -0.1, (a - 1.35) / 0.55)
              : lerp(-0.1, -0.55, smoothstep(a, 1.9, 2.6));
      };
    geos.push(
      surf(90, 70, (u, v) => {
        const n = -cos(v * PI),
          t = (u - 0.5) * 2 * PI,
          k = sqrt(smoothstep(n, line0(t) - 0.03, line0(t) + 0.16));
        return headAt(
          n,
          t,
          lerp(0.92, lerp(1.055, 1.1, smoothstep(n, 0.25, 0.75)), k),
        );
      }),
    );
    const dir = (f, t) => V(sin(f) * sin(t), cos(f), sin(f) * cos(t)),
      at = (d, k) => {
        const q = headAt(clamp(d.y, -0.98, 0.985), atan2(d.x, d.z), k);
        q.x *= 0.91;
        q.z *= q.z > 0 ? 0.965 : 0.95;
        return q;
      }; // keep locks flush with the straight sides
    const lock = (
      f0,
      t0,
      f1,
      t1,
      w,
      th,
      lift,
      bend = 0,
      end = 1.09,
      wave = 0,
      ph = 0,
    ) => {
      // wave: S-curve across the lock and a matching ripple in height
      const a = dir(f0, t0),
        b = dir(f1, t1),
        pts = [],
        side = a.clone().cross(b).normalize();
      for (let i = 0; i <= 18; i++) {
        const t = i / 18,
          q = t * 3.1 * PI + ph,
          g = wave * smoothstep(t, 0.0, 0.45),
          d = a
            .clone()
            .lerp(b, t)
            .addScaledVector(side, bend * sin(PI * t) + g * sin(q))
            .normalize();
        pts.push(
          at(
            d,
            lerp(1.07, end, t) +
              lift * sin(PI * Math.pow(t, 0.75)) +
              g * 0.45 * cos(q),
          ),
        );
      }
      geos.push(
        tube(
          pts,
          (t) => {
            const e =
              t < 0.18
                ? sqrt(1 - ((0.18 - t) / 0.18) ** 2)
                : t > 0.45
                  ? Math.pow(max(0, 1 - ((t - 0.45) / 0.55) ** 2.2), 0.72)
                  : 1;
            return [th * e + 0.0008, w * e * (1 - 0.12 * t) + 0.0008];
          },
          { ref: (q) => q.clone().normalize(), n: 64, m: 24 },
        ),
      );
    };
    // crown: low waves brushed over from the part
    const wv = (f1, t1, ph, o = {}) =>
      lock(
        o.f0 ?? 0.46,
        o.t0 ?? 0.85,
        f1,
        t1,
        o.w ?? 0.054,
        o.th ?? 0.046,
        o.lift ?? 0.05,
        o.bend ?? -0.05,
        o.end ?? 1.09,
        o.wave ?? 0.15,
        ph,
      );
    for (const [i, t] of [-2.5, -2.1, -1.75, -1.42].entries())
      wv(1.05, t, 0.3 + i * 0.35, {
        f0: 0.36,
        t0: 1,
        w: 0.066,
        lift: 0.02,
        end: 1.075,
        wave: 0.13,
        bend: 0,
      });
    for (const [i, t] of [2.5, 2.05, 1.65].entries())
      wv(1.0, t, i * 0.4, {
        f0: 0.4,
        t0: 1.2,
        w: 0.062,
        lift: 0.015,
        end: 1.07,
        wave: 0.12,
        bend: 0,
      });
    // wavy fringe: S-curved locks falling over part of the forehead, tips curling at different heights
    wv(1.26, -1.2, 0.2);
    wv(1.36, -0.98, 1.1, { lift: 0.08, end: 1.13 });
    wv(1.24, -0.78, 0.4, { lift: 0.08, end: 1.11 });
    wv(1.38, -0.56, 1.7, { lift: 0.1, end: 1.15, w: 0.05 });
    wv(1.2, -0.36, 0.5, { lift: 0.09, end: 1.12 });
    wv(1.32, -0.12, 1.8, { lift: 0.11, end: 1.14, w: 0.046 });
    wv(1.13, 0.08, 0.6, { lift: 0.09, end: 1.11, w: 0.05 });
    wv(1.2, 0.32, 1.9, { lift: 0.08, end: 1.1, w: 0.046 });
    wv(1.04, 0.54, 0.7, { lift: 0.07, w: 0.048 });
    wv(1.08, 0.86, 1.3, { lift: 0.05, w: 0.048, bend: 0.06 });
    wv(1.02, 1.2, 0.5, { lift: 0.03, w: 0.05, bend: 0.05, end: 1.08 });
    G.add(mesh(mergeGeometries(geos), hair));
    G.userData.eyes = eyes;
    return G;
  }

  /* ---------- body: one silhouette, two outfits ---------- */
  const torso = new THREE.CatmullRomCurve3(
    [
      [0.45, -0.4, 0.28],
      [0.47, 0.15, 0.3],
      [0.53, 0.45, 0.31],
      [0.555, 0.64, 0.29],
      [0.47, 0.785, 0.25],
      [0.31, 0.875, 0.2],
      [0.185, 0.95, 0.165],
      [0.16, 1.03, 0.15],
    ].map((a) => V(...a)),
  );
  const tY = [];
  for (let i = 0; i <= 200; i++) tY.push(torso.getPoint(i / 200));
  const ringAt = (y) => {
    let i = 0;
    while (i < 199 && tY[i + 1].y < y) i++;
    const a = tY[i],
      b = tY[i + 1];
    return a.clone().lerp(b, clamp((y - a.y) / (b.y - a.y), 0, 1));
  };
  const bodyAt = (y, t, o = 0) => {
    const r = ringAt(y);
    return V(sin(t) * (r.x + o), y, cos(t) * (r.z + o));
  };

  function hand(curl, skin) {
    // fingers along +z, palm down
    const g = new THREE.Group();
    g.add(ball(0.082, skin, 0, 0, 0.03, [0.95, 0.56, 1.08]));
    [-0.048, -0.017, 0.015, 0.045].forEach((x, i) => {
      const L = [0.105, 0.125, 0.118, 0.092][i],
        s = x * 1.15;
      g.add(
        mesh(
          tube(
            [
              V(x, 0.004, 0.07),
              V(s, 0.012, 0.07 + L * 0.5),
              V(s, 0.004 - curl * L * 0.55, 0.07 + L * (1 - 0.25 * curl)),
              V(s, -curl * L * 1.05, 0.07 + L * (1.02 - 0.55 * curl)),
            ],
            (t) => 0.0235 * (t > 0.95 ? 0.8 : 1),
            { n: 14, m: 10 },
          ),
          skin,
        ),
      );
      g.add(
        ball(
          0.0205,
          skin,
          s,
          -curl * L * 1.05,
          0.07 + L * (1.02 - 0.55 * curl),
        ),
      );
    });
    return g;
  }
  const thumb = (g, s, skin) =>
    g.add(
      mesh(
        tube(
          [
            V(s * 0.04, 0, 0.0),
            V(s * 0.085, 0.004, 0.045),
            V(s * 0.095, -0.004, 0.1),
          ],
          () => 0.0245,
          { n: 12, m: 10 },
        ),
        skin,
      ),
      ball(0.0243, skin, s * 0.095, -0.004, 0.1),
    );

  function buildCharacter(kind, headProto) {
    const G = new THREE.Group(),
      eng = kind === "eng",
      skin = mat(SKIN, 0.58);
    const shirtM = mat("#b4b9ea", 0.8, { side: THREE.DoubleSide }),
      clothM = mat(eng ? "#a8432a" : "#e8dcc2", 0.86, {
        side: THREE.DoubleSide,
      }),
      foldM = mat(eng ? "#ba5034" : "#f3e9d3", 0.86, {
        side: THREE.DoubleSide,
      });
    G.add(
      mesh(
        surf(56, 40, (u, v) =>
          bodyAt(lerp(-0.38, 0.93, v), (u - 0.5) * 2 * PI),
        ),
        shirtM,
      ),
    );
    G.add(
      mesh(
        tube(
          [V(0, 0.82, -0.02), V(0, 0.95, -0.015), V(0, 1.2, 0.0)],
          () => [0.145, 0.135],
          { n: 10, m: 28 },
        ),
        skin,
      ),
    );
    // open neck
    G.add(
      mesh(
        surf(20, 16, (u, v) => {
          const y = lerp(0.7, 0.96, v);
          return bodyAt(y, (u * 2 - 1) * 0.6 * Math.pow(v, 0.75), 0.007);
        }),
        skin,
        0,
        0,
        0,
        false,
      ),
    );
    // placket + buttons
    G.add(
      mesh(
        surf(4, 24, (u, v) =>
          bodyAt(lerp(-0.35, 0.705, v), (u * 2 - 1) * 0.055, 0.007),
        ),
        shirtM,
      ),
    );
    for (const y of [0.54, 0.34, 0.14]) {
      const p = bodyAt(y, 0, 0.012);
      G.add(ball(0.021, mat("#f3efe6"), p.x, p.y, p.z, [1, 1, 0.5]));
    }
    // open collar, worn over both outfits; beads give every cloth edge a rolled thickness
    const colM = mat("#c3c7f1", 0.8, { side: THREE.DoubleSide }),
      bead = (fn, rad, m, n = 40) =>
        G.add(
          mesh(
            tube(
              Array.from({ length: 15 }, (_, i) => fn(i / 14)),
              (t) => rad * (t < 0.05 || t > 0.95 ? 0.75 : 1),
              { n, m: 12 },
            ),
            m,
          ),
        );
    for (const s of [-1, 1]) {
      const col = (u, v) => {
        const t = lerp(0.42, PI, u),
          L = 0.085 + 0.17 * exp(-(((t - 0.42) / 0.3) ** 2)),
          b = bodyAt(1.0 - 0.035 * cos(t) - L, t, 0.1);
        const a = V(sin(t) * 0.182, 1.02 - 0.05 * cos(t), cos(t) * 0.17 - 0.01),
          q = a.lerp(b, 1 - v);
        const k = 0.022 * sin(PI * v);
        q.x += sin(t) * k;
        q.z += cos(t) * k;
        q.y += k;
        q.x *= s;
        return q;
      };
      G.add(mesh(surf(26, 10, col), colM));
      bead((u) => col(u, 0), 0.017, colM, 60);
      bead((v) => col(0, v), 0.017, colM);
      bead((u) => col(u, 1), 0.017, colM, 50);
      const tip = col(0, 0);
      G.add(ball(0.017, colM, tip.x, tip.y, tip.z));
    }
    // open hoodie, or a V-neck jumper: same body, different front cut
    const gap = (y) =>
      eng
        ? lerp(0.36, 0.56, smoothstep(y, -0.2, 0.75))
        : 0.62 * Math.pow(clamp((y - 0.5) / 0.4, 0, 1), 0.8);
    G.add(
      mesh(
        surf(72, 48, (u, v) => {
          const y = lerp(-0.4, 0.9, v),
            g = gap(y);
          return bodyAt(y, lerp(g, 2 * PI - g, u), 0.036);
        }),
        clothM,
      ),
    );
    for (const s of [-1, 1]) {
      bead(
        (v) => {
          const y = lerp(eng ? -0.38 : 0.5, 0.88, v);
          return bodyAt(y, s * gap(y), 0.04);
        },
        eng ? 0.024 : 0.03,
        eng ? clothM : foldM,
        60,
      );
      if (eng) {
        G.add(
          mesh(
            surf(3, 30, (u, v) => {
              const y = lerp(-0.38, 0.86, v);
              return bodyAt(y, s * (gap(y) + u * 0.05 - 0.01), 0.05);
            }),
            foldM,
          ),
        );
        const x = s * 0.2;
        G.add(
          mesh(
            tube(
              [
                V(x, 0.86, 0.24),
                V(x * 1.05, 0.7, 0.335),
                V(x * 0.98, 0.5, 0.362),
                V(x * 1.02, 0.4, 0.36),
              ],
              () => 0.0155,
              { n: 24, m: 12 },
            ),
            mat("#ece6da"),
          ),
        );
      }
    }
    if (eng)
      G.add(
        mesh(
          tube(
            [
              V(-0.3, 0.82, 0.12),
              V(-0.33, 0.9, -0.08),
              V(-0.2, 0.96, -0.25),
              V(0, 0.98, -0.3),
              V(0.2, 0.96, -0.25),
              V(0.33, 0.9, -0.08),
              V(0.3, 0.82, 0.12),
            ],
            (t) => {
              const k = sin(PI * t);
              return [0.045 + 0.06 * k, 0.05 + 0.05 * k];
            },
            { n: 40, m: 16 },
          ),
          clothM,
        ),
      );
    // arms
    const arm = (s, el, wr) => {
      const sh = V(s * 0.3, 0.655, -0.01),
        mid = V(s * 0.555, 0.535, 0.02),
        e = V(...el),
        w = V(...wr),
        d = w.clone().sub(e).normalize();
      G.add(
        mesh(
          tube(
            [sh, mid, e, w],
            (t) =>
              lerp(0.155, 0.092, Math.pow(t, 0.8)) *
              (t < 0.12 ? 0.35 + 0.65 * sqrt(t / 0.12) : 1),
            { n: 40, m: 24 },
          ),
          clothM,
        ),
      );
      G.add(
        mesh(
          tube(
            [
              w.clone().addScaledVector(d, -0.05),
              w.clone().addScaledVector(d, 0.03),
            ],
            () => 0.077,
            { n: 4, m: 20 },
          ),
          shirtM,
        ),
      );
      G.add(
        mesh(
          tube(
            [
              w.clone().addScaledVector(d, -0.02),
              w.clone().addScaledVector(d, 0.1),
            ],
            () => 0.05,
            { n: 4, m: 16 },
          ),
          skin,
        ),
      );
      return w.clone().addScaledVector(d, 0.1);
    };
    const put = (p, rx, ry, rz, curl, s) => {
      const h = hand(curl, skin);
      thumb(h, s, skin);
      h.position.copy(p);
      h.rotation.set(rx, ry, rz, "YXZ");
      G.add(h);
      return h;
    };
    put(
      arm(-1, [-0.74, 0.2, 0.2], [-0.36, 0.13, 0.52]),
      0.12,
      0.45,
      0,
      0.55,
      1,
    );
    put(arm(1, [0.74, 0.2, 0.2], [0.36, 0.13, 0.52]), 0.12, -0.45, 0, 0.55, -1);
    const head = headProto.clone();
    head.position.set(0, 1.46, 0.03);
    head.scale.setScalar(0.9);
    // eyes must be re-found on the clone; order is preserved
    head.userData = {
      eyes: headProto.userData.eyes.map(
        (e) => head.children[headProto.children.indexOf(e)],
      ),
    };
    if (eng) {
      // headphones
      const hp = mat("#f6ead8"),
        pad = mat(ESP);
      head.add(
        mesh(
          tube(
            [
              V(-0.475, 0.02, -0.03),
              V(-0.515, 0.28, -0.03),
              V(-0.42, 0.53, -0.05),
              V(0, 0.675, -0.06),
              V(0.42, 0.53, -0.05),
              V(0.515, 0.28, -0.03),
              V(0.475, 0.02, -0.03),
            ],
            () => [0.03, 0.045],
            { ref: (q) => V(q.x, q.y, 0), n: 60, m: 14 },
          ),
          hp,
        ),
      );
      for (const s of [-1, 1]) {
        const c = mesh(
          new THREE.CapsuleGeometry(0.105, 0.02, 12, 36),
          hp,
          s * 0.485,
          -0.01,
          -0.03,
        );
        c.rotation.z = PI / 2;
        c.scale.y = 0.42;
        const d = mesh(
          new THREE.TorusGeometry(0.09, 0.036, 14, 36),
          pad,
          s * 0.45,
          -0.01,
          -0.03,
        );
        d.rotation.y = PI / 2;
        head.add(c, d);
      }
    }
    G.add(head);
    G.userData.head = head;
    return G;
  }

  /* ---------- canvas textures ---------- */
  const MONO =
    fontOf("--font-ibm-plex-mono", '"IBM Plex Mono"') + ",Menlo,monospace";
  function canvasTex(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d");
    draw(x, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.userData = { x, w, h };
    return t;
  }
  // tiny typesetter: _{sub} ^{sup}
  function equation(src, color, H = 0.3, opacity = 1) {
    const S = 110,
      F = '"STIX Two Text","Cambria Math","Times New Roman",serif',
      parts = src.split(/([_^]\{[^}]*\})/).filter(Boolean);
    const run = (x) => {
      let px = 20;
      for (const p of parts) {
        const m = /^([_^])\{(.*)\}$/.exec(p);
        x.font = `italic ${m ? S * 0.6 : S}px ${F}`;
        x.fillText(m ? m[2] : p, px, 130 + (m ? (m[1] === "_" ? 26 : -44) : 0));
        px += x.measureText(m ? m[2] : p).width + (m ? 4 : 0);
      }
      return px + 20;
    };
    const w = Math.ceil(run(document.createElement("canvas").getContext("2d")));
    const t = canvasTex(w, 190, (x) => {
      x.fillStyle = color;
      run(x);
    });
    return new THREE.Mesh(
      new THREE.PlaneGeometry((H * w) / 190, H),
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
  }
  function backdrop(color, dots) {
    const t = canvasTex(128, 128, (x) => {
      x.fillStyle = x.strokeStyle = color;
      if (dots) {
        x.beginPath();
        x.arc(64, 64, 3.2, 0, 7);
        x.fill();
      } else {
        x.lineWidth = 1.6;
        x.strokeRect(0, 0, 128, 128);
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(44, 26);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 17.7),
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        opacity: dots ? 0.3 : 0.17,
        depthWrite: false,
      }),
    );
    m.position.set(0, 1, -6);
    return m;
  }

  /* ---------- props ---------- */
  const O = new THREE.Object3D();
  function neuralNet() {
    // a real tiny MLP: sphere brightness is its live activation
    const G = new THREE.Group(),
      L = [4, 6, 6, 3],
      pos = [],
      W = [];
    L.forEach((n, l) =>
      pos.push(
        Array.from({ length: n }, (_, i) => {
          const a = (i / n) * 2 * PI + l * 0.5,
            r = [0.34, 0.52, 0.52, 0.27][l];
          return V((l - 1.5) * 0.62, cos(a) * r, sin(a) * r);
        }),
      ),
    );
    for (let l = 0; l < 3; l++)
      W.push(pos[l].map(() => pos[l + 1].map(() => rr(-1.5, 1.5))));
    const E = [];
    pos
      .slice(0, 3)
      .forEach((a, l) =>
        a.forEach((p, i) =>
          pos[l + 1].forEach((q, j) => E.push([p, q, l, i, j])),
        ),
      );
    const em = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1, 1, 1, 6),
        new THREE.MeshStandardMaterial({
          roughness: 0.9,
          envMapIntensity: 0.5,
        }),
        E.length,
      ),
      lo = C("#3d58a3"),
      hi = C("#d5e2ff"),
      dim = C("#3f68cf"),
      wh = C(CREAM);
    E.forEach(([p, q, l, i, j], k) => {
      O.position.copy(p).lerp(q, 0.5);
      O.quaternion.setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize());
      const r = 0.0025 + (0.0045 * abs(W[l][i][j])) / 1.5;
      O.scale.set(r, p.distanceTo(q), r);
      O.updateMatrix();
      em.setMatrixAt(k, O.matrix);
    });
    const N = pos.flat(),
      nm = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.078, 28, 20),
        mat("#fff", 0.35),
        N.length,
      );
    nm.castShadow = true;
    O.quaternion.identity();
    O.scale.setScalar(1);
    N.forEach((p, i) => {
      O.position.copy(p);
      O.updateMatrix();
      nm.setMatrixAt(i, O.matrix);
    });
    const P = 14,
      pmx = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.021, 12, 10),
        mat(CREAM, 0.3, { emissive: CREAM, emissiveIntensity: 0.5 }),
        P,
      );
    G.add(em, nm, pmx);
    const c = new THREE.Color();
    G.userData.tick = (t) => {
      let a = pos[0].map((_, i) => sin(t * 0.7 + i * 1.9)),
        k = 0,
        e = 0;
      const front = ((t * 0.55) % 1) * 4 - 0.5; // forward pass sweeps layer by layer
      for (let l = 0; l < 4; l++) {
        a.forEach((v) =>
          nm.setColorAt(k++, c.copy(dim).lerp(wh, clamp(0.5 + 0.5 * v, 0, 1))),
        );
        if (l < 3) {
          const nx = pos[l + 1].map((_, j) =>
            Math.tanh(a.reduce((s, v, i) => s + v * W[l][i][j], 0)),
          );
          a.forEach((v, i) =>
            nx.forEach((_, j) =>
              em.setColorAt(
                e++,
                c
                  .copy(lo)
                  .lerp(
                    hi,
                    clamp(
                      abs(v * W[l][i][j]) * 0.45 +
                        0.45 * exp(-(((front - l - 0.5) * 2) ** 2)),
                      0,
                      1,
                    ),
                  ),
              ),
            ),
          );
          a = nx;
        }
      }
      nm.instanceColor.needsUpdate = em.instanceColor.needsUpdate = true;
      for (let i = 0; i < P; i++) {
        const s = t * 0.55 + (i / P) * 0.12,
          cyc = Math.floor(s),
          f = (s - cyc) * 3,
          l = min(2, Math.floor(f)),
          es = E.filter((x) => x[2] === l),
          h = es[(i * 7 + cyc * 5 + l * 3) % es.length];
        O.position.copy(h[0]).lerp(h[1], smoothstep(f - l, 0, 1));
        O.updateMatrix();
        pmx.setMatrixAt(i, O.matrix);
      }
      pmx.instanceMatrix.needsUpdate = true;
      G.rotation.x = t * 0.12;
    };
    G.userData.tick(0);
    return G;
  }
  function appBuild() {
    // interface blocks fly in and lock together
    const G = new THREE.Group(),
      PANEL = "#3a1f17",
      W = 1.72,
      H = 1.2,
      m = (c) => mat(c, 0.45),
      mid = "#6b3a28",
      pb = "#d9683a";
    G.add(box(W, H, 0.05, 0.05, m(PANEL), 0, 0, 0));
    const B = [
      [1.6, 0.12, "#f3b26b", 0, 0.48],
      [0.34, 0.84, mid, -0.63, -0.05],
      [0.36, 0.24, pb, -0.23, 0.25],
      [0.36, 0.24, pb, 0.19, 0.25],
      [0.36, 0.24, "#ffc65c", 0.61, 0.25],
      [1.2, 0.5, mid, 0.19, -0.22],
    ];
    [0.12, 0.2, 0.17, 0.28, 0.26, 0.36, 0.4].forEach((h, i) =>
      B.push([
        0.1,
        h,
        i === 6 ? CREAM : "#f3a45e",
        -0.28 + i * 0.157,
        -0.43 + h / 2,
      ]),
    );
    const it = B.map(([w, h, c, x, y], i) => {
      const o = box(w, h, 0.06, 0.022, m(c), x, y, 0);
      o.userData = {
        x,
        y,
        z: i > 5 ? 0.125 : 0.06,
        i,
        a: rr(-1, 1),
        b: rr(-1, 1),
      };
      G.add(o);
      return o;
    });
    G.userData.pose = (c) => {
      for (const o of it) {
        const d = o.userData,
          q = 1 - Math.pow(1 - clamp((c - 0.3 - d.i * 0.34) / 0.9, 0, 1), 4);
        o.position.set(
          d.x + d.a * 0.5 * (1 - q),
          d.y + d.b * 0.4 * (1 - q),
          d.z + (1 - q) * 0.9,
        );
        o.rotation.set((1 - q) * d.b, (1 - q) * d.a, 0);
        o.scale.setScalar(max(0.001, q));
      }
    };
    G.userData.pose(9);
    return G;
  }
  function desk(top, edge) {
    const G = new THREE.Group(),
      front = box(2.02, 1.9, 0.05, 0.02, mat(edge, 0.7), 0, -1.02, 1.45);
    front.receiveShadow = false;
    G.add(box(2.24, 0.075, 1.5, 0.035, mat(top, 0.6), 0, -0.04, 0.82), front);
    return G;
  }

  /* ---------- on the monitor: clay pieces in screen units (2 wide, 1.16 high), +z toward the viewer ---------- */
  const SANS =
      fontOf("--font-archivo", "Archivo") + ',"Helvetica Neue",sans-serif',
    RES = 640;
  const ink = (
    x,
    str,
    px,
    py,
    size,
    color,
    { w = 600, f = SANS, al = "left" } = {},
  ) => {
    x.font = `${w} ${size * RES}px ${f}`;
    x.fillStyle = color;
    x.textAlign = al;
    x.textBaseline = "middle";
    x.fillText(str, px * RES, py * RES);
  };
  function card(w, h, color, draw, d = 0.05, rad = 0.035) {
    // a clay slab with crisp type laid on top
    const G = new THREE.Group();
    G.add(box(w, h, d, rad, mat(color), 0, 0, 0));
    if (draw) {
      const t = canvasTex(Math.round(w * RES), Math.round(h * RES), (x) =>
        draw(x, w, h),
      );
      t.generateMipmaps = true;
      G.add(
        mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({
            map: t,
            transparent: true,
            depthWrite: false,
          }),
          0,
          0,
          d / 2 + 0.002,
          false,
        ),
      );
      G.userData.redraw = (f) => {
        const { x } = t.userData;
        x.clearRect(0, 0, x.canvas.width, x.canvas.height);
        f(x, w, h);
        t.needsUpdate = true;
      };
    }
    return G;
  }
  const chip = (str, color, fg, w = 0.44, size = 0.056) =>
    card(
      w,
      0.115,
      color,
      (x, W, H) =>
        ink(x, str, W / 2, H / 2 + 0.003, size, fg, { al: "center" }),
      0.04,
      0.04,
    );
  const link = (a, b, color, rad = 0.0085, lift = 0) => {
    const m = a.clone().lerp(b, 0.5);
    m.z += lift;
    return mesh(
      tube([a, m, b], () => rad, { n: 18, m: 8 }),
      mat(color),
    );
  };
  const curveOf = (a, b, lift) => {
    const m = a.clone().lerp(b, 0.5);
    m.z += lift;
    return new THREE.CatmullRomCurve3([a, m, b]);
  };
  // A beat owns pieces [object,x,y,z,delay]; every piece pops in on its delay and out at the end. delay<0 = already there.
  function beat(list, { last = false, run } = {}) {
    const G = new THREE.Group(),
      it = list.map(([o, x, y, z, d], i) => {
        const g = new THREE.Group();
        g.add(o);
        G.add(g);
        return { g, b: V(x, y, z), d, a: rr(-1, 1), i };
      });
    G.userData.set = (q, t) => {
      G.visible = q > -0.02 && (last || q < 1);
      if (!G.visible) return;
      const out = last ? 0 : smoothstep(q, 0.9, 1);
      for (const e of it) {
        const k =
          (1 - Math.pow(1 - clamp((q - e.d) / 0.15, 0, 1), 3)) * (1 - out);
        e.g.visible = k > 0.004;
        e.g.scale.setScalar(max(0.001, k));
        e.g.position.set(
          e.b.x + e.a * 0.18 * (1 - k),
          e.b.y - 0.12 * (1 - k) + sin(t * 0.9 + e.i * 1.7) * 0.005,
          e.b.z + (out > 0 ? -0.05 : 0.35) * (1 - k),
        );
        e.g.rotation.set(0, e.a * 0.7 * (1 - k), e.a * 0.25 * (1 - k));
      }
      run?.(q, t);
    };
    return G;
  }
  function screenOf(kind, beats) {
    const G = new THREE.Group(),
      eng = kind === "eng",
      shell = eng ? "#5a3527" : "#c9d6f5",
      inner = new THREE.Group();
    G.add(
      box(1.12, 0.7, 0.07, 0.05, mat(shell), 0, 0, -0.045),
      box(
        1.03,
        0.61,
        0.03,
        0.03,
        mat(eng ? "#2a130c" : "#0d1a44", 0.95, { sheen: 0 }),
        0,
        0,
        -0.01,
      ),
    );
    const back = ball(0.2, mat(shell), 0, -0.02, -0.08, [1.25, 0.95, 0.35]);
    G.add(back);
    G.add(
      mesh(
        new THREE.TorusGeometry(0.055, 0.013, 12, 36),
        mat(eng ? GLOW : "#3f68cf"),
        0,
        -0.02,
        -0.152,
      ),
    );
    G.add(
      box(0.09, 0.2, 0.05, 0.02, mat(shell), 0, -0.38, -0.07),
      box(0.42, 0.03, 0.24, 0.015, mat(shell), 0, -0.405, -0.05),
    );
    inner.scale.setScalar(0.5);
    inner.position.z = 0.012;
    beats.forEach((b) => inner.add(b));
    G.add(inner);
    G.position.set(0, 0.42, 1.33);
    G.rotation.y = PI;
    G.userData.set = (prog, t) =>
      beats.forEach((b, i) => b.userData.set(prog * beats.length - i, t));
    return G;
  }
  function researchBeats() {
    const W = "#f4f1e8",
      I = "#16224c",
      G2 = "#56628c",
      BL = "#3f68cf",
      Y = "#ffd25e";
    // 1 find
    const q = "flow matching for generative models",
      bar = card(1.8, 0.17, W, () => {}, 0.06, 0.06);
    let typed = -1;
    const type = (n) => {
      if (n === typed) return;
      typed = n;
      bar.userData.redraw((x, w, h) => {
        ink(x, "Search papers", 0.09, h / 2, 0.05, G2, { w: 500 });
        const z = q.slice(0, n);
        ink(x, z, 0.5, h / 2, 0.066, I);
        x.fillStyle = BL;
        x.fillRect(
          0.515 * RES + x.measureText(z).width,
          0.045 * RES,
          0.012 * RES,
          0.08 * RES,
        );
      });
    };
    type(q.length);
    const rows = [
      ["Flow Matching for Generative Modeling", "Lipman et al., 2022"],
      ["Denoising Diffusion Probabilistic Models", "Ho et al., 2020"],
    ].map(([a, b], i) =>
      card(1.8, 0.165, i ? "#b9c9f2" : Y, (x, w, h) => {
        ink(x, a, 0.07, h / 2 - 0.024, 0.06, I, { w: 800 });
        ink(x, b, 0.07, h / 2 + 0.045, 0.042, i ? "#3a4a80" : "#5d4a10", {
          w: 500,
        });
        ink(x, "arXiv", w - 0.07, h / 2, 0.046, i ? "#3a4a80" : "#5d4a10", {
          w: 500,
          f: MONO,
          al: "right",
        });
      }),
    );
    // noise turns into an infrared picture, one denoising step per tile
    const heat = (v) => {
      const c = [
          [13, 8, 60],
          [96, 12, 140],
          [214, 52, 88],
          [255, 150, 40],
          [255, 244, 190],
        ],
        f = clamp(v, 0, 0.999) * 4,
        i = Math.floor(f);
      return c[i].map((q, j) => lerp(q, c[i + 1][j], f - i) | 0);
    };
    const thermal = (u, v) => {
      const g = (x, y, a, b) => exp(-(((u - x) / a) ** 2) - ((v - y) / b) ** 2);
      return clamp(
        0.16 +
          0.12 * v +
          0.95 * g(0.4, 0.3, 0.09, 0.11) +
          0.8 * g(0.4, 0.62, 0.13, 0.2) +
          0.55 * g(0.4, 0.95, 0.12, 0.2) +
          0.6 * g(0.78, 0.74, 0.13, 0.09) +
          0.4 * g(0.7, 0.6, 0.05, 0.07),
        0,
        1,
      );
    };
    const tiles = [0, 1, 2, 3, 4].map((i) =>
      card(
        0.335,
        0.335,
        i === 4 ? Y : "#2f4a94",
        (x, w) => {
          const N = 26,
            c = ((w - 0.04) * RES) / N,
            m = smoothstep(i / 4, 0, 1);
          for (let a = 0; a < N; a++)
            for (let b = 0; b < N; b++) {
              const v = lerp(rnd(), thermal((a + 0.5) / N, (b + 0.5) / N), m);
              x.fillStyle = `rgb(${heat(v)})`;
              x.fillRect(0.02 * RES + a * c, 0.02 * RES + b * c, c + 1, c + 1);
            }
        },
        0.05,
        0.03,
      ),
    );
    const find = beat(
      [
        [bar, 0, 0.44, 0.06, -1],
        ...rows.map((o, i) => [o, 0, 0.235 - i * 0.195, 0.05, 0.2 + i * 0.08]),
        ...tiles.map((o, i) => [
          o,
          -0.732 + i * 0.366,
          -0.29,
          0.07 + (i === 4 ? 0.05 : 0),
          0.38 + i * 0.07,
        ]),
      ],
      { run: (k) => type(Math.round(q.length * clamp(k / 0.2 + 0.25, 0, 1))) },
    );
    // 2 forgery: the detector's weak spot, raised as a relief map, gives the pasted object away
    const pic = card(
      0.92,
      0.74,
      W,
      (x, w, h) => {
        const P = (f, c) => {
            x.fillStyle = c;
            x.beginPath();
            f();
            x.fill();
          },
          X = (v) => v * RES;
        x.save();
        x.beginPath();
        x.roundRect(X(0.035), X(0.035), X(w - 0.07), X(h - 0.07), 14);
        x.clip();
        x.fillStyle = "#9fc0f7";
        x.fillRect(0, 0, X(w), X(h));
        P(() => x.arc(X(0.2), X(0.19), X(0.065), 0, 7), "#ffe39a");
        P(() => {
          x.moveTo(0, X(0.46));
          x.lineTo(X(0.27), X(0.2));
          x.lineTo(X(0.5), X(0.46));
        }, "#6f8fdc");
        P(() => {
          x.moveTo(X(0.3), X(0.46));
          x.lineTo(X(0.62), X(0.14));
          x.lineTo(X(0.95), X(0.46));
        }, "#5273c9");
        x.fillStyle = "#3558b0";
        x.fillRect(0, X(0.45), X(w), X(h));
        x.fillStyle = "#7f9fe8";
        for (const [a, b, l] of [
          [0.1, 0.55, 0.16],
          [0.3, 0.64, 0.12],
          [0.12, 0.67, 0.1],
          [0.7, 0.66, 0.14],
        ])
          x.fillRect(X(a), X(b), X(l), X(0.01));
        P(() => {
          x.moveTo(X(0.5), X(0.49));
          x.lineTo(X(0.8), X(0.49));
          x.lineTo(X(0.74), X(0.57));
          x.lineTo(X(0.56), X(0.57));
        }, "#8c3f2c");
        P(() => {
          x.moveTo(X(0.64), X(0.26));
          x.lineTo(X(0.64), X(0.47));
          x.lineTo(X(0.79), X(0.47));
        }, "#fff6e4");
        P(() => {
          x.moveTo(X(0.62), X(0.3));
          x.lineTo(X(0.62), X(0.47));
          x.lineTo(X(0.52), X(0.47));
        }, "#ff9f7a");
        x.restore();
      },
      0.05,
      0.03,
    );
    const frame = new THREE.Group(),
      fm = mat(Y);
    for (const [w, h, x, y] of [
      [0.4, 0.022, 0, 0.2],
      [0.4, 0.022, 0, -0.2],
      [0.022, 0.42, -0.2, 0],
      [0.022, 0.42, 0.2, 0],
    ])
      frame.add(box(w, h, 0.03, 0.008, fm, x, y, 0));
    frame.position.set(0.195, -0.045, 0.05);
    pic.add(frame);
    const NX = 11,
      NY = 9,
      cw = 0.0835,
      relief = new THREE.Group(),
      bricks = new THREE.InstancedMesh(
        new RoundedBoxGeometry(0.076, 0.076, 1, 2, 0.012),
        mat("#fff"),
        NX * NY,
      ),
      hv = [];
    bricks.castShadow = bricks.receiveShadow = true;
    bricks.frustumCulled = false;
    relief.add(bricks);
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const u = (i + 0.5) / NX,
          v = (j + 0.5) / NY,
          h = clamp(
            exp(-(((u - 0.71) / 0.17) ** 2) - ((v - 0.555) / 0.2) ** 2) +
              0.16 * rnd(),
            0,
            1,
          );
        hv.push([(i - (NX - 1) / 2) * cw, -(j - (NY - 1) / 2) * cw, h]);
        bricks.setColorAt(
          j * NX + i,
          C("#29479b")
            .lerp(C(BL), smoothstep(h, 0.1, 0.35))
            .lerp(C(Y), smoothstep(h, 0.3, 0.65))
            .lerp(C("#ff7d4d"), smoothstep(h, 0.7, 1)),
        );
      }
    const lab = (t, c = W, f = I, w = 0.92) => chip(t, c, f, w, 0.058);
    const read = beat(
      [
        [pic, -0.485, 0.1, 0.05, 0],
        [lab("Is this photo real?"), -0.485, -0.39, 0.06, 0.08],
        [relief, 0.485, 0.1, 0.03, 0.26],
        [lab("Where the detector is fragile", Y), 0.485, -0.39, 0.06, 0.4],
      ],
      {
        run: (k) => {
          const g = smoothstep(k, 0.34, 0.66);
          hv.forEach(([x, y, h], i) => {
            const d = 0.03 + 0.26 * h * g;
            O.position.set(x, y, d / 2);
            O.quaternion.identity();
            O.scale.set(1, 1, d);
            O.updateMatrix();
            bricks.setMatrixAt(i, O.matrix);
          });
          O.scale.setScalar(1);
          bricks.instanceMatrix.needsUpdate = true;
          const f = smoothstep(k, 0.62, 0.74);
          frame.visible = f > 0.01;
          frame.scale.setScalar(lerp(1.7, 1, f));
        },
      },
    );
    // 3 CoCoOp, redrawn in clay after the architecture figure of Zhou et al., "Conditional Prompt Learning for Vision-Language Models", CVPR 2022
    const OR = "#ffb08a",
      BU = "#9db9ff",
      GR = "#9fdcb8",
      LN = "#dfe8ff";
    const cell = (str, c, w = 0.13, size = 0.07) =>
      card(
        w,
        0.13,
        c,
        str
          ? (x, W, H) => {
              const [a, b] = str.split("_");
              x.font = `800 ${size * RES}px ${SANS}`;
              const aw = x.measureText(a).width / RES;
              x.font = `800 ${size * 0.62 * RES}px ${SANS}`;
              const bw = b ? x.measureText(b).width / RES : 0,
                l = W / 2 - (aw + bw) / 2;
              ink(x, a, l, H / 2 + 0.004, size, I, { w: 800 });
              if (b)
                ink(x, b, l + aw + 0.002, H / 2 + 0.026, size * 0.62, I, {
                  w: 800,
                });
            }
          : null,
        0.05,
        0.022,
      );
    const note = (str, w, size, c = LN, al = "center") =>
      mesh(
        new THREE.PlaneGeometry(w, size * 1.7),
        new THREE.MeshBasicMaterial({
          map: canvasTex(
            Math.round(w * RES),
            Math.round(size * 1.7 * RES),
            (x) =>
              ink(
                x,
                str,
                al === "center" ? w / 2 : al === "left" ? 0 : w,
                size * 0.88,
                size,
                c,
                { w: 600, al },
              ),
          ),
          transparent: true,
          depthWrite: false,
        }),
        0,
        0,
        0,
        false,
      );
    const lineM = mat(LN),
      wire = (pts, head = true) => {
        const g = new THREE.Group(),
          [ox, oy] = pts[0];
        for (let i = 1; i < pts.length; i++) {
          const [a, b] = pts[i - 1],
            [c, d] = pts[i],
            l = Math.hypot(c - a, d - b),
            m = box(
              l + 0.012,
              0.012,
              0.012,
              0.005,
              lineM,
              (a + c) / 2 - ox,
              (b + d) / 2 - oy,
              0,
            );
          m.rotation.z = atan2(d - b, c - a);
          g.add(m);
          if (head && i === pts.length - 1) {
            const k = mesh(
              new THREE.ConeGeometry(0.02, 0.045, 14),
              lineM,
              c - ox - ((c - a) / l) * 0.018,
              d - oy - ((d - b) / l) * 0.018,
              0,
            );
            k.rotation.z = atan2(d - b, c - a) - PI / 2;
            g.add(k);
          }
        }
        return g;
      };
    const encoder = (a, c) => {
      const s = new THREE.Shape(
          [
            [-0.17, -0.135],
            [0.17, -0.085],
            [0.17, 0.085],
            [-0.17, 0.135],
          ].map((q) => new THREE.Vector2(...q)),
        ),
        g = new THREE.Group();
      g.add(
        mesh(
          new THREE.ExtrudeGeometry(s, {
            depth: 0.04,
            bevelThickness: 0.012,
            bevelSize: 0.012,
            bevelSegments: 3,
          }),
          mat(c),
          0,
          0,
          -0.02,
        ),
      );
      for (const [i, w] of [a, "Encoder"].entries()) {
        const n = note(w, 0.32, 0.062, I);
        n.position.set(0, 0.036 - i * 0.072, 0.034);
        g.add(n);
      }
      return g;
    };
    const dog = card(
      0.31,
      0.31,
      W,
      (x, w) => {
        const E = (c, a, b, rx, ry, rot = 0) => {
          x.fillStyle = c;
          x.beginPath();
          x.ellipse(a * RES, b * RES, rx * RES, ry * RES, rot, 0, 7);
          x.fill();
        };
        x.save();
        x.beginPath();
        x.roundRect(0.02 * RES, 0.02 * RES, 0.27 * RES, 0.27 * RES, 10);
        x.clip();
        x.fillStyle = "#8fc7a4";
        x.fillRect(0, 0, 200, 200);
        x.fillStyle = "#6cab86";
        x.fillRect(0, 0.2 * RES, 200, 200);
        E("#7a4a30", 0.155, 0.29, 0.085, 0.085);
        E("#a56a45", 0.155, 0.155, 0.075, 0.08);
        E("#7a4a30", 0.083, 0.145, 0.026, 0.06, 0.25);
        E("#7a4a30", 0.227, 0.145, 0.026, 0.06, -0.25);
        E("#f0d9c0", 0.155, 0.187, 0.042, 0.035);
        E("#211a1c", 0.155, 0.172, 0.016, 0.012);
        E("#211a1c", 0.127, 0.14, 0.009, 0.011);
        E("#211a1c", 0.183, 0.14, 0.009, 0.011);
        x.restore();
      },
      0.05,
      0.03,
    );
    const X3 = [-0.9, -0.755, -0.52],
      FX = [0.53, 0.675, 0.9],
      yV = 0.42,
      yP = 0.215,
      yF = 0.14,
      yI = -0.06,
      mx = -0.71;
    const dots = (x, y, d) => [note("···", 0.12, 0.07), x, y, 0.05, d],
      scores = FX.map((x, i) => cell("", i === 1 ? Y : "#2f4a94"));
    const route = [
        [0.36, yI],
        [0.36, -0.45],
        [mx, -0.45],
        [mx, -0.27],
        [mx, -0.03],
        [X3[1], yP],
        [X3[1], yV],
        [0.1, yV],
        [FX[1], yV],
        [FX[1], yF],
      ],
      seg = [0];
    for (let i = 1; i < route.length; i++)
      seg.push(
        seg[i - 1] +
          Math.hypot(
            route[i][0] - route[i - 1][0],
            route[i][1] - route[i - 1][1],
          ),
      );
    const beads = new THREE.Group(),
      bead = [0, 1, 2].map(() => {
        const b = ball(
          0.021,
          new THREE.MeshBasicMaterial({ color: Y }),
          0,
          0,
          0,
        );
        b.castShadow = false;
        beads.add(b);
        return b;
      });
    const conn = beat(
      [
        [dog, -0.3, yI, 0.05, -1],
        [
          wire([
            [-0.13, yI],
            [-0.085, yI],
          ]),
          -0.13,
          yI,
          0.05,
          0.05,
        ],
        [encoder("Image", GR), 0.1, yI, 0.05, 0.06],
        [
          wire(
            [
              [0.285, yI],
              [0.288, yI],
            ],
            false,
          ),
          0.285,
          yI,
          0.05,
          0.1,
        ],
        [cell("", GR), 0.36, yI, 0.05, 0.12],
        [
          wire([
            [0.36, yI - 0.07],
            [0.36, -0.45],
            [mx, -0.45],
            [mx, -0.345],
          ]),
          0.36,
          yI - 0.07,
          0.05,
          0.17,
        ],
        [
          card(
            0.36,
            0.13,
            OR,
            (x, w, h) =>
              ink(x, "Meta-Net", w / 2, h / 2 + 0.004, 0.066, I, {
                w: 800,
                al: "center",
              }),
            0.05,
            0.03,
          ),
          mx,
          -0.27,
          0.05,
          0.22,
        ],
        [
          wire([
            [mx, -0.2],
            [mx, -0.105],
          ]),
          mx,
          -0.2,
          0.05,
          0.26,
        ],
        [cell("π", OR, 0.13, 0.085), mx, -0.03, 0.05, 0.28],
        [note("meta", 0.2, 0.05), -0.87, -0.005, 0.05, 0.28],
        [note("token", 0.2, 0.05), -0.87, -0.06, 0.05, 0.28],
        ...X3.flatMap((x, i) => [
          [
            wire([
              [mx + (x - mx) * 0.12, 0.045],
              [x, yP - 0.075],
            ]),
            mx + (x - mx) * 0.12,
            0.045,
            0.05,
            0.31 + i * 0.015,
          ],
          [cell("π", OR, 0.13, 0.085), x, yP, 0.05, 0.33 + i * 0.015],
          [note("+", 0.1, 0.08), x, (yV + yP) / 2, 0.05, 0.35],
          [cell(["v_1", "v_2", "v_M"][i], OR), x, yV, 0.05, -1],
        ]),
        dots(-0.637, yV, -1),
        dots(-0.637, yP, 0.35),
        [note("context tokens", 0.42, 0.052), -0.71, 0.535, 0.05, -1],
        [
          card(
            0.27,
            0.13,
            BU,
            (x, w, h) =>
              ink(x, "[CLASS]", w / 2, h / 2 + 0.004, 0.055, I, {
                w: 800,
                al: "center",
              }),
            0.05,
            0.022,
          ),
          -0.295,
          yV,
          0.05,
          -1,
        ],
        [
          wire([
            [-0.145, yV],
            [-0.085, yV],
          ]),
          -0.145,
          yV,
          0.05,
          0.4,
        ],
        [encoder("Text", BU), 0.1, yV, 0.05, 0.42],
        ...FX.flatMap((x, i) => [
          [
            wire(
              i
                ? [
                    [FX[i - 1], yV],
                    [x, yV],
                    [x, yF + 0.075],
                  ]
                : [
                    [0.285, yV],
                    [x, yV],
                    [x, yF + 0.075],
                  ],
            ),
            i ? FX[i - 1] : 0.285,
            yV,
            0.05,
            0.46 + i * 0.02,
          ],
          [cell("", BU), x, yF, 0.05, 0.49 + i * 0.02],
          [scores[i], x, yI, 0.05, 0.55 + i * 0.02],
        ]),
        dots(0.787, yF, 0.52),
        dots(0.787, yI, 0.57),
        [note("best match", 0.3, 0.05, Y), FX[1], yI - 0.115, 0.05, 0.63],
        [
          note(
            "After CoCoOp, Zhou et al., CVPR 2022",
            0.86,
            0.043,
            "#a9bbea",
            "right",
          ),
          0.54,
          -0.535,
          0.03,
          -1,
        ],
        [beads, 0, 0, 0.05, 0.6],
      ],
      {
        run: (k, t) => {
          const T = seg.at(-1);
          bead.forEach((b, n) => {
            let d = (t * 0.55 + (n * T) / 3) % T,
              i = 1;
            while (seg[i] < d) i++;
            const f = (d - seg[i - 1]) / (seg[i] - seg[i - 1]);
            b.position.set(
              lerp(route[i - 1][0], route[i][0], f),
              lerp(route[i - 1][1], route[i][1], f),
              0,
            );
          });
          scores[1].scale.setScalar(1 + 0.05 * sin(t * 3));
        },
      },
    );
    // 4 audio: noise in the gap settles into the missing notes
    const NB = 45,
      amp = (i) =>
        0.1 +
        0.3 * abs(sin(i * 0.42) * cos(i * 0.17 + 0.6)) +
        0.13 * abs(sin(i * 1.31)),
      bars = new THREE.InstancedMesh(
        new RoundedBoxGeometry(0.028, 1, 0.05, 3, 0.013),
        mat("#fff"),
        NB,
      ),
      gap = (i) => i >= 17 && i <= 28;
    bars.castShadow = true;
    bars.frustumCulled = false;
    for (let i = 0; i < NB; i++) bars.setColorAt(i, C(gap(i) ? Y : "#a9c1ff"));
    const wave = new THREE.Group();
    wave.add(bars);
    const test = beat(
      [
        [wave, 0, 0.1, 0.06, 0.02],
        [lab("One song, one gap", W, I, 0.62), -0.55, -0.42, 0.06, 0.1],
        [lab("Rebuilt by the model", Y, I, 0.66), 0.52, -0.42, 0.06, 0.68],
      ],
      {
        last: true,
        run: (k, t) => {
          for (let i = 0; i < NB; i++) {
            let h = amp(i);
            if (gap(i)) {
              const g = smoothstep(
                k,
                0.3 + (i - 17) * 0.025,
                0.46 + (i - 17) * 0.025,
              );
              h = lerp(0.045 + 0.05 * abs(sin(i * 7.7 + t * 6)), h, g);
            }
            h *= 1 + 0.06 * sin(t * 3 + i * 0.5);
            O.position.set((i - (NB - 1) / 2) * 0.0405, 0, 0);
            O.quaternion.identity();
            O.scale.set(1, h * 1.35, 1);
            O.updateMatrix();
            bars.setMatrixAt(i, O.matrix);
          }
          O.scale.setScalar(1);
          bars.instanceMatrix.needsUpdate = true;
        },
      },
    );
    return [find, read, conn, test];
  }
  function robot(color) {
    // an agent: a small clay head with a glowing face
    const G = new THREE.Group(),
      m = mat(color),
      face = mat("#2a130c", 0.9, { sheen: 0 }),
      gl = new THREE.MeshBasicMaterial({ color: GLOW });
    G.add(
      box(0.27, 0.22, 0.19, 0.07, m, 0, 0, 0),
      box(0.2, 0.125, 0.03, 0.05, face, 0, -0.005, 0.09),
    );
    const eyes = [-1, 1].map((s) => {
      const e = ball(0.019, gl, s * 0.045, 0, 0.108, [1, 1.25, 0.4]);
      G.add(e);
      return e;
    });
    G.add(
      mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 10), m, 0, 0.135, 0),
      ball(0.024, gl, 0, 0.18, 0),
    );
    for (const s of [-1, 1])
      G.add(ball(0.034, m, s * 0.145, 0, 0, [0.6, 1.2, 1]));
    G.userData.look = (t, i) => {
      G.rotation.y = 0.28 * sin(t * 0.8 + i * 2);
      G.position.y = 0.012 * sin(t * 2 + i);
      const b = (t + i * 1.3) % 3.4 < 0.12 ? 0.1 : 1;
      eyes.forEach((e) => (e.scale.y = 1.25 * b));
    };
    return G;
  }
  function developBeats(proto) {
    const DK = "#2c1711",
      CR = "#f8ead2";
    const balls = (cv, n, color) => {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color });
      for (let i = 0; i < n; i++)
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), m));
      g.userData.run = (t, sp = 0.35) =>
        g.children.forEach((b, i) => {
          const f = (t * sp + i / n) % 1;
          b.position.copy(cv.getPoint(f));
          b.scale.setScalar(sin(PI * f) * 0.7 + 0.3);
        });
      return g;
    };
    // 1 agents around one accountable person
    const mini = new THREE.Group(),
      mh = proto.clone();
    mh.scale.setScalar(0.36);
    mini.add(mh);
    const A = [
        ["Claude Code", "plans", -0.62, 0.33, "#e8663c"],
        ["Subagent", "builds", 0.62, 0.33, "#ffc65c"],
        ["Codex", "reviews", -0.62, -0.26, "#f3a45e"],
        ["Subagent", "tests", 0.62, -0.26, "#f8ead2"],
      ],
      bots = [],
      flows = [],
      o = V(0, 0.03, 0.08);
    const ap = [];
    A.forEach(([n, d, x, y, c], i) => {
      const b = robot(c);
      bots.push(b);
      const g = new THREE.Group();
      g.add(b);
      const l = card(
        0.56,
        0.13,
        DK,
        (X, W, H) => {
          ink(X, n, 0.04, H / 2, 0.05, CR, { w: 800 });
          ink(X, d, W - 0.04, H / 2, 0.05, GLOW, { w: 500, al: "right" });
        },
        0.04,
        0.04,
      );
      l.position.set(0, -0.205, 0.03);
      g.add(l);
      ap.push([g, x, y, 0.12, -1]);
      const cv = curveOf(o, V(x, y, 0.1), 0.12);
      flows.push(
        balls(
          i % 2 ? new THREE.CatmullRomCurve3(cv.points.slice().reverse()) : cv,
          3,
          i % 2 ? CR : GLOW,
        ),
      );
      ap.push(
        [link(o, V(x, y, 0.1), "#7a4a35", 0.009, 0.12), 0, 0, 0, -1],
        [flows[i], 0, 0, 0, -1],
      );
    });
    for (const [a, b] of [
      [0, 1],
      [1, 3],
      [3, 2],
      [2, 0],
    ]) {
      const c = curveOf(
          V(A[a][2], A[a][3], 0.06),
          V(A[b][2], A[b][3], 0.06),
          0.05,
        ),
        f = balls(c, 2, "#ff8a55");
      flows.push(f);
      ap.push(
        [link(c.points[0], c.points[2], "#5a3022", 0.007, 0.05), 0, 0, 0, -1],
        [f, 0, 0, 0, -1],
      );
    }
    const meL = chip("I decide", GLOW, DK, 0.36, 0.058);
    meL.position.set(0, -0.27, 0.12);
    mini.add(meL);
    const agents = beat([...ap, [mini, o.x, o.y, 0.14, -1]], {
      run: (k, t) => {
        bots.forEach((b, i) => b.userData.look(t, i));
        flows.forEach((f, i) => f.userData.run(t, 0.3 + 0.05 * (i % 3)));
        mh.rotation.y = 0.35 * sin(t * 0.6);
      },
    });
    // 2 an MCP server gets written, then tools plug into it
    const src = [
      ["const server = new McpServer({", CR],
      ['  name: "mcpost",', GLOW],
      ['  version: "1.0.0",', GLOW],
      ["});", CR],
      ["", CR],
      ["server.registerTool(", CR],
      ['  "request_send",', GLOW],
      ["  { inputSchema: { draftId } },", CR],
      ["  giveReviewLink,", CR],
      [");", CR],
    ];
    const code = card(1.0, 0.98, DK, () => {}, 0.05, 0.04);
    let shown = -1;
    const total = src.reduce((n, l) => n + l[0].length, 0);
    const write = (n) => {
      if (n === shown) return;
      shown = n;
      code.userData.redraw((x) => {
        let left = n;
        src.forEach(([l, c], i) => {
          if (left <= 0 && n < total) return;
          ink(x, l.slice(0, left), 0.06, 0.1 + i * 0.085, 0.05, c, {
            w: 500,
            f: MONO,
          });
          left -= l.length;
        });
      });
    };
    write(total);
    const hub = new THREE.Group();
    hub.add(box(0.5, 0.34, 0.2, 0.06, mat("#e8663c"), 0, 0, 0));
    const hl = card(
      0.42,
      0.13,
      DK,
      (x, W, H) =>
        ink(x, "MCP server", W / 2, H / 2, 0.06, CR, { w: 800, al: "center" }),
      0.03,
      0.03,
    );
    hl.position.set(0, 0.07, 0.1);
    hub.add(hl);
    const leds = [-1, 0, 1].map((i) => {
      const m = new THREE.MeshBasicMaterial({ color: GLOW }),
        l = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), m);
      l.position.set(i * 0.07, -0.08, 0.105);
      hub.add(l);
      return l;
    });
    const H = V(0.56, 0.1, 0.1),
      tools = ["search_messages", "create_draft", "request_send"].map(
        (l, i) => {
          const g = new THREE.Group(),
            c = card(
              0.6,
              0.115,
              ["#ffc65c", "#f3a45e", "#f8ead2"][i],
              (x, W, h) =>
                ink(x, l, W / 2, h / 2, 0.05, DK, {
                  w: 500,
                  f: MONO,
                  al: "center",
                }),
              0.05,
              0.04,
            );
          g.add(c);
          return [g, 0.56, -0.2 - i * 0.135, 0.12 + i * 0.03, 0.42 + i * 0.12];
        },
      );
    const b1 = robot("#f3a45e"),
      b2 = robot("#ffc65c");
    b1.scale.setScalar(0.75);
    b2.scale.setScalar(0.75);
    const f1 = balls(curveOf(V(0.36, 0.42, 0.1), H, 0.06), 2, CR),
      f2 = balls(curveOf(V(0.78, 0.42, 0.1), H, 0.06), 2, CR);
    const mcp = beat(
      [
        [code, -0.46, 0, 0.05, 0],
        [hub, H.x, H.y, H.z, 0.28],
        ...tools,
        [link(V(0.36, 0.42, 0.1), H, "#7a4a35", 0.011, 0.06), 0, 0, 0, 0.72],
        [link(V(0.78, 0.42, 0.1), H, "#7a4a35", 0.011, 0.06), 0, 0, 0, 0.72],
        [f1, 0, 0, 0, 0.76],
        [f2, 0, 0, 0, 0.76],
        [b1, 0.36, 0.44, 0.12, 0.66],
        [b2, 0.78, 0.44, 0.12, 0.7],
      ],
      {
        run: (k, t) => {
          write(Math.round(total * clamp((k - 0.06) / 0.4, 0, 1)));
          b1.userData.look(t, 0);
          b2.userData.look(t, 1);
          f1.userData.run(t, 0.5);
          f2.userData.run(t, 0.42);
          leds.forEach(
            (l, i) =>
              (l.visible = k > 0.5 + i * 0.12 && sin(t * 5 + i * 2) > -0.6),
          );
        },
      },
    );
    // Deliveroo.js, simplified: four agents on a grid, each on its own planned loop, picking up and delivering
    const GX = 9,
      GY = 6,
      U = 0.178,
      board = new THREE.Group(),
      at = (x, y, z = 0) =>
        V((x - (GX - 1) / 2) * U, ((GY - 1) / 2 - y) * U, z);
    const cells = new THREE.InstancedMesh(
      new RoundedBoxGeometry(0.166, 0.166, 0.05, 2, 0.018),
      mat("#fff"),
      GX * GY,
    );
    cells.receiveShadow = true;
    const loops = [
      [[0, 0], [3, 0], [3, 2], [0, 2], "#e8663c"],
      [[8, 2], [5, 2], [5, 0], [8, 0], "#ffc65c"],
      [[4, 3], [4, 5], [0, 5], [0, 3], "#ffc65c"],
      [[5, 5], [5, 3], [8, 3], [8, 5], "#e8663c"],
    ];
    for (let i = 0; i < GX * GY; i++) {
      const x = i % GX,
        y = Math.floor(i / GX),
        drop = loops.some((l) => l[2][0] === x && l[2][1] === y),
        pick = loops.some((l) => l[0][0] === x && l[0][1] === y);
      O.position.copy(at(x, y));
      O.quaternion.identity();
      O.scale.setScalar(1);
      O.updateMatrix();
      cells.setMatrixAt(i, O.matrix);
      cells.setColorAt(
        i,
        C(
          drop
            ? "#f8ead2"
            : pick
              ? "#c98a5c"
              : (x + y) % 2
                ? "#6b3a28"
                : "#7a4632",
        ),
      );
    }
    board.add(cells);
    const parcel = () => {
      const g = new THREE.Group();
      g.add(
        box(0.085, 0.085, 0.07, 0.014, mat("#f3b26b"), 0, 0, 0.035),
        box(0.02, 0.088, 0.072, 0.006, mat("#e8663c"), 0, 0, 0.0355),
      );
      return g;
    };
    const crew = loops.map((l) => {
      const c = l.slice(0, 4),
        b = robot(l[4]),
        stand = new THREE.Group(),
        box1 = parcel(),
        wait = parcel();
      b.scale.setScalar(0.62);
      b.rotation.x = 0;
      const up = new THREE.Group();
      up.rotation.x = 1.05;
      up.position.z = 0.1;
      up.add(b);
      stand.add(up, box1);
      box1.position.set(0, 0, 0.2);
      wait.position.copy(at(...c[0], 0.025));
      board.add(stand, wait);
      const seg = c.map((q, i) => {
        const n = c[(i + 1) % 4];
        return abs(q[0] - n[0]) + abs(q[1] - n[1]);
      });
      return {
        c,
        b,
        stand,
        box1,
        wait,
        seg,
        len: seg.reduce((a, b) => a + b),
        carry: seg[0] + seg[1],
      };
    });
    board.rotation.x = -0.6;
    board.scale.setScalar(0.9);
    const race = beat([[board, 0, -0.03, 0.34, 0]], {
      run: (k, t) =>
        crew.forEach((a, i) => {
          let d = (t * 1.7 + k * 14 + i * 2.3) % a.len;
          const has = d < a.carry;
          let j = 0;
          while (d > a.seg[j]) {
            d -= a.seg[j];
            j++;
          }
          const p0 = a.c[j],
            p1 = a.c[(j + 1) % 4],
            f = d / a.seg[j];
          a.stand.position.copy(
            at(lerp(p0[0], p1[0], f), lerp(p0[1], p1[1], f), 0.03),
          );
          a.box1.visible = has;
          a.wait.visible = !has;
          a.b.userData.look(t, i);
        }),
    });
    // Digital Photo AI: find the face, measure it, crop it, print it
    const shot = card(0.94, 1.06, "#f3b26b", null, 0.04, 0.04),
      hd = proto.clone();
    hd.scale.set(0.62, 0.62, 0.34);
    hd.position.set(0, 0, 0.1);
    shot.add(hd);
    const crop = new THREE.Group(),
      cm = mat(CR);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      crop.add(
        box(0.13, 0.026, 0.03, 0.01, cm, sx * 0.315, sy * 0.43, 0),
        box(0.026, 0.13, 0.03, 0.01, cm, sx * 0.367, sy * 0.378, 0),
      );
    crop.position.z = 0.2;
    shot.add(crop);
    const rule = new THREE.Group(),
      rm = mat("#e8663c");
    for (const y of [0.375, -0.265])
      rule.add(box(0.68, 0.014, 0.014, 0.005, rm, 0.02, y, 0.2));
    rule.add(box(0.014, 0.64, 0.014, 0.005, rm, 0.36, 0.055, 0.2));
    shot.add(rule);
    const print = card(
      0.8,
      0.62,
      "#fffaf0",
      (x, w, h) => {
        x.fillStyle = "#f6cf9c";
        for (const a of [0, 1, 2])
          x.fillRect(
            (0.05 + a * 0.24) * RES,
            0.07 * RES,
            0.22 * RES,
            0.283 * RES,
          );
        ink(x, "35 × 45 mm", 0.05, 0.46, 0.066, DK, { w: 800 });
        ink(x, "Ready for the document", 0.05, 0.54, 0.046, "#7a4a35");
      },
      0.03,
      0.02,
    );
    for (const a of [0, 1, 2]) {
      const h = proto.clone();
      h.scale.set(0.185, 0.185, 0.06);
      h.position.set(-0.24 + a * 0.24, 0.095, 0.035);
      print.add(h);
    }
    const opt = (t, v) =>
      card(
        0.8,
        0.125,
        DK,
        (x, w, h) => {
          ink(x, t, 0.05, h / 2, 0.052, CR, { w: 600 });
          ink(x, v, w - 0.05, h / 2, 0.052, GLOW, { w: 800, al: "right" });
        },
        0.04,
        0.04,
      );
    const spark = [
      [new THREE.TorusGeometry(0.075, 0.032, 16, 40), "#ff7d4d", 0.98, 0.5],
      [new THREE.IcosahedronGeometry(0.075, 0), "#ffd08a", -1.0, -0.47],
      [new THREE.ConeGeometry(0.075, 0.14, 32), "#ffc65c", -1.0, 0.5],
    ].map(([g, c, x, y], i) => [mesh(g, mat(c)), x, y, 0.2, 0.55 + i * 0.07]);
    const make = beat(
      [
        [shot, -0.48, 0, 0.03, 0],
        [opt("Chin to crown", "32 mm"), 0.47, 0.44, 0.06, 0.2],
        [opt("Resolution", "300 dpi"), 0.47, 0.28, 0.06, 0.28],
        [print, 0.47, -0.17, 0.1, 0.58],
        ...spark,
      ],
      {
        last: true,
        run: (k, t) => {
          const g = smoothstep(k, 0.26, 0.44);
          crop.scale.setScalar(lerp(1.35, 1, g));
          const m = smoothstep(k, 0.12, 0.24);
          rule.visible = m > 0.01;
          rule.scale.x = max(0.01, m);
          hd.rotation.y = 0.3 * (1 - g) * sin(t * 0.8);
          spark.forEach(([o], i) =>
            o.rotation.set(t * 0.4 + i, t * 0.5 + i * 2, 0),
          );
        },
      },
    );
    return [agents, race, mcp, make];
  }

  /* ---------- the two worlds ---------- */
  function lights(sc, key, fill, rim) {
    sc.environment = envTex;
    const k = new THREE.DirectionalLight(key[0], key[1]);
    k.position.set(-2.6, 4.2, 4.4);
    k.target.position.set(0, 0.8, 0);
    k.castShadow = true;
    k.shadow.mapSize.set(2048, 2048);
    Object.assign(k.shadow.camera, {
      left: -3,
      right: 3,
      top: 3,
      bottom: -2,
      near: 0.5,
      far: 14,
    });
    k.shadow.bias = -0.0004;
    k.shadow.normalBias = 0.018;
    k.shadow.radius = 11;
    const f = new THREE.HemisphereLight(fill[0], fill[1], fill[2]),
      r = new THREE.DirectionalLight(rim[0], rim[1]);
    r.position.set(3, 3, -3.5);
    sc.add(k, k.target, f, r);
  }
  // The closing frame: each half holds up the degree it grew out of.
  function diploma(eng) {
    const G = new THREE.Group(),
      ink1 = eng ? ESP : "#16224c",
      gold = "#ffd25e",
      acc = eng ? "#c4502e" : "#3f68cf",
      W = 1.86,
      H = 1.26;
    G.add(
      box(
        W + 0.16,
        H + 0.16,
        0.1,
        0.06,
        mat(eng ? "#5a3527" : "#c9d6f5"),
        0,
        0,
        -0.03,
      ),
    );
    const c = card(
      W,
      H,
      "#fffaf0",
      (x, w, h) => {
        x.strokeStyle = acc;
        x.lineWidth = 0.012 * RES;
        x.strokeRect(
          0.055 * RES,
          0.055 * RES,
          (w - 0.11) * RES,
          (h - 0.11) * RES,
        );
        ink(x, eng ? "BSc" : "MSc", 0.14, 0.33, 0.46, acc, { w: 800 });
        if (eng)
          ink(x, "Computer Science", 0.145, 0.69, 0.165, ink1, { w: 800 });
        else {
          ink(x, "Artificial Intelligence", 0.145, 0.64, 0.148, ink1, {
            w: 800,
          });
          ink(x, "Systems", 0.145, 0.79, 0.148, ink1, { w: 800 });
        }
        ink(
          x,
          eng ? "University of Turin" : "University of Trento",
          0.145,
          0.98,
          0.098,
          ink1,
          { w: 600 },
        );
        ink(x, eng ? "2021–2024" : "2024–2026", 0.145, 1.1, 0.082, acc, {
          w: 800,
        });
      },
      0.06,
      0.03,
    );
    c.position.z = 0.03;
    G.add(c);
    const seal = new THREE.Group(),
      gm = mat(gold);
    for (const s of [-1, 1]) {
      const b = box(0.095, 0.3, 0.022, 0.01, mat(acc), s * 0.06, -0.2, 0);
      b.rotation.z = s * 0.24;
      seal.add(b);
    }
    const rim = mesh(
      new THREE.CylinderGeometry(0.165, 0.165, 0.05, 14),
      gm,
      0,
      0,
      0.03,
    );
    rim.rotation.x = PI / 2;
    seal.add(
      rim,
      mesh(
        new THREE.TorusGeometry(0.105, 0.016, 12, 40),
        mat("#fff0bd"),
        0,
        0,
        0.058,
      ),
    );
    seal.position.set(W / 2 - 0.24, -H / 2 + 0.33, 0.1);
    G.add(seal);
    G.userData.seal = seal;
    return G;
  }
  function world(kind, proto) {
    const sc = new THREE.Scene(),
      eng = kind === "eng",
      me = buildCharacter(kind, proto),
      far = new THREE.Group(),
      main = new THREE.Group(),
      notes = new THREE.Group(),
      degree = diploma(eng);
    sc.add(me, far, main, notes, degree);
    const o = eng ? appBuild() : neuralNet();
    main.add(o);
    const back = backdrop(eng ? ESP : "#dfe8ff", eng);
    far.add(back);
    const behind = back.clone();
    behind.position.z = 8;
    behind.rotation.y = PI;
    sc.add(behind);
    if (!eng) {
      sc.environmentIntensity = 0.5;
      lights(sc, ["#fff1e2", 2.1], ["#cfdcff", DEEP, 1.0], ["#a9c1ff", 2.2]);
      sc.add(desk("#b7c6ee", "#8ea3da"));
      [
        ["x_{t} = √ᾱ_{t} x_{0} + √(1−ᾱ_{t}) ε", -3.6, 3.3, -4, 0.4, 0.55],
        ["p(θ|D) ∝ p(D|θ) p(θ)", 1.5, 3.2, -4.2, 0.4, 0.5],
        ["θ_{t+1} = θ_{t} − η∇L(θ_{t})", -2.95, 0.7, -2.6, 0.34, 0.85],
        ["softmax(QK^{⊤} / √d_{k}) V", 2.3, 0.6, -2.2, 0.34, 0.8],
      ].forEach(([s, x, y, z, h, a]) => {
        const e = equation(s, "#dfe8ff", h, a);
        e.position.set(x, y, z);
        notes.add(e);
      });
      // printed papers and books: a PhD desk
      const sheet = () =>
        card(
          0.36,
          0.48,
          "#f7f5ee",
          (x, w) => {
            x.fillStyle = "#16224c";
            x.fillRect(0.05 * RES, 0.05 * RES, 0.24 * RES, 0.022 * RES);
            x.fillStyle = "#b8c0d6";
            for (let i = 0; i < 11; i++)
              x.fillRect(
                0.05 * RES,
                (0.11 + i * 0.03) * RES,
                (i % 4 === 3 ? 0.17 : 0.26) * RES,
                0.011 * RES,
              );
          },
          0.012,
          0.004,
        );
      for (let i = 0; i < 5; i++) {
        const h = sheet();
        h.rotation.set(-PI / 2, 0, [0.1, -0.14, 0.05, 0.22, -0.06][i]);
        h.position.set(
          -0.86 + [0, 0.02, -0.02, 0.03, 0][i],
          0.008 + i * 0.013,
          0.62,
        );
        sc.add(h);
      }
      const bk = new THREE.Group();
      [
        [0.42, 0.075, 0.32, "#4767b5"],
        [0.38, 0.06, 0.3, "#f2f4fb"],
        [0.36, 0.085, 0.28, "#ffd25e"],
        [0.34, 0.06, 0.27, NAVY],
      ].reduce((y, [w, h, d, c], i) => {
        const b = box(w, h, d, 0.012, mat(c, 0.7), 0, y + h / 2, 0);
        b.rotation.y = [0.1, -0.12, 0.2, -0.05][i];
        bk.add(b);
        return y + h;
      }, 0);
      bk.position.set(0.84, 0, 0.6);
      sc.add(bk);
    } else {
      sc.environmentIntensity = 0.55;
      lights(
        sc,
        ["#fff0dc", 2.1],
        ["#fff1de", "#a8542c", 0.95],
        ["#ffe0b0", 2.0],
      );
      sc.add(desk("#f0dcc3", "#e3c5a4"));
      const mg = new THREE.Group();
      mg.add(
        mesh(
          new THREE.CylinderGeometry(0.095, 0.085, 0.2, 32),
          mat("#d9683a"),
          0,
          0.1,
          0,
        ),
        mesh(
          new THREE.TorusGeometry(0.055, 0.015, 10, 24),
          mat("#d9683a"),
          0.1,
          0.1,
          0,
        ),
      );
      mg.position.set(-0.86, 0, 0.5);
      sc.add(mg);
      const rb = robot("#ffc65c");
      rb.scale.setScalar(1.1);
      rb.position.set(-0.84, 0.12, 0.95);
      sc.add(rb);
    }
    const kb = new THREE.Group(),
      kc = mat(eng ? "#f8ead2" : "#e6edff");
    kb.add(
      box(
        0.72,
        0.03,
        0.25,
        0.014,
        mat(eng ? "#5a3527" : "#5b78c4"),
        0,
        0.015,
        0,
      ),
    );
    const keys = new THREE.InstancedMesh(
      new RoundedBoxGeometry(0.046, 0.02, 0.046, 2, 0.008),
      kc,
      48,
    );
    for (let i = 0; i < 48; i++) {
      O.position.set(
        ((i % 12) - 5.5) * 0.056,
        0.036,
        (Math.floor(i / 12) - 1.5) * 0.056,
      );
      O.quaternion.identity();
      O.scale.setScalar(1);
      O.updateMatrix();
      keys.setMatrixAt(i, O.matrix);
    }
    keys.receiveShadow = true;
    kb.add(keys);
    kb.position.set(0, 0, 0.72);
    sc.add(kb);
    const screen = screenOf(kind, eng ? developBeats(proto) : researchBeats());
    sc.add(screen);
    // a lamp over the shoulder, so pieces cast real shadows onto the display
    const l = new THREE.DirectionalLight(eng ? "#ffeeda" : "#f2f5ff", 1.9);
    l.position.set(0.75, 1.75, 0.1);
    l.target.position.set(0, 0.42, 1.33);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    Object.assign(l.shadow.camera, {
      left: -0.8,
      right: 0.8,
      top: 0.6,
      bottom: -0.6,
      near: 1.25,
      far: 2.8,
    });
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.006;
    l.shadow.radius = 5;
    sc.add(l, l.target);
    return {
      sc,
      me,
      main,
      notes,
      degree,
      mainTick: o.userData.tick,
      far,
      screen,
      kb,
    };
  }

  /* ---------- compositor: a slanted, slightly refracting edge ---------- */
  const rt = () =>
    new THREE.WebGLRenderTarget(2, 2, {
      samples: 4,
      type: THREE.HalfFloatType,
    });
  const RA = rt(),
    RB = rt();
  const comp = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      a: { value: RA.texture },
      b: { value: RB.texture },
      ca: { value: C(DEEP) },
      cb: { value: C(WARM) },
      line: { value: C(CREAM) },
      res: { value: new THREE.Vector2() },
      x: { value: 0 },
      k: { value: 0 },
      px: { value: 1 },
    },
    vertexShader:
      "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `varying vec2 u;uniform sampler2D a,b;uniform vec3 ca,cb,line;uniform vec2 res;uniform float x,k,px;
  vec3 over(vec4 c,vec3 bg){float al=clamp(c.a,0.,1.);vec3 q=al>.001?toneMapping(c.rgb/al):vec3(0.);return mix(linearToOutputTexel(vec4(bg,1.)).rgb,linearToOutputTexel(vec4(q,1.)).rgb,al);}
  void main(){vec2 p=u*res;float d=(p.x-(x+(p.y-res.y*.5)*k))/sqrt(1.+k*k);
    float bend=exp(-abs(d)/(16.*px))*7.*px*sign(d);vec2 q=u+vec2(-bend/res.x,0.);
    vec3 A=over(texture2D(a,q),ca),B=over(texture2D(b,q),cb);
    vec3 c=mix(A,B,smoothstep(-.7,.7,d));
    c=mix(c,linearToOutputTexel(vec4(line,1.)).rgb,1.-smoothstep(.9*px,1.7*px,abs(d)));
    gl_FragColor=vec4(c,1.);}`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp);
  quad.frustumCulled = false;
  const qs = new THREE.Scene();
  qs.add(quad);
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------- run ---------- */
  await Promise.race([
    Promise.all([
      document.fonts.load(`400 30px ${MONO}`),
      document.fonts.load(`500 30px ${MONO}`),
      document.fonts.load(`800 30px ${SANS}`),
      document.fonts.load(`600 30px ${SANS}`),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});
  if (signal.aborted) {
    dispose();
    return;
  }
  const proto = buildHead(),
    S = world("sci", proto),
    E = world("eng", proto);
  scenes.push(S.sc, E.sc);
  let vw = 0,
    vh = 0,
    dist = 7,
    portrait = false,
    path,
    aim;
  const FOV0 = 30,
    FOV1 = 50;
  function resize() {
    vw = stage.clientWidth;
    vh = stage.clientHeight;
    const pr = min(devicePixelRatio, vw < 760 ? 1.75 : 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(vw, vh, false);
    const w = Math.floor(vw * pr),
      h = Math.floor(vh * pr);
    RA.setSize(w, h);
    RB.setSize(w, h);
    comp.uniforms.res.value.set(w, h);
    comp.uniforms.px.value = pr;
    const a = vw / vh;
    camera.aspect = a;
    portrait = a < 0.9;
    dist = portrait ? 8.2 + max(0, 0.56 - a) * 9 : max(6.3, (6.3 * 1.5) / a);
    if (portrait) {
      S.main.position.set(-0.56, 2.5, -0.4);
      S.main.scale.setScalar(0.45);
      E.main.position.set(0.58, 2.52, -0.3);
      E.main.scale.setScalar(0.53);
    } else {
      const k = min(1, a / 1.6);
      S.main.position.set(-2 * k, 1.62, -0.35);
      S.main.scale.setScalar(0.92 * k);
      E.main.position.set(2.02 * k, 1.62, -0.2);
      E.main.scale.setScalar(0.95 * k);
    }
    for (const [W, k] of [
      [S, -1],
      [E, 1],
    ]) {
      const q = portrait ? 0.5 : 0.9 * min(1, a / 1.7);
      W.degree.userData.s = q;
      W.degree.position.set(
        k * (portrait ? 0.56 : 1.88 * min(1, a / 1.7)),
        portrait ? 2.76 : 1.74,
        0.1,
      );
      W.degree.rotation.y = -k * 0.13;
    }
    S.main.rotation.y = 0.35;
    E.main.rotation.y = -0.3;
    for (const w of [S, E]) w.main.userData.s = w.main.scale.x;
    // camera journey: front, round the side, over the shoulder, past the arm, square to the display
    const H = max(0.7 / 0.7, 1.12 / (0.95 * a)),
      z = 1.33 - H / (2 * Math.tan((FOV1 * PI) / 360)),
      dy = portrait ? -H * 0.16 : -H * 0.125,
      cy = portrait ? 0.8 : 1.02,
      wide = portrait ? 1.25 : 1;
    path = new THREE.CatmullRomCurve3(
      [
        V(0, cy + 0.22, dist),
        V(3.7 * wide, 1.75, 3.5 * wide),
        V(3.5 * wide, 2.05, -0.9),
        V(1.35, 1.85, -1.9),
        V(0.95, 1.2, -0.1),
        V(0.42, 0.72, 0.5),
        V(0, 0.42 + dy, z),
      ],
      false,
      "centripetal",
    );
    aim = new THREE.CatmullRomCurve3(
      [
        V(0, cy, 0),
        V(0, 0.98, 0.15),
        V(0, 0.95, 0.45),
        V(0, 0.72, 1.0),
        V(0, 0.5, 1.33),
        V(0, 0.42 + dy * 0.6, 1.4),
        V(0, 0.42 + dy, 1.6),
      ],
      false,
      "centripetal",
    );
  }
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  if (matchMedia("(hover:hover)").matches)
    addEventListener(
      "pointermove",
      (e) => {
        ptr.x = (e.clientX / innerWidth) * 2 - 1;
        ptr.y = (e.clientY / innerHeight) * 2 - 1;
      },
      { passive: true, signal },
    );
  const target = () => shell.read().p;
  const ss = (x, a, b) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  // scroll -> state. Everything is a pure function of p, so scrolling back rewinds it.
  const FILM = 0.86; // the last stretch of scroll belongs to the degrees
  function score(p0) {
    const p = min(1, p0 / FILM);
    return {
      cam: ss(p, 0.035, 0.2) * (1 - ss(p, 0.86, 0.985)),
      side: p < 0.55 ? 1 : -1,
      ending: p > 0.55,
      deg: ss(p0, 0.82, 0.91),
      w:
        p < 0.4
          ? 0.5 * (1 - ss(p, 0.035, 0.13))
          : p < 0.8
            ? ss(p, 0.46, 0.54)
            : 1 - 0.5 * ss(p, 0.89, 0.985),
      sci: clamp((p - 0.18) / 0.285, 0, 0.9999),
      eng: clamp((p - 0.53) / 0.325, 0, 0.9999),
    };
  }
  watch(
    new ResizeObserver(() => {
      if (stage.clientWidth) resize();
    }),
  ).observe(stage);
  resize();
  let p = target(),
    visible = true,
    prev = 0;
  watch(
    new IntersectionObserver((e) => {
      visible = e[0].isIntersecting;
    }),
  ).observe(stage);
  const stepsOf = (el) => [...el.querySelectorAll(".film-steps li")],
    sciSteps = stepsOf(sciEl),
    engSteps = stepsOf(engEl),
    sciIntro = sciEl.querySelector(".film-intro"),
    engIntro = engEl.querySelector(".film-intro"),
    sciDeg = sciEl.querySelector(".film-degree"),
    engDeg = engEl.querySelector(".film-degree");

  const hit = $(".film-hit");
  let hitTo = null,
    hot = 0,
    lean = 0;
  hit.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    hot = 1;
    const b = hit.getBoundingClientRect();
    hit.style.setProperty("--film-mx", e.clientX - b.left + "px");
    hit.style.setProperty("--film-my", e.clientY - b.top + "px");
  });
  hit.addEventListener("pointerleave", () => (hot = 0));

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) return;
    if (shown) {
      const q = shell.read();
      if (q.i < 0.6 || q.o >= 1) {
        p = q.p; // stay in step, so the film never races to catch up
        return;
      }
    } // covered by the hero or by black: nothing to draw
    const dt = min(0.05, (ms - prev) / 1000);
    prev = ms;
    const t = ms / 1000;
    if (shell.jump) {
      shell.jump = false;
      p = target();
    }
    p = p + (target() - p) * (1 - exp(-dt * 7));
    ptr.sx += (ptr.x - ptr.sx) * (1 - exp(-dt * 4));
    ptr.sy += (ptr.y - ptr.sy) * (1 - exp(-dt * 4));
    const { cam, side, w, sci, eng, deg, ending } = score(p),
      pr = renderer.getPixelRatio();
    // one camera for both worlds; the return trip mirrors to the other side
    const c = path.getPoint(cam),
      a = aim.getPoint(cam),
      par = lerp(0.12, 0.035, cam);
    camera.fov = lerp(FOV0, FOV1, cam);
    camera.near = 0.04;
    camera.updateProjectionMatrix();
    camera.position.set(
      c.x * side + ptr.sx * par * (cam > 0.5 ? -1 : 1),
      c.y - ptr.sy * par * 0.6,
      c.z,
    );
    camera.lookAt(a.x, a.y, a.z);
    const blink = 1 - 0.92 * exp(-((((t % 4.3) - 4) / 0.055) ** 2)),
      away = 1 - smoothstep(cam, 0.04, 0.3),
      inFront = cam < 0.955;
    for (const W of [S, E]) {
      const h = W.me.userData.head;
      h.rotation.set(
        0.03 + sin(t * 0.9) * 0.012 + 0.2 * smoothstep(cam, 0.05, 0.4),
        sin(t * 0.55) * 0.02 * cam,
        0.055 * (1 - cam) + sin(t * 0.7) * 0.01,
      );
      h.position.y = 1.46 + sin(t * 1.5) * 0.006;
      for (const e of h.userData.eyes) e.scale.y = blink;
      W.me.visible = W.kb.visible = inFront; // the character is behind the lens by now
      W.main.visible = W.notes.visible = !ending && away > 0.01;
      W.degree.visible = deg > 0.005;
      W.degree.scale.setScalar(max(0.001, W.degree.userData.s * deg));
      W.degree.userData.seal.rotation.z = 0.05 * sin(t * 1.1);
    }
    const sw = w + ptr.sx * 0.03 * (1 - smoothstep(cam, 0, 0.08)); // the half you point at opens up a little
    if (sw < 0.999) {
      S.mainTick?.(t);
      S.screen.userData.set(sci, t);
    }
    if (sw > 0.001) {
      E.main.children[0].userData.pose((t % 11) * 1.4);
      E.screen.userData.set(eng, t);
    }
    const m = portrait ? 0.2 : 0.16,
      kx = portrait ? 0.05 : 0.14,
      x = vw * lerp(1 + m, -m, sw),
      L = x - (kx * vh) / 2 - 20,
      Rr = x + (kx * vh) / 2 + 20;
    if (Rr > 0) {
      RA.scissorTest = true;
      RA.scissor.set(0, 0, min(vw, Rr) * pr, vh * pr);
      renderer.setRenderTarget(RA);
      renderer.clear();
      renderer.render(S.sc, camera);
    }
    if (L < vw) {
      RB.scissorTest = true;
      RB.scissor.set(max(0, L) * pr, 0, vw * pr, vh * pr);
      renderer.setRenderTarget(RB);
      renderer.clear();
      renderer.render(E.sc, camera);
    }
    renderer.setRenderTarget(null);
    comp.uniforms.x.value = x * pr;
    comp.uniforms.k.value = kx;
    renderer.render(qs, qc);
    const T = x + (kx * vh) / 2,
      Bt = x - (kx * vh) / 2;
    onEdge?.(x);
    sciEl.style.clipPath = `polygon(0 0,${T}px 0,${Bt}px 100%,0 100%)`;
    engEl.style.clipPath = `polygon(${T}px 0,${max(vw, T)}px 0,${max(vw, Bt)}px 100%,${Bt}px 100%)`;
    const put = (el, o) => {
      el.style.opacity = o;
      el.style.visibility = o > 0.004 ? "visible" : "hidden";
    };
    put(sciIntro, ending ? 0 : 1 - smoothstep(cam, 0.01, 0.12));
    put(engIntro, ending ? 0 : 1 - smoothstep(cam, 0.01, 0.12));
    put(sciDeg, deg);
    put(engDeg, deg);
    const cap = smoothstep(cam, 0.88, 0.99),
      show = (els, g) =>
        els.forEach((el, i) => {
          const q = g * els.length - i;
          put(
            el,
            cap *
              (i ? smoothstep(q, 0, 0.1) : 1) *
              (i < els.length - 1 ? 1 - smoothstep(q, 0.9, 1) : 1),
          );
        });
    show(sciSteps, sci);
    show(engSteps, eng);
    // the project on the monitor is a link: find its box on the page and lay the anchor over it
    const now =
        cap > 0.9 && !ending === sw < 0.5
          ? sw < 0.5
            ? sciSteps[floor(sci * sciSteps.length)]
            : engSteps[floor(eng * engSteps.length)]
          : null,
      to = now?.querySelector("a.film-pill") ?? null,
      href = to?.getAttribute("href") ?? null;
    if (href !== hitTo) {
      hitTo = href;
      hit.style.display = href ? "block" : "none";
      if (href) hit.href = href;
      else {
        hot = 0;
        hit.removeAttribute("href");
      }
    }
    if (to) {
      const q = V(0.56, 0.77, 1.33).project(camera),
        z = V(-0.56, 0.07, 1.33).project(camera),
        X = (v) => ((v + 1) / 2) * vw,
        Yp = (v) => ((1 - v) / 2) * vh,
        l = min(X(q.x), X(z.x)),
        r = max(X(q.x), X(z.x));
      hit.style.transform = `translate(${l}px,${Yp(q.y)}px)`;
      hit.style.width = r - l + "px";
      hit.style.height = Yp(z.y) - Yp(q.y) + "px";
    }
    lean += ((hot ? 1 : 0) - lean) * (1 - exp(-dt * 6));
    for (const W of [S, E])
      W.screen.rotation.set(
        ptr.sy * -0.05 * lean,
        PI - ptr.sx * 0.07 * lean,
        0,
      );
    if (!shown) {
      shown = true;
      onReady?.();
    }
  }
  let shown = false;
  // Prepare every shader off the main thread, then draw each world once at thumbnail size with all its beats
  // switched on. Geometry, textures and shadow passes are uploaded here, not in the middle of a scroll.
  const breathe = () => new Promise((r) => setTimeout(r));
  async function warmUp() {
    renderer.setRenderTarget(RA);
    const jobs = [S, E].map((W) => renderer.compileAsync(W.sc, camera));
    renderer.setRenderTarget(null);
    jobs.push(renderer.compileAsync(qs, qc));
    await Promise.all(jobs);
    if (signal.aborted) return;
    const tiny = new THREE.WebGLRenderTarget(32, 32, {
      samples: 4,
      type: THREE.HalfFloatType,
    });
    for (const W of [S, E]) {
      const was = [],
        maps = new Set();
      W.sc.traverse((o) => {
        was.push([o, o.visible, o.frustumCulled]);
        o.visible = true;
        o.frustumCulled = false;
        if (o.material?.map) maps.add(o.material.map);
      });
      for (const m of maps) {
        renderer.initTexture(m);
        await breathe();
        if (signal.aborted) return;
      }
      renderer.setRenderTarget(tiny);
      renderer.render(W.sc, camera);
      renderer.setRenderTarget(null);
      for (const [o, v, f] of was) {
        o.visible = v;
        o.frustumCulled = f;
      }
      await breathe();
    }
    tiny.dispose();
  }
  $(".film-canvas").append(renderer.domElement);
  await warmUp();
  if (signal.aborted) {
    dispose();
    return;
  }
  signal.addEventListener("abort", dispose, { once: true });
  raf = requestAnimationFrame(frame);
}
