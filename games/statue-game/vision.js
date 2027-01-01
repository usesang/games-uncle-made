// 카메라와 인식. 사진과 영상은 이 기기 안에서만 다루고 어디에도 저장하거나 보내지 않는다.
import { ObjectDetector, PoseLandmarker } from "./vendor/vision_bundle.mjs";
import { colorHist, overlap } from "./judge.js";

const STORE = "statue-game-v1";
const url = (path) => new URL(`./vendor/${path}`, import.meta.url).href;

// 처음에 받을 것과 크기(바이트). 받은 것은 기기에 두고 다음부터 다시 받지 않는다.
const FILES = {
  wasm: ["vision_wasm_internal.wasm", 13793926],
  person: ["models/det_lite0.tflite", 7254339],
  pose: ["models/pose_lite.task", 5777746],
  face: ["models/face_recognition_model.bin", 6444032],
};

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const brush = (c) => c.getContext("2d", { willReadFrequently: true });

async function keep(path, onBytes) {
  const address = url(path);
  let store = null;
  try { store = await caches.open(STORE); } catch { /* 저장소를 못 쓰면 그냥 받는다 */ }
  const kept = await store?.match(address).catch(() => null);
  if (kept) { const b = new Uint8Array(await kept.arrayBuffer()); onBytes(b.length); return b; }
  const res = await fetch(address);
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  const parts = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length; onBytes(value.length);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  store?.put(address, new Response(all)).catch(() => {}); // 저장이 늦어도 기다리지 않는다
  return all;
}

let detector, poser, faceapi;
let loading = null;

// onStep(진행 0~1, 지금 하는 일)
export function loadVision(onStep) {
  loading ||= start(onStep).catch((e) => { loading = null; throw e; });
  return loading;
}

// 무거운 계산은 화면을 멈추게 하니, 지금 하는 일이 화면에 나타난 다음에 시작한다
const painted = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); });

