export function flightView(touch: boolean, aspect: number) {
  const fov = touch ? 46 : 52;
  const depth = Math.max(15, 8.7 / (Math.tan(fov * Math.PI / 360) * Math.max(0.1, aspect)));
  return { fov, depth, height: touch ? 1 : 2 };
}
