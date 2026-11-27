import { FaceDetector } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

/** Head offset gain: a face displacement of 1/GAIN of the frame maps to full offset. */
const GAIN = 3.2;

/**
 * Tracks the viewer's head through the front/web camera.
 * `offset` is { x, y } in [-1, 1], from the viewer's perspective: +x = head right, +y = head up.
 */
export function createHeadTracker() {
  const offset = { x: 0, y: 0 };
  const raw = { x: 0, y: 0 };
  let detector = null;
  let stream = null;
  let video = null;
  let lastVideoTime = -1;
  let disposed = false;

  const start = async () => {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (disposed) return stopStream();

    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    await video.play();

    const created = await FaceDetector.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.5,
    });
    if (disposed) return created.close();
    detector = created;
  };

  const stopStream = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };

  const ready = start().catch((err) => {
    console.warn('[perspective] head tracking unavailable:', err);
  });

  return {
    offset,
    ready,
    /** Runs detection on the latest camera frame and eases `offset` toward it. */
    update(dt) {
      if (detector && video && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        const result = detector.detectForVideo(video, performance.now());
        const face = result.detections[0];
        if (face) {
          const kp = face.keypoints;
          const cx = kp.length >= 2 ? (kp[0].x + kp[1].x) / 2 : 0.5;
          const cy = kp.length >= 2 ? (kp[0].y + kp[1].y) / 2 : 0.5;
          raw.x = clamp(-(cx - 0.5) * GAIN, -1, 1);
          raw.y = clamp(-(cy - 0.45) * GAIN, -1, 1);
        }
      }
      const k = 1 - Math.exp(-dt * 10);
      offset.x += (raw.x - offset.x) * k;
      offset.y += (raw.y - offset.y) * k;
    },
    dispose() {
      disposed = true;
      detector?.close();
      detector = null;
      stopStream();
      if (video) video.srcObject = null;
    },
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
