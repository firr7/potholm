// Sun, sky colours, stars, clouds and rain. Time is in minutes since midnight.
import * as THREE from 'three';
import { GRADE, U } from './material.js';
import { clamp01, lerp, smooth } from '../core/math.js';

const C = (h) => new THREE.Color(h);
// hour: zenith, horizon, fog, sun glow, sun colour, sun strength, ambient sky, ambient ground, ambient strength
const KEYS = [
  [0, '#0a1024', '#151d33', '#0f1626', '#000000', '#5f77a8', 0.42, '#2a3a5c', '#10131c', 0.62],
  [4.6, '#121a38', '#2c3148', '#20263a', '#120808', '#5f77a8', 0.34, '#33415f', '#171a24', 0.66],
  [5.8, '#33507e', '#d08a5c', '#8a6f68', '#a04a18', '#ff9a56', 1.0, '#7c86a8', '#4a3a34', 1.0],
  [7.5, '#4f7cb2', '#e6c594', '#c2ae90', '#7a4a1c', '#ffc88a', 2.7, '#9fb4d0', '#6e5c42', 1.35],
  [11, '#4c80bc', '#d6d0b8', '#bfbcab', '#3a2a12', '#ffe6bc', 3.5, '#a9c0da', '#7a6a4c', 1.5],
  [15, '#4a7cb6', '#dfd0aa', '#c4b99c', '#4a3214', '#ffdfa8', 3.5, '#a9bcd2', '#7c6a48', 1.45],
  [18.4, '#44689c', '#efb878', '#c89f74', '#8a4a18', '#ffb566', 2.7, '#98a4bc', '#74583c', 1.25],
  [20, '#344a78', '#e07e4c', '#8f6658', '#9a3f14', '#ff7f40', 1.15, '#7a7c9c', '#4c3830', 1.0],
  [21.2, '#172140', '#4a3b50', '#2e2c40', '#2a1010', '#6f7fae', 0.4, '#3e4866', '#1c1a22', 0.72],
  [24, '#0a1024', '#151d33', '#0f1626', '#000000', '#5f77a8', 0.42, '#2a3a5c', '#10131c', 0.62],
].map((k) => k.map((v) => (typeof v === 'string' ? C(v) : v)));

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1);
    scene.add(this.sun, this.sun.target, this.hemi);
    const s = this.sun.shadow;
    s.mapSize.set(1536, 1536);
    s.bias = -0.0005;
    s.normalBias = 0.05;
    s.camera.near = 1;
    s.camera.far = 220;
    this.extent(42);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true, // drawn last among the solid things, so only sky you can see is computed
      uniforms: {
        ...U,
        uStars: { value: 0 },
        uCloud: { value: 0.4 },
        uMoon: { value: new THREE.Vector3() },
        uCloudCol: { value: C('#fff') },
      },
      vertexShader:
        'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uZenith, uHorizon, uFog, uFogSun, uSunDir, uSunCol, uMoon, uCloudCol; uniform float uStars, uTime, uCloud, uCrunch, uExposure, uWet;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        float by2(vec2 a){ a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
        float bayer(vec2 p){ return by2(p * 0.5) * 0.25 + by2(p) - 0.46875; }
        void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.0); vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - h, 2.6)); float s = max(dot(d, uSunDir), 0.0); c += uFogSun * (pow(s, 5.0) * 0.8 + pow(s, 40.0)); c += uSunCol * (smoothstep(0.9993, 0.9996, s) * 2.0 + pow(s, 900.0) * 0.6);
          float m = dot(d, uMoon); c += vec3(0.75, 0.8, 0.85) * smoothstep(0.99945, 0.9996, m) * uStars * (0.8 + 0.2 * vn(d.xy * 60.0)); vec2 g = floor(d.xz / (abs(d.y) + 0.35) * 150.0); float st = step(0.9965, h21(g)); c += vec3(0.9, 0.92, 1.0) * st * uStars * smoothstep(0.02, 0.25, d.y) * (0.5 + 0.5 * h21(g + 3.0));
          if (d.y > 0.01) { vec2 q = d.xz / (d.y + 0.12) * 1.35 + uTime * 0.004; float n = vn(q) * 0.5 + vn(q * 2.1 + 5.0) * 0.27 + vn(q * 4.3) * 0.15 + vn(q * 9.0) * 0.08; float k = smoothstep(1.0 - uCloud, 1.32 - uCloud, n + 0.22) * smoothstep(0.01, 0.16, d.y); float lit = smoothstep(0.35, 0.8, vn(q * 2.1 + 5.0 + uSunDir.xz * 0.25)); c = mix(c, mix(uCloudCol, uHorizon * 1.05, 1.0 - lit * 0.7), k * 0.82); }
          c = mix(uFog + uFogSun * pow(s, 5.0) * 0.8, c, smoothstep(-0.02, 0.13, d.y)); gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          ${GRADE} }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 4;
    scene.add(this.dome);
    this.k = {};
    this.flash = 0;
    // rain: streaks wrapped around the camera
    const n = 1400,
      g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-0.004, 0, 0, 0.004, 0, 0, 0.004, 1, 0, -0.004, 1, 0]), 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const o = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) o[i] = Math.random();
    g.setAttribute('o', new THREE.InstancedBufferAttribute(o, 3));
    g.instanceCount = n;
    this.rain = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          ...U,
          uCamP: { value: new THREE.Vector3() },
          uAmt: { value: 0 },
          uVel: { value: new THREE.Vector3() },
          uRoof: { value: 1 },
        },
        vertexShader:
          'attribute vec3 o; uniform vec3 uCamP, uVel; uniform float uTime, uAmt; varying float vA; void main(){ vec3 b = vec3(22.0, 14.0, 22.0); vec3 v = vec3(1.2, -11.0, 0.6); vec3 p = o * b + v * uTime; p = mod(p - uCamP, b) - b * 0.5; float r = length(p.xz); vec3 dir = normalize(v - uVel); vec3 side = normalize(cross(dir, normalize(p))); vec3 w = uCamP + p + side * position.x * (1.0 + r * 0.25) + dir * position.y * 0.55; vA = step(fract(o.x * 57.0 + o.y * 13.0), uAmt) * smoothstep(1.2, 3.0, r) * (1.0 - smoothstep(8.0, 11.0, r)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
        fragmentShader:
          'uniform vec3 uHorizon; uniform float uRoof; varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(uHorizon * 1.1 + 0.05, vA * 0.4 * uRoof); }',
      }),
    );
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }
  extent(r) {
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.updateProjectionMatrix();
    this.r = r;
  }
  update(min, rain, cam, vel, dt, roof = 1) {
    const h = min / 60,
      K = KEYS;
    let i = 0;
    while (i < K.length - 2 && K[i + 1][0] <= h) i++;
    const a = K[i],
      b = K[i + 1],
      t = clamp01((h - a[0]) / (b[0] - a[0])),
      mix = (j, o) => o.copy(a[j]).lerp(b[j], t),
      num = (j) => lerp(a[j], b[j], t);
    const wet = rain;
    mix(1, U.uZenith.value);
    mix(2, U.uHorizon.value);
    mix(3, U.uFog.value);
    mix(4, U.uFogSun.value);
    mix(5, U.uSunCol.value);
    const day = smooth(4.8, 6.5, h) * (1 - smooth(19.8, 21.2, h));
    this.day = day;
    const grey = (this._g ??= new THREE.Color());
    const l = 0.05 + 0.33 * day;
    grey.setRGB(l * 0.93, l * 0.98, l * 1.02);
    U.uZenith.value.lerp(grey, wet * 0.85);
    U.uHorizon.value.lerp(grey, wet * 0.8);
    U.uFog.value.lerp(grey, wet * 0.8);
    U.uFogSun.value.multiplyScalar(1 - wet * 0.92);
    // sun arc: up at 5:15, down at 20:45, never very high
    const u = (h - 5.25) / 15.5,
      night = u < 0 || u > 1;
    let az = lerp(-1.9, 1.9, clamp01(u)),
      el = Math.sin(clamp01(u) * Math.PI) * 0.82 + 0.02;
    const dir = U.uSunDir.value;
    dir.set(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    if (night) dir.y = -Math.abs(dir.y) - 0.05;
    const mt = ((h + 24 - 19) % 24) / 12,
      moon = this.mat.uniforms.uMoon.value;
    moon.set(-Math.cos(mt * Math.PI) * 0.8, Math.sin(mt * Math.PI) * 0.75 + 0.1, 0.45).normalize();
    const L = dir.y > 0.0 ? dir : moon;
    this.sun.color.copy(U.uSunCol.value);
    const edge = dir.y > 0 ? smooth(0.0, 0.1, dir.y) : smooth(0, 0.12, -dir.y);
    this.sun.intensity = num(6) * (1 - wet * 0.82) * edge;
    mix(7, this.hemi.color);
    mix(8, this.hemi.groundColor);
    this.hemi.color.lerp(grey, wet * 0.5);
    this.hemi.intensity = num(9) * (1 + wet * 0.25);
    U.uSunCol.value.multiplyScalar(dir.y > 0 ? 1 - wet : 0);
    U.uNight.value = 1 - smooth(5.6, 6.6, h) * (1 - smooth(19.3, 20.4, h));
    this.night = Math.max(U.uNight.value, wet * 0.35);
    const uu = this.mat.uniforms;
    uu.uStars.value = (1 - day) * (1 - wet);
    uu.uCloud.value = lerp(0.46, 0.95, wet);
    uu.uCloudCol.value
      .copy(this.hemi.color)
      .multiplyScalar(0.35 + day * 1.0)
      .lerp(grey, wet * 0.8);
    if (day > 0.1 && wet < 0.5) uu.uCloudCol.value.lerp(this.sun.color, 0.22);
    // shadow box follows the camera in texel steps
    const step = (this.r * 2) / this.sun.shadow.mapSize.x,
      S = this.sun;
    const c = (this._c ??= new THREE.Vector3());
    cam.getWorldDirection(c);
    c.y = 0;
    c.normalize()
      .multiplyScalar(this.r * 0.45)
      .add(cam.position);
    const m = (this._m ??= new THREE.Matrix4()),
      mi = (this._mi ??= new THREE.Matrix4());
    m.lookAt(L, (this._z ??= new THREE.Vector3()), THREE.Object3D.DEFAULT_UP);
    mi.copy(m).invert();
    c.applyMatrix4(mi);
    c.x = Math.round(c.x / step) * step;
    c.y = Math.round(c.y / step) * step;
    c.applyMatrix4(m);
    S.target.position.copy(c);
    S.position.copy(c).addScaledVector(L, 110);
    S.target.updateMatrixWorld();
    const R = this.rain;
    R.visible = rain > 0.03;
    if (R.visible) {
      R.material.uniforms.uCamP.value.copy(cam.position);
      R.material.uniforms.uAmt.value = rain;
      R.material.uniforms.uVel.value.copy(vel);
      R.material.uniforms.uRoof.value = roof;
    }
  }
}
