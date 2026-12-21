type RequestFrame = (callback: FrameRequestCallback) => number;

/** Continuous animation while active, one invalidated frame while paused, none while hidden. */
export class FrameLoop {
  private frameId: number | null = null;
  private lastTime: number | null = null;
  private running = false;
  private visible = true;
  private disposed = false;
  private readonly render: (dt: number) => void;
  private readonly request: RequestFrame;
  private readonly cancel: (id: number) => void;

  constructor(
    render: (dt: number) => void,
    request: RequestFrame = callback => requestAnimationFrame(callback),
    cancel: (id: number) => void = id => cancelAnimationFrame(id),
  ) {
    this.render = render;
    this.request = request;
    this.cancel = cancel;
  }

  setRunning(running: boolean): void {
    if (this.disposed || this.running === running) return;
    this.running = running;
    this.stopPending();
    if (running) this.invalidate();
  }

  setVisible(visible: boolean): void {
    if (this.disposed || this.visible === visible) return;
    this.visible = visible;
    this.stopPending();
    if (visible) this.invalidate();
  }

  invalidate(): void {
    if (!this.disposed && this.visible && this.frameId === null) this.frameId = this.request(this.frame);
  }

  dispose(): void {
    this.disposed = true;
    this.stopPending();
  }

  private stopPending(): void {
    if (this.frameId !== null) this.cancel(this.frameId);
    this.frameId = null;
    this.lastTime = null;
  }

  private readonly frame = (time: number): void => {
    this.frameId = null;
    if (this.disposed || !this.visible) return;
    const dt = this.lastTime === null ? 0 : Math.min(Math.max((time - this.lastTime) / 1000, 0), 0.05);
    this.lastTime = time;
    this.render(dt);
    if (this.running) this.invalidate();
  };
}
