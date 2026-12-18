export class Audio {
  muted = false;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engine: OscillatorNode | null = null;

  async unlock(): Promise<void> {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.master = this.context.createGain();
        this.master.gain.value = this.muted ? 0 : 0.25;
        this.master.connect(this.context.destination);
        this.engineGain = this.context.createGain();
        this.engineGain.gain.value = 0;
        const filter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        this.engine = this.context.createOscillator();
        this.engine.type = 'sawtooth';
        this.engine.frequency.value = 45;
        this.engine.connect(filter).connect(this.engineGain).connect(this.master);
        this.engine.start();
      }
      await this.context.resume();
    } catch {
      // Audio is optional when autoplay or device policies prevent it.
    }
  }

  toggle(): boolean {
    this.muted = !this.muted;
    if (this.master && this.context) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.25, this.context.currentTime, 0.03);
    return this.muted;
  }

  thrust(active: boolean, speed = 28): void {
    if (!this.context || !this.engineGain || !this.engine) return;
    this.engineGain.gain.setTargetAtTime(active ? 0.12 : 0, this.context.currentTime, 0.15);
    this.engine.frequency.setTargetAtTime(38 + speed * 0.65, this.context.currentTime, 0.15);
  }

  pickup(multiplier: number): void {
    this.tone(620 + multiplier * 50, 1000 + multiplier * 90, 0.16, 'sine', 0.28);
    this.tone(1240, 1600, 0.24, 'sine', 0.1);
  }

  warp(): void {
    this.tone(65, 620, 0.8, 'triangle', 0.32);
    this.tone(240, 1400, 0.65, 'sine', 0.12);
  }

  crash(): void {
    this.thrust(false);
    this.tone(120, 22, 0.65, 'sawtooth', 0.65);
    const context = this.context;
    if (!context || !this.master) return;
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.55), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = 0.5;
    source.connect(gain).connect(this.master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
  }

  private tone(start: number, end: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  suspend(): void {
    if (this.context) void this.context.suspend().catch(() => undefined);
  }

  dispose(): void {
    this.engine?.stop();
    this.engine?.disconnect();
    this.engineGain?.disconnect();
    this.master?.disconnect();
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = null;
  }
}
