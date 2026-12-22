interface LandscapeEnvironment {
  touch: boolean;
  fullscreen: () => boolean;
  requestFullscreen?: () => Promise<void>;
  lock?: () => Promise<void>;
}

/** Best effort only: unsupported devices retain the portrait rotate hint. */
export async function enterLandscape(environment: LandscapeEnvironment): Promise<void> {
  if (!environment.touch) return;
  if (!environment.fullscreen() && environment.requestFullscreen) {
    try { await environment.requestFullscreen(); } catch { /* Standalone mode may still allow locking. */ }
  }
  try { await environment.lock?.(); } catch { /* iOS and some browsers require manual rotation. */ }
}

export function requestLandscape(): Promise<void> {
  const root = document.documentElement;
  const orientation = screen.orientation as ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };
  return enterLandscape({
    touch: matchMedia('(pointer: coarse)').matches,
    fullscreen: () => !!document.fullscreenElement,
    ...(root.requestFullscreen ? { requestFullscreen: () => root.requestFullscreen() } : {}),
    ...(orientation?.lock ? { lock: () => orientation.lock!('landscape') } : {}),
  });
}
