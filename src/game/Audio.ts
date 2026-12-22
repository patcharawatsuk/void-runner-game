type Sample = 'horizon' | 'broken' | 'alien';

const sampleUrls: Record<Sample, URL> = {
  horizon: new URL('../asset/event-horizon.mp3', import.meta.url),
  broken: new URL('../asset/broken.mp3', import.meta.url),
  alien: new URL('../asset/star-ship-explode.mp3', import.meta.url),
};

export class Audio {
  muted = false;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private engineGain: GainNode | null = null;
  private engine: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private masterVolume = 1;
  private voices = new Map<AudioScheduledSourceNode, () => void>();
  private shotBuffer: AudioBuffer | null = null;
  private shotLoading: Promise<void> | null = null;
  private shotRequest: AbortController | null = null;
  private samples = new Map<Sample, AudioBuffer>();
  private sampleLoads = new Map<Sample, Promise<void>>();
  private sampleRequests = new Set<AbortController>();
  private horizonActive = false;
  private horizonSource: AudioBufferSourceNode | null = null;
  private horizonGain: GainNode | null = null;
  private suspended = true;

  constructor() {
    try {
      const stored = localStorage.getItem('voidrunner.volume');
      const value = stored === null || stored.trim() === '' ? NaN : Number(stored);
      if (Number.isFinite(value)) this.masterVolume = Math.max(0, Math.min(1, value));
    } catch {
      // Storage can be unavailable; retain the default in memory.
    }
  }

  /** User volume in [0, 1], independent of mute. */
  get volume(): number {
    return this.masterVolume;
  }

  /** Clamp the volume, ignore NaN, and persist when storage is available. */
  setVolume(value: number): void {
    if (Number.isNaN(value)) return;
    this.masterVolume = Math.max(0, Math.min(1, value));
    this.updateMaster();
    try {
      localStorage.setItem('voidrunner.volume', String(this.masterVolume));
    } catch {
      // The in-memory setting still works when storage is blocked or full.
    }
  }

