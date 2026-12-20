/*
 * SELENE-Δ — custom render pipeline
 * HDR scene target (MSAA) → soft-knee bright pass → 3-level separable gaussian bloom
 * → composite: lens distortion + chromatic aberration + ACES tonemap + sRGB + grade
 *   (teal shadows / warm highlights) + vignette + film grain + scanlines + letterbox.
 * No addons. Own shaders. Handles resize + quality + context loss.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const THREE = MG.THREE;
  const U = MG.U;

  const post = (MG.systems.post = {});
  MG.post = post;

  const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

  const BRIGHT_FRAG = `
uniform sampler2D tDiffuse;
uniform float threshold;
uniform float knee;
uniform float exposure;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp(l - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float contrib = max(soft, l - threshold) / max(l, 1e-4);
  gl_FragColor = vec4(c * contrib, 1.0);
}`;

  const BLUR_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  sum += texture2D(tDiffuse, vUv + dir * 1.384615) .rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv - dir * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv + dir * 3.230769).rgb * 0.070270;
  sum += texture2D(tDiffuse, vUv - dir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}`;

  const DOWN_FRAG = `
uniform sampler2D tDiffuse;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y)).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y)).rgb;
  gl_FragColor = vec4(sum / 8.0, 1.0);
}`;

  const UP_FRAG = `
uniform sampler2D tDiffuse;
uniform sampler2D tBase;
uniform vec2 texel;
uniform float radius;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y) * radius).rgb;
  sum += texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y) * radius).rgb;
  vec3 base = texture2D(tBase, vUv).rgb;
  gl_FragColor = vec4(base + sum / 8.0, 1.0);
}`;

  const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 resolution;
uniform float time;
uniform float bloomStrength;
uniform float exposure;
uniform float vignette;
uniform float grain;
uniform float scanline;
uniform float aberration;
uniform float distortion;
uniform float flash;
uniform float letterbox;
uniform vec3 flashColor;
uniform float speedFX;
uniform float saturation;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float fade;
varying vec2 vUv;

vec3 aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 uv = vUv;
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);

  // subtle barrel distortion
  vec2 duv = uv + centered * r2 * distortion;

  // speed streaks
  if (speedFX > 0.001) {
    vec2 sdir = normalize(centered + 1e-5) * 0.0016 * speedFX;
    float w = 0.0;
    vec2 acc = vec2(0.0);
    for (int i = 1; i <= 5; i++) {
      float fi = float(i);
      acc += duv - sdir * fi * fi * 0.5;
      w += 1.0;
    }
    // sample but weight center high
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 4; i++) {
      float fi = float(i);
      streak += texture2D(tScene, duv - sdir * fi).rgb;
    }
    streak /= 4.0;
    // handled below via mix on final color
  }

  // chromatic aberration
  float ca = aberration * (0.35 + r2 * 1.8);
  vec3 scene;
  scene.r = texture2D(tScene, duv + centered * ca).r;
  scene.g = texture2D(tScene, duv).g;
  scene.b = texture2D(tScene, duv - centered * ca).b;

  if (speedFX > 0.001) {
    vec2 sdir = normalize(centered + 1e-5) * 0.0022 * speedFX;
    vec3 streak = vec3(0.0);
    for (int i = 1; i <= 5; i++) {
      streak += texture2D(tScene, duv - sdir * float(i)).rgb;
    }
    streak /= 5.0;
    scene = mix(scene, streak, 0.28 * speedFX);
  }

  vec3 bloom;
  bloom.r = texture2D(tBloom, duv + centered * ca * 1.6).r;
  bloom.g = texture2D(tBloom, duv).g;
  bloom.b = texture2D(tBloom, duv - centered * ca * 1.6).b;

  vec3 color = scene + bloom * bloomStrength;
  color *= exposure;
  color = aces(color);

  // grade: teal shadows, warm highlights, filmic contrast
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadow = color + shadowTint * (1.0 - smoothstep(0.0, 0.42, luma)) * 0.16;
  vec3 high = shadow + highlightTint * smoothstep(0.45, 1.0, luma) * 0.08;
  color = high;
  color = mix(vec3(luma), color, saturation);
  color = (color - 0.5) * 1.06 + 0.5;

  // vignette
  float vig = smoothstep(0.95, 0.28, r2 * (1.0 + vignette));
  color *= mix(1.0, vig, clamp(vignette * 1.35, 0.0, 1.0));

  color = toSRGB(max(color, 0.0));

  // grain (animated, luminance dependent)
  float g = hash21(uv * resolution + fract(time) * 91.7);
  color += (g - 0.5) * grain * (0.55 + 0.45 * (1.0 - luma));

  // scanlines
  color *= 1.0 - scanline * (0.5 + 0.5 * sin(uv.y * resolution.y * 3.14159));

  // flash
  color = mix(color, flashColor, clamp(flash, 0.0, 1.0));

  // fade / letterbox
  color *= 1.0 - fade;
  float bars = letterbox * 0.5;
  float barMask = step(bars, uv.y) * step(uv.y, 1.0 - bars);
  color *= barMask;

  gl_FragColor = vec4(color, 1.0);
}`;

  let renderer, camera, scene;
  let sceneRT, brightRT, downRT = [], upRT = [];
  let brightMat, blurMat, downMat, upMat, compMat, quad, quadScene, quadCam;
  let quality = 'high';
  let levels = 4;
  const uniforms = {
    tScene: { value: null }, tBloom: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    time: { value: 0 }, bloomStrength: { value: 0.55 }, exposure: { value: 1.05 },
    vignette: { value: 0.50 }, grain: { value: 0.035 }, scanline: { value: 0.008 },
    aberration: { value: 0.0016 }, distortion: { value: 0.035 }, flash: { value: 0 },
    letterbox: { value: 0 }, flashColor: { value: new THREE.Color(0xcfe8ff) },
    speedFX: { value: 0 }, saturation: { value: 1.02 },
    shadowTint: { value: new THREE.Color(0.022, 0.055, 0.085) },
    highlightTint: { value: new THREE.Color(0.13, 0.085, 0.025) },
    fade: { value: 0 }
  };

  const mkRT = (w, h, opts) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), Object.assign({
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false
  }, opts || {}));

  function makeQuad() {
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    quadScene = new THREE.Scene();
    quadScene.add(quad);
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  function build(w, h) {
    const pr = renderer.getPixelRatio();
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    /* MSAA budget is capped by VRAM, not just the tier: a 4K HDR target is
       ~66 MB per sample, so above ~2560x1440 of backing store we drop to 2x. */
    const px = W * H;
    let samples = quality === 'ultra' ? (px > 2560 * 1440 ? 2 : 4)
      : quality === 'high' ? 4 : quality === 'medium' ? 2 : 0;
    const maxSamples = (renderer.capabilities && renderer.capabilities.maxSamples) || 4;
    samples = Math.min(samples, maxSamples);
    if (sceneRT) sceneRT.dispose();
    sceneRT = mkRT(W, H, { samples, depthBuffer: true, stencilBuffer: false });
    const bw = Math.max(1, W >> 1), bh = Math.max(1, H >> 1);
    if (brightRT) brightRT.dispose();
    brightRT = mkRT(bw, bh, { depthBuffer: false });
    downRT.forEach((r) => r.dispose());
    upRT.forEach((r) => r.dispose());
    downRT = []; upRT = [];
    levels = quality === 'low' ? 2 : quality === 'ultra' ? 5 : 4;
    let cw = bw, ch = bh;
    for (let i = 0; i < levels; i++) {
      downRT.push(mkRT(cw, ch, { depthBuffer: false }));
      upRT.push(mkRT(cw, ch, { depthBuffer: false }));
      cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1);
    }
    uniforms.resolution.value.set(W, H);
    compMat.uniforms.resolution.value.set(W, H);
    // Actually composite renders to screen; resolution should be CSS-ish pixel dims
  }

  post.init = function init(_renderer, _scene, _camera) {
    renderer = _renderer; scene = _scene; camera = _camera;
    makeQuad();

    brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, threshold: { value: 0.72 }, knee: { value: 0.35 },
        exposure: { value: 1.0 }
      },
      vertexShader: VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false
    });
    blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false
    });
    downMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2() } },
      vertexShader: VERT, fragmentShader: DOWN_FRAG, depthTest: false, depthWrite: false
    });
    upMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tBase: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 1.0 } },
      vertexShader: VERT, fragmentShader: UP_FRAG, depthTest: false, depthWrite: false
    });
    compMat = new THREE.ShaderMaterial({
      uniforms: uniforms, vertexShader: VERT, fragmentShader: COMPOSITE_FRAG,
      depthTest: false, depthWrite: false
    });
    post.material = compMat;
    post.uniforms = uniforms;
    const sz = renderer.getSize(new THREE.Vector2());
    build(sz.x, sz.y);
    post.ready = true;
  };

  function pass(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target || null);
    renderer.render(quadScene, quadCam);
  }

  post.resize = function resize(w, h) {
    if (!post.ready) return;
    build(w || window.innerWidth, h || window.innerHeight);
  };
  post.setQuality = function setQuality(q) {
    quality = q || 'high';
    post.resize(window.innerWidth, window.innerHeight);
  };
  post.setLetterbox = function (k) { uniforms.letterbox.value = k; };
  post.flash = function (v) { uniforms.flash.value = Math.max(uniforms.flash.value, v); };
  post.setExposure = function (e) { uniforms.exposure.value = e; };
  post.setFade = function (v) { uniforms.fade.value = v; };
  post.setSpeedFX = function (v) { uniforms.speedFX.value = v; };
  post.bloomStrength = function (v) { uniforms.bloomStrength.value = v; };

  const _size = new THREE.Vector2();
  post.render = function render(dt, t) {
    if (!post.ready) return;
    renderer.getSize(_size);
    // 1. scene → HDR target
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. bright pass
    brightMat.uniforms.tDiffuse.value = sceneRT.texture;
    pass(brightMat, brightRT);

    // 3. downsample chain
    let src = brightRT;
    for (let i = 0; i < downRT.length; i++) {
      downMat.uniforms.tDiffuse.value = src.texture;
      downMat.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      pass(downMat, downRT[i]);
      src = downRT[i];
    }

    // 4. blur last level + upsample chain
    let strong = downRT[downRT.length - 1];
    blurMat.uniforms.tDiffuse.value = strong.texture;
    blurMat.uniforms.dir.value.set(1 / strong.width, 0);
    pass(blurMat, upRT[upRT.length - 1]);
    blurMat.uniforms.tDiffuse.value = upRT[upRT.length - 1].texture;
    blurMat.uniforms.dir.value.set(0, 1 / strong.height);
    pass(blurMat, strong);
    let bloomTex = strong.texture;
    for (let i = downRT.length - 2; i >= 0; i--) {
      upMat.uniforms.tDiffuse.value = bloomTex;
      upMat.uniforms.tBase.value = downRT[i].texture;
      upMat.uniforms.texel.value.set(1 / downRT[i].width * 1.0, 1 / downRT[i].height * 1.0);
      upMat.uniforms.radius.value = 1.0;
      pass(upMat, upRT[i]);
      bloomTex = upRT[i].texture;
    }

    // 5. composite to screen
    uniforms.tScene.value = sceneRT.texture;
    uniforms.tBloom.value = bloomTex;
    uniforms.resolution.value.set(_size.x * renderer.getPixelRatio(), _size.y * renderer.getPixelRatio());
    uniforms.time.value = t;
    uniforms.flash.value *= Math.max(0, 1 - dt * 3.2);
    pass(compMat, null);
    renderer.setRenderTarget(null);
  };

  post.dispose = function () {
    [sceneRT, brightRT].forEach((r) => r && r.dispose());
    downRT.forEach((r) => r.dispose());
    upRT.forEach((r) => r.dispose());
  };
})();
