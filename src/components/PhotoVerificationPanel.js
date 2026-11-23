import React, { useEffect, useRef, useState } from 'react';
import apiClient from '../api/apiClient';

const CHALLENGES = [
  { value: 'turn_left', label: 'Slowly turn your head to the left, then face the camera.' },
  { value: 'turn_right', label: 'Slowly turn your head to the right, then face the camera.' },
  { value: 'smile', label: 'Look directly at the camera and smile naturally.' },
  { value: 'look_up', label: 'Look slightly upward, then look directly at the camera.' }
];

const FACE_API_SCRIPT = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.js';
const FACE_MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model';

function loadFaceApi() {
  if (window.faceapi) return Promise.resolve(window.faceapi);
  if (window.__h2hFaceApiPromise) return window.__h2hFaceApiPromise;
  window.__h2hFaceApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = FACE_API_SCRIPT;
    script.async = true;
    script.onload = () => window.faceapi ? resolve(window.faceapi) : reject(new Error('Face matching library did not initialize.'));
    script.onerror = () => reject(new Error('Could not load the browser face matching library.'));
    document.head.appendChild(script);
  }).catch(error => {
    window.__h2hFaceApiPromise = null;
    throw error;
  });
  return window.__h2hFaceApiPromise;
}

async function loadFaceModels(faceapi) {
  if (window.__h2hFaceModelsPromise) return window.__h2hFaceModelsPromise;
  window.__h2hFaceModelsPromise = Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_URL),
    faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_URL)
  ]).catch(error => {
    window.__h2hFaceModelsPromise = null;
    throw error;
  });
  return window.__h2hFaceModelsPromise;
}

function loadPhoto(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Profile photo is not available for local comparison. Its image host may block browser access.'));
    image.src = url;
  });
}

async function assessInBrowser(videoBlob, photos, challenge) {
  const faceapi = await loadFaceApi();
  await loadFaceModels(faceapi);
  const urls = (Array.isArray(photos) ? photos : [])
    .map(photo => typeof photo === 'string' ? photo : photo?.url)
    .filter(url => typeof url === 'string' && /^https:\/\//i.test(url))
    .slice(0, 6);
  if (!urls.length) throw new Error('Add at least one accessible profile photo before using face matching.');

  const videoUrl = URL.createObjectURL(videoBlob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error('The recorded video could not be decoded in this browser.'));
      video.load();
    });

    const referenceDescriptors = [];
    for (const url of urls) {
      try {
        const image = await loadPhoto(url);
        const detections = await faceapi.detectAllFaces(image, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 }))
          .withFaceLandmarks(true).withFaceDescriptors();
        if (detections.length === 1 && detections[0].descriptor) referenceDescriptors.push(detections[0].descriptor);
      } catch {
        // Continue with other profile photos when one image is unavailable or invalid.
      }
    }
    if (!referenceDescriptors.length) {
      return { status: 'unavailable', framesAnalyzed: 0, framesWithFace: 0, profilePhotosCompared: 0, bestDistance: null, medianDistance: null, framesWithMultipleFaces: 0, qualityPassFrames: 0, challengeAssessment: 'inconclusive' };
    }

    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Your browser could not initialize local image analysis.');

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration < 2) throw new Error('The recording is too short for the automatic checks. Please record again.');
    const sampleTimes = [0.12, 0.32, 0.52, 0.72, 0.9].map(fraction => Math.min(duration - 0.05, duration * fraction));
    const distances = [];
    const yawSignals = [];
    const pitchSignals = [];
    const smileSignals = [];
    let framesAnalyzed = 0;
    let framesWithFace = 0;
    let framesWithMultipleFaces = 0;
    let qualityPassFrames = 0;

    for (const sampleTime of sampleTimes) {
      await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('Timed out while analyzing the recording. Please try again.')), 4000);
        video.onseeked = () => { window.clearTimeout(timeout); resolve(); };
        video.onerror = () => { window.clearTimeout(timeout); reject(new Error('A video frame could not be analyzed.')); };
        video.currentTime = sampleTime;
      });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      framesAnalyzed += 1;
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let luminance = 0;
      for (let i = 0; i < pixels.length; i += 16) luminance += (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]);
      const averageBrightness = luminance / (pixels.length / 16);
      const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 }))
        .withFaceLandmarks(true).withFaceDescriptors();
      if (detections.length > 1) framesWithMultipleFaces += 1;
      if (detections.length !== 1) continue;

      const result = detections[0];
      const box = result.detection.box;
      const faceAreaRatio = (box.width * box.height) / (canvas.width * canvas.height);
      const centered = Math.abs((box.x + box.width / 2) - canvas.width / 2) < canvas.width * 0.22;
      const qualityPass = averageBrightness >= 45 && averageBrightness <= 220 && faceAreaRatio >= 0.035 && faceAreaRatio <= 0.65 && centered;
      if (qualityPass) qualityPassFrames += 1;
      framesWithFace += 1;

      const points = result.landmarks.positions;
      const leftEye = points[36], rightEye = points[45], nose = points[30], upperLip = points[62], lowerLip = points[66];
      if (leftEye && rightEye && nose) {
        const eyeWidth = Math.max(1, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y));
        const eyeMidX = (leftEye.x + rightEye.x) / 2;
        const eyeMidY = (leftEye.y + rightEye.y) / 2;
        yawSignals.push((nose.x - eyeMidX) / eyeWidth);
        pitchSignals.push((nose.y - eyeMidY) / eyeWidth);
        if (upperLip && lowerLip) smileSignals.push(Math.abs(lowerLip.y - upperLip.y) / eyeWidth);
      }

      for (const reference of referenceDescriptors) {
        const distance = faceapi.euclideanDistance(result.descriptor, reference);
        if (Number.isFinite(distance) && distance >= 0 && distance <= 2) distances.push(distance);
      }
    }

    const sortedDistances = distances.slice().sort((a, b) => a - b);
    const medianDistance = sortedDistances.length
      ? sortedDistances[Math.floor(sortedDistances.length / 2)]
      : null;
    const bestDistance = sortedDistances.length ? sortedDistances[0] : null;
    const signalRange = values => values.length > 1 ? Math.max(...values) - Math.min(...values) : 0;
    const movementRange = challenge?.value === 'turn_left' || challenge?.value === 'turn_right'
      ? signalRange(yawSignals)
      : challenge?.value === 'look_up' ? signalRange(pitchSignals)
        : challenge?.value === 'smile' ? signalRange(smileSignals) : 0;
    const challengeAssessment = framesWithFace >= 3 && movementRange >= (challenge?.value === 'look_up' ? 0.12 : 0.08)
      ? 'movement_signal_detected'
      : 'inconclusive';
    const enoughQuality = qualityPassFrames >= 3 && framesWithFace >= 3 && framesWithMultipleFaces === 0;
    const assessed = enoughQuality && medianDistance !== null;

    return {
      status: assessed ? 'assessed' : 'unavailable',
      framesAnalyzed,
      framesWithFace,
      profilePhotosCompared: referenceDescriptors.length,
      bestDistance,
      medianDistance,
      framesWithMultipleFaces,
      qualityPassFrames,
      challengeAssessment
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(videoUrl);
  }
}

