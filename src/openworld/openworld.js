// Main-thread manager and Three.js renderer for the MAXXEN infinite open world.
// Streams deterministic chunks via Web Worker, manages LODs, floating-origin
// transforms, GPU disposal, biome vegetation instancing, procedural buildings,
// roads, bridges, tunnels, streetlights, power lines, water and distant peaks.
import * as T from 'three'
import {buildChunkData} from './world-worker.js'
import {common} from '../light.js'
import {OPEN_CHUNK, roadFrame, openRoadPoint, openTerrainHeight, openHeading, openGrade, openCurve, openBank, openAltitude, openTunnelShade, chunkRoadHalfWidth} from './roadnet.js'
import {sampleBiome, BIOME_NAMES} from './biomes.js'
import {FloatingOrigin} from './floating-origin.js'
import {hash1, hash2, noise2, fbm2} from './noise.js'

const V = T.Vector3

// Shared world-space shader for terrain, road, structures, trees, water.
const worldUniforms = () => ({
  uSeed: {value: 1337},
  uNight: {value: 0},
  uSnowAmt: {value: 0},
  uLampGlow: {value: 0},
  uFogBoost: {value: 0},
  uOpenTime: {value: 0},
  uLightning: {value: 0}
})

const terrainVert = /*glsl*/`
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vCol;
varying vec4 vMeta;
attribute vec3 color;
attribute vec4 meta;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vNorm = normalize(mat3(modelMatrix) * normal);
  vCol = color;
  vMeta = meta;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const terrainFrag = /*glsl*/`
