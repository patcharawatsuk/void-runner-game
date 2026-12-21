/** Floating left-side stick; coordinates and radius are in CSS pixels. */
export class TouchJoystick {
  readonly radius = 48;
  pointerId: number | null = null;
  originX = 0;
  originY = 0;
  knobX = 0;
  knobY = 0;
  x = 0;
  y = 0;

  begin(id: number, x: number, y: number, left: number, top: number, width: number, height: number): boolean {
    if (this.pointerId !== null || x < left || x > left + width / 2 || y < top || y > top + height) return false;
    this.pointerId = id;
    this.originX = x;
    this.originY = y;
    this.knobX = this.knobY = this.x = this.y = 0;
    return true;
  }

  move(id: number, x: number, y: number): boolean {
    if (id !== this.pointerId) return false;
    const dx = x - this.originX;
    const dy = y - this.originY;
    const distance = Math.hypot(dx, dy);
    const scale = distance > this.radius ? this.radius / distance : 1;
    this.knobX = dx * scale;
    this.knobY = dy * scale;
    const deadZone = 0.12;
    const strength = Math.max(0, (Math.min(distance / this.radius, 1) - deadZone) / (1 - deadZone));
    this.x = distance > 0 ? dx / distance * strength : 0;
    this.y = distance > 0 ? -dy / distance * strength : 0;
    return true;
  }

  release(id: number): boolean {
    if (id !== this.pointerId) return false;
    this.pointerId = null;
    this.knobX = this.knobY = this.x = this.y = 0;
    return true;
  }
}
