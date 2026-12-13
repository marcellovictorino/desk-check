// What the panel tells the person, kept apart from the camera and the window so tests can reach it.
// The sentences follow Sources/DeskCheckCore/CheckOutcome.swift where the prototype does the same thing.

export const starting = "Starting the camera…";
export const checking = "Checking. Look at the screen.";
export const noFace = "No face found. Sit facing the screen with your face lit. The camera is off.";
export const noCamera = "No camera found. Connect a webcam and try again.";
export const cameraDidNotStart =
  "The camera did not start. Check that Desk Check may use the camera and no other app holds it. The camera is off.";
/** The prototype has no settings yet, so every webcam is uncalibrated. */
export const notCalibratedNote = "This webcam is not calibrated, so distances are estimates.";

export function cameraOn(cameraName: string): string {
  return `Camera on: ${cameraName}. Look at the screen…`;
}

export function checked(passed: boolean, cameraName: string): string {
  return `${passed ? "Desk check passed" : "Checked"} with ${cameraName}. The camera is off.`;
}

export function noPermission(platform: string): string {
  const where =
    platform === "win32"
      ? "Allow it in Windows Settings, Privacy & security, Camera, and turn on Let desktop apps access your camera."
      : platform === "darwin"
        ? "Allow it in System Settings, Privacy & Security, Camera."
        : "Check that no other app holds the camera and that your system allows camera access.";
  return `Desk Check has no camera permission. ${where}`;
}

export function cameraFailed(reason: string): string {
  return `The camera could not open: ${reason}`;
}

export function finderFailed(reason: string): string {
  return `The eye finder could not start: ${reason}`;
}

export function summary(distanceCm: number, eyeHeightAboveDeskCm: number): string {
  return `Eyes ${Math.round(distanceCm)} cm from the screen, ${Math.round(eyeHeightAboveDeskCm)} cm above the desk.`;
}