${common}
uniform sampler2D schist;
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vCol;
varying vec4 vMeta;
uniform float uSnowAmt;
uniform float uLightning;
void main(){
  vec3 n = normalize(vNorm);
  vec3 col = vCol;
  float slope = 1.0 - n.y;
  // Macro variation to break repetition across infinite terrain
  float macro = texture2D(fields, vPos.xz * 0.0045).r;
  float macro2 = texture2D(fields, vPos.xz * 0.018 + 0.37).g;
  col *= 0.82 + 0.34 * macro + 0.14 * macro2;
  // Procedural rock & grass detail from slope & textures
  vec4 rockTex = texture2D(schist, vPos.xz * 0.09 + vec2(vPos.y * 0.04, 0.0));
  vec4 grassTex = texture2D(fields, vPos.xz * 0.12);
  float rockBlend = smoothstep(0.24, 0.56, slope + (rockTex.b - 0.5) * 0.22);
  vec3 rockCol = mix(vec3(0.24, 0.24, 0.25), vec3(0.43, 0.40, 0.36), rockTex.b) * (0.78 + 0.35 * rockTex.a);
  col = mix(col * (0.88 + 0.24 * grassTex.g), rockCol, rockBlend * (1.0 - vMeta.z * 0.6));
  // Snow accumulation on high altitude & flat/upward slopes
  float snow = clamp(vMeta.z + uSnowAmt * smoothstep(0.02, 0.35, n.y) * (1.0 - vMeta.w * 0.25), 0.0, 1.0);
  snow *= smoothstep(0.35, 0.78, n.y + 0.18);
  vec3 snowCol = vec3(0.86, 0.90, 0.95) * (0.88 + 0.16 * grassTex.r);
  col = mix(col, snowCol, snow);
  // Wet shoreline darkening near sea level
  float shoreWet = smoothstep(0.18, 0.02, vMeta.w) * (1.0 - vMeta.z);
  col *= 1.0 - 0.32 * shoreWet;
  // Lighting + shadow cache + aerial perspective
  vec3 wp = vPos + playerPos * 0.0;
  float sh = staticShadow(vPos + n * 0.25 + sun * 0.18);
  float nl = max(0.0, dot(n, sun));
  vec3 diff = ambientLight(n, vPos) + keyLight * (nl * 0.88 + 0.16) * mix(0.35, 1.0, sh);
  vec3 c = col * diff;
  c += keyLight * pow(max(0.0, dot(n, normalize(cameraPosition - vPos + sun))), 42.0) * 0.07 * sh * (1.0 - snow);
  c = aerial(c, vPos);
  gl_FragColor = vec4(c, 1.0);
}
`

const structVert = /*glsl*/`
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vCol;
varying vec4 vMat;
varying vec2 vUv;
attribute vec3 color;
attribute vec4 mat;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vNorm = normalize(mat3(modelMatrix) * normal);
  vCol = color;
  vMat = mat;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const structFrag = /*glsl*/`
${common}
uniform sampler2D weather, chip, schist;
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vCol;
varying vec4 vMat;
varying vec2 vUv;
uniform float uNight;
uniform float uLampGlow;
uniform float uDamp;
void main(){
  vec3 n = normalize(vNorm);
  vec3 V = normalize(cameraPosition - vPos);
  int m = int(vMat.x + 0.5);
  vec3 col = vCol;
  float spec = 0.15;
  float emission = vMat.y;
  float rough = vMat.z;

  if (m == 1) {
    // Asphalt road with markings, wear, wetness and raindrop ripples
    float lane = abs(vUv.x);
    float d = vUv.y;
    vec4 grit = texture2D(weather, vUv * vec2(0.11, 0.08));
    vec4 chipT = texture2D(chip, vUv * 0.31);
    float grain = (grit.r - 0.5) * 0.45 + (chipT.b - 0.5) * 0.32;
    float roadHalf = vMat.w;
    col = vec3(0.145, 0.148, 0.156) + grain * 0.075;
    // Edge lines & dashed center line
    float edge = 1.0 - smoothstep(0.10, 0.18, abs(lane - (roadHalf - 0.32)));
    float laneDash = 1.0 - smoothstep(0.75, 1.05, abs(mod(d, 9.0) - 4.5));
    float center = (1.0 - smoothstep(0.07, 0.14, lane)) * laneDash;
    float doubleEdge = 1.0 - smoothstep(0.06, 0.12, abs(lane - (roadHalf * 0.5)));
    float marks = max(edge, center) * (0.72 + 0.28 * smoothstep(-0.2, 0.3, grain));
    col = mix(col, vec3(0.76, 0.74, 0.68), marks * 0.82);
    if (roadHalf > 4.9) col = mix(col, vec3(0.70, 0.69, 0.64), doubleEdge * 0.35 * laneDash * 0.6);
    // Shoulder curb
    float shoulder = smoothstep(roadHalf - 0.02, roadHalf + 0.12, lane);
    col = mix(col, vec3(0.36, 0.35, 0.33), shoulder);
    // Wet reflection / puddles
    float wet = uDamp * (0.55 + 0.45 * smoothstep(0.42, 0.78, grit.g + chipT.r * 0.3));
    rough = mix(0.62, 0.11, wet);
    spec = mix(0.06, 0.44, wet);
    // Tunnel mode
    if (vMat.y > 0.5) {
      float phase = 0.5 - 0.5 * cos(d * 0.785398);
      col *= 0.52 + 0.36 * phase;
      emission += 0.18 * phase;
    }
  } else if (m == 2) {
    // Concrete / bridges / tunnel masonry / stone plinths
    vec4 t = texture2D(schist, vPos.xz * 0.14 + vec2(vPos.y * 0.11, 0.0));
    col *= 0.78 + 0.36 * t.b;
    col = mix(col, col * vec3(0.84, 0.80, 0.74), smoothstep(0.45, 0.85, t.a) * 0.38);
    rough = 0.76;
  } else if (m == 3) {
    // Metal / steel / alloy / wires / guardrails
    col *= 0.82 + 0.34 * texture2D(chip, vPos.xy * 0.25 + vPos.zz * 0.12).b;
    rough = max(0.14, rough);
    spec = 0.72;
  } else if (m == 4) {
    // Emissive streetlamp / tunnel lamp / neon
    float glow = 0.16 + emission * (0.55 + 0.95 * max(uNight, uLampGlow));
    col = col * glow * 2.4;
    gl_FragColor = vec4(col, 1.0);
    return;
  } else if (m == 6 || m == 7) {
    // Procedural architecture: window grids & peaking glass at night
    vec2 wuv = vec2(vUv.x, vUv.y);
    float floorH = 3.2;
    float colW = 2.6;
    vec2 cell = vec2(fract(wuv.x / colW), fract(wuv.y / floorH));
    vec2 id = floor(vec2(wuv.x / colW, wuv.y / floorH));
    float isWall = step(abs(n.y), 0.4);
    float winX = smoothstep(0.14, 0.24, cell.x) * (1.0 - smoothstep(0.76, 0.86, cell.x));
    float winY = smoothstep(0.22, 0.34, cell.y) * (1.0 - smoothstep(0.76, 0.88, cell.y));
    float win = winX * winY * isWall;
    vec4 wallTex = texture2D(schist, vPos.xy * 0.07 + vPos.zy * 0.07);
    col *= 0.84 + 0.28 * wallTex.b;
    if (m == 7) {
      // Corrugated industrial siding
      col *= 0.86 + 0.24 * sin(vPos.y * 14.0 + vPos.x * 3.0);
      win *= 0.35;
    }
    vec3 glassCol = mix(vec3(0.06, 0.09, 0.12), vec3(0.25, 0.36, 0.48), 0.5 + 0.5 * n.x);
    float rnd = fract(sin(dot(id + floor(vPos.xy * 0.01), vec2(12.9898, 78.233))) * 43758.5453);
    float litWindow = step(0.42, rnd) * smoothstep(0.05, 0.35, uNight) * (0.55 + 0.45 * fract(rnd * 9.7));
    vec3 warmLight = mix(vec3(1.0, 0.82, 0.48), vec3(0.75, 0.88, 1.0), step(0.72, fract(rnd * 21.3))) * litWindow * 1.85;
    col = mix(col, glassCol, win * 0.82);
    emission += win * (0.10 + litWindow * 1.6);
    if (win > 0.4) {
      rough = 0.12;
      spec = 0.72;
      col += warmLight;
    }
  } else {
    rough = 0.84;
  }

  vec3 wp = vPos;
  float sh = staticShadow(wp + n * 0.25 + sun * 0.18);
  float nl = max(0.0, dot(n, sun));
  vec3 H = normalize(V + sun);
  float ndh = max(0.0, dot(n, H));
  float fr = pow(1.0 - max(0.0, dot(n, V)), 4.0);
  vec3 amb = ambientLight(n, wp);
  vec3 lit = col * (amb + keyLight * (nl * 0.9 + 0.14) * mix(0.42, 1.0, sh));
  // Specular & chrome/glass reflection
  float shin = mix(4.0, 180.0, 1.0 - rough);
  float sp = pow(ndh, shin) * spec * (0.4 + 0.7 * sh) * (1.6 + fr * 2.2);
  lit += keyLight * sp;
  // Warm local streetlamp illumination on road/buildings at dusk/night
  if (m == 1 || m == 2 || m == 6) {
    float lampPool = 0.5 + 0.5 * cos(vPos.y * 0.25 + vPos.x * 0.05);
    lit += vec3(1.0, 0.78, 0.46) * max(uNight, uLampGlow) * 0.085 * (0.35 + 0.65 * smoothstep(0.2, 0.8, lampPool));
  }
  lit = aerial(lit, wp);
  gl_FragColor = vec4(lit, 1.0);
}
`

