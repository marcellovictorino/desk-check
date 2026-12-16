export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * How soon after the flyout hid on losing focus a tray click still counts as closing it. On Windows,
 * clicking the tray icon takes focus from the flyout before the click arrives, so without this the
 * click would find the flyout hidden and open it again.
 */
export const blurCloseWindowMs = 400;

/** Whether a click on the tray icon opens the flyout; otherwise it closes it. */
export function trayClickOpens(visible: boolean, blurHiddenAt: number, now: number): boolean {
  return !visible && now - blurHiddenAt > blurCloseWindowMs;
}

/** Gap between the flyout and the taskbar or screen edge, in screen points. */
export const flyoutMargin = 12;

/**
 * Where the tray flyout opens: beside the tray icon, on the side of the taskbar that faces the
 * screen, and always wholly inside the work area (the screen without the taskbar). When Windows
 * reports no tray bounds, it opens in the work area's bottom right corner, where the tray usually is.
 */
export function flyoutPosition(tray: Rect, size: { width: number; height: number }, workArea: Rect): { x: number; y: number } {
  const right = workArea.x + workArea.width;
  const bottom = workArea.y + workArea.height;
  const clampX = (x: number) => Math.min(Math.max(x, workArea.x + flyoutMargin), right - size.width - flyoutMargin);
  const clampY = (y: number) => Math.min(Math.max(y, workArea.y + flyoutMargin), bottom - size.height - flyoutMargin);
  if (tray.width <= 0 || tray.height <= 0) {
    return { x: right - size.width - flyoutMargin, y: bottom - size.height - flyoutMargin };
  }
  const centreX = tray.x + tray.width / 2;
  const centreY = tray.y + tray.height / 2;
  if (tray.y >= bottom) return { x: clampX(centreX - size.width / 2), y: bottom - size.height - flyoutMargin };
  if (tray.y + tray.height <= workArea.y) return { x: clampX(centreX - size.width / 2), y: workArea.y + flyoutMargin };
  if (tray.x + tray.width <= workArea.x) return { x: workArea.x + flyoutMargin, y: clampY(centreY - size.height / 2) };
  return { x: right - size.width - flyoutMargin, y: clampY(centreY - size.height / 2) };
}
