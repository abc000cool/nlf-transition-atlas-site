/* The Transition Atlas — scroll-driven 3D narrative.
   All geometry is data-driven: the real NLF(1)-0416 section, the real
   sensitivity-atlas surface, the real N-factor curves from the paper. */

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const IS_MOBILE = window.innerWidth < 760;
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const COL = {
  paper: 0xfaf8f3,
  ink: 0x1c1b18,
  inkSoft: 0x4a473f,
  blue: 0x1b4b8a,
  blueBright: 0x2d6bb4,
  laminar: 0x2f7f9e,
  turb: 0xc2622a,
  crimson: 0x8c2f39,
  bone: 0xf1ede2,
};

/* ------------------------------------------------------------------ glsl */

const SIMPLEX = /* glsl */ `
// Ashima simplex noise 3D (public domain)
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const STREAM_VERT = /* glsl */ `
${SIMPLEX}
uniform float uTime;
uniform float uXtr;
uniform float uTurb;
varying float vX;
varying vec2 vUv;
varying float vAmp;
void main(){
  vUv = uv;
  vec3 p = position;
  vX = p.x;
  float gate = smoothstep(uXtr, uXtr + 0.22, p.x);
  float grow = smoothstep(uXtr, uXtr + 0.9, p.x);
  float amp = gate * (0.25 + 0.75 * grow) * uTurb;
  vAmp = gate;
  if (amp > 0.001) {
    vec3 q = p * vec3(3.1, 5.5, 3.8) + vec3(-uTime * 1.25, 0.0, uTime * 0.22);
    p.y += amp * 0.022 * snoise(q);
    p.z += amp * 0.018 * snoise(q + vec3(31.7, 0.0, 11.3));
    p.y += amp * 0.009 * snoise(q * 2.4);
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const STREAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uXtr;
uniform float uFade;
uniform vec3 uColA;
uniform vec3 uColB;
varying float vX;
varying vec2 vUv;
varying float vAmp;
void main(){
  vec3 col = mix(uColA, uColB, smoothstep(uXtr - 0.03, uXtr + 0.30, vX));
  // comet dashes drifting downstream
  float f = fract(vUv.x * 26.0 - uTime * 0.55);
  float dash = smoothstep(0.0, 0.42, f) * smoothstep(1.0, 0.55, f);
  float alpha = 0.26 + 0.55 * dash;
  // soften ends
  alpha *= smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  alpha *= mix(1.0, 0.82, vAmp);
  gl_FragColor = vec4(col, alpha * uFade);
}`;

const SURFACE_VERT = /* glsl */ `
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vUv;
void main(){
  vPos = position; vNorm = normal; vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SURFACE_FRAG = /* glsl */ `
uniform float uReveal;
uniform float uFade;
uniform float uHMin;
uniform float uHMax;
varying vec3 vPos;
varying vec3 vNorm;
varying vec2 vUv;
void main(){
  if (vUv.x > uReveal) discard;
  float h = (vPos.y - uHMin) / (uHMax - uHMin);
  vec3 lo = vec3(0.878, 0.913, 0.937);
  vec3 mid = vec3(0.318, 0.545, 0.749);
  vec3 hi = vec3(0.106, 0.294, 0.541);
  vec3 base = mix(lo, mid, smoothstep(0.0, 0.55, h));
  base = mix(base, hi, smoothstep(0.5, 1.0, h));
  // iso-contours of the data value
  float iso = fract(h * 14.0);
  float w = fwidth(h * 14.0) * 1.2;
  float line = 1.0 - smoothstep(0.0, w * 2.2, min(iso, 1.0 - iso));
  // structured grid ticks
  float gx = fract(vUv.x * 11.0); float gy = fract(vUv.y * 8.0);
  float gw = fwidth(vUv.x * 11.0) * 1.4;
  float grid = max(1.0 - smoothstep(0.0, gw * 2.0, min(gx, 1.0 - gx)),
                   1.0 - smoothstep(0.0, gw * 2.0, min(gy, 1.0 - gy)));
  vec3 lightDir = normalize(vec3(0.5, 0.85, 0.4));
  float diff = 0.72 + 0.28 * max(dot(normalize(vNorm), lightDir), 0.0);
  vec3 col = base * diff;
  col = mix(col, vec3(0.09, 0.16, 0.27), line * 0.55);
  col = mix(col, vec3(0.98, 0.97, 0.94), grid * 0.10);
  // glowing reveal edge (extinguished once fully revealed)
  float edge = (1.0 - smoothstep(0.0, 0.035, uReveal - vUv.x))
             * (1.0 - smoothstep(0.9, 1.0, uReveal));
  col = mix(col, vec3(0.76, 0.42, 0.18), edge * 0.8);
  gl_FragColor = vec4(col, uFade);
}`;

const CURVE_VERT = /* glsl */ `
varying float vX;
varying vec2 vUv;
void main(){
  vX = uv.x; vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const CURVE_FRAG = /* glsl */ `
uniform float uReveal;
uniform float uFade;
uniform vec3 uColor;
uniform float uDash;
varying float vX;
varying vec2 vUv;
void main(){
  if (vX > uReveal) discard;
  float alpha = 1.0;
  if (uDash > 0.5) {
    float f = fract(vUv.x * 70.0);
    if (f > 0.62) discard;
  }
  float tip = 1.0 - smoothstep(0.0, 0.02, uReveal - vX);
  vec3 col = mix(uColor, vec3(0.83, 0.49, 0.2), tip * 0.9);
  gl_FragColor = vec4(col, alpha * uFade);
}`;

/* ------------------------------------------------------------- utilities */

async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fetch ${url}: ${r.status}`);
  return r.json();
}

function makeLabel(segments, { size = 56, color = "#4a473f" } = {}) {
  // segments: string, or [{t, sub?, italic?}] for real typographic subscripts
  if (typeof segments === "string") segments = [{ t: segments }];
  const pad = 10;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  const fontFor = (seg) =>
    `${seg.italic === false ? "" : "italic "}500 ${(seg.sub || seg.sup) ? Math.round(size * 0.62) : size}px Newsreader, Georgia, serif`;
  let w = 0;
  for (const seg of segments) {
    ctx.font = fontFor(seg);
    w += ctx.measureText(seg.t).width;
  }
  c.width = Math.ceil(w) + pad * 2;
  c.height = Math.ceil(size * 1.5);
  const ctx2 = c.getContext("2d");
  ctx2.fillStyle = color;
  let x = pad;
  const baseY = size * 1.02;
  for (const seg of segments) {
    ctx2.font = fontFor(seg);
    const dy = seg.sub ? size * 0.18 : seg.sup ? -size * 0.42 : 0;
    ctx2.fillText(seg.t, x, baseY + dy);
    x += ctx2.measureText(seg.t).width;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.95, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  const s = 0.0017;
  sp.scale.set(c.width * s, c.height * s, 1);
  return sp;
}

/* ============================================================== boot */

const canvas = document.getElementById("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.5 : 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.05, 60);
camera.position.set(1.9, 0.55, 2.6);

scene.add(new THREE.HemisphereLight(0xfffdf5, 0xbfb9a6, 0.5));
const key = new THREE.DirectionalLight(0xfff6e6, 1.5);
key.position.set(2.6, 3.4, 1.6);
scene.add(key);
const rim = new THREE.DirectionalLight(0xcfdcf0, 0.65);
rim.position.set(-2.5, 0.8, -2.4);
scene.add(rim);

/* Groups */
const wingGroup = new THREE.Group();
const atlasGroup = new THREE.Group();
const nfacGroup = new THREE.Group();
const valGroup = new THREE.Group();
scene.add(wingGroup, atlasGroup, nfacGroup, valGroup);
atlasGroup.visible = false;
nfacGroup.visible = false;
valGroup.visible = false;

const U = {
  time: { value: 0 },
  xtr: { value: 0.44 },
  turb: { value: 1.0 },
  streamFade: { value: 1.0 },
  surfReveal: { value: 0.0 },
  surfFade: { value: 1.0 },
  curveReveal: { value: 0.0 },
  curveFade: { value: 1.0 },
  valReveal: { value: 0.0 },
  valFade: { value: 1.0 },
};

/* ======================================================= wing + streams */

function surfaceInterp(coords) {
  // split Selig loop into upper (TE->LE) and lower (LE->TE)
  const xs = coords.x, ys = coords.y;
  let iLE = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] < xs[iLE]) iLE = i;
  const up = [], lo = [];
  for (let i = iLE; i >= 0; i--) up.push([xs[i], ys[i]]);
  for (let i = iLE; i < xs.length; i++) lo.push([xs[i], ys[i]]);
  const interp = (arr) => (x) => {
    if (x <= arr[0][0]) return arr[0][1];
    if (x >= arr[arr.length - 1][0]) return arr[arr.length - 1][1];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i][0] >= x) {
        const [x0, y0] = arr[i - 1], [x1, y1] = arr[i];
        return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return 0;
  };
  return { yu: interp(up), yl: interp(lo) };
}