  private updateMaster(): void {
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.65 * this.masterVolume, this.context.currentTime, 0.03);
    }
  }

  async unlock(): Promise<void> {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.context.onstatechange = () => {
          if (this.context?.state !== 'running') this.stopVoices();
          this.syncHorizon();
        };
        this.master = this.context.createGain();
        this.master.gain.value = this.muted ? 0 : 0.65 * this.masterVolume;
        const compressor = this.compressor = this.context.createDynamicsCompressor();
        compressor.threshold.value = -8;
        compressor.knee.value = 6;
        compressor.ratio.value = 12;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.15;
        this.master.connect(compressor).connect(this.context.destination);
        this.engineGain = this.context.createGain();
        this.engineGain.gain.value = 0;
        const filter = this.engineFilter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        this.engine = this.context.createOscillator();
        this.engine.type = 'sawtooth';
        this.engine.frequency.value = 45;
        this.engine.connect(filter).connect(this.engineGain).connect(this.master);
        this.engine.start();
      }
      const context = this.context;
      this.suspended = false;
      await Promise.all([
        context.resume().then(() => {
          if (this.context !== context) return;
          if (this.suspended) void context.suspend().catch(() => undefined);
          this.syncHorizon();
        }),
        this.loadShot(context),
        ...(['horizon', 'broken', 'alien'] as const).map(sample => this.loadSample(sample, context)),
      ]);
    } catch {
      // Audio is optional when autoplay or device policies prevent it.
    }
  }

  toggle(): boolean {
    this.muted = !this.muted;
    this.updateMaster();
    if (this.muted) this.stopVoices();
    this.syncHorizon();
    return this.muted;
  }

  thrust(active: boolean, speed = 28): void {
    if (!this.context || !this.engineGain || !this.engine) return;
    this.engineGain.gain.setTargetAtTime(active ? 0.12 : 0, this.context.currentTime, 0.15);
    this.engine.frequency.setTargetAtTime(38 + speed * 0.65, this.context.currentTime, 0.15);
  }

  private loadShot(context: AudioContext): Promise<void> {
    if (this.shotLoading) return this.shotLoading;
    const request = this.shotRequest = new AbortController();
    this.shotLoading = (async () => {
      try {
        const response = await fetch(new URL('../asset/gun-shot-v1.mp3', import.meta.url), { signal: request.signal });
        if (!response.ok) return;
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (this.context === context && !request.signal.aborted) this.shotBuffer = buffer;
      } catch {
        // Keep the synthesized fallback if loading or decoding is unavailable.
      }
    })();
    return this.shotLoading;
  }

  fire(): void {
    if (!this.canPlay()) return;
    if (this.context && this.master && this.shotBuffer) {
      const source = this.context.createBufferSource();
      source.buffer = this.shotBuffer;
      const gain = this.context.createGain();
      // Rapid fire overlaps several samples; leave headroom beneath the engine.
      gain.gain.value = 0.04;
      source.connect(gain).connect(this.master);
      this.trackVoice(source, [gain]);
      source.start(this.context.currentTime);
      source.stop(this.context.currentTime + this.shotBuffer.duration);
      return;
    }
    this.tone(1450, 180, 0.14, 'triangle', 0.1);
    this.tone(180, 65, 0.08, 'sine', 0.06);
  }

  private canPlay(): boolean {
    return !!this.context && this.context.state === 'running' && !this.suspended && !this.muted;
  }

  private loadSample(sample: Sample, context: AudioContext): Promise<void> {
    const pending = this.sampleLoads.get(sample);
    if (pending) return pending;
    const request = new AbortController();
    this.sampleRequests.add(request);
    const loading = (async () => {
      try {
        const response = await fetch(sampleUrls[sample], { signal: request.signal });
        if (!response.ok || request.signal.aborted) return;
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (this.context !== context || request.signal.aborted) return;
        this.samples.set(sample, buffer);
        if (sample === 'horizon') this.syncHorizon();
      } catch {
        // Failed samples remain optional; one-shot effects use their synthesis fallback.
      } finally {
        this.sampleRequests.delete(request);
      }
    })();
    this.sampleLoads.set(sample, loading);
    return loading;
  }

  private playSample(sample: Sample, volume: number): boolean {
    const buffer = this.samples.get(sample);
    const context = this.context;
    if (!buffer || !context || !this.master || !this.canPlay()) return false;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.master);
    this.trackVoice(source, [gain]);
    source.start(context.currentTime);
    source.stop(context.currentTime + buffer.duration);
    return true;
  }

  /** Desired black-hole ambience; resumes after unlock/unmute only while still active. */
  horizon(active: boolean): void {
    this.horizonActive = active;
    this.syncHorizon();
  }

  private syncHorizon(): void {
    const buffer = this.samples.get('horizon');
    const context = this.context;
    if (!this.horizonActive || !this.canPlay() || !buffer || !context || !this.master) {
      this.stopHorizon();
      return;
    }
    if (this.horizonSource) return;
    const source = this.horizonSource = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.horizonGain = context.createGain();
    gain.gain.value = 0.08;
    source.connect(gain).connect(this.master);
    source.onended = () => {
      source.onended = null;
      source.disconnect();
      gain.disconnect();
      if (this.horizonSource === source) {
        this.horizonSource = null;
        this.horizonGain = null;
      }
    };
    source.start(context.currentTime);
  }

  private stopHorizon(): void {
    const source = this.horizonSource;
    if (!source) return;
    this.horizonSource = null;
    this.horizonGain?.disconnect();
    this.horizonGain = null;
    source.onended = null;
    try { source.stop(); } catch { /* The context may already be closed. */ }
    source.disconnect();
  }

  /** Plays immediately when ready, never queues an explosion behind a sample load. */
  alienDestroyed(): void {
    if (!this.canPlay() || this.playSample('alien', 0.08)) return;
    this.tone(130, 35, 0.4, 'triangle', 0.3);
    this.debris(0.35, 2400, 300, 0.3);
  }

  pickup(multiplier: number): void {
    this.tone(620 + multiplier * 50, 1000 + multiplier * 90, 0.16, 'sine', 0.28);
    this.tone(1240, 1600, 0.24, 'sine', 0.1);
  }

  warp(): void {
    this.tone(65, 620, 0.8, 'triangle', 0.32);
    this.tone(240, 1400, 0.65, 'sine', 0.12);
  }

  impact(): void {
    this.tone(95, 32, 0.22, 'sine', 0.4);
    this.debris(0.18, 1400, 350, 0.25);
  }

  alienFire(): void {
    this.tone(420, 1100, 0.16, 'triangle', 0.14);
  }

  crash(): void {
    this.thrust(false);
    this.tone(105, 26, 0.55, 'sine', 0.65);
    this.debris(0.42, 1700, 260, 0.5);
    this.tone(780, 510, 0.18, 'sine', 0.12);
    this.tone(1310, 990, 0.12, 'sine', 0.08);
  }

  /** Obstacle sample with material-specific fallback; preserves the ship's engine. */
  shatter(kind: 'asteroid' | 'ice' | 'comet' | 'metal'): void {
    if (!this.canPlay() || this.playSample('broken', 0.08)) return;
    if (kind === 'metal') {
      this.tone(180, 60, 0.24, 'triangle', 0.2);
      this.debris(0.25, 4200, 850, 0.25);
      this.tone(1600, 1100, 0.19, 'sine', 0.1);
    } else if (kind === 'asteroid') {
      this.tone(85, 30, 0.28, 'sine', 0.3);
      this.debris(0.3, 1100, 180, 0.35);
      this.tone(460, 310, 0.09, 'triangle', 0.06);
    } else if (kind === 'ice') {
      this.debris(0.22, 6500, 2400, 0.22);
      this.tone(2700, 2100, 0.16, 'sine', 0.12);
      this.tone(4130, 3300, 0.11, 'sine', 0.07);
    } else {
      this.tone(150, 42, 0.38, 'sine', 0.25);
      this.debris(0.4, 3600, 450, 0.3);
      this.tone(1800, 680, 0.2, 'triangle', 0.08);
    }
  }

  private debris(duration: number, start: number, end: number, volume: number): void {
    const context = this.context;
    if (!context || !this.master || !this.canPlay()) return;
    const now = context.currentTime;
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * duration), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const progress = i / data.length;
      // Irregularly spaced crunches within a rapidly decaying noise burst.
      const crunch = 0.55 + 0.45 * Math.sin(progress * progress * 140) ** 2;
      data[i] = (Math.random() * 2 - 1) * crunch * (1 - progress) ** 2;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(start, now);
    filter.frequency.exponentialRampToValueAtTime(end, now + duration);
    const gain = context.createGain();
    this.envelope(gain, volume, now, duration);
    source.connect(filter).connect(gain).connect(this.master);
    this.trackVoice(source, [filter, gain]);
    source.start(now);
    source.stop(now + duration);
  }

  private envelope(gain: GainNode, volume: number, now: number, duration: number): void {
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration - 0.005);
    gain.gain.linearRampToValueAtTime(0, now + duration);
  }

  private trackVoice(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    if (this.voices.size >= 24) {
      const oldest = this.voices.keys().next().value;
      if (oldest) this.stopVoice(oldest);
    }
    const cleanup = () => {
      source.onended = null;
      source.disconnect();
      for (const node of nodes) node.disconnect();
      this.voices.delete(source);
    };
    this.voices.set(source, cleanup);
    source.onended = cleanup;
  }

  private tone(start: number, end: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.context || !this.master || !this.canPlay()) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    this.envelope(gain, volume, now, duration);
    oscillator.connect(gain).connect(this.master);
    this.trackVoice(oscillator, [gain]);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  private stopVoice(source: AudioScheduledSourceNode): void {
    try { source.stop(); } catch { /* The voice may already have ended. */ }
    this.voices.get(source)?.();
  }

  private stopVoices(): void {
    for (const source of this.voices.keys()) this.stopVoice(source);
  }

  suspend(): void {
    this.suspended = true;
    this.stopHorizon();
    this.stopVoices();
    if (this.context) void this.context.suspend().catch(() => undefined);
  }

  dispose(): void {
    this.suspended = true;
    this.horizonActive = false;
    this.stopHorizon();
    for (const request of this.sampleRequests) request.abort();
    this.sampleRequests.clear();
    this.sampleLoads.clear();
    this.samples.clear();
    this.shotRequest?.abort();
    this.shotRequest = null;
    this.shotLoading = null;
    this.shotBuffer = null;
    this.stopVoices();
    this.engine?.stop();
    this.engine?.disconnect();
    this.engineFilter?.disconnect();
    this.engineGain?.disconnect();
    this.master?.disconnect();
    this.compressor?.disconnect();
    this.compressor = null;
    if (this.context) {
      this.context.onstatechange = null;
      void this.context.close().catch(() => undefined);
    }
    this.context = null;
    this.master = null;
    this.engine = null;
    this.engineFilter = null;
    this.engineGain = null;
  }
}
