// The offline promise in the desktop app. It is weaker than the Mac app's kernel sandbox: it binds
// only this app's own web session, not the operating system, so desktop/README.md says so.

export const panelOrigin = "app://desk-check";

/** Only the app's own files may load. Everything else, the internet included, is cancelled. */
export function isAllowedRequest(url: string): boolean {
  return url.startsWith(`${panelOrigin}/`);
}

/**
 * The page's content policy: scripts, styles, pictures and fetches from the app's own files only.
 * The eye finder is WebAssembly, which needs 'wasm-unsafe-eval' to compile; nothing may use eval.
 */
export const contentPolicy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "media-src 'self' mediastream:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