function buildWing(af) {
  const pts = [];
  for (let i = 0; i < af.x.length; i++) pts.push(new THREE.Vector2(af.x[i], af.y[i]));
  const shape = new THREE.Shape(pts);
  const span = 2.35;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: span, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2,
    curveSegments: 48,
  });
  geo.translate(0, 0, -span / 2);
  const mat = new THREE.MeshPhysicalMaterial({
    color: COL.bone, roughness: 0.38, metalness: 0.0,
    clearcoat: 0.55, clearcoatRoughness: 0.35,
    envMapIntensity: 0.7, transparent: true,
  });
  const wing = new THREE.Mesh(geo, mat);
  wingGroup.add(wing);

  // technical-drawing accents: section contours at three span stations
  const contourMat = new THREE.LineBasicMaterial({ color: COL.inkSoft, transparent: true, opacity: 0.75 });
  for (const z of [-span / 2, 0, span / 2]) {
    const p3 = pts.map((p) => new THREE.Vector3(p.x, p.y, z + (z === 0 ? 0.001 : z > 0 ? 0.002 : -0.002)));
    const g = new THREE.BufferGeometry().setFromPoints([...p3, p3[0]]);
    wingGroup.add(new THREE.Line(g, contourMat));
  }
  // chord line
  const chordG = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.06, 0, 0), new THREE.Vector3(1.1, 0, 0),
  ]);
  const chord = new THREE.Line(chordG, new THREE.LineBasicMaterial({ color: COL.inkSoft, transparent: true, opacity: 0.28 }));
  wingGroup.add(chord);
  return { span };
}

