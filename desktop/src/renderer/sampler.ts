import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { beforeDeadline, DeadlinePassed } from "../core/deadline.ts";
import { eyesFromLandmarks } from "../core/eyes.ts";
import type { EyePoints } from "../core/geometry.ts";

// The same pacing as the Mac app's FaceSampler: skip the frames where the camera still adjusts its
// exposure, keep fifteen with a face, and give up eight seconds after asking for the camera.
export const framesToSkip = 10;
export const samplesWanted = 15;
export const timeoutMs = 8000;

export interface SampleResult {
  cameraName: string;
  /** Frames the eye finder looked at, with or without a face. */
  analysed: number;
  samples: EyePoints[];
}

export class CameraError extends Error {
  /** stalled: the camera neither opened nor failed, or sent no picture, within the time limit. */
  readonly kind: "permission" | "no-camera" | "stalled" | "other";
  constructor(kind: CameraError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

let finder: Promise<FaceLandmarker> | null = null;

/** Loads the bundled eye finder once; it runs on this computer, from the app's own files. */
export function loadFinder(): Promise<FaceLandmarker> {
  finder ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(new URL("mediapipe", location.href).toString());
    return FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL("models/face_landmarker.task", location.href).toString(), delegate: "CPU" },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
    });
  })();
  finder.catch(() => {
    finder = null;
  });
  return finder;
}

/** Laptop cameras name themselves this way; like the Mac app, an external webcam is preferred. */
const builtInName = /built-?in|integrated|facetime|macbook/i;

async function getStream(constraints: MediaStreamConstraints): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") throw new CameraError("permission", String(e));
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraError("no-camera", String(e));
    throw new CameraError("other", e instanceof Error ? e.message : String(e));
  }
}

async function openCamera(): Promise<MediaStream> {
  // Ask for the Mac app's frame size, so the same webcam gives the same field of view.
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  let stream = await getStream({ video: size, audio: false });
  // Labels are readable only once the camera is allowed, so the choice comes after the first open.
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  const external = cameras.find((d) => d.label && !builtInName.test(d.label));
  const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
  if (external && current && external.deviceId !== current) {
    stream.getTracks().forEach((t) => t.stop());
    stream = await getStream({ video: { ...size, deviceId: { exact: external.deviceId } }, audio: false });
  }
  return stream;
}

function stopAll(stream: MediaStream): void {
  stream.getTracks().forEach((t) => t.stop());
}

function stalledAsCameraError(e: unknown): never {
  throw e instanceof DeadlinePassed ? new CameraError("stalled", "the camera did not start in time") : e;
}

/**
 * Opens the webcam, finds the eyes in a number of frames and closes it. Each frame is analysed and
 * dropped; only the eye coordinates are kept, and nothing is drawn or saved.
 * `onCameraOn` is told the camera's name once frames arrive.
 */
export async function sample(onCameraOn: (name: string) => void): Promise<SampleResult> {
  const landmarker = await loadFinder();
  // The limit runs from asking for the camera, as on the Mac, so a camera that is withheld without
  // an error or never sends a picture still ends the check.
  const deadline = Date.now() + timeoutMs;
  const stream = await beforeDeadline(openCamera(), deadline, stopAll).catch(stalledAsCameraError);
  const track = stream.getVideoTracks()[0]!;
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const samples: EyePoints[] = [];
  let analysed = 0;
  try {
    // play() settles only once a picture arrives, so a camera that sends none ends here.
    await beforeDeadline(video.play(), deadline).catch(stalledAsCameraError);
    onCameraOn(track.label || "the webcam");
    await new Promise<void>((resolve) => {
      let seen = 0;
      let lastTime = -1;
      const timer = setTimeout(resolve, Math.max(0, deadline - Date.now()));
      const onFrame = (now: number) => {
        seen += 1;
        if (seen > framesToSkip && video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          const result = landmarker.detectForVideo(video, now);
          analysed += 1;
          const face = result.faceLandmarks[0];
          const pose = result.facialTransformationMatrixes?.[0]?.data;
          const eyes = face ? eyesFromLandmarks(face, video.videoWidth, video.videoHeight, pose) : null;
          if (eyes) samples.push(eyes);
        }
        if (samples.length >= samplesWanted) {
          clearTimeout(timer);
          resolve();
        } else {
          video.requestVideoFrameCallback(onFrame);
        }
      };
      video.requestVideoFrameCallback(onFrame);
    });
  } finally {
    stopAll(stream);
    video.srcObject = null;
  }
  return { cameraName: track.label || "the webcam", analysed, samples };
}
