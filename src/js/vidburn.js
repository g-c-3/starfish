// The stamp burned into a video (Decision 811): the video plays once into a canvas and is recorded again, sound included.
import { drawStamp } from './stampexif.js';

const TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];

// -> { parts, ext }. audio: an AudioContext made inside the tap. signal aborts; onProgress(0..1).
export async function burnStamp(parts, values, { audio, signal, onProgress = () => {} }) {
  const video = document.createElement('video'), url = URL.createObjectURL(new Blob(parts));
  let recorder = null, frame = 0, onAbort = null, onHide = null, lock = null, tracks = [];
  try {
    const type = TYPES.find((c) => window.MediaRecorder?.isTypeSupported(c));
    if (!type) throw new Error('recording is not supported');
    video.playsInline = true; video.preload = 'auto'; video.src = url;
    await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('this video cannot be played')); });
    const W = video.videoWidth & ~1, H = video.videoHeight & ~1;
    if (!W || !H) throw new Error('this video cannot be played');
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = canvas.getContext('2d');
    const layer = Object.assign(document.createElement('canvas'), { width: W, height: H });
    drawStamp(layer.getContext('2d'), W, H, values);
    const paint = () => { g.drawImage(video, 0, 0, W, H); g.drawImage(layer, 0, 0); };
    paint();
    const stream = canvas.captureStream(30);
    // Sound goes to the recording only, never to the speaker.
    const out = audio.createMediaStreamDestination();
    audio.createMediaElementSource(video).connect(out);
    await audio.resume();
    tracks = [...stream.getVideoTracks(), ...out.stream.getAudioTracks()];
    recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: Math.min(16e6, Math.max(2e6, W * H * 4)) });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may sleep */ }
    await new Promise((res, rej) => {
      onAbort = () => rej(Object.assign(new Error('cancelled'), { cancelled: true }));
      // Frames stop being drawn when the app is hidden, so the copy would be broken.
      onHide = () => { if (document.hidden) rej(new Error('the app was left while recording')); };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener('abort', onAbort);
      document.addEventListener('visibilitychange', onHide);
      recorder.onerror = () => rej(new Error('recording failed'));
      video.onerror = () => rej(new Error('this video cannot be played'));
      video.onended = res;
      const tick = () => { paint(); onProgress(video.duration ? video.currentTime / video.duration : 0); frame = requestAnimationFrame(tick); };
      recorder.start(1000);
      video.play().then(tick, rej);
    });
    await new Promise((res) => { recorder.onstop = res; recorder.stop(); });
    const made = [];
    for (const c of chunks) made.push(new Uint8Array(await c.arrayBuffer()));
    return { parts: made, ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' };
  } finally {
    cancelAnimationFrame(frame);
    signal.removeEventListener('abort', onAbort);
    document.removeEventListener('visibilitychange', onHide);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const tr of tracks) tr.stop();
    video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
    lock?.release().catch(() => {});
    audio.close().catch(() => {});
  }
}