function buildStreamlines(af, span) {
  const { yu, yl } = surfaceInterp(af);
  const offsets = [];
  const nO = IS_MOBILE ? 5 : 7;
  for (let i = 0; i < nO; i++) offsets.push(0.028 + i * i * 0.011 + i * 0.02);
  const slices = IS_MOBILE ? [-0.55, 0, 0.55] : [-0.9, -0.45, 0, 0.45, 0.9];
  const geos = [];
  const xStart = -0.85, xEnd = 2.05, nPts = 150;

  function lineAt(offset, side, z) {
    const p = [];
    for (let i = 0; i <= nPts; i++) {
      const x = xStart + ((xEnd - xStart) * i) / nPts;
      let y;
      if (x < 0) {
        const squeeze = 1 + 0.35 * Math.exp(-Math.pow((x - 0) * 3.2, 2));
        y = side * offset * squeeze;
      } else if (x <= 1) {
        const surf = side > 0 ? yu(x) : yl(x);
        y = surf + side * offset * (1 - 0.12 * Math.sin(Math.PI * x));
      } else {
        const surfTE = side > 0 ? yu(1) : yl(1);
        const decay = Math.exp(-(x - 1) * 1.4);
        y = (surfTE + side * offset) * decay + side * offset * 0.92 * (1 - decay);
      }
      p.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(p);
    return new THREE.TubeGeometry(curve, 170, 0.0042, 5, false);
  }

  for (const z of slices) {
    const zj = z * (span / 2) * 0.92;
    for (const d of offsets) {
      geos.push(lineAt(d, +1, zj));
      geos.push(lineAt(d, -1, zj));
    }
  }
  const merged = mergeGeometries(geos);
  const mat = new THREE.ShaderMaterial({
    vertexShader: STREAM_VERT,
    fragmentShader: STREAM_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: U.time, uXtr: U.xtr, uTurb: U.turb, uFade: U.streamFade,
      uColA: { value: new THREE.Color(COL.laminar) },
      uColB: { value: new THREE.Color(COL.turb) },
    },
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.renderOrder = 2;
  wingGroup.add(mesh);
}

/* ========================================================== atlas surface */

let surfHMin = 0, surfHMax = 1;

function buildAtlas(atlas) {
  const W = 1.7, D = 1.15, HS = 0.85;
  const nx = 72, ny = 52;
  const geo = new THREE.PlaneGeometry(W, D, nx, ny);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const re = atlas.re.map((r) => Math.log10(r));
  const reMin = re[0], reMax = re[re.length - 1];
  const ncr = atlas.ncrit;
  const bilin = (u, v) => {
    const fi = u * (atlas.re.length - 1), fj = v * (ncr.length - 1);
    const i = Math.min(Math.floor(fi), atlas.re.length - 2);
    const j = Math.min(Math.floor(fj), ncr.length - 2);
    const a = fi - i, b = fj - j;
    const z = atlas.xtr;
    return (z[j][i] * (1 - a) + z[j][i + 1] * a) * (1 - b)
         + (z[j + 1][i] * (1 - a) + z[j + 1][i + 1] * a) * b;
  };
  let mn = 1e9, mx = -1e9;
  const uvs = geo.attributes.uv;
  for (let k = 0; k < pos.count; k++) {
    const u = uvs.getX(k), v = uvs.getY(k);
    const h = bilin(u, v) * HS;
    pos.setY(k, h);
    mn = Math.min(mn, h); mx = Math.max(mx, h);
  }
  surfHMin = mn; surfHMax = mx;
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERT,
    fragmentShader: SURFACE_FRAG,
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uReveal: U.surfReveal, uFade: U.surfFade,
      uHMin: { value: mn }, uHMax: { value: mx },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.28;
  atlasGroup.add(mesh);

  // axes: ink baseline frame
  const axMat = new THREE.LineBasicMaterial({ color: COL.inkSoft, transparent: true, opacity: 0.8 });
  const y0 = -0.28 + mn - 0.03;
  const frame = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-W / 2, y0, D / 2), new THREE.Vector3(W / 2, y0, D / 2),
    new THREE.Vector3(W / 2, y0, D / 2), new THREE.Vector3(W / 2, y0, -D / 2),
    new THREE.Vector3(-W / 2, y0, D / 2), new THREE.Vector3(-W / 2, y0 + 0.65, D / 2),
  ]);
  atlasGroup.add(new THREE.LineSegments(frame, axMat));

  const labRe = makeLabel([{ t: "Re  1→9 ×10" }, { t: "6", sup: true, italic: false }]);
  labRe.position.set(0, y0 - 0.09, D / 2 + 0.1);
  const labNc = makeLabel([{ t: "N" }, { t: "crit", sub: true }, { t: "  5→13" }]);
  labNc.position.set(W / 2 + 0.24, y0 - 0.02, 0);
  const labZ = makeLabel([{ t: "x" }, { t: "tr", sub: true }, { t: "/c" }], { color: "#1b4b8a" });
  labZ.position.set(-W / 2 - 0.16, y0 + 0.55, D / 2);
  atlasGroup.add(labRe, labNc, labZ);
}

