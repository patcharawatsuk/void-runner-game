export function displayProfile(touch: boolean, width: number, height: number, devicePixelRatio: number) {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const area = Math.max(1, width) * Math.max(1, height);
  const pixelRatio = touch ? Math.min(dpr, 1.25, Math.sqrt(1_500_000 / area)) : Math.min(dpr, 2);
  return { pixelRatio, bloomRatio: Math.min(pixelRatio, touch ? 0.75 : 1), portrait: touch && height > width };
}