const vegVert = /*glsl*/`
${common}
attribute vec3 tint;
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vTint;
uniform float uOpenTime;
uniform float uSnowAmt;
void main(){
  mat4 im = instanceMatrix;
  vec4 wp = modelMatrix * im * vec4(position, 1.0);
  float phase = wp.x * 0.13 + wp.z * 0.11 + wp.y * 0.05;
  float sway = (sin(phase + uOpenTime * 1.45) + 0.45 * sin(phase * 2.3 - uOpenTime * 2.6)) * 0.048;
  float bend = smoothstep(0.4, 14.0, position.y);
  wp.x += sway * bend * max(0.5, length(im[1].xyz));
  wp.z += sway * 0.72 * bend * max(0.5, length(im[1].xyz));
  vPos = wp.xyz;
  vNorm = normalize(mat3(modelMatrix) * mat3(im) * normal);
  vTint = tint;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const vegFrag = /*glsl*/`
${common}
uniform sampler2D bark;
varying vec3 vPos;
varying vec3 vNorm;
varying vec3 vTint;
uniform float uSnowAmt;
uniform float uDamp;
void main(){
  vec3 n = normalize(vNorm);
  vec3 V = normalize(cameraPosition - vPos);
  vec3 H = normalize(V + sun);
  vec4 bark = texture2D(bark, vPos.xy * 0.21 + vPos.zz * 0.19);
  float isBark = smoothstep(0.35, 0.82, abs(n.y + 0.15) * 0.25 + (1.0 - vTint.g) * 0.9);
  vec3 albedo = vTint * (0.78 + 0.42 * bark.b);
  albedo = mix(albedo, mix(vec3(0.17, 0.13, 0.09), vec3(0.30, 0.25, 0.19), bark.b), isBark * 0.82);
  // Snow cap in snow biomes/weather
  float snow = clamp(uSnowAmt * smoothstep(0.1, 0.85, n.y + vPos.y * 0.02), 0.0, 1.0) * (1.0 - isBark * 0.85);
  albedo = mix(albedo, vec3(0.88, 0.92, 0.96), snow);
  vec3 wp = vPos;
  float sh = staticShadow(wp + n * 0.25 + sun * 0.18);
  float nl = max(0.0, dot(n, sun));
  float back = max(0.0, dot(-n, sun)) * 0.35 * (1.0 - isBark) * (1.0 - snow * 0.7);
  float wetSpec = (1.0 - isBark) * uDamp * 0.35 + 0.08;
  float sp = pow(max(0.0, dot(n, H)), 28.0) * wetSpec * sh;
  vec3 c = albedo * (ambientLight(n, wp) + keyLight * (nl * 0.85 + 0.18 + back) * mix(0.32, 1.0, sh)) + keyLight * sp;
  c = aerial(c, wp);
  gl_FragColor = vec4(c, 1.0);
}
`

const waterVert = /*glsl*/`
varying vec3 vPos;
varying vec2 vUv;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`
const waterFrag = /*glsl*/`
${common}
uniform sampler2D onda;
varying vec3 vPos;
varying vec2 vUv;
uniform float uOpenTime;
uniform float uDamp;
void main(){
  vec2 p = vPos.xz;
  float t = uOpenTime;
  vec4 w1 = texture2D(onda, p * 0.011 + vec2(t * 0.032, t * 0.018));
  vec4 w2 = texture2D(onda, p * 0.027 - vec2(t * 0.041, -t * 0.024));
  vec2 rip = (w1.rg - 0.5) * 0.28 + (w2.ba - 0.5) * 0.18;
  vec3 n = normalize(vec3(rip.x, 1.0, rip.y));
  vec3 d = normalize(vPos - cameraPosition);
  vec3 R = reflect(d, n);
  float grazing = 1.0 - clamp(-dot(d, n), 0.0, 1.0);
  float fres = 0.03 + 0.97 * pow(grazing, 4.2);
  vec3 deep = mix(vec3(0.025, 0.11, 0.15), vec3(0.04, 0.16, 0.20), dusk);
  vec3 skyCol = mix(mist * 1.05, vec3(0.28, 0.46, 0.72), 0.45 * (1.0 - dusk)) * (0.55 + 0.65 * max(R.y, 0.0));
  skyCol += vec3(1.0, 0.65, 0.32) * pow(max(0.0, dot(R, sun)), 16.0) * 0.42 * (1.0 - rainCloud);
  vec3 col = mix(deep, skyCol, fres * 0.88);
  // Specular sun glitter
  float spec = pow(max(0.0, dot(R, sun)), 140.0) * 2.4 * (1.0 - rainCloud * 0.85);
  col += keyLight * spec;
  // Turbulent foam shimmer
  float foam = smoothstep(0.65, 0.95, w1.b * 0.6 + w2.g * 0.5) * (0.12 + 0.14 * rainCloud);
  col += vec3(0.75, 0.82, 0.86) * foam * 0.25;
  col = mix(col, mist * 0.85, 0.18 + 0.45 * rainCloud);
  gl_FragColor = vec4(col, 0.92);
}
`

// Shared procedural geometry builders for 10 biome vegetation/rock species
function makeSpeciesGeometry(sp) {
  // Returns { geometry, tintScale } with buffers: position, normal, tint (rgb material blend)
  const pos = [], norm = [], col = [], idx = []
  const pushBox = (cx, cy, cz, sx, sy, sz, r, g, b, rotY = 0) => {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5, c = Math.cos(rotY), s = Math.sin(rotY)
    const pt = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c]
    const nr = (x, y, z) => [x * c + z * s, y, -x * s + z * c]
    const faces = [
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], nr(0, 0, 1)],
      [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], nr(0, 0, -1)],
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], nr(1, 0, 0)],
      [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], nr(-1, 0, 0)],
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], nr(0, 1, 0)],
      [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], nr(0, -1, 0)]
    ]
    for (const [p0, p1, p2, p3, nn] of faces) {
      const a = pt(...p0), b1 = pt(...p1), c1 = pt(...p2), d1 = pt(...p3), base = pos.length / 3
      for (const [pp, ny] of [[a, 0], [b1, 0], [c1, 0], [d1, 0]]) {
        pos.push(...pp); norm.push(...nn); col.push(r, g, b)
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  const pushCone = (cx, cy, cz, rad, h, r, g, b, segs = 7, openBottom = true) => {
    const base = pos.length / 3
    pos.push(cx, cy + h, cz); norm.push(0, 0.75, 0.66); col.push(r, g, b)
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      pos.push(cx + ca * rad, cy, cz + sa * rad)
      norm.push(ca, 0.5, sa); col.push(r * 0.88, g * 0.95, b * 0.88)
    }
    for (let i = 0; i < segs; i++) idx.push(base, base + 1 + i + 1, base + 1 + i)
  }
  const pushSphere = (cx, cy, cz, rx, ry, rz, r, g, b) => {
    const segs = 6, rings = 4, base = pos.length / 3
    for (let j = 0; j <= rings; j++) {
      const phi = (j / rings) * Math.PI
      const sp = Math.sin(phi), cp = Math.cos(phi)
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2
        const nx = Math.cos(th) * sp, ny = cp, nz = Math.sin(th) * sp
        pos.push(cx + nx * rx, cy + ny * ry, cz + nz * rz)
        norm.push(nx / rx, ny / ry, nz / rz)
        col.push(r * (0.86 + 0.14 * ny), g * (0.9 + 0.14 * ny), b * (0.85 + 0.1 * ny))
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
      const a = base + j * (segs + 1) + i, b1 = a + 1, d = a + segs + 1, e = d + 1
      idx.push(a, b1, e, a, e, d)
    }
  }

  const brown = [0.20, 0.14, 0.09]
  if (sp === 0) {
    // 0: Oak / Broadleaf
    pushBox(0, 2.4, 0, 0.46, 4.8, 0.46, ...brown)
    pushCone(0, 3.6, 0, 0.25, 2.2, ...brown)
    pushSphere(0, 6.2, 0, 2.8, 2.3, 2.8, 0.24, 0.46, 0.18)
    pushSphere(-1.7, 5.3, 1.1, 2.0, 1.8, 2.0, 0.20, 0.42, 0.15)
    pushSphere(1.8, 5.5, -0.9, 2.1, 1.9, 2.1, 0.28, 0.50, 0.18)
    pushSphere(0.4, 7.8, 0.5, 1.9, 1.7, 1.9, 0.30, 0.52, 0.20)
  } else if (sp === 1) {
    // 1: Pine / Conifer
    pushBox(0, 3.2, 0, 0.42, 6.4, 0.42, ...brown)
    pushCone(0, 2.6, 0, 2.75, 4.0, 0.13, 0.31, 0.16)
    pushCone(0, 5.0, 0, 2.25, 3.8, 0.15, 0.34, 0.18)
    pushCone(0, 7.4, 0, 1.65, 3.6, 0.17, 0.37, 0.19)
    pushCone(0, 9.8, 0, 1.05, 3.2, 0.19, 0.39, 0.21)
  } else if (sp === 2) {
    // 2: Snow Fir
    pushBox(0, 3.0, 0, 0.40, 6.0, 0.40, ...brown)
    pushCone(0, 2.4, 0, 2.65, 4.2, 0.24, 0.38, 0.30)
    pushCone(0, 4.9, 0, 2.15, 3.8, 0.32, 0.44, 0.38)
    pushCone(0, 7.2, 0, 1.55, 3.6, 0.55, 0.65, 0.68)
    pushCone(0, 9.6, 0, 0.95, 3.4, 0.82, 0.88, 0.92)
  } else if (sp === 3) {
    // 3: Tropical Palm / Broadleaf
    pushBox(0, 3.8, 0, 0.36, 7.6, 0.36, 0.34, 0.27, 0.18)
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2
      const fx = Math.cos(a) * 1.4, fz = Math.sin(a) * 1.4
      pushBox(fx, 7.9 - (k % 2) * 0.3, fz, 3.2, 0.22, 0.72, 0.13, 0.42, 0.14, -a)
    }
    pushSphere(0, 7.6, 0, 1.6, 1.0, 1.6, 0.12, 0.40, 0.13)
  } else if (sp === 4) {
    // 4: Birch
    pushBox(0, 3.1, 0, 0.30, 6.2, 0.30, 0.72, 0.70, 0.64)
    pushSphere(0, 7.1, 0, 1.85, 2.4, 1.85, 0.38, 0.56, 0.22)
    pushSphere(-0.8, 6.1, 0.5, 1.25, 1.5, 1.25, 0.42, 0.58, 0.24)
  } else if (sp === 5) {
    // 5: Cypress (Mediterranean spire)
    pushBox(0, 1.4, 0, 0.28, 2.8, 0.28, ...brown)
    pushSphere(0, 5.5, 0, 1.05, 3.9, 1.05, 0.12, 0.26, 0.13)
  } else if (sp === 6) {
    // 6: Saguaro Cactus / Desert
    pushBox(0, 2.4, 0, 0.58, 4.8, 0.58, 0.19, 0.36, 0.18)
    pushBox(0.95, 2.5, 0, 0.42, 1.7, 0.42, 0.20, 0.38, 0.19)
    pushBox(-0.92, 2.9, 0, 0.42, 1.4, 0.42, 0.19, 0.36, 0.18)
    pushSphere(0, 4.85, 0, 0.30, 0.30, 0.30, 0.22, 0.40, 0.20)
  } else if (sp === 7) {
    // 7: Shrub / Bush
    pushSphere(0, 0.65, 0, 1.1, 0.75, 1.1, 0.24, 0.38, 0.16)
    pushSphere(0.65, 0.5, 0.35, 0.75, 0.58, 0.75, 0.22, 0.36, 0.15)
  } else if (sp === 8) {
    // 8: Rock / Boulder
    pushSphere(0, 0.55, 0, 1.35, 0.85, 1.15, 0.42, 0.41, 0.39)
    pushBox(0.8, 0.32, -0.4, 0.9, 0.7, 0.85, 0.39, 0.38, 0.36, 0.6)
  } else {
    // 9: Grass tuft
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI
      pushBox(0, 0.42, 0, 0.85, 0.85, 0.06, 0.28, 0.44, 0.16, a)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

export { buildChunkData }

export function makeOpenWorldProvider(openWorld) {
  return {
    heading: d => openHeading(openWorld.seed, d, openWorld.originS),
    grade: d => openGrade(openWorld.seed, d),
    altitude: d => openAltitude(openWorld.seed, d),
    curve: d => openCurve(openWorld.seed, d, openWorld.originS),
    bank: d => openBank(openWorld.seed, d, openWorld.originS),
    roadPoint: (d, l = 0, h = 0, target = new V()) => {
      const p = openRoadPoint(openWorld.seed, d, l, h, openWorld.originS)
      return target.set(p.x, p.y, p.z)
    },
    terrainHeight: (d, l) => openTerrainHeight(openWorld.seed, d, l),
    tunnelShade: d => openTunnelShade(openWorld.seed, d),
    roadWidth: (d) => chunkRoadHalfWidth(openWorld.seed, Math.floor(d / OPEN_CHUNK)) + 0.08
  }
}

export class OpenWorld {
  constructor(scene, u, seed = 1337) {
    this.scene = scene
    this.u = u
    this.seed = seed | 0
    this.root = new T.Group()
    this.root.name = 'maxxencararena Open World'
    this.scene.add(this.root)
    this.origin = new FloatingOrigin(3000)
    this.originS = 0
    this.active = false
    this.chunks = new Map()      // key `${c}:${lod}` -> chunkObj
    this.cache = new Map()       // key -> packet
    this.pending = new Map()     // jobId -> {c, lod}
    this.queue = []
    this.jobId = 0
    this.maxCached = 46
    this.worker = null
    this._initWorker()
    this._initShared()
    this._initDistantPeaks()
    this.lastC = null
    this.primaryBiome = 0
    this.primaryBiomeName = BIOME_NAMES[0]
    this.stats = { loaded: 0, disposed: 0, pending: 0, cacheSize: 0 }
  }

  _initWorker() {
    try {
      if (typeof Worker === 'function' && typeof URL === 'function') {
        const w = new Worker(new URL('./world-worker.js', import.meta.url), {type: 'module'})
        w.onmessage = ({data}) => {
          const info = this.pending.get(data.jobId)
          this.pending.delete(data.jobId)
          if (data.ok && info) {
            const {c, lod} = info
            this.cache.set(`${c}:${lod}`, data.chunk)
            this._trimCache()
            const want = this._desiredLOD(c)
            if (want === lod && !this.chunks.has(c)) this._instantiateChunk(c, lod, data.chunk)
            this._flushQueue()
          }
        }
        w.onerror = () => { try { w.terminate() } catch {} ; this.worker = null }
        this.worker = w
      }
    } catch {
      this.worker = null
    }
  }

  _initShared() {
    this.vegGeometries = Array.from({length: 10}, (_, i) => makeSpeciesGeometry(i))
    this.vegMaterials = this.vegGeometries.map(() => new T.ShaderMaterial({
      vertexShader: vegVert,
      fragmentShader: vegFrag,
      uniforms: this.u,
      side: T.DoubleSide
    }))
    this.terrainMat = new T.ShaderMaterial({
      vertexShader: terrainVert,
      fragmentShader: terrainFrag,
      uniforms: this.u
    })
    this.structMat = new T.ShaderMaterial({
      vertexShader: structVert,
      fragmentShader: structFrag,
      uniforms: this.u,
      side: T.DoubleSide
    })
    this.waterMat = new T.ShaderMaterial({
      vertexShader: waterVert,
      fragmentShader: waterFrag,
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide
    })
  }

  _initDistantPeaks() {
    // Procedural distant mountain silhouette ring centered on camera
    const segs = 96
    const radii = [2100, 4200]
    const pos = [], idx = [], hArr = []
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2
        const ca = Math.cos(a), sa = Math.sin(a)
        const h = r === 0
          ? 35 + 110 * (0.5 + 0.5 * fbm2(this.seed + 901, ca * 4.2, sa * 4.2, 4)) + 80 * Math.max(0, noise2(this.seed + 907, ca * 9, sa * 9))
          : 140 + 420 * (0.5 + 0.5 * fbm2(this.seed + 911, ca * 2.4, sa * 2.4, 4)) + 220 * Math.pow(Math.max(0, noise2(this.seed + 919, ca * 6, sa * 6)), 1.5)
        const rad = radii[r]
        pos.push(ca * rad, -40, sa * rad, ca * rad, h, sa * rad)
        hArr.push(h)
      }
    }
    const stride = 2
    for (let i = 0; i < segs; i++) {
      const a = i * stride, b = a + 1, c = (i + 1) * stride, d = c + 1
      idx.push(a, c, b, b, c, d)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const mat = new T.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /*glsl*/`
        varying vec3 vPos;
        void main(){
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: common + /*glsl*/`
        varying vec3 vPos;
        void main(){
          float h = clamp(vPos.y / 520.0, 0.0, 1.0);
          vec3 base = mix(vec3(0.20, 0.24, 0.22), vec3(0.32, 0.34, 0.38), h);
          vec3 snow = mix(vec3(0.82, 0.88, 0.94), mist, 0.35);
          vec3 c = mix(base, snow, smoothstep(0.42, 0.82, h + dusk * 0.18));
          c *= 0.52 + 0.64 * max(0.0, sun.y + 0.15);
          c = mix(c, fogTint(normalize(vPos)), 0.56 + 0.24 * rainCloud);
          gl_FragColor = vec4(c, 1.0);
        }`,
      side: T.DoubleSide
    })
    this.peaks = new T.Mesh(geo, mat)
    this.peaks.name = 'Distant mountain silhouettes'
    this.peaks.frustumCulled = false
    this.peaks.renderOrder = 90
    this.root.add(this.peaks)
  }

  setSeed(seed) {
    this.seed = seed | 0
    this.clear()
  }

  setActive(active, seed) {
    if (seed !== undefined && seed !== this.seed) this.setSeed(seed)
    this.active = !!active
    this.root.visible = this.active
    if (this.active) this.origin.reset(0, 0, 0, 0)
  }

  setOrigin(originS) {
    if (originS === this.originS) return
    this.originS = originS
    // Update group positions of all active chunks relative to new floating origin
    for (const ch of this.chunks.values()) {
      this._placeChunk(ch)
    }
  }

  _getChunkPacket(c, lod) {
    const key = `${c}:${lod}`
    let pkt = this.cache.get(key)
    if (pkt) {
      // refresh LRU order
      this.cache.delete(key)
      this.cache.set(key, pkt)
      return pkt
    }
    if (this.worker) {
      const jobKey = `${c}:${lod}`
      for (const info of this.pending.values()) {
        if (info.key === jobKey) return null
      }
      const jobId = ++this.jobId
      this.pending.set(jobId, {key: jobKey, c, lod})
      this.worker.postMessage({jobId, seed: this.seed, chunkIndex: c, lod})
      return null
    }
    // Synchronous fallback
    pkt = buildChunkData(this.seed, c, lod)
    this.cache.set(key, pkt)
    this._trimCache()
    return pkt
  }

  _trimCache() {
    while (this.cache.size > this.maxCached) {
      const oldest = this.cache.keys().next().value
      this.cache.delete(oldest)
    }
    this.stats.cacheSize = this.cache.size
  }

  _desiredLOD(c) {
    if (this.lastC === null) return null
    const rel = c - this.lastC
    if (rel >= -2 && rel <= 3) return 0
    if (rel >= -5 && rel <= 8 && (rel < -2 || rel > 3)) return 1
    if (rel >= -7 && rel <= 16 && (rel < -5 || rel > 8)) return 2
    return null
  }

  _desiredRange(c0) {
    return {nearBack: 2, nearFwd: 3, midBack: 5, midFwd: 8, farBack: 7, farFwd: 16}
  }

  stream(s) {
    const c0 = Math.floor(s / OPEN_CHUNK)
    if (c0 === this.lastC) return
    this.lastC = c0
    const rng = this._desiredRange(c0)
    // Desired set of chunk indices with target lod
    const wanted = new Map()
    for (let c = c0 - rng.nearBack; c <= c0 + rng.nearFwd; c++) wanted.set(c, 0)
    for (let c = c0 - rng.midBack; c < c0 - rng.nearBack; c++) wanted.set(c, 1)
    for (let c = c0 + rng.nearFwd + 1; c <= c0 + rng.midFwd; c++) wanted.set(c, 1)
    for (let c = c0 - rng.farBack; c < c0 - rng.midBack; c++) wanted.set(c, 2)
    for (let c = c0 + rng.midFwd + 1; c <= c0 + rng.farFwd; c++) wanted.set(c, 2)

    // Dispose chunks no longer wanted or with outdated LOD
    for (const [c, ch] of this.chunks) {
      const want = wanted.get(c)
      if (want === undefined || want !== ch.lod) {
        this._disposeChunk(c, ch)
        this.chunks.delete(c)
      }
    }

    // Build/request wanted chunks, nearest (LOD0) first
    const order = [...wanted.entries()].sort((a, b) => {
      if (a[1] !== b[1]) return a[1] - b[1]
      return Math.abs(a[0] - c0) - Math.abs(b[0] - c0)
    })
    this.queue = []
    for (const [c, lod] of order) {
      if (this.chunks.has(c) && this.chunks.get(c).lod === lod) continue
      const pkt = this._getChunkPacket(c, lod)
      if (pkt) this._instantiateChunk(c, lod, pkt)
      else this.queue.push({c, lod})
    }
    this.stats.pending = this.pending.size
    this.stats.loaded = this.chunks.size
  }

  _flushQueue() {
    // When Worker responds, trigger re-stream for queued items
    if (!this.queue.length || this.lastC === null) return
    const c0 = this.lastC
    for (let i = 0; i < this.queue.length; i++) {
      const item = this.queue[i]
      const want = this._desiredLOD(item.c)
      if (want === item.lod && !(this.chunks.has(item.c) && this.chunks.get(item.c).lod === item.lod)) {
        const pkt = this._getChunkPacket(item.c, item.lod)
        if (pkt) {
          this._instantiateChunk(item.c, item.lod, pkt)
          this.queue.splice(i, 1)
          i--
        }
      } else {
        this.queue.splice(i, 1)
        i--
      }
    }
    this.stats.pending = this.pending.size
    this.stats.loaded = this.chunks.size
  }

  _placeChunk(ch) {
    const pos = openRoadPoint(this.seed, ch.sMid, 0, 0, this.originS)
    ch.group.position.set(pos.x, pos.y, pos.z)
  }

  _instantiateChunk(c, lod, pkt) {
    if (this.chunks.has(c)) {
      this._disposeChunk(c, this.chunks.get(c))
      this.chunks.delete(c)
    }
    const group = new T.Group()
    group.name = `Chunk ${c} L${lod}`
    // Local vertices are relative to sMid road elevation (anchorY), while group.position
    // sits at openRoadPoint(sMid) = (x, y, z) -> need vertices relative to (x, y, z)!
    // In worker buildChunkData, toLocal uses roadPointWorld(s, sMid) - anchorY, so origin is (0,0,0)
    // at road surface sMid. Group position should be set to roadPoint at sMid with y offset 0.
    this._placeChunk({sMid: pkt.sMid, group})

    // Terrain mesh
    if (pkt.terrain) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(pkt.terrain.pos, 3))
      g.setAttribute('normal', new T.BufferAttribute(pkt.terrain.norm, 3))
      g.setAttribute('color', new T.BufferAttribute(pkt.terrain.col, 3))
      g.setAttribute('meta', new T.BufferAttribute(pkt.terrain.meta, 4))
      g.setIndex(new T.BufferAttribute(pkt.terrain.idx, 1))
      g.computeBoundingSphere()
      const m = new T.Mesh(g, this.terrainMat)
      m.name = 'Terrain'
      m.receiveShadow = true
      m.userData.own = true
      group.add(m)
    }

    // Structures + Road mesh
    if (pkt.structures) {
      const s = pkt.structures
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(s.pos, 3))
      g.setAttribute('normal', new T.BufferAttribute(s.norm, 3))
      g.setAttribute('uv', new T.BufferAttribute(s.uv, 2))
      g.setAttribute('color', new T.BufferAttribute(s.col, 3))
      g.setAttribute('mat', new T.BufferAttribute(s.mat, 4))
      g.setIndex(new T.BufferAttribute(s.idx, 1))
      g.computeBoundingSphere()
      const m = new T.Mesh(g, this.structMat)
      m.name = 'RoadAndStructures'
      m.userData.own = true
      group.add(m)
    }

    // Vegetation / rocks instanced meshes
    if (pkt.species) {
      for (let sp = 0; sp < pkt.species.length; sp++) {
        const arr = pkt.species[sp]
        if (!arr || arr.length < 8) continue
        const count = Math.floor(arr.length / 8)
        const geo = this.vegGeometries[sp]
        const mat = this.vegMaterials[sp]
        const inst = new T.InstancedMesh(geo, mat, count)
        const mat4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), sc = new V(), pos = new V(), col = new T.Color()
        const tints = new Float32Array(count * 3)
        for (let i = 0; i < count; i++) {
          const o = i * 8
          const lx = arr[o], ly = arr[o + 1], lz = arr[o + 2], scale = arr[o + 3], rot = arr[o + 4]
          const cr = arr[o + 5], cg = arr[o + 6], cb = arr[o + 7]
          q.setFromEuler(e.set(0, rot, 0))
          mat4.compose(pos.set(lx, ly, lz), q, sc.set(scale, scale, scale))
          inst.setMatrixAt(i, mat4)
          col.setRGB(cr, cg, cb)
          inst.setColorAt(i, col)
          tints[i * 3] = cr; tints[i * 3 + 1] = cg; tints[i * 3 + 2] = cb
        }
        inst.geometry = geo.clone()
        inst.geometry.setAttribute('tint', new T.InstancedBufferAttribute(tints, 3))
        inst.instanceMatrix.needsUpdate = true
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true
        inst.frustumCulled = false
        inst.name = 'Veg_' + sp
        group.add(inst)
      }
    }

    // Water mesh
    if (pkt.water) {
      const w = pkt.water
      const g = new T.BufferGeometry()
      // Water in worker was placed at y = -anchorY -> world y=0! Because group.position.y = anchorY,
      // local y = -anchorY puts world y=0. Since group.position is set at y=anchorY (or anchor.y),
      // let's check: openRoadPoint(sMid,0,0) returns y = roadAltitude(sMid) + bridgeLift.
      // In worker, water pos y = -anchorY where anchorY = roadFrame(sMid).y (includes bridgeLift).
      // So local y = -anchorY gives world y = 0. Correct!
      g.setAttribute('position', new T.BufferAttribute(w.pos, 3))
      g.setAttribute('uv', new T.BufferAttribute(w.uv, 2))
      g.setIndex(new T.BufferAttribute(w.idx, 1))
      g.computeVertexNormals()
      g.computeBoundingSphere()
      const m = new T.Mesh(g, this.waterMat)
      m.name = 'Water'
      m.renderOrder = 15
      m.userData.own = true
      group.add(m)
    }

    this.root.add(group)
    this.chunks.set(c, {group, lod, sMid: pkt.sMid, biome: pkt.biome, biomeName: pkt.biomeName})
    if (c === this.lastC) {
      this.primaryBiome = pkt.biome
      this.primaryBiomeName = pkt.biomeName
    }
    this.stats.loaded = this.chunks.size
  }

  _disposeChunk(c, ch) {
    ch.group.traverse(o => {
      if (o.geometry && o.userData?.own) o.geometry.dispose()
      else if (o.isInstancedMesh && o.geometry) o.geometry.dispose()
    })
    ch.group.removeFromParent()
    // Free raw packet cache entries for this chunk once no longer active
    for (const lod of [0, 1, 2]) this.cache.delete(`${c}:${lod}`)
    this.stats.disposed++
  }

  clear() {
    for (const [c, ch] of this.chunks) this._disposeChunk(c, ch)
    this.chunks.clear()
    this.cache.clear()
    this.queue = []
    this.lastC = null
  }

  dispose() {
    this.clear()
    for (const g of this.vegGeometries) g.dispose()
    for (const m of this.vegMaterials) m.dispose()
    this.terrainMat.dispose()
    this.structMat.dispose()
    this.waterMat.dispose()
    this.peaks.geometry.dispose()
    this.peaks.material.dispose()
    try { this.worker?.terminate() } catch {}
  }

  biomeAt(s, l = 0) {
    const info = sampleBiome(this.seed, s, l)
    return {biome: info.biome, name: info.name}
  }

  updateUniforms(time, nightAmt = 0, snowAmt = 0, extra = {}) {
    this.u.openTime && (this.u.openTime.value = time)
    this.u.nightAmt && (this.u.nightAmt.value = nightAmt)
    this.u.lampGlow && (this.u.lampGlow.value = nightAmt)
    this.u.snowAmt && (this.u.snowAmt.value = snowAmt)
    if (this.peaks) {
      // Keep distant mountains centered around camera
      const eye = this.u.eyePos?.value
      this.peaks.position.set(eye?.x ?? 0, (eye?.y ?? 0) - 40, eye?.z ?? 0)
    }
  }
}