/* ========================================================= N-factor scene */

function buildNfactor(nf) {
  const XSC = 3.6, YSC = 0.058, ZSTEP = 0.05;
  const xArr = nf.x;
  const mkCurveGeo = (ys, z, radius) => {
    const pts = [];
    for (let i = 0; i < xArr.length; i++) {
      pts.push(new THREE.Vector3(xArr[i] * XSC, Math.min(ys[i], 13.8) * YSC, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, 140, radius, 5, false);
  };

  const filMat = new THREE.ShaderMaterial({
    vertexShader: CURVE_VERT, fragmentShader: CURVE_FRAG, transparent: true, depthWrite: false,
    uniforms: { uReveal: U.curveReveal, uFade: U.curveFade, uColor: { value: new THREE.Color(0x9a948a) }, uDash: { value: 0 } },
  });
  const filGeos = nf.curves.map((c, j) =>
    mkCurveGeo(c, (j - (nf.curves.length - 1) / 2) * ZSTEP, 0.0035));
  nfacGroup.add(new THREE.Mesh(mergeGeometries(filGeos), filMat));

  const envMat = new THREE.ShaderMaterial({
    vertexShader: CURVE_VERT, fragmentShader: CURVE_FRAG, transparent: true, depthWrite: false,
    uniforms: { uReveal: U.curveReveal, uFade: U.curveFade, uColor: { value: new THREE.Color(COL.blue) }, uDash: { value: 0 } },
  });
  nfacGroup.add(new THREE.Mesh(mkCurveGeo(nf.env, 0.002, 0.009), envMat));

  const drMat = new THREE.ShaderMaterial({
    vertexShader: CURVE_VERT, fragmentShader: CURVE_FRAG, transparent: true, depthWrite: false,
    uniforms: { uReveal: U.curveReveal, uFade: U.curveFade, uColor: { value: new THREE.Color(COL.crimson) }, uDash: { value: 1 } },
  });
  nfacGroup.add(new THREE.Mesh(mkCurveGeo(nf.drela, -0.002, 0.0075), drMat));

  // Ncrit = 9 plane
  const NC = 9 * YSC;
  const planeW = 1.32, planeD = nf.curves.length * ZSTEP + 0.22;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(planeW, planeD),
    new THREE.MeshBasicMaterial({ color: COL.blue, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(planeW / 2, NC, 0);
  nfacGroup.add(plane);
  const planeEdge = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, NC, planeD / 2), new THREE.Vector3(planeW, NC, planeD / 2),
  ]);
  nfacGroup.add(new THREE.Line(planeEdge, new THREE.LineBasicMaterial({ color: COL.blue, transparent: true, opacity: 0.5 })));

  const labN = makeLabel([{ t: "N" }, { t: "crit", sub: true }, { t: " = 9" }], { color: "#1b4b8a" });
  labN.position.set(planeW + 0.18, NC, 0);
  nfacGroup.add(labN);
  const labX = makeLabel("x/c along the chord");
  labX.position.set(0.7, -0.1, planeD / 2 + 0.05);
  nfacGroup.add(labX);

  // crossing markers: where env & drela reach N=9
  const cross = (ys) => {
    for (let i = 1; i < xArr.length; i++) if (ys[i] >= 9) {
      const t = (9 - ys[i - 1]) / (ys[i] - ys[i - 1]);
      return (xArr[i - 1] + t * (xArr[i] - xArr[i - 1])) * XSC;
    }
    return null;
  };
  const xe = cross(nf.env), xd = cross(nf.drela);
  const mkMarker = (x, color) => {
    if (x == null) return;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.016, 18, 14),
      new THREE.MeshBasicMaterial({ color, transparent: true }));
    s.position.set(x, NC, 0);
    nfacGroup.add(s);
    const drop = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, NC, 0), new THREE.Vector3(x, -0.06, 0)]);
    nfacGroup.add(new THREE.Line(drop, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45 })));
  };
  mkMarker(xe, COL.blue);
  mkMarker(xd, COL.crimson);

  nfacGroup.position.set(-1.05, -0.28, 0);
}