const PhotoVerificationPanel = ({ isVerified = false, photos = [] }) => {
  const [status, setStatus] = useState({ status: 'loading' });
  const [challenge, setChallenge] = useState(null);
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [videoBlob, setVideoBlob] = useState(null);
  const [videoMimeType, setVideoMimeType] = useState('video/webm');
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [assessmentNote, setAssessmentNote] = useState('');
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    apiClient.get('/verification').then(setStatus).catch(err => setError(err.message || 'Could not load verification status.'));
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startCapture = async () => {
    setError('');
    setAssessmentNote('');
    setVideoBlob(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    const selected = CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)];
    setChallenge(selected);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Your browser does not support secure video recording. Please use a recent Chrome, Edge, Firefox or Safari browser.');
      }
      const requestedMimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!requestedMimeType) throw new Error('Your browser does not support a compatible video recording format.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const recorder = new MediaRecorder(stream, { mimeType: requestedMimeType, videoBitsPerSecond: 450000 });
      const finalMimeType = recorder.mimeType || requestedMimeType;
      setVideoMimeType(finalMimeType.split(';')[0]);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data?.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: finalMimeType });
        if (blob.size > 3 * 1024 * 1024) setError('The recording is larger than 3 MB. Please try again in better lighting.');
        else if (blob.size > 1000) { setVideoBlob(blob); setPreviewUrl(URL.createObjectURL(blob)); }
        else setError('The recording was too short. Please try again.');
        stopCamera();
        setRecording(false);
      };
      recorder.start(250);
      setRecording(true);
      window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 7000);
    } catch (err) {
      stopCamera();
      setRecording(false);
      setError(err.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access and try again.'
        : (err.message || 'Unable to start your camera. Please use a secure browser connection and try again.'));
    }
  };

  const withdraw = async () => {
    setBusy(true);
    setError('');
    try {
      await apiClient.delete('/verification');
      setStatus({ status: 'not_submitted' });
      setVideoBlob(null);
      setConsent(false);
      setAssessmentNote('');
    } catch (err) {
      setError(err.message || 'Could not withdraw your verification request.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!videoBlob || !challenge || !consent || busy) return;
    setBusy(true);
    setError('');
    setAssessmentNote('');
    try {
      let clientAssessment = { status: 'unavailable', framesAnalyzed: 0, framesWithFace: 0, profilePhotosCompared: 0, bestDistance: null };
      try {
        setAssessmentNote('Comparing your selfie with your profile photos on this device…');
        clientAssessment = await assessInBrowser(videoBlob, photos, challenge);
        setAssessmentNote(clientAssessment.status === 'assessed'
          ? 'Automatic checks completed: face visibility, single-face presence, lighting, framing and profile-photo similarity were assessed locally. These checks are advisory only.'
          : 'Automatic checks could not confidently assess the recording. You can still submit it for manual review or record another video.');
      } catch {
        setAssessmentNote('Browser face comparison was unavailable. Your request will continue to manual review.');
      }

      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = reject;
        reader.readAsDataURL(videoBlob);
      });
      const result = await apiClient.post('/verification', {
        videoBase64: base64,
        mimeType: videoMimeType,
        challenge: challenge.value,
        consent: true,
        clientAssessment
      }, { timeout: 60000 });
      setStatus({ status: result.status || 'pending_review', submittedAt: new Date().toISOString() });
      setVideoBlob(null);
      setConsent(false);
    } catch (err) {
      setError(err.message || 'Verification could not be submitted.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="profile-settings-group" aria-labelledby="photo-verification-title">
      <h3 id="photo-verification-title">Photo verification</h3>
      <p className="text-sm text-neutral-600 dark:text-neutral-300 mb-3">
        Record a short live selfie video. Your browser automatically checks sampled frames for face visibility, multiple faces, lighting, framing, profile-photo similarity and a basic challenge movement signal. Profile image pixels, sampled frames and face descriptors stay on your device. A superadmin makes the final decision. The submitted video is encrypted and removed after review or after seven days.
      </p>
      {status.status === 'loading' ? <p>Loading verification status…</p> : null}
      {isVerified || status.status === 'verified' || status.status === 'approved' ? (
        <p className="text-sm text-green-700 dark:text-green-400">Your profile is verified.</p>
      ) : null}
      {status.status === 'pending_review' ? (
        <div>
          <p className="text-sm text-amber-700 dark:text-amber-400">Your selfie video is waiting for a manual review.</p>
          <button type="button" onClick={withdraw} disabled={busy} className="mt-3 rounded-full border border-red-300 px-4 py-2 text-sm text-red-700 disabled:opacity-50">
            {busy ? 'Withdrawing…' : 'Withdraw request and delete video'}
          </button>
        </div>
      ) : null}
      {status.status === 'rejected' ? (
        <p className="text-sm text-red-600">Your previous request was not approved. {status.reviewReason || 'You can submit a new recording.'}</p>
      ) : null}
      {!isVerified && status.status !== 'verified' && status.status !== 'approved' && status.status !== 'pending_review' && (
        <>
          <p className="text-sm mb-3">Camera access starts only when you press the button. After recording, your browser automatically checks face visibility, multiple faces, lighting, framing, profile-photo similarity and a basic challenge movement signal. All analysis runs locally. These checks are untrusted and cannot prove identity or liveness. A superadmin reviews the video and profile photos before approval.</p>
          <video ref={videoRef} src={previewUrl || undefined} controls playsInline muted className="w-full max-w-sm rounded-xl bg-black aspect-video" />
          {challenge && <p className="my-3 font-medium">Your random challenge: {challenge.label}</p>}
          <div className="flex flex-wrap gap-3 my-3">
            <button type="button" onClick={startCapture} disabled={recording || busy} className="rounded-full bg-primary px-5 py-2 text-white disabled:opacity-50">
              {recording ? 'Recording…' : 'Start 7-second selfie'}
            </button>
            {recording && <button type="button" onClick={() => recorderRef.current?.stop()} className="rounded-full border px-5 py-2">Stop recording</button>}
          </div>
          {videoBlob && <p className="text-sm text-green-700 dark:text-green-400">Recording ready ({Math.ceil(videoBlob.size / 1024)} KB). Review it before submitting.</p>}
          {assessmentNote && <p role="status" className="my-2 text-sm text-neutral-600 dark:text-neutral-300">{assessmentNote}</p>}
          <label className="flex items-start gap-2 text-sm my-3">
            <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1" />
            <span>I consent to browser-side biometric face comparison of this selfie video against my profile photos, and to authorized superadmins reviewing the submitted video. The browser comparison is not a verified identity or liveness check. The encrypted video is retained for up to seven days if not reviewed sooner. Only aggregate, untrusted comparison metadata is submitted with the request.</span>
          </label>
          <button type="button" onClick={submit} disabled={!videoBlob || !consent || busy} className="rounded-full bg-green-600 px-5 py-2 text-white disabled:opacity-50">
            {busy ? 'Processing and submitting…' : 'Submit for review'}
          </button>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    </section>
  );
};

export default PhotoVerificationPanel;
