// The one shader everything uses: Lambert + texture array + baked sky/lamp light + fake sky reflection + warm fog,
// graded and dithered at the end so no full-screen pass is needed (integrated GPUs say thanks).
import * as THREE from 'three';
import { rng } from '../core/math.js';

const noiseTable = () => {
  const R = rng(4242),
    d = new Uint8Array(256 * 256);
  for (let i = 0; i < d.length; i++) d[i] = R() * 256;
  const t = new THREE.DataTexture(d, 256, 256, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
export const U = {
  uTex: { value: null },
  uLeaf: { value: null },
  uEmit: { value: new Float32Array(12) },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uWet: { value: 0 },
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uFog: { value: new THREE.Color() },
  uFogSun: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uFogD: { value: 0.002 },
  uCrunch: { value: 1 },
  uLampCol: { value: new THREE.Color(1.0, 0.72, 0.42) },
  uExposure: { value: 1.12 },
  uFlash: { value: 0 },
  uNoise: { value: noiseTable() },
  uLit: { value: 1 }, // 0 while no headlight, torch or fire is lit, so daylight does not pay for them
  uWind: { value: 1 },
};
const VERT_DECL = `
attribute vec4 aCol; attribute vec4 aMat;
varying vec4 vCol; varying vec3 vWP; varying vec2 vTuv; flat varying vec4 vMat; varying float vLamp;
uniform float uTime; uniform float uWind;
#ifdef DENTS
uniform vec4 uDent; uniform vec4 uBox;
float dn(vec3 p){ return fract(sin(dot(floor(p*5.0), vec3(12.9,78.2,37.7)))*43758.5); }
#endif
#ifdef GRASSY
uniform highp sampler2D uHeight; uniform sampler2D uMask; uniform vec3 uCam; uniform vec2 uField;
float hAt(ivec2 c){ return texelFetch(uHeight, clamp(c, ivec2(0), ivec2(512)), 0).r; }
#endif
`;
const FRAG_DECL = `
varying vec4 vCol; varying vec3 vWP; varying vec2 vTuv; flat varying vec4 vMat; varying float vLamp;
precision highp sampler2DArray;
uniform sampler2D uNoise; uniform float uLit; uniform sampler2DArray uTex; uniform sampler2DArray uLeaf; uniform float uEmit[12]; uniform float uTime, uNight, uWet, uFogD, uCrunch, uExposure, uLampScale, uDirt, uOpacity, uGlow;
uniform vec3 uZenith, uHorizon, uFog, uFogSun, uSunDir, uSunCol, uLampCol;
#ifdef SIGN
uniform sampler2D uSign;
#endif
#ifdef TERRAIN
varying vec3 vBlend;
#endif
vec3 skyAt(vec3 d){ float h = clamp(d.y, 0.0, 1.0); vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - h, 2.2)); float s = max(dot(d, uSunDir), 0.0); return c + uFogSun * pow(s, 8.0) * 0.35; }
float by2(vec2 a){ a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float bayer(vec2 p){ return by2(p * 0.5) * 0.25 + by2(p) - 0.46875; }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; return texture(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; } // value noise from a small table
vec3 toLin(vec3 c){ return c * c * (0.35 + 0.65 * c); }
`;
const MAP = {
  base: `vec4 tx = texture(uTex, vec3(vTuv, vMat.x)); diffuseColor.rgb = tx.rgb * mix(vec3(1.0), toLin(vCol.rgb), tx.a);`,
  leaf: `vec4 tx = texture(uLeaf, vec3(vTuv, vMat.x)); if (tx.a < 0.42) discard; diffuseColor.rgb = tx.rgb * toLin(vCol.rgb) * 1.15;`,
  sign: `vec4 tx = texture(uSign, vTuv); diffuseColor.rgb = tx.rgb * toLin(vCol.rgb);`,
  // only the ground types that show at this pixel are read
  terrain: `
    vec2 q = vWP.xz, qx = dFdx(q), qy = dFdy(q); float mac = vn(q * 0.021) * 0.5 + vn(q * 0.09 + 7.0) * 0.3 + vn(q * 0.4 + 3.0) * 0.2; float big = vn(q * 0.0065 + 11.0);
    #define GT(s, l) textureGrad(uTex, vec3(q * s, l), qx * s, qy * s).rgb
    vec3 c = GT(0.31, L_GRASS); float edge = c.g * 0.5, slope = 1.0 - normalize(vNW).y;
    float wb = smoothstep(0.42, 0.68, mac * 0.6 + big * 0.42 + (edge - 0.1) * 0.6), wf = smoothstep(0.35, 0.65, vBlend.x + (edge - 0.1) * 0.8), wi = smoothstep(0.45, 0.55, vBlend.z), wd = smoothstep(0.4, 0.62, vBlend.y + (edge - 0.1) * 0.9), wr = smoothstep(0.2, 0.32, slope + (edge - 0.1) * 0.3), ws = smoothstep(5.3, 4.5, vWP.y + mac * 0.8);
    if (wb > 0.004) c = mix(c, textureGrad(uTex, vec3(q.yx * 0.29, L_DRY), qx.yx * 0.29, qy.yx * 0.29).rgb, wb);
    if (wf > 0.004) c = mix(c, GT(0.27, L_FOREST), wf);
    if (wi > 0.004) c = mix(c, GT(0.25, L_FIELD), wi);
    if (wd > 0.004) c = mix(c, GT(0.33, L_DIRT), wd);
    if (wr > 0.004) c = mix(c, textureGrad(uTex, vec3(q * 0.22 + vWP.y * 0.1, L_ROCK), qx * 0.22, qy * 0.22).rgb, wr);
    if (ws > 0.004) c = mix(c, GT(0.33, L_SAND), ws);
    diffuseColor.rgb = c * (0.7 + mac * 0.5) * mix(vec3(0.86, 1.02, 0.84), vec3(1.1, 1.0, 0.92), big);`,
};

export function patch(mat, kind, extra = {}) {
  const def = extra.defines ?? {};
  mat.defines = { ...(mat.defines ?? {}), ...def };
  const own = {
    uLampScale: { value: 1 },
    uDirt: { value: 0 },
    uOpacity: { value: 1 },
    uGlow: { value: 0 },
    uPaint: { value: new THREE.Color(1, 1, 1) },
    ...(extra.uniforms ?? {}),
  };
  mat.userData.u = own;
  mat.fog = false;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own);
    let v = sh.vertexShader,
      f = sh.fragmentShader;
    v = v.replace(
      '#include <common>',
      '#include <common>\n' +
        VERT_DECL +
        (kind === 'terrain' ? 'attribute vec3 aBlend; varying vec3 vBlend; varying vec3 vNW;' : ''),
    );
    v = v.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vCol = aCol; vMat = vec4(aMat.x, aMat.y, aMat.z / 255.0, 0.0); vLamp = aMat.w / 255.0; vTuv = uv;
      ${kind === 'terrain' ? 'vBlend = aBlend; vNW = normal;' : ''}
      #ifdef DENTS
      { vec3 p = position; float k = dn(p) ; vec3 c = p / uBox.xyz; 
        transformed += -sign(p) * vec3(1.,0.,0.) * step(0.0, 1.0) * ( (p.x < 0. ? uDent.z : uDent.w) * smoothstep(0.55, 0.95, abs(c.x)) * (0.05 + 0.13 * k) );
        transformed.z += (p.z < 0. ? uDent.x : -uDent.y) * smoothstep(0.55, 1.0, abs(c.z)) * (0.10 + 0.22 * k);
        transformed.y += -(p.z < 0. ? uDent.x : uDent.y) * smoothstep(0.6, 1.0, abs(c.z)) * k * 0.06; }
      #endif
      #ifdef SWAY
      { vec4 o = modelMatrix * vec4(0.,0.,0.,1.);
        #ifdef USE_INSTANCING
        o = modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
        #endif
        float a = aMat.y / 255.0; transformed.xz += vec2(sin(uTime * 1.3 + o.x * 0.7 + position.y * 0.5), cos(uTime * 1.1 + o.z * 0.6 + position.y * 0.4)) * a * 0.16 * uWind; vMat.y = 0.0; }
      #endif
      #ifdef GRASSY
      { vec2 fz = uField; vec2 b = instanceMatrix[3].xz; vec2 w = b + fz * floor((uCam.xz - b) / fz + 0.5); vec2 g = (w + 1024.0) / 4.0; ivec2 c = ivec2(floor(g)); vec2 t = fract(g);
        float h00 = hAt(c), h10 = hAt(c + ivec2(1,0)), h01 = hAt(c + ivec2(0,1)), h11 = hAt(c + ivec2(1,1));
        float h = t.x + t.y <= 1.0 ? h00 + (h10 - h00) * t.x + (h01 - h00) * t.y : h11 + (h01 - h11) * (1.0 - t.x) + (h10 - h11) * (1.0 - t.y);
        float m = texture2D(uMask, (w + 1024.0) / 2048.0).r; float dist = length(w - uCam.xz); float fade = 1.0 - smoothstep(fz.x * 0.36, fz.x * 0.49, dist);
        float s = instanceMatrix[1].y; float keep = step(fract(s * 91.7 + b.x), m * 1.1) * fade; mat2 R = mat2(instanceMatrix[0].xz, instanceMatrix[2].xz);
        vec3 p = vec3(R * position.xz, 0.0).xzy; p.y = position.y * s; p.xz += vec2(sin(uTime * 1.6 + w.x * 0.4), cos(uTime * 1.3 + w.y * 0.5)) * position.y * position.y * 0.16 * uWind;
        transformed = keep < 0.02 ? vec3(0.0, -50.0, 0.0) : p * (0.35 + 0.65 * keep) ; transformed += vec3(w.x, h - 0.04, w.y); float tone = fract(sin(dot(floor(w / 9.0), vec2(12.9, 78.2))) * 43758.5); vCol.rgb *= 0.82 + tone * 0.3; vMat.y = 0.0; if (fract(s * 37.1) < 0.035) vMat.x = vMat.x + 2.0; }
      #endif
    `,
    );
    if (extra.grass)
      v = v
        .replace(
          '#include <project_vertex>',
          'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;',
        )
        .replace(
          '#include <defaultnormal_vertex>',
          'vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);',
        );
    v = v.replace(
      '#include <fog_vertex>',
      extra.grass
        ? 'vWP = transformed;'
        : `
      { vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
        #endif
        vWP = (modelMatrix * wp4).xyz; }`,
    );
    f = f.replace(
      '#include <common>',
      '#include <common>\n' + FRAG_DECL + (kind === 'terrain' ? 'varying vec3 vNW;' : ''),
    );
    f = f.replace('#include <map_fragment>', MAP[kind === 'glass' ? 'base' : kind]);
    if (extra.dirt)
      f = f
        .replace(
          '#include <color_fragment>',
          `{ float dk = vn(vTuv * 9.0) * 0.5 + vn(vTuv * 31.0) * 0.5; float hgt = 1.0 - smoothstep(0.1, 1.5, vObjY); float dd = clamp(uDirt * (0.35 + hgt * 1.3) + (dk - 0.62) * uDirt * 1.4, 0.0, 0.92); if (vMat.z > 0.02) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.135, 0.08) * (0.7 + dk * 0.6), dd); } dirtAmt = dd; }`,
        )
        .replace('void main() {', 'varying float vObjY; void main() { float dirtAmt = 0.0;');
    if (extra.dirt)
      v = v
        .replace('void main() {', 'varying float vObjY; void main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vObjY = position.y;')
        .replace('vObjY = position.y;\n vObjY', 'vObjY');
    const LB = THREE.ShaderChunk.lights_fragment_begin
      .replace('#if ( NUM_POINT_LIGHTS > 0 )', 'if (uLit > 0.5) {\n#if ( NUM_POINT_LIGHTS > 0 )')
      .replace(
        '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )',
        '}\n#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )',
      )
      .replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= skyAcc;',
      )
      .replace(
        /irradiance \+= getHemisphereLightIrradiance\( hemisphereLights\[ i \], (\w+) \);/,
        'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], $1 ) * skyAmb;',
      )
      .replace(
        'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );',
        'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );',
      );
    if (kind === 'leaf')
      f = f.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
      );
    f = f.replace(
      '#include <lights_fragment_begin>',
      'float skyAcc = smoothstep(0.5, 0.92, vCol.a); float skyAmb = 0.3 + 0.7 * vCol.a;\n' + LB,
    );
    f = f.replace(
      '#include <opaque_fragment>',
      `
      vec3 Nw = inverseTransformDirection(normal, viewMatrix), Vw = normalize(cameraPosition - vWP);
      outgoingLight += diffuseColor.rgb * uLampCol * vLamp * uLampScale * 1.5 + diffuseColor.rgb * uLampCol * uGlow;
      float em = vMat.y > 0.5 ? uEmit[int(vMat.y + 0.5)] : 0.0; if (vMat.y > 0.5) outgoingLight += diffuseColor.rgb * em * (vMat.y < 2.5 && vMat.y > 1.5 ? vec3(1.5, 1.05, 0.6) : vec3(1.35, 1.25, 1.1));
      float gl = vMat.z;
      #if ${kind === 'terrain' || kind === 'leaf' ? 0 : 1}
      { float up = smoothstep(0.75, 0.98, Nw.y) * ${extra.dirt ? 'smoothstep(0.96, 1.0, vCol.a)' : 'smoothstep(0.55, 1.0, vCol.a)'}; float w = uWet * up; float pud = smoothstep(0.52, 0.66, vn(vWP.xz * 0.45)) * w; outgoingLight *= 1.0 - 0.34 * w - 0.2 * pud; gl = max(gl, w * 0.16 + pud * 0.75); }
      #else
      outgoingLight *= 1.0 - 0.22 * uWet;
      #endif
      ${extra.dirt ? 'gl *= 1.0 - dirtAmt;' : ''}
      if (gl > 0.01) { vec3 R = reflect(-Vw, Nw); float fr = pow(1.0 - max(dot(Nw, Vw), 0.0), 4.0); vec3 env = R.y > 0.0 ? skyAt(R) : mix(uHorizon * 0.55, vec3(0.05, 0.055, 0.035) * (0.2 + uHorizon.g), smoothstep(0.0, -0.18, R.y)); float sp = pow(max(dot(R, uSunDir), 0.0), 90.0); outgoingLight = mix(outgoingLight, env * (0.3 + 0.7 * vCol.a), clamp(gl * (0.16 + 0.84 * fr), 0.0, 0.95)); outgoingLight += uSunCol * sp * gl * 1.6 * smoothstep(0.3, 0.9, vCol.a); }
      ${kind === 'glass' ? `{ vec3 R = reflect(-Vw, Nw); float fr = pow(1.0 - abs(dot(Nw, Vw)), 3.0) * (gl_FrontFacing ? 1.0 : 0.22); float ins = gl_FrontFacing ? 0.0 : 1.0; outgoingLight = skyAt(vec3(R.x, abs(R.y), R.z)) * (0.25 + 0.75 * vCol.a) * (1.0 - 0.5 * ins); diffuseColor.a = clamp(uOpacity * (mix(0.12, 0.012, ins) + mix(0.75, 0.25, ins) * fr) + uDirt * mix(0.3, 0.13, ins) * (0.4 + vn(vTuv * 14.0)), 0.0, 1.0); outgoingLight = mix(outgoingLight, vec3(0.16,0.12,0.075) * (uHorizon.g + 0.1), uDirt * 0.5); if (vMat.y > 0.5) { outgoingLight += vec3(1.0, 0.75, 0.45) * em; diffuseColor.a = max(diffuseColor.a, em * 0.8); } }` : ''}
      { float dist = distance(cameraPosition, vWP); float fg = 1.0 - exp(-pow(dist * uFogD, 1.35)); fg *= mix(1.0, 0.72, smoothstep(20.0, 120.0, vWP.y)); float s = pow(max(dot(-Vw, uSunDir), 0.0), 5.0); outgoingLight = mix(outgoingLight, uFog + uFogSun * s * 0.8, clamp(fg, 0.0, 1.0)); ${kind === 'glass' ? 'diffuseColor.a = mix(diffuseColor.a, 0.0, fg);' : ''} }
      #include <opaque_fragment>`,
    );
    f = f.replace('#include <dithering_fragment>', GRADE);
    sh.vertexShader = v;
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () =>
    kind + JSON.stringify(mat.defines) + (extra.grass ? 'g' : '') + (extra.dirt ? 'd' : '');
  return mat;
}
// colour grade + ordered dither, in display space
export const GRADE = `
  { vec3 c = gl_FragColor.rgb * uExposure; c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.82, 0.0)); float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 1.08); c = mix(c * vec3(0.93, 0.98, 1.06), c * vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.7, l)); c = max(c, 0.0); float lv = 40.0; c = mix(c, floor(c * lv + 0.5 + bayer(gl_FragCoord.xy)) / lv, uCrunch); gl_FragColor.rgb = c; }`;