/* ================================================ validation bracket panel */

function buildValidation3D(val) {
  // A floating measurement panel: x_tr/c horizontal, c_l vertical.
  // Each digitized bracket is a physical ink bar with end ticks; prediction
  // curves draw themselves through the field as the section scrolls.
  const VW = 1.5, VH = 1.4;
  const x2 = (x) => x * VW;
  const y2 = (cl) => ((cl + 1.2) / 3.0) * VH;

  // frame + gridlines
  const gridPts = [];
  for (let gx = 0; gx <= 1.0001; gx += 0.2) {
    gridPts.push(new THREE.Vector3(x2(gx), y2(-1.2), 0), new THREE.Vector3(x2(gx), y2(1.8), 0));
  }
  for (let gcl = -1.0; gcl <= 1.75; gcl += 0.5) {
    gridPts.push(new THREE.Vector3(x2(0), y2(gcl), 0), new THREE.Vector3(x2(1), y2(gcl), 0));
  }
  const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPts);
  valGroup.add(new THREE.LineSegments(gridGeo,
    new THREE.LineBasicMaterial({ color: COL.inkSoft, transparent: true, opacity: 0.16 })));
  const framePts = [
    new THREE.Vector3(x2(0), y2(-1.2), 0), new THREE.Vector3(x2(1), y2(-1.2), 0),
    new THREE.Vector3(x2(1), y2(-1.2), 0), new THREE.Vector3(x2(1), y2(1.8), 0),
    new THREE.Vector3(x2(1), y2(1.8), 0), new THREE.Vector3(x2(0), y2(1.8), 0),
    new THREE.Vector3(x2(0), y2(1.8), 0), new THREE.Vector3(x2(0), y2(-1.2), 0),
  ];
  valGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(framePts),
    new THREE.LineBasicMaterial({ color: COL.inkSoft, transparent: true, opacity: 0.6 })));

  // brackets as merged ink geometry (bar + end ticks + surface marker)
  const geos = [];
  for (const b of val.brackets) {
    const xa = x2(b.xl), xb = x2(b.xt), y = y2(b.cl);
    const len = xb - xa;
    const bar = new THREE.BoxGeometry(len, 0.006, 0.006);
    bar.translate(xa + len / 2, y, 0);
    geos.push(bar);
    for (const xe of [xa, xb]) {
      const tick = new THREE.BoxGeometry(0.005, 0.03, 0.006);
      tick.translate(xe, y, 0);
      geos.push(tick);
    }
    const xm = (xa + xb) / 2;
    const marker = b.s === "top"
      ? new THREE.SphereGeometry(0.012, 12, 10)
      : new THREE.BoxGeometry(0.02, 0.02, 0.012);
    marker.translate(xm, y, 0.004);
    geos.push(marker);
  }
  valGroup.add(new THREE.Mesh(mergeGeometries(geos),
    new THREE.MeshBasicMaterial({ color: COL.ink, transparent: true, opacity: 0.9 })));

  // prediction curves: tubes drawn on by uReveal (uv.x runs bottom -> top)
  const curveColors = { 5: COL.blue, 7: COL.crimson, 10: 0xb98718 };
  for (const nc of [5, 7, 10]) {
    for (const surf of ["top", "bottom"]) {
      const c = (val.curves[`${nc}_${surf}`] || []).filter((p) => p[0] > 0.01 && p[0] < 0.99);
      if (c.length < 4) continue;
      const pts = c.map((p) => new THREE.Vector3(x2(p[0]), y2(p[1]), surf === "top" ? 0.002 : -0.002));
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120,
        surf === "top" ? 0.0065 : 0.005, 5, false);
      const mat = new THREE.ShaderMaterial({
        vertexShader: CURVE_VERT, fragmentShader: CURVE_FRAG, transparent: true, depthWrite: false,
        uniforms: {
          uReveal: U.valReveal, uFade: U.valFade,
          uColor: { value: new THREE.Color(curveColors[nc]) },
          uDash: { value: surf === "bottom" ? 1 : 0 },
        },
      });
      valGroup.add(new THREE.Mesh(geo, mat));
    }
  }

  // labels + legend
  const labX = makeLabel([{ t: "x" }, { t: "tr", sub: true }, { t: "/c  0→1" }]);
  labX.position.set(VW / 2, y2(-1.2) - 0.1, 0);
  valGroup.add(labX);
  const labY = makeLabel([{ t: "c" }, { t: "l", sub: true }]);
  labY.position.set(-0.12, y2(0.3), 0);
  valGroup.add(labY);
  [["5", "#1b4b8a"], ["7", "#8c2f39"], ["10", "#b98718"]].forEach(([v, col], i) => {
    const lab = makeLabel([{ t: "N" }, { t: "crit", sub: true }, { t: ` = ${v}` }], { color: col, size: 44 });
    lab.position.set(x2(0.11), y2(1.62) - i * 0.135, 0.01);
    valGroup.add(lab);
  });

  valGroup.position.set(-0.38, -0.62, 0);
}

