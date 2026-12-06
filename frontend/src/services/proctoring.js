import { useCallback, useEffect, useRef, useState } from 'react';
import { apiForm } from './api';

/*
 * Camera proctoring for the online test.
 * - The candidate's camera stays on during the test (small preview on screen).
 * - Every 0.75 s an AI face model (Google MediaPipe Face Landmarker, runs in the browser; video is
 *   never streamed) checks:
 *     no face for ~3 s (left the seat)                  -> no_face
 *     more than one face (someone helping)              -> multiple_faces
 *     head turned or eyes off the screen for ~2 s       -> looking_away   (sideways, up, or down at a phone)
 * - Every 1.5 s an object model (MediaPipe EfficientDet) looks for:
 *     a mobile phone in view                            -> phone_detected
 *     a second person (even without a visible face)     -> multiple_faces
 *   Each is reported and a photo is saved as evidence for the recruiter.
 * - A photo is also saved at the start and every 60 s.
 * - Turning the camera off is reported.
 * If the detector can't load (old browser, blocked CDN) the camera and photos still work.
 */
const IN_APP_BROWSER = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)|GSA\//i;

/** A clear, device-specific explanation of why the camera could not start. */
async function cameraErrorMessage(error) {
  const name = error?.name || '';
  const android = /Android/i.test(navigator.userAgent);
  if (IN_APP_BROWSER.test(navigator.userAgent)) {
    return 'This page is open inside another app (WhatsApp, Gmail, Facebook…), which cannot use the camera. Tap ⋮ and choose "Open in Chrome", then start the test there.';
  }
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    let state = '';
    try { state = (await navigator.permissions.query({ name: 'camera' })).state; } catch { /* not supported */ }
    if (state === 'denied') {
      return android
        ? 'Camera is blocked for this website in Chrome. Tap the icon at the left of the address bar → Permissions → Camera → Allow (or Reset permissions), then reload the page.'
        : 'Camera is blocked for this website. Click the camera / lock icon in the address bar, allow the camera, then reload the page.';
    }
    return android
      ? 'The camera was not allowed. Check: Phone Settings → Apps → Chrome → Permissions → Camera → Allow, then reload this page and tap Allow when asked.'
      : 'The camera was not allowed. Reload the page and click Allow when your browser asks for the camera.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'The camera is being used by another app (Camera, WhatsApp, Zoom…). Close that app, then try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found on this device. Connect a camera and try again.';
  }
  return 'The camera could not start. Reload the page and try again.';
}

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// How far the head may turn before it counts as looking away (degrees), and eye-gaze score limit
const OBJECT_MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
const MAX_YAW = 24;
const MAX_PITCH = 18;
const EYE_AWAY = 0.55;
const EYE_UP = 0.5;
const SNAP_GAP_MS = 8000;      // at most one evidence photo per reason every 8 s

let detectorPromise = null;
let objectPromise = null;

/** Is this face looking away from the screen? Uses head rotation and eye-gaze scores. */
function lookingAway(result, index) {
  const m = result.facialTransformationMatrixes?.[index]?.data;
  if (m) {
    const yaw = Math.atan2(-m[2], Math.hypot(m[6], m[10])) * 180 / Math.PI;
    const pitch = Math.atan2(m[6], m[10]) * 180 / Math.PI;
    if (Math.abs(yaw) > MAX_YAW || Math.abs(pitch) > MAX_PITCH) return true;
  }
  const scores = Object.fromEntries((result.faceBlendshapes?.[index]?.categories || []).map((c) => [c.categoryName, c.score]));
  const side = Math.min(scores.eyeLookOutLeft || 0, scores.eyeLookInRight || 0) > EYE_AWAY
    || Math.min(scores.eyeLookInLeft || 0, scores.eyeLookOutRight || 0) > EYE_AWAY;
  const down = Math.min(scores.eyeLookDownLeft || 0, scores.eyeLookDownRight || 0) > EYE_AWAY;
  const up = Math.min(scores.eyeLookUpLeft || 0, scores.eyeLookUpRight || 0) > EYE_UP;
  return side || down || up;
}

function loadObjectDetector() {
  if (!objectPromise) {
    objectPromise = (async () => {
      const vision = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      return vision.ObjectDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: OBJECT_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        scoreThreshold: 0.35,
        maxResults: 6,
        categoryAllowlist: ['cell phone', 'person'],
      });
    })().catch(() => null);
  }
  return objectPromise;
}
function loadFaceDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      return vision.FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 3,
        outputFaceBlendshapes: true,                 // eye-gaze scores
        outputFacialTransformationMatrixes: true,    // head rotation
      });
    })().catch(() => null);
  }
  return detectorPromise;
}