async function start(onStep) {
  const total = Object.values(FILES).reduce((s, f) => s + f[1], 0);
  let got = 0;
  const down = "알아보는 프로그램을 받는 중이에요. 처음에만 약 35MB를 받아요";
  onStep(0, down);
  const count = (n) => { got += n; onStep(Math.min(0.8, (got / total) * 0.8), down); };
  const names = Object.keys(FILES);
  const data = Object.fromEntries((await Promise.all(names.map((n) => keep(FILES[n][0], count)))).map((b, i) => [names[i], b]));

  const step = async (at, text, work) => {
    onStep(at, text);
    await painted();
    let timer = 0;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${text}: 1분 안에 끝나지 않음`)), 60000); });
    try { return await Promise.race([work(), late]); } catch (e) { throw e.message?.startsWith(text) ? e : new Error(`${text}: ${e.message ?? e}`); } finally { clearTimeout(timer); }
  };

  // 그래픽 장치(GPU)를 쓰지 않는다. 결과는 같은데, 사파리에서는 첫 계산을 준비하느라 몇십 초씩 화면이 멈춘다.
  const files = { wasmLoaderPath: url("vision_wasm_internal.js"), wasmBinaryPath: URL.createObjectURL(new Blob([data.wasm], { type: "application/wasm" })) };
  const make = (Task, model, options) => Task.createFromOptions(files, { baseOptions: { modelAssetBuffer: model, delegate: "CPU" }, runningMode: "IMAGE", ...options });
  // 첫 계산은 오래 걸리니 시작하기 전에 한 번씩 돌려 둔다
  const blank = canvas(1280, 720);
  brush(blank).fillRect(0, 0, 1280, 720);
  await step(0.82, "준비 1/4 사람 찾기", async () => {
    detector = await make(ObjectDetector, data.person, { categoryAllowlist: ["person"], scoreThreshold: 0.3, maxResults: 12 });
    findPeople(blank);
  });
  await step(0.87, "준비 2/4 자세 보기", async () => {
    poser = await make(PoseLandmarker, data.pose, { numPoses: 1, minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3 });
    pose(blank, { x: 0, y: 0, z: 256 });
  });
  await step(0.92, "준비 3/4 얼굴 프로그램", async () => {
    faceapi = await import("./vendor/face-api-wasm.esm.js");
    faceapi.setWasmPaths(url(""));
    await faceapi.tf.setBackend("wasm");
    await faceapi.tf.ready();
    await Promise.all([faceapi.nets.tinyFaceDetector, faceapi.nets.faceLandmark68TinyNet].map((n) => n.loadFromUri(url("models"))));
    // 큰 얼굴 모델은 이미 받아 둔 것을 넣는다. loadFromUri를 쓰면 접속할 때마다 다시 요청한다.
    const list = await (await fetch(url("models/face_recognition_model-weights_manifest.json"))).json();
    const read = faceapi.tf.io.weightsLoaderFactory(async () => [data.face.buffer]);
    faceapi.nets.faceRecognitionNet.loadFromWeightMap(await read(list, ""));
  });
  await step(0.96, "준비 4/4 얼굴 보기", async () => {
    await face(blank, { x: 400, y: 100, w: 200, h: 500 });
    await faceapi.detectFaceLandmarksTiny(canvas(112, 112));
    await faceapi.computeFaceDescriptor(canvas(150, 150));
  });
  onStep(1, "준비 끝");
}

/* ---------- 카메라 ---------- */

export class Camera {
  constructor(video) { this.video = video; this.side = null; this.canvas = canvas(1280, 720); }

  get live() { return this.stream?.getVideoTracks()[0]?.readyState === "live" && !this.stream.getVideoTracks()[0].muted; }

  async open(side) {
    if (this.side === side && this.live) return;
    // 휴대폰은 카메라를 하나씩만 켤 수 있어 먼저 끈다
    this.close();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: side === "back" ? "environment" : "user" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    this.side = side;
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    const until = performance.now() + 8000;
    while (!this.video.videoWidth) {
      if (performance.now() > until) throw new Error("카메라 화면이 나오지 않음");
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  close() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.side = null;
    this.video.srcObject = null;
  }

  // 지금 화면 한 장. 긴 쪽을 1280으로 맞춘다.
  grab() {
    const { videoWidth: w, videoHeight: h } = this.video;
    if (!w) return null;
    const s = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(w * s), H = Math.round(h * s);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    brush(this.canvas).drawImage(this.video, 0, 0, W, H);
    return this.canvas;
  }
}

/* ---------- 사람 찾기 ---------- */

// 화면 전체에서 여러 명의 자세를 한 번에 찾으면 3m 밖에서 사람을 놓친다.
// 그래서 사람을 먼저 찾고, 자세는 한 명씩 확대해서 본다.
export function findPeople(frame) {
  const found = detector.detect(frame).detections
    .map((d) => ({ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height, s: d.categories[0].score }))
    .filter((b) => b.h > frame.height * 0.14 && b.w > 20)
    .sort((a, b) => b.s - a.s);
  const boxes = [];
  for (const b of found) if (!boxes.some((o) => overlap(o, b) > 0.7)) boxes.push(b);
  return boxes.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 6);
}

const small = canvas(24, 24);
function hist(frame, x, y, w, h) {
  const g = brush(small);
  g.drawImage(frame, x, y, w, h, 0, 0, 24, 24);
  return colorHist(g.getImageData(0, 0, 24, 24).data);
}

// 윗옷과 아래옷의 색. 가까이 와서 다리가 잘리면 윗옷만 본다.
export function clothes(frame, b) {
  const cut = b.y + b.h > frame.height * 0.97 && b.h < b.w * 2;
  if (cut) return { top: hist(frame, b.x + b.w * 0.28, b.y + b.h * 0.5, b.w * 0.44, b.h * 0.4), bottom: null };
  return {
    top: hist(frame, b.x + b.w * 0.3, b.y + b.h * 0.24, b.w * 0.4, b.h * 0.24),
    bottom: hist(frame, b.x + b.w * 0.28, b.y + b.h * 0.56, b.w * 0.44, b.h * 0.22),
  };
}

const head = canvas(224, 224);
export async function face(frame, b) {
  const size = Math.min(b.w * 1.1, b.h * 0.6), x = b.x + b.w / 2 - size / 2, y = b.y - size * 0.12;
  const g = brush(head);
  g.fillStyle = "#777";
  g.fillRect(0, 0, 224, 224);
  g.drawImage(frame, x, y, size, size, 0, 0, 224, 224);
  const r = await faceapi.detectSingleFace(head, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.35 })).withFaceLandmarks(true).withFaceDescriptor();
  if (!r) return null;
  const k = size / 224, f = r.detection.box;
  return { vector: r.descriptor, box: { x: x + f.x * k, y: y + f.y * k, w: f.width * k, h: f.height * k } };
}

// 얼굴, 옷, 체형(키에 견준 얼굴 크기)
export async function look(frame, b) {
  const f = await face(frame, b);
  const whole = b.y + b.h < frame.height * 0.985 && b.y > 2;
  return { ...clothes(frame, b), face: f?.vector ?? null, faceBox: f?.box ?? null, build: f && whole ? b.h / f.box.h : null };
}

/* ---------- 자세 ---------- */

const view = canvas(256, 256);

// 지켜보는 동안 확대 창을 고정해야 창이 흔들려 생기는 오차가 없다
export const zoom = (b) => {
  const z = Math.max(b.w, b.h) * 1.3;
  return { x: b.x + b.w / 2 - z / 2, y: b.y + b.h / 2 - z / 2, z };
};

export function pose(frame, c) {
  const g = brush(view);
  g.fillStyle = "#777";
  g.fillRect(0, 0, 256, 256);
  g.drawImage(frame, c.x, c.y, c.z, c.z, 0, 0, 256, 256);
  const p = poser.detect(view).landmarks[0];
  return p ? p.map((l) => [c.x + l.x * c.z, c.y + l.y * c.z, l.visibility ?? 1]) : null;
}

// 기기가 흔들렸는지 볼 때 쓰는 작은 흑백 화면
export const SCENE_W = 192, SCENE_H = 108;
const scene = canvas(SCENE_W, SCENE_H);
export function grayScene(frame) {
  const g = brush(scene);
  g.drawImage(frame, 0, 0, SCENE_W, SCENE_H);
  const d = g.getImageData(0, 0, SCENE_W, SCENE_H).data, out = new Float32Array(SCENE_W * SCENE_H);
  let mean = 0;
  for (let i = 0; i < out.length; i += 1) { out[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; mean += out[i]; }
  mean /= out.length;
  for (let i = 0; i < out.length; i += 1) out[i] *= 110 / (mean + 1);
  return out;
}
export function peopleMask(frame, boxes) {
  const m = new Uint8Array(SCENE_W * SCENE_H), kx = SCENE_W / frame.width, ky = SCENE_H / frame.height;
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor((b.x - b.w * 0.25) * kx)), x1 = Math.min(SCENE_W, Math.ceil((b.x + b.w * 1.25) * kx));
    const y0 = Math.max(0, Math.floor((b.y - b.h * 0.1) * ky)), y1 = Math.min(SCENE_H, Math.ceil((b.y + b.h * 1.1) * ky));
    for (let y = y0; y < y1; y += 1) m.fill(1, y * SCENE_W + x0, y * SCENE_W + x1);
  }
  return m;
}