/* ============================================================ choreography */

const POSES = {
  // hero looks slightly upward so the wing settles into the lower third,
  // clear of the headline (which also carries its own paper wash)
  hero: { pos: [1.92, 0.72, 2.75], look: [0.42, 0.3, 0] },
  heroEnd: { pos: [1.55, 0.55, 2.92], look: [0.44, 0.3, 0] },
  transition: { pos: [0.78, 0.38, 2.62], look: [0.53, 0.09, 0] },
  transitionEnd: { pos: [1.5, 0.62, 1.95], look: [0.5, 0.0, 0] },
  atlas: { pos: [1.95, 0.88, 1.95], look: [0.05, 0.1, 0] },
  atlasEnd: { pos: [1.3, 1.1, 2.25], look: [0.0, 0.14, 0] },
  nfactor: { pos: [1.05, 0.72, 2.95], look: [0.35, 0.28, 0] },
  nfactorEnd: { pos: [1.75, 0.85, 2.45], look: [0.42, 0.3, 0] },
  valCam: { pos: [0.62, 0.22, 2.85], look: [0.34, 0.02, 0] },
  valCamEnd: { pos: [1.25, 0.5, 2.45], look: [0.38, 0.06, 0] },
  outro: { pos: [2.25, 0.72, 3.15], look: [0.4, 0.05, 0] },
};

const camState = {
  pos: new THREE.Vector3(...POSES.hero.pos),
  look: new THREE.Vector3(...POSES.hero.look),
};

function lerpPose(a, b, t) {
  const e = t * t * (3 - 2 * t);
  camState.pos.set(
    a.pos[0] + (b.pos[0] - a.pos[0]) * e,
    a.pos[1] + (b.pos[1] - a.pos[1]) * e,
    a.pos[2] + (b.pos[2] - a.pos[2]) * e
  );
  camState.look.set(
    a.look[0] + (b.look[0] - a.look[0]) * e,
    a.look[1] + (b.look[1] - a.look[1]) * e,
    a.look[2] + (b.look[2] - a.look[2]) * e
  );
}

function setGroupFade(group, f) {
  group.visible = f > 0.015;
  group.traverse((o) => {
    if (o.material) {
      if (o.material.uniforms && o.material.uniforms.uFade) return; // shader-managed
      o.material.opacity = (o.userData.baseOpacity ?? 1) * f;
      o.material.transparent = true;
    }
  });
}

function rememberBaseOpacity(group) {
  group.traverse((o) => {
    if (o.material && !(o.material.uniforms && o.material.uniforms.uFade)) {
      o.userData.baseOpacity = o.material.opacity;
    }
  });
}

/* Deterministic scroll choreography: section progresses are computed directly
   from scrollY every frame and the whole scene state is applied as one pure
   function of them. No tween state, no refresh races — self-healing. */

const SS = THREE.MathUtils.smoothstep;
const dialFill = document.getElementById("dial-fill");
const dialVal = document.getElementById("dial-val");
const railDots = [...document.querySelectorAll(".progress-rail a")];

const SECTIONS = ["s-hero", "s-story", "s-atlas", "s-oscheck", "s-validation"];
const bounds = {};   // id -> {start, end} in document scroll space