export function useProctoring({ applicationId, running, report, warn }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraLost, setCameraLost] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  const lastSnap = useRef({});

  const attach = useCallback(() => {
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play?.().catch(() => {});
    }
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError('This browser cannot use a camera. Please use Chrome, Edge or Safari.'); return false; }
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
      } catch (first) {
        // Some phones reject the size / front-camera hints; retry with the plainest request.
        if (first?.name === 'NotAllowedError' || first?.name === 'SecurityError') throw first;
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => { setCameraLost(true); setCameraReady(false); report?.('camera_off'); warn?.('Your camera turned off. Turn it back on to continue. This is recorded.'); };
      });
      setCameraReady(true); setCameraLost(false);
      attach();
      loadFaceDetector().then((detector) => setAiReady(Boolean(detector)));
      loadObjectDetector();
      return true;
    } catch (error) {
      setCameraError(await cameraErrorMessage(error));
      return false;
    }
  }, [attach, report, warn]);

  useEffect(() => attach());     // re-attach the stream when the preview element changes
  useEffect(() => () => stopCamera(), [stopCamera]);

  // Small JPEG from the live video, sent as evidence (rate limited per reason)
  const snapshot = useCallback((reason = 'periodic') => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !applicationId) return;
    const now = Date.now();
    if (reason !== 'periodic' && now - (lastSnap.current[reason] || 0) < SNAP_GAP_MS) return;
    lastSnap.current[reason] = now;
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = Math.round(480 * (video.videoHeight / video.videoWidth)) || 360;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const data = new FormData();
      data.append('file', new File([blob], 'snapshot.jpg', { type: 'image/jpeg' }));
      data.append('reason', reason);
      apiForm(`/api/applications/${applicationId}/assessment/snapshot`, data).catch(() => {});
    }, 'image/jpeg', 0.7);
  }, [applicationId]);

  // AI face checks + periodic photos while the test is running
  useEffect(() => {
    if (!running || !cameraReady) return undefined;
    let cancelled = false;
    let noFace = 0;
    let many = 0;
    let away = 0;
    let phone = 0;
    let people = 0;
    let objectBusy = false;
    snapshot('start');
    const photoTimer = window.setInterval(() => snapshot('periodic'), 60000);
    const checkTimer = window.setInterval(async () => {
      const detector = await loadFaceDetector();
      const video = videoRef.current;
      if (cancelled || !detector || !video || video.readyState < 2) return;
      let result;
      try { result = detector.detectForVideo(video, performance.now()); } catch { return; }
      const faces = result.faceLandmarks?.length || 0;
      if (faces === 0) {
        noFace += 1; many = 0; away = 0;
        if (noFace % 12 === 4) { report?.('no_face'); snapshot('no_face'); warn?.('We cannot see your face. Stay in front of the camera. This is recorded.'); }
      } else if (faces > 1) {
        many += 1; noFace = 0;
        if (many % 12 === 2) { report?.('multiple_faces'); snapshot('multiple_faces'); warn?.('More than one person is visible. The test must be taken alone. This is recorded.'); }
      } else {
        noFace = 0; many = 0;
        if (lookingAway(result, 0)) {
          away += 1;
          if (away % 12 === 3) { report?.('looking_away'); snapshot('looking_away'); warn?.('Please keep your eyes on the screen. Looking away is recorded.'); }
        } else { away = 0; }
      }
    }, 750);
    // Phone / extra-person check (slower model, so every 1.5 s and never overlapping)
    const objectTimer = window.setInterval(async () => {
      if (objectBusy) return;
      objectBusy = true;
      try {
        const detector = await loadObjectDetector();
        const video = videoRef.current;
        if (cancelled || !detector || !video || video.readyState < 2) return;
        let result;
        try { result = detector.detectForVideo(video, performance.now()); } catch { return; }
        const found = (result.detections || []).map((d) => d.categories?.[0]).filter(Boolean);
        const phones = found.filter((c) => c.categoryName === 'cell phone' && c.score >= 0.4).length;
        const persons = found.filter((c) => c.categoryName === 'person' && c.score >= 0.5).length;
        phone = phones ? phone + 1 : 0;
        if (phone % 10 === 2) { report?.('phone_detected'); snapshot('phone_detected'); warn?.('A mobile phone was detected. Phones are not allowed during the test. This is recorded.'); }
        people = persons > 1 ? people + 1 : 0;
        if (people % 10 === 2) { report?.('multiple_faces'); snapshot('multiple_faces'); warn?.('Another person was detected near you. The test must be taken alone. This is recorded.'); }
      } finally { objectBusy = false; }
    }, 1500);
    return () => { cancelled = true; window.clearInterval(photoTimer); window.clearInterval(checkTimer); window.clearInterval(objectTimer); };
  }, [running, cameraReady, snapshot, report, warn]);

  return { videoRef, cameraReady, cameraError, cameraLost, aiReady, startCamera, stopCamera, snapshot };
}
