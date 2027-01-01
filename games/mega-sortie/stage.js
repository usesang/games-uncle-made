// 화면을 그리는 틀. 장면을 그린 뒤 밝은 곳을 번지게 하고 영화처럼 색을 맞춘다.
import * as T from './vendor/three.min.js';

const QUAD = new T.BufferGeometry();
QUAD.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, extra) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

// 느린 기기에서는 아래로 내려간다. scale 선명도의 상한, shadow 그림자 크기, samples 계단 줄이기, skip 그림자를 몇 장에 한 번 그리는지
const LEVELS = [
  { scale: 2, shadow: 2048, samples: 4, fx: 1 },
  { scale: 1.6, shadow: 1536, samples: 4, fx: 0.85 },
  { scale: 1.3, shadow: 1024, samples: 2, fx: 0.65, skip: 2 },
  { scale: 1, shadow: 1024, samples: 2, fx: 0.5, skip: 2 },
  { scale: 0.8, shadow: 512, samples: 0, fx: 0.4, skip: 3 },
];

export function makeStage(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.NoToneMapping;
  renderer.info.autoReset = false;
  const camera = new T.PerspectiveCamera(46, 2, 0.5, 2200);
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadScene = new T.Scene();
  const quad = new T.Mesh(QUAD, null);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const down = pass(`uniform sampler2D src; uniform vec2 px; uniform float first; varying vec2 vUv;
    vec3 tap(vec2 o){ vec3 c = min(texture2D(src, vUv + o * px).rgb, vec3(24.0)); if(first > 0.5){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.85, 2.2, l); } return c; }
    void main(){ vec3 c = tap(vec2(0.0)) * 0.25; c += (tap(vec2(-1.0,-1.0)) + tap(vec2(1.0,-1.0)) + tap(vec2(-1.0,1.0)) + tap(vec2(1.0,1.0))) * 0.125; c += (tap(vec2(-2.0,0.0)) + tap(vec2(2.0,0.0)) + tap(vec2(0.0,-2.0)) + tap(vec2(0.0,2.0))) * 0.0625; gl_FragColor = vec4(c, 1.0); }`,
  { src: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } });
  const up = pass(`uniform sampler2D src; uniform vec2 px; uniform float gain; varying vec2 vUv;
    void main(){ vec3 c = texture2D(src, vUv).rgb * 4.0; c += (texture2D(src, vUv + vec2(px.x,0.0)).rgb + texture2D(src, vUv - vec2(px.x,0.0)).rgb + texture2D(src, vUv + vec2(0.0,px.y)).rgb + texture2D(src, vUv - vec2(0.0,px.y)).rgb) * 2.0;
    c += texture2D(src, vUv + px).rgb + texture2D(src, vUv - px).rgb + texture2D(src, vUv + vec2(px.x,-px.y)).rgb + texture2D(src, vUv + vec2(-px.x,px.y)).rgb; gl_FragColor = vec4(c / 16.0 * gain, 1.0); }`,
  { src: { value: null }, px: { value: new T.Vector2() }, gain: { value: 1 } }, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor });
  const grade = {
    scene: { value: null }, glow: { value: null }, time: { value: 0 }, bloom: { value: 0.75 }, exposure: { value: 1 }, sat: { value: 1.08 }, contrast: { value: 1.06 },
    shade: { value: new T.Color(0, 0, 0) }, lift: { value: new T.Color(1, 1, 1) }, hurt: { value: 0 }, flash: { value: new T.Color(0, 0, 0) }, aspect: { value: 2 },
    ring: { value: new T.Vector4(0.5, 0.5, 0, 0) }, split: { value: 0 }, dim: { value: 0 }, zoom: { value: 0 },
  };
  const final = pass(`uniform sampler2D scene, glow; uniform float time, bloom, exposure, sat, contrast, hurt, aspect, split, dim, zoom; uniform vec3 shade, lift, flash; uniform vec4 ring; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    vec3 film(vec3 x){ x *= 0.62; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main(){
      vec2 uv = vUv; vec2 d = uv - ring.xy; d.x *= aspect; float r = length(d);
      float w = ring.w * exp(-pow((r - ring.z) / 0.07, 2.0)); uv -= normalize(d + 1e-5) * w * 0.07 * vec2(1.0 / aspect, 1.0);
      vec2 c = uv - 0.5; float k = (split + w * 0.5) * dot(c, c) * 0.05;
      vec3 col = k > 0.0002 ? vec3(texture2D(scene, uv - c * k).r, texture2D(scene, uv).g, texture2D(scene, uv + c * k).b) : texture2D(scene, uv).rgb;
      if(zoom > 0.01){ vec3 s = col; for(int i = 1; i < 7; i++) s += texture2D(scene, uv - c * zoom * float(i) * 0.024).rgb; col = s / 7.0; }
      col += texture2D(glow, uv).rgb * bloom;
      col = col * exposure * lift; { float top = max(col.r, max(col.g, col.b)); col = mix(col, vec3(top), smoothstep(1.6, 8.0, top) * 0.42); }
      col = film(col);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, mix(sat, 0.72, smoothstep(0.62, 1.0, l))); col += shade * (1.0 - l) * (1.0 - l); col = mix(vec3(0.42), col, contrast);
      vec2 v = (vUv - 0.5) * vec2(1.05, 1.2); float e = dot(v, v);
      col *= 1.0 - smoothstep(0.18, 0.78, e) * 0.62;
      col = mix(col, vec3(0.85, 0.05, 0.02), hurt * 0.72 * smoothstep(0.1, 0.6, e));
      col = clamp(col + flash, 0.0, 1.0) * (1.0 - dim);
      col = mix(12.92 * col, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
      col += (hash(vUv * 913.0 + fract(time)) - 0.5) * 0.028;
      gl_FragColor = vec4(col, 1.0);
    }`, grade);

  let level = 0;
  let count = 0;
  let size = [1, 1, 1];
  let main = null;
  let mips = [];
  const target = (w, h, samples = 0, depth = false) => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, samples, depthBuffer: depth, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false });
  function resize(w, h, dpr) {
    size = [w, h, dpr];
    const q = LEVELS[level];
    const ratio = Math.min(dpr, q.scale, 2200 / Math.max(w, h));
    renderer.setPixelRatio(1);
    const [pw, ph] = [Math.max(2, Math.round(w * ratio)), Math.max(2, Math.round(h * ratio))];
    renderer.setSize(pw, ph, false);
    main?.dispose();
    mips.forEach(m => m.dispose());
    main = target(pw, ph, q.samples, true);
    mips = [];
    for (let i = 0, mw = pw >> 1, mh = ph >> 1; i < 6 && Math.min(mw, mh) > 6; i++, mw >>= 1, mh >>= 1) mips.push(target(mw, mh));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    grade.aspect.value = w / h;
  }
  const blit = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, flat); };
  function draw(scene) {
    renderer.info.reset();
    renderer.autoClear = true;
    count++;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = count % (LEVELS[level].skip || 1) === 0;
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    let from = main;
    mips.forEach((m, i) => { down.uniforms.src.value = from.texture; down.uniforms.px.value.set(1 / from.width, 1 / from.height); down.uniforms.first.value = i ? 0 : 1; blit(down, m); from = m; });
    renderer.autoClear = false;
    for (let i = mips.length - 1; i > 0; i--) { up.uniforms.src.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); up.uniforms.gain.value = 0.92; blit(up, mips[i - 1]); }
    renderer.autoClear = true;
    grade.scene.value = main.texture;
    grade.glow.value = mips[0].texture;
    blit(final, null);
  }
  // 하늘 그림을 둘레의 빛으로 바꾼다. 쇠에 노을이 비친다
  const maker = new T.PMREMGenerator(renderer);
  const light = scene => { const rt = maker.fromScene(scene, 0.02, 1, 2000); return rt.texture; };
  return {
    renderer, camera, grade, draw, resize, light,
    get level() { return level; },
    get quality() { return LEVELS[level]; },
    lower() { if (level >= LEVELS.length - 1) return false; level++; resize(...size); return true; },
    setLevel(n) { level = Math.min(LEVELS.length - 1, Math.max(0, n)); resize(...size); },
  };
}