function measureSections() {
  const vh = innerHeight;
  for (const id of SECTIONS) {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    const top = r.top + scrollY, bot = top + r.height;
    bounds[id] = id === "s-hero"
      ? { start: 0, end: bot - vh * 0.2 }              // hero: while it leaves
      : { start: top - vh * 0.9, end: bot - vh };      // completes as card unpins
  }
}

const prog = { hero: 0, story: 0, atlas: 0, oscheck: 0, validation: 0 };

// ?scene=story|atlas|nfactor|validation pins the choreography to one scene
// (QA / deep-linking); scroll is ignored while pinned.
const FORCE_SCENE = new URLSearchParams(location.search).get("scene");
const FORCED_STATES = {
  story: { hero: 1, story: 0.55, atlas: 0, oscheck: 0, validation: 0 },
  atlas: { hero: 1, story: 1, atlas: 0.7, oscheck: 0, validation: 0 },
  nfactor: { hero: 1, story: 1, atlas: 1, oscheck: 0.75, validation: 0 },
  validation: { hero: 1, story: 1, atlas: 1, oscheck: 1, validation: 0.55 },
};

function computeProgress() {
  if (FORCE_SCENE && FORCED_STATES[FORCE_SCENE]) {
    Object.assign(prog, FORCED_STATES[FORCE_SCENE]);
    return;
  }
  const y = scrollY;
  const get = (id) => {
    const b = bounds[id];
    if (!b || b.end <= b.start) return 0;
    return Math.min(1, Math.max(0, (y - b.start) / (b.end - b.start)));
  };
  prog.hero = get("s-hero");
  prog.story = get("s-story");
  prog.atlas = get("s-atlas");
  prog.oscheck = get("s-oscheck");
  prog.validation = get("s-validation");
}

const camTarget = { pos: new THREE.Vector3(...POSES.hero.pos), look: new THREE.Vector3(...POSES.hero.look) };
const _poseTmp = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

function poseInto(a, b, t, out) {
  const e = t * t * (3 - 2 * t);
  out.pos.set(a.pos[0] + (b.pos[0] - a.pos[0]) * e, a.pos[1] + (b.pos[1] - a.pos[1]) * e, a.pos[2] + (b.pos[2] - a.pos[2]) * e);
  out.look.set(a.look[0] + (b.look[0] - a.look[0]) * e, a.look[1] + (b.look[1] - a.look[1]) * e, a.look[2] + (b.look[2] - a.look[2]) * e);
}

let lastRail = "";

function applyScene() {
  const p = prog;
  // camera: a fully continuous path — each section's pose is blended in over
  // an overlap window of its progress, so there are no threshold jumps
  poseInto(POSES.hero, POSES.heroEnd, p.hero, camTarget);
  const blendTo = (a, b, t, w) => {
    if (w <= 0) return;
    poseInto(a, b, t, _poseTmp);
    camTarget.pos.lerp(_poseTmp.pos, w);
    camTarget.look.lerp(_poseTmp.look, w);
  };
  blendTo(POSES.transition, POSES.transitionEnd, p.story, SS(p.story, 0.0, 0.3));
  blendTo(POSES.atlas, POSES.atlasEnd, p.atlas, SS(p.atlas, 0.02, 0.22));
  blendTo(POSES.nfactor, POSES.nfactorEnd, p.oscheck, SS(p.oscheck, 0.02, 0.2));
  blendTo(POSES.valCam, POSES.valCamEnd, p.validation, SS(p.validation, 0.0, 0.26));

  // Ncrit dial drives the transition front through the story section
  const nc = 12.5 - 7.5 * p.story;
  U.xtr.value = 0.14 + (0.60 - 0.14) * ((nc - 5) / 7.5);
  if (dialFill) dialFill.style.width = `${((nc - 5) / 8) * 100}%`;
  if (dialVal) dialVal.textContent = nc.toFixed(1);

  // group fades: hand-offs overlap so there is never an empty frame
  const wingF = 1 - SS(p.atlas, 0.15, 0.38);
  const atlasF = SS(p.atlas, 0.18, 0.42) * (1 - SS(p.oscheck, 0.05, 0.25));
  const nfacF = SS(p.oscheck, 0.12, 0.32) * (1 - SS(p.validation, 0.03, 0.2));
  const valF = SS(p.validation, 0.08, 0.26) * (1 - 0.35 * SS(p.validation, 0.9, 1.0));
  U.streamFade.value = wingF;
  U.surfFade.value = atlasF;
  U.curveFade.value = nfacF;
  U.valFade.value = valF;
  setGroupFade(wingGroup, wingF);
  setGroupFade(atlasGroup, atlasF);
  setGroupFade(nfacGroup, nfacF);
  setGroupFade(valGroup, valF);
  U.surfReveal.value = Math.max(0.06, SS(p.atlas, 0.2, 0.72));
  U.curveReveal.value = Math.max(0.05, SS(p.oscheck, 0.16, 0.78));
  U.valReveal.value = Math.max(0.04, SS(p.validation, 0.16, 0.72));

  // progress rail: pick the section whose midpoint band contains the viewport centre
  let active = "hero";
  if (p.validation > 0.06) active = "validation";
  else if (p.oscheck > 0.28) active = "nfactor";
  else if (p.atlas > 0.28) active = "atlas";
  else if (p.story > 0.28) active = "transition";
  if (active !== lastRail) {
    lastRail = active;
    railDots.forEach((d) => d.classList.toggle("on", d.dataset.dot === active));
  }
  if (FORCE_SCENE) {   // pinned scenes snap the camera (no chase-in from hero)
    camState.pos.copy(camTarget.pos);
    camState.look.copy(camTarget.look);
  }
}