export const mats = {};
export function initMaterials(tex, sign, layers) {
  U.uTex.value = tex.main;
  U.uLeaf.value = tex.leaf;
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  mats.world = patch(lam({}), 'base');
  mats.world.userData.u.uLampScale.value = 0;
  mats.dyn = patch(lam({}), 'base'); // items, furniture, tools
  mats.house = patch(lam({}), 'base'); // lamp light always on (baked per house)
  mats.glass = patch(lam({ transparent: true, depthWrite: false }), 'glass');
  mats.sign = patch(lam({}), 'sign', { defines: { SIGN: 1 }, uniforms: { uSign: { value: sign.tex } } });
  mats.leaf = patch(lam({ side: THREE.DoubleSide }), 'leaf', { defines: { SWAY: 1 } });
  mats.leafStill = patch(lam({ side: THREE.DoubleSide }), 'leaf');
  mats.terrain = patch(lam({}), 'terrain', {
    defines: {
      TERRAIN: 1,
      L_GRASS: layers.grass + '.0',
      L_DRY: layers.drygrass + '.0',
      L_FOREST: layers.forest + '.0',
      L_ROCK: layers.rock + '.0',
      L_DIRT: layers.dirt + '.0',
      L_FIELD: layers.field + '.0',
      L_SAND: layers.sand + '.0',
    },
  });
  mats.leafDepth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  mats.leafDepth.onBeforeCompile = (s) => {
    s.uniforms.uLeaf = U.uLeaf;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aMat; varying vec2 vTuv; flat varying float vLy;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv = uv; vLy = aMat.x;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uLeaf; varying vec2 vTuv; flat varying float vLy;',
      )
      .replace('#include <map_fragment>', 'if (texture(uLeaf, vec3(vTuv, vLy)).a < 0.4) discard;');
  };
  return mats;
}
export const carMaterial = () =>
  patch(new THREE.MeshLambertMaterial({}), 'base', {
    dirt: true,
    defines: { DENTS: 1 },
    uniforms: {
      uDent: { value: new THREE.Vector4() },
      uBox: { value: new THREE.Vector4(1, 1, 1, 1) },
      uEmit: { value: new Float32Array(12) },
    },
  });
export const carGlass = () =>
  patch(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'glass', {
    uniforms: { uEmit: { value: new Float32Array(12) } },
  });
export const personMaterial = () => patch(new THREE.MeshLambertMaterial({}), 'base', { uniforms: {} });