let lastDocH = 0;
function stepScene() {
  const dh = document.documentElement.scrollHeight;
  if (dh !== lastDocH) {           // fonts/layout settled: re-anchor sections
    lastDocH = dh;
    measureSections();
  }
  computeProgress();
  applyScene();
}

function choreograph() {
  measureSections();
  addEventListener("resize", measureSections);
  addEventListener("load", measureSections);
  // keep state live even when rAF is throttled (hidden pane, background tab).
  // When rAF is healthy we ONLY update targets here — snapping the camera on
  // every scroll event would defeat the damped chase and feel jerky.
  addEventListener("scroll", () => {
    stepScene();
    if (performance.now() - lastRAF > 400) {
      camState.pos.copy(camTarget.pos);
      camState.look.copy(camTarget.look);
      camera.position.copy(camState.pos);
      camera.lookAt(camState.look);
      renderer.render(scene, camera);
    }
  }, { passive: true });
}

/* =============================================================== run loop */

const clock = new THREE.Clock();
let ready = false;
function animate() {
  requestAnimationFrame(animate);
  lastRAF = performance.now();
  const t = clock.getElapsedTime();
  const dt = Math.min(clock.getDelta ? 0.016 : 0.016, 0.05);
  if (!REDUCED) U.time.value = t;
  if (ready) {
    stepScene();
    // critically-damped chase of the target pose smooths section seams
    const k = 1 - Math.exp(-6.5 * 0.016);
    camState.pos.lerp(camTarget.pos, k);
    camState.look.lerp(camTarget.look, k);
  }
  const bx = Math.sin(t * 0.23) * 0.018, by = Math.cos(t * 0.19) * 0.012;
  camera.position.set(camState.pos.x + bx, camState.pos.y + by, camState.pos.z);
  camera.lookAt(camState.look);
  renderer.render(scene, camera);
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// watchdog: if rAF is throttled (hidden pane, embeds), keep frames coming
let lastRAF = 0;
setInterval(() => {
  if (ready && performance.now() - lastRAF > 600) {
    stepScene();
    camState.pos.copy(camTarget.pos);
    camState.look.copy(camTarget.look);
    camera.position.copy(camState.pos);
    camera.lookAt(camState.look);
    renderer.render(scene, camera);
  }
}, 500);

/* ================================================================== init */

(async () => {
  try {
    const [af, atlas, nf, val] = await Promise.all([
      fetchJSON("assets/data/airfoil.json"),
      fetchJSON("assets/data/atlas.json"),
      fetchJSON("assets/data/nfactor.json"),
      fetchJSON("assets/data/validation.json"),
    ]);
    const { span } = buildWing(af);
    buildStreamlines(af, span);
    buildAtlas(atlas);
    buildNfactor(nf);
    buildValidation3D(val);
    rememberBaseOpacity(wingGroup);
    rememberBaseOpacity(atlasGroup);
    rememberBaseOpacity(nfacGroup);
    rememberBaseOpacity(valGroup);
    setGroupFade(atlasGroup, 0);
    setGroupFade(nfacGroup, 0);
    setGroupFade(valGroup, 0);
    choreograph();
    ready = true;
    window.__DBG = {
      groups: () => ({
        wing: wingGroup.visible, atlas: atlasGroup.visible, nfac: nfacGroup.visible,
        streamFade: U.streamFade.value, surfFade: U.surfFade.value,
        curveFade: U.curveFade.value, curveReveal: U.curveReveal.value,
        xtr: U.xtr.value,
      }),
      progresses: () => ({ ...prog }),
      cam: () => camState.pos.toArray().map((v) => +v.toFixed(2)),
      bounds: () => JSON.parse(JSON.stringify(bounds)),
      seenScroll: () => ({ y: scrollY, wy: window.scrollY, doc: document.documentElement.scrollTop }),
    };
  } catch (e) {
    console.error("scene init failed:", e);
  }
  animate();
})();
