import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PlayerShip } from './PlayerShip';
import { ObstacleManager } from './ObstacleManager';
import { Starfield } from './Starfield';
import { Audio } from './Audio';
import { Particles } from './Particles';
import { DebrisEffects, type DebrisImpact } from './DebrisEffects';
import { NebulaDust } from './NebulaDust';
import { FLIGHT_SCORE_KEY, multiplierFor, readBest, speedAtTime } from './rules';
import { SkillCombo, COMBO_SECONDS } from './SkillCombo';
import { EncounterDirector } from './EncounterDirector';
import { CosmicScenery } from './CosmicScenery';
import { formatLightYears, formatWarpSpeed, journeyAt, LY_IN_AU, JOURNEY_ZONES, JOURNEY_ROUTE_NOTE } from './journey';
import { Exploration, WARP_FACTOR } from './Exploration';
import { ExplorationEffects } from './ExplorationEffects';
import { ObjectSpawner } from './ObjectSpawner';
import { AlienRaiders } from './AlienRaiders';
import { HullIntegrity } from './HullIntegrity';
import { HorizonTransit } from './HorizonTransit';
import { HorizonEffects } from './HorizonEffects';
import { ZONE_SECONDS } from './journey';

export type GameState = 'MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element: ${id}`);
  return node as T;
}

export class Game {
  private state: GameState = 'MENU';
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly player: PlayerShip;
  private readonly obstacles: ObstacleManager;
  private readonly stars: Starfield;
  private readonly particles: Particles;
  private readonly debris: DebrisEffects;
  private readonly nebula: NebulaDust;
  private readonly debrisImpact: DebrisImpact = { kind: 'asteroid', scale: 1 };
  private readonly cosmos: CosmicScenery;
  private readonly exploration = new Exploration();
  private readonly explorationEffects: ExplorationEffects;
  private readonly previousPosition = new THREE.Vector3();
  private readonly warpPosition = new THREE.Vector3();
  private readonly spawner: ObjectSpawner;
  private readonly clearancePosition = new THREE.Vector3();
  private readonly aimPosition = new THREE.Vector3();
  private readonly reticle = element('aim-reticle');
  private readonly visitors: AlienRaiders;
  private readonly hull = new HullIntegrity();
  private readonly combo = new SkillCombo();
  private readonly director = new EncounterDirector();
  private activeSeconds = 0;
  private cleared = 0;
  private nearMisses = 0;
  private lastDamage = 'สิ่งกีดขวาง';
  private hitFeedback = 0;
  private importantToast = 0;
  private firePointer: number | null = null;
  private readonly alienPosition = new THREE.Vector3();
  private damageFlash = 0;
  private readonly horizon = new HorizonTransit();
  private readonly horizonEffects: HorizonEffects;
  private routeTime = 0;
  private readonly pointerRay = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly pointerWorld = new THREE.Vector3();
  private readonly flightPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly audio = new Audio();
  private readonly events = new AbortController();
  private readonly keys = new Set<string>();
  private readonly viewport = element('viewport');
  private readonly ui = {
    menu: element('menu'), hud: element('hud'), over: element('game-over'),
    score: element('score'), best: element('hud-best'), speed: element('speed'),
    distance: element('distance'), multiplier: element('multiplier'), flash: element('flash'),
    toast: element('pickup-toast'), mute: element<HTMLButtonElement>('mute'),
    volume: element<HTMLInputElement>('volume'), volumeValue: element<HTMLOutputElement>('volume-value'),
    pause: element('pause-screen'), zone: element('zone-name'), subtitle: element('zone-subtitle'),
    detail: element('zone-detail'), progress: element<HTMLProgressElement>('zone-progress'),
    energy: element<HTMLMeterElement>('energy-meter'), energyLabel: element('energy-value'),
    warpButton: element<HTMLButtonElement>('warp-button'),
    abilityStatus: element('ability-status'),
    hull: element<HTMLMeterElement>('hull-meter'), hullValue: element('hull-value'),
    hullStatus: element('hull-status'), hullPanel: element('hull-panel'),
    fireButton: element<HTMLButtonElement>('spawn-button'),
    combo: element('combo-count'), comboPanel: element('combo-panel'),
    comboTime: element<HTMLProgressElement>('combo-time'),
    fieldNotice: element('field-status'),
    alienStatus: element('alien-status'), alienHull: element('alien-hull'),
  };
  private best = 0;
  private score = 0;
  private distance = 0;
  private elapsed = 0;
  private cores = 0;
  private crashTime = 0;
  private toastTime = 0;
  private lastTime = 0;
  private frameId = 0;
  private pointer: { id: number; x: number; y: number } | null = null;
  private cameraDepth = 15;
  private disposed = false;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.scene.background = new THREE.Color('#050510');
    this.scene.fog = new THREE.FogExp2('#050510', 0.005);
    this.renderer.setClearColor('#050510');
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.viewport.append(this.renderer.domElement);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.42, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.scene.add(new THREE.HemisphereLight(0x9aacbf, 0x06080e, 0.8));
    const keyLight = new THREE.DirectionalLight(0xffefd7, 3.2);
    keyLight.position.set(-7, 10, 8);
    const rim = new THREE.DirectionalLight(0x7d9cc5, 1.8);
    rim.position.set(8, 1, -7);
    this.scene.add(keyLight, rim);
    this.cosmos = new CosmicScenery(this.scene);
    this.player = new PlayerShip(this.scene);
    this.obstacles = new ObstacleManager(this.scene);
    this.stars = new Starfield(this.scene);
    this.particles = new Particles(this.scene);
    this.debris = new DebrisEffects(this.scene, this.reducedMotion);
    this.nebula = new NebulaDust(this.scene, this.reducedMotion);
    this.explorationEffects = new ExplorationEffects(this.scene, this.reducedMotion);
    this.spawner = new ObjectSpawner(this.scene);
    this.visitors = new AlienRaiders(this.scene);
    this.horizonEffects = new HorizonEffects(this.scene, this.reducedMotion);
    try { this.best = readBest(window.localStorage, FLIGHT_SCORE_KEY); } catch { this.best = 0; }
    element('menu-best').textContent = this.formatScore(this.best);
    this.ui.best.textContent = this.formatScore(this.best);
    this.bindEvents();
    this.updateSoundControls();
    this.resize();
    this.frameId = requestAnimationFrame(this.frame);
  }

  private spawnObject(): void {
    if (this.state === 'PLAYING' && this.spawner.spawn(this.player.group.position)) this.audio.fire();
  }

  private readonly clearObstacle = (bounds: THREE.Box3): boolean => {
    const obstacle = this.obstacles.targetIn(bounds, this.clearancePosition);
    const alien = this.visitors.targetIn(bounds, this.alienPosition);
    if (alien && (!obstacle || this.alienPosition.z > this.clearancePosition.z)) {
      this.hitFeedback = 0.18;
      if (this.visitors.hit()) {
        this.particles.burst(this.alienPosition, true);
        this.audio.shatter('comet');
        this.cleared++;
        this.score += 300;
        this.recordSkill();
        this.ui.abilityStatus.textContent = 'ALIEN DISABLED +300';
      } else {
        this.audio.impact();
        this.ui.abilityStatus.textContent = 'ALIEN HIT · ยิงต่อเพื่อหยุดยาน';
      }
      return true;
    }
    if (!obstacle || !this.obstacles.clearOverlapping(bounds, this.clearancePosition, this.debrisImpact)) return false;
    this.debris.burst(this.clearancePosition, this.debrisImpact);
    this.audio.shatter(this.debrisImpact.kind);
    this.hitFeedback = 0.18;
    this.cleared++;
    this.score += 100;
    this.recordSkill();
    this.ui.abilityStatus.textContent = 'DEBRIS CLEARED +100';
    return true;
  };

  private recordSkill(): void {
    const bonus = this.combo.record();
    this.score += bonus;
    if (this.combo.count % 3 === 0) {
      this.showFeedback(`COMBO ${this.combo.count} · SKILL BONUS +${bonus}`);
      this.audio.pickup(Math.min(8, Math.floor(this.combo.count / 3) + 1));
    }
  }

  private showFeedback(message: string): void {
    this.ui.toast.textContent = message;
    this.toastTime = this.importantToast = 1.4;
  }

  private releaseFire(): void {
    const pointer = this.firePointer;
    this.firePointer = null;
    this.keys.delete('Space');
    this.ui.fireButton.classList.remove('held');
    if (pointer !== null && this.ui.fireButton.hasPointerCapture(pointer)) this.ui.fireButton.releasePointerCapture(pointer);
  }

  private resetRun(): void {
    this.releaseFire();
    this.combo.reset();
    this.director.reset();
    this.activeSeconds = this.cleared = this.nearMisses = this.hitFeedback = this.importantToast = 0;
    this.lastDamage = 'สิ่งกีดขวาง';
    this.ui.fieldNotice.hidden = true;
    this.reticle.classList.remove('hit');
  }

  private warp(): void {
    if (this.state !== 'PLAYING') return;
    if (this.exploration.startWarp()) {
      this.director.forfeitClean();
      this.audio.warp();
      this.visitors.escape();
      element('visitor-warning').hidden = true;
      this.ui.abilityStatus.textContent = 'WARP ENGAGED · หนีเอเลี่ยนสำเร็จ';
    } else {
      this.ui.abilityStatus.textContent = this.exploration.warping ? 'วาร์ปกำลังทำงาน' : `พลังงานไม่พอ: ${this.exploration.energy}/50 · เก็บ Energy อีก ${Math.ceil((50 - this.exploration.energy) / 25)} คอร์`;
    }
    this.updateHud(speedAtTime(this.elapsed));
  }

  private resetExploration(): void {
    this.exploration.reset();
    this.explorationEffects.reset();
    this.reticle.hidden = true;
    this.spawner.reset();
    this.visitors.reset();
    this.nebula.reset();
    this.horizon.reset();
    this.horizonEffects.reset();
    this.setCosmicVisibility(true);
    element('horizon-status').hidden = true;
    element('visitor-warning').hidden = true;
    this.ui.abilityStatus.textContent = 'คลิกขวา / WARP · ต้องใช้ 50 Energy (2 คอร์)';
  }

  private setCosmicVisibility(visible: boolean): void {
    const backdrop = this.scene.getObjectByName('cosmic-scenery');
    if (backdrop) backdrop.visible = visible;
    const stars = this.scene.getObjectByName('procedural-deep-space');
    if (stars) stars.visible = visible;
  }

  private pause(): void {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.releaseFire();
    this.keys.clear();
    this.releasePointer();
    this.audio.suspend();
    const region = journeyAt(this.routeTime);
    element('reading-region').textContent = `ความรู้ระหว่างทาง · ${region.index + 1}/${JOURNEY_ZONES.length} · ${region.zone.name}`;
    element('reading-title').textContent = region.zone.subtitle;
    element('reading-fact').textContent = region.zone.detail;
    if (this.horizon.phase === 'STORM' || this.horizon.phase === 'EXIT') {
      element('reading-title').textContent = 'ขอบฟ้าเหตุการณ์และหลุมขาว';
      element('reading-fact').textContent = 'ขอบฟ้าเหตุการณ์คือขอบเขตที่แสงไม่สามารถหนีออกจากหลุมดำได้ หลุมขาวยังเป็นแนวคิดทางทฤษฎีที่ไม่พบหลักฐานยืนยัน ฉากพายุ สายฟ้า และการเดินทางเชื่อมหลุมดำกับหลุมขาวในเกมเป็นจินตนาการไซไฟ';
    }
    this.ui.pause.hidden = false;
    this.ui.hud.inert = true;
    this.ui.mute.inert = true;
    this.ui.volume.inert = true;
    element('continue').focus({ preventScroll: true });
  }

  private resume(): void {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.lastTime = 0;
    this.keys.clear();
    this.ui.pause.hidden = true;
    this.ui.hud.inert = false;
    this.ui.mute.inert = false;
    this.ui.volume.inert = false;
    void this.audio.unlock();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private releasePointer(): void {
    if (this.pointer && this.viewport.hasPointerCapture(this.pointer.id)) this.viewport.releasePointerCapture(this.pointer.id);
    this.pointer = null;
  }

  private exitToMenu(): void {
    if (this.state !== 'PAUSED') return;
    this.best = Math.max(this.best, Math.floor(this.score));
    try { localStorage.setItem(FLIGHT_SCORE_KEY, String(this.best)); } catch { /* Keep the in-memory record. */ }
    this.state = 'MENU';
    this.resetRun();
    this.hull.reset();
    this.damageFlash = 0;
    this.resetExploration();
    this.score = this.distance = this.elapsed = this.routeTime = this.cores = 0;
    this.keys.clear();
    this.releasePointer();
    this.audio.thrust(false);
    this.audio.suspend();
    this.player.reset();
    this.obstacles.reset();
    this.particles.reset();
    this.debris.reset();
    this.cosmos.reset();
    this.ui.pause.hidden = this.ui.hud.hidden = this.ui.over.hidden = true;
    this.ui.hud.inert = this.ui.mute.inert = this.ui.volume.inert = false;
    this.ui.menu.hidden = false;
    this.ui.flash.style.opacity = '0';
    this.ui.toast.classList.remove('visible');
    element('menu-best').textContent = this.formatScore(this.best);
    this.ui.best.textContent = this.formatScore(this.best);
    element('app').classList.remove('playing');
    this.lastTime = 0;
    this.resize();
    element('launch').focus({ preventScroll: true });
  }

  private updateSoundControls(): void {
    const muted = this.audio.muted;
    const volume = Math.round(this.audio.volume * 100);
    this.ui.volume.value = String(volume);
    this.ui.volumeValue.value = `${volume}%`;
    this.ui.mute.setAttribute('aria-pressed', String(muted));
    this.ui.mute.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    element('sound-label').textContent = muted || volume === 0 ? 'SOUND OFF' : 'SOUND ON';
  }

  private bindEvents(): void {
    const options = { signal: this.events.signal };
    element('launch').addEventListener('click', () => this.start(), options);
    element('retry').addEventListener('click', () => this.start(), options);
    element('pause-button').addEventListener('click', () => this.pause(), options);
    element('read-fact').addEventListener('click', () => this.pause(), options);
    element('continue').addEventListener('click', () => this.resume(), options);
    element('exit-flight').addEventListener('click', () => this.exitToMenu(), options);
    this.ui.warpButton.addEventListener('click', () => this.warp(), options);
    this.ui.fireButton.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.state !== 'PLAYING' || this.firePointer !== null) return;
      event.preventDefault();
      this.firePointer = event.pointerId;
      this.ui.fireButton.setPointerCapture(event.pointerId);
      this.ui.fireButton.classList.add('held');
      void this.audio.unlock();
      this.spawnObject();
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.ui.fireButton.addEventListener(name, event => {
        if (this.firePointer === event.pointerId) this.releaseFire();
      }, options);
    }
    this.ui.fireButton.addEventListener('click', event => {
      if (event.detail === 0) this.spawnObject();
    }, options);
    this.ui.fireButton.addEventListener('keydown', event => {
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      if (this.state !== 'PLAYING') return;
      if (!event.repeat) this.spawnObject();
      this.keys.add('Space');
    }, options);
    this.ui.fireButton.addEventListener('keyup', event => {
      if (event.code === 'Space' || event.code === 'Enter') this.releaseFire();
    }, options);
    this.ui.fireButton.addEventListener('blur', () => this.releaseFire(), options);
    element('app').addEventListener('contextmenu', event => {
      event.preventDefault();
      this.warp();
    }, options);
    this.ui.mute.addEventListener('click', () => {
      void this.audio.unlock();
      this.audio.toggle();
      this.updateSoundControls();
    }, options);
    this.ui.volume.addEventListener('input', () => {
      this.audio.setVolume(this.ui.volume.valueAsNumber / 100);
      void this.audio.unlock();
      this.updateSoundControls();
    }, options);
    this.ui.volume.addEventListener('focus', () => this.keys.clear(), options);
    window.addEventListener('resize', this.resize, options);
    window.addEventListener('keydown', event => {
      if (event.code === 'Escape') {
        event.preventDefault();
        if (!event.repeat) {
          if (this.state === 'PAUSED') this.resume();
          else this.pause();
        }
        return;
      }
      if (this.state === 'PAUSED') {
        if (event.code === 'Tab') {
          event.preventDefault();
          (document.activeElement === element('continue') ? element('exit-flight') : element('continue')).focus();
        }
        return;
      }
      if (event.target instanceof HTMLInputElement) return;
      if (event.code === 'Space' && this.state === 'PLAYING' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) this.spawnObject();
        this.keys.add('Space');
        return;
      }
      if (event.target instanceof HTMLButtonElement && (event.code === 'Enter' || event.code === 'Space')) return;
      const controls = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter'];
      if (!controls.includes(event.code)) return;
      event.preventDefault();
      const launching = this.state !== 'PLAYING';
      if (!event.repeat && (event.code === 'Enter' || event.code === 'Space') && launching && (this.state !== 'GAME_OVER' || this.crashTime > 0.7)) this.start();
      if (!launching) this.keys.add(event.code);
    }, options);
    window.addEventListener('keyup', event => { this.keys.delete(event.code); }, options);
    window.addEventListener('blur', () => { this.keys.clear(); this.releasePointer(); this.pause(); this.audio.thrust(false); }, options);
    document.addEventListener('visibilitychange', () => {
      this.keys.clear();
      this.pointer = null;
      this.lastTime = 0;
      if (document.hidden) { this.pause(); this.audio.suspend(); }
      else if (this.state === 'PLAYING') void this.audio.unlock();
    }, options);
    this.viewport.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.pointerType === 'mouse' || this.state !== 'PLAYING' || this.pointer) return;
      this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.viewport.setPointerCapture(event.pointerId);
      void this.audio.unlock();
    }, options);
    this.viewport.addEventListener('pointermove', event => {
      if (this.state !== 'PLAYING') return;
      if (event.pointerType === 'mouse') {
        const rect = this.viewport.getBoundingClientRect();
        this.pointerNdc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
        this.pointerRay.setFromCamera(this.pointerNdc, this.camera);
        if (this.pointerRay.ray.intersectPlane(this.flightPlane, this.pointerWorld)) this.player.pointAt(this.pointerWorld.x, this.pointerWorld.y);
        return;
      }
      if (this.pointer?.id !== event.pointerId) return;
      const rect = this.viewport.getBoundingClientRect();
      this.player.drag((event.clientX - this.pointer.x) / rect.width * 17, -(event.clientY - this.pointer.y) / rect.height * 12);
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.viewport.addEventListener(name, event => {
        if (this.pointer?.id === event.pointerId) this.pointer = null;
      }, options);
    }
    this.renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      cancelAnimationFrame(this.frameId);
      this.audio.thrust(false);
      const error = element('error');
      error.textContent = 'The graphics connection was interrupted. Reload the page to restore flight systems.';
      error.hidden = false;
    }, options);
  }

  private start(): void {
    if (this.state === 'PLAYING' || this.state === 'PAUSED' || (this.state === 'GAME_OVER' && this.crashTime < 0.7)) return;
    void this.audio.unlock();
    this.state = 'PLAYING';
    this.resetRun();
    this.hull.reset();
    this.damageFlash = 0;
    this.resetExploration();
    this.score = 0;
    this.distance = 0;
    this.elapsed = 0;
    this.routeTime = 0;
    this.cores = 0;
    this.crashTime = 0;
    this.toastTime = 0;
    this.keys.clear();
    this.pointer = null;
    this.player.reset();
    this.obstacles.reset();
    this.particles.reset();
    this.debris.reset();
    this.cosmos.reset();
    this.ui.pause.hidden = true;
    this.ui.hud.inert = this.ui.mute.inert = this.ui.volume.inert = false;
    this.ui.menu.hidden = true;
    this.ui.over.hidden = true;
    this.ui.hud.hidden = false;
    this.ui.toast.classList.remove('visible');
    this.ui.flash.style.opacity = '0';
    element('app').classList.add('playing');
    this.updateHud(28);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.resize();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  private crash(): void {
    this.state = 'GAME_OVER';
    this.releaseFire();
    this.releasePointer();
    element('final-time').textContent = `${this.activeSeconds.toFixed(1)}s`;
    element('final-combo').textContent = String(this.combo.best);
    element('final-cleared').textContent = String(this.cleared);
    element('final-fields').textContent = `${this.director.cleanCompleted}/${this.director.completed}`;
    element('final-near-misses').textContent = String(this.nearMisses);
    element('final-bonus').textContent = this.formatScore(this.combo.totalBonus);
    element('final-cause').textContent = `สาเหตุ: ${this.lastDamage} · Hull หมด`;
    element('final-tip').textContent = this.combo.best < 3
      ? 'เป้าหมายรอบหน้า: ต่อคอมโบให้ถึง 3 ด้วยคอร์หรือเป้าหมายภายใน 5 วินาที'
      : `เป้าหมายรอบหน้า: ทำคอมโบให้ถึง ${this.combo.best + 1} · Warp ช่วยหนี แต่ไม่ได้โบนัสผ่าน Field แบบสมบูรณ์`;
    this.resetExploration();
    this.crashTime = 0;
    this.particles.burst(this.player.group.position, true);
    this.player.group.visible = false;
    this.audio.crash();
    const finalScore = Math.floor(this.score);
    const isRecord = finalScore > this.best;
    this.best = Math.max(this.best, finalScore);
    try { localStorage.setItem(FLIGHT_SCORE_KEY, String(this.best)); } catch { /* In-memory best remains available when storage is blocked. */ }
    element('final-score').textContent = this.formatScore(finalScore);
    element('final-best').textContent = this.formatScore(this.best);
    element('final-distance').textContent = `${formatLightYears(this.distance)} LY`;
    element('new-record').hidden = !isRecord;
    this.ui.best.textContent = this.formatScore(this.best);
    this.pointer = null;
    this.keys.clear();
  }

  private updateReticle(): void {
    const obstacle = this.obstacles.aimAt(this.player.group.position, this.aimPosition);
    const alien = this.visitors.aimAt(this.player.group.position, this.alienPosition);
    if (alien && (!obstacle || this.alienPosition.z > this.aimPosition.z)) this.aimPosition.copy(this.alienPosition);
    const locked = obstacle || alien;
    if (!locked) {
      this.aimPosition.copy(this.player.group.position);
      this.aimPosition.z -= 35;
    }
    this.camera.updateMatrixWorld();
    this.aimPosition.project(this.camera);
    const visible = this.aimPosition.z >= -1 && this.aimPosition.z <= 1 && Math.abs(this.aimPosition.x) <= 1 && Math.abs(this.aimPosition.y) <= 1;
    this.reticle.hidden = !visible;
    this.reticle.classList.toggle('locked', locked);
    this.reticle.classList.toggle('hit', this.hitFeedback > 0);
    this.reticle.style.left = `${(this.aimPosition.x + 1) * 0.5 * this.viewport.clientWidth}px`;
    this.reticle.style.top = `${(1 - this.aimPosition.y) * 0.5 * this.viewport.clientHeight}px`;
  }

  private readonly resize = (): void => {
    const width = this.viewport.clientWidth;
    const height = this.viewport.clientHeight;
    this.camera.aspect = width / height;
    this.cameraDepth = this.state === 'MENU'
      ? (width <= 700 ? 22 : 15)
      : Math.max(15, 8.7 / (Math.tan(THREE.MathUtils.degToRad(26)) * this.camera.aspect));
    this.camera.position.set(0, 2, this.cameraDepth);
    this.camera.lookAt(0, 0, -12);
    this.camera.updateProjectionMatrix();
    const ratio = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
  };

  private readonly frame = (time: number): void => {
    if (this.disposed) return;
    this.frameId = requestAnimationFrame(this.frame);
    if (document.hidden) { this.lastTime = 0; return; }
    const dt = this.lastTime === 0 ? 0 : Math.min((time - this.lastTime) / 1000, 0.05);
    this.lastTime = time;
    if (this.state === 'PAUSED') {
      this.composer.render();
      return;
    }
    this.camera.position.set(0, 2, this.cameraDepth);
    if (this.state === 'MENU') {
      this.cosmos.update(this.reducedMotion ? 0 : dt, 0, true);
      this.player.update(dt, true, this.viewport.clientWidth <= 700);
      this.stars.update(dt, this.reducedMotion ? 1 : 5);
      this.obstacles.update(dt * 0.35, 8, null);
    } else if (this.state === 'PLAYING') {
      this.activeSeconds += dt;
      this.importantToast = Math.max(0, this.importantToast - dt);
      this.hitFeedback = Math.max(0, this.hitFeedback - dt);
      this.combo.update(dt, this.director.resting);
      const field = this.director.update(dt, this.horizon.phase !== 'DORMANT' || this.visitors.approaching, this.obstacles.hazardsRemain);
      this.obstacles.setEncounter(this.director.spawnMode, this.director.corridorX, this.director.pattern, this.director.patternSeed);
      if (field.completed) {
        const bonus = field.clean ? 500 : 200;
        this.score += bonus;
        this.showFeedback(`${field.clean ? 'PERFECT FIELD' : 'FIELD COMPLETE'} +${bonus} · พักเก็บ Energy`);
        this.audio.pickup(field.clean ? 6 : 3);
      }
      this.hull.update(dt);
      this.damageFlash = Math.max(0, this.damageFlash - dt);
      this.ui.flash.style.opacity = this.reducedMotion ? '0' : String(this.damageFlash * 0.6);
      const wasWarping = this.exploration.warping;
      const step = this.exploration.step(dt);
      const travelTime = step.normalSeconds + step.warpSeconds * WARP_FACTOR;
      this.elapsed += travelTime;
      const routeBefore = journeyAt(this.routeTime).distanceLy;
      this.routeTime += travelTime;
      this.distance += Math.max(0, journeyAt(this.routeTime).distanceLy - routeBefore);
      const baseSpeed = speedAtTime(this.elapsed);
      const speed = baseSpeed * (dt > 0 ? travelTime / dt : 1);
      this.previousPosition.copy(this.player.group.position);
      const horizontal = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
      const vertical = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
      this.player.steer(horizontal, vertical, dt);
      const transit = this.horizon.update(dt, speed, this.player.group.position, journeyAt(this.routeTime).index, JOURNEY_ZONES.length, !this.director.exclusive && !this.visitors.approaching);
      this.player.drag(this.horizon.pull.x, this.horizon.pull.y);
      if (transit.entered) this.audio.warp();
      if (transit.destination !== null) {
        this.routeTime = transit.destination * ZONE_SECONDS;
        this.cosmos.reset();
        this.audio.pickup(3);
      }
      this.setCosmicVisibility(this.horizon.phase !== 'STORM');
      this.horizonEffects.update(dt, this.horizon.phase, this.horizon.position, this.horizon.progress);
      const notice = element('horizon-status');
      notice.hidden = this.horizon.phase === 'DORMANT';
      notice.textContent = this.horizon.phase === 'APPROACH'
        ? 'หลุมดำใกล้เส้นทาง · เข้าใกล้จะถูกดึงดูด · หลบได้'
        : this.horizon.phase === 'STORM'
          ? `พายุขอบฟ้าเหตุการณ์ ${(8 * (1 - this.horizon.progress)).toFixed(1)}s · ยังต้องหลบสิ่งกีดขวาง · ฉากไซไฟ`
          : 'ออกทางหลุมขาว → ด่านสุ่ม · การเดินทางสมมติ';
      this.player.update(dt, false, false);
      this.stars.update(dt, speed);
      this.debris.update(dt, speed);
      this.nebula.update(dt, speed, this.player.group.position);
      this.spawner.update(dt, speed * dt, this.clearObstacle);
      if (dt > 0 && (this.keys.has('Space') || this.firePointer !== null)) this.spawnObject();
      this.warpPosition.copy(this.previousPosition).lerp(this.player.group.position, dt > 0 ? step.warpSeconds / dt : 0);
      const phased = this.obstacles.update(step.warpSeconds, baseSpeed * WARP_FACTOR, this.warpPosition, true);
      const normal = this.obstacles.update(step.normalSeconds, baseSpeed, this.player.group.position, false, !this.hull.invulnerable);
      this.visitors.update(step.warpSeconds, baseSpeed * WARP_FACTOR, this.warpPosition, true);
      const encounter = this.visitors.update(step.normalSeconds, baseSpeed, this.player.group.position, false, !this.director.exclusive && this.horizon.phase === 'DORMANT');
      if (step.warpSeconds > 0) this.director.forfeitClean();
      if (encounter.fired) this.audio.alienFire();
      element('visitor-warning').hidden = !this.visitors.approaching;
      const alienStatus = `◇ ${this.visitors.attackStatus}`;
      if (this.ui.alienStatus.textContent !== alienStatus) this.ui.alienStatus.textContent = alienStatus;
      const alienHull = this.visitors.hullRemaining > 0 ? `HULL ${this.visitors.hullRemaining}/3` : '';
      if (this.ui.alienHull.textContent !== alienHull) this.ui.alienHull.textContent = alienHull;
      const damage = normal.crashed || encounter.collided ? 40 : encounter.shotHit ? 20 : 0;
      const damaged = this.hull.damage(damage);
      if (damaged) {
        this.combo.break();
        this.director.forfeitClean();
        this.lastDamage = normal.crashed ? 'ชนสิ่งกีดขวาง' : encounter.collided ? 'ชนยานเอเลี่ยน' : 'กระสุนเอเลี่ยน';
        this.showFeedback(`HULL −${damage} · COMBO RESET`);
        this.damageFlash = 0.25;
        this.ui.hullStatus.textContent = `ยานเสียความคงทน −${damage} · ป้องกันซ้ำ 1 วินาที`;
        if (this.hull.value > 0) this.audio.impact();
      }
      const pickups = [...phased.pickups, ...normal.pickups];
      this.explorationEffects.update(dt, this.exploration.warping, this.player.group.position);
      if (wasWarping && !this.exploration.warping) this.ui.abilityStatus.textContent = 'WARP COMPLETE · COLLISIONS RESTORED';
      this.cosmos.update(this.reducedMotion ? 0 : dt, this.routeTime, false);
      this.score += speed * dt * multiplierFor(this.cores) * 0.6;
      for (const position of pickups) {
        this.cores++;
        this.exploration.collect();
        const multiplier = multiplierFor(this.cores);
        this.score += 100 * multiplier;
        if (!damaged) this.recordSkill();
        this.particles.burst(position);
        this.audio.pickup(multiplier);
        if (this.importantToast === 0) {
          this.ui.toast.textContent = `ENERGY CAPTURED +${100 * multiplier}`;
          this.toastTime = 1.2;
        }
      }
      if (!damaged && !this.hull.invulnerable) {
        for (let i = 0; i < normal.nearMisses; i++) {
          this.nearMisses++;
          this.score += 50;
          this.showFeedback('NEAR MISS +50');
          this.recordSkill();
        }
      }
      this.toastTime = Math.max(0, this.toastTime - dt);
      this.ui.toast.classList.toggle('visible', this.toastTime > 0);
      this.particles.update(dt);
      this.audio.thrust(true, speed);
      this.updateHud(speed);
      this.updateReticle();
      if (this.hull.value === 0) this.crash();
    } else {
      this.crashTime += dt;
      this.ui.flash.style.opacity = this.reducedMotion ? '0' : String(Math.max(0, 0.32 - this.crashTime * 0.8));
      if (this.crashTime > 0.12) {
        this.particles.update(dt);
        this.debris.update(dt, 3);
        this.stars.update(dt, 3);
      }
      const shake = this.reducedMotion ? 0 : Math.max(0, 0.6 - this.crashTime) * 0.55;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      if (this.crashTime >= 0.7 && this.ui.over.hidden) {
        this.ui.over.hidden = false;
        this.ui.hud.hidden = true;
        element('retry').focus({ preventScroll: true });
      }
    }
    this.composer.render();
  };

  private updateHud(speed: number): void {
    this.ui.combo.textContent = this.combo.count > 0 ? `${this.combo.count} CHAIN` : 'BUILD A CHAIN';
    this.ui.comboPanel.classList.toggle('hot', this.combo.count >= 6);
    this.ui.comboTime.value = this.combo.remaining / COMBO_SECONDS;
    const phase = this.director.phase;
    this.ui.fieldNotice.hidden = phase === 'CRUISE';
    this.ui.fieldNotice.dataset.phase = phase;
    const fieldMessage = phase === 'WARNING'
      ? `◇ ${this.director.fieldName} · ${this.director.fieldHint} · ${this.director.remaining > 0 ? `เตรียม ${Math.ceil(this.director.remaining)}s` : 'รอทางโล่ง'}`
      : phase === 'RECOVERY' ? `✓ RECOVERY ${Math.ceil(this.director.remaining)}s · เก็บคอร์ · พักเวลาคอมโบ`
      : `◇ ${this.director.fieldName} · ตามคอร์ผ่านช่องว่าง · ${phase === 'CLEARING' ? 'แนวสุดท้าย' : `${Math.ceil(this.director.remaining)}s`} · ไม่โดน/ไม่ Warp รับโบนัสเพิ่ม`;
    if (this.ui.fieldNotice.textContent !== fieldMessage) this.ui.fieldNotice.textContent = fieldMessage;
    this.ui.score.textContent = this.formatScore(Math.floor(this.score));
    const journey = journeyAt(this.routeTime);
    this.ui.hull.value = this.hull.value;
    this.ui.hullValue.textContent = `${this.hull.value}/100`;
    this.ui.hullPanel.classList.toggle('critical', this.hull.value <= 20);
    this.ui.hullPanel.classList.toggle('protected', this.hull.invulnerable);
    if (!this.hull.invulnerable) this.ui.hullStatus.textContent = 'กระสุน −20 · ชน −40 · ไม่ฟื้นเอง';
    this.ui.energy.value = this.exploration.energy;
    this.ui.energyLabel.textContent = `${this.exploration.energy}/100`;
    this.ui.warpButton.setAttribute('aria-disabled', String(this.exploration.warping || this.exploration.energy < 50));
    this.ui.warpButton.textContent = this.exploration.warping ? `PHASING ${this.exploration.warpRemaining.toFixed(1)}s` : this.exploration.energy < 50 ? `WARP · ENERGY ${this.exploration.energy}/50` : 'WARP READY · คลิกขวา';
    this.ui.speed.textContent = formatWarpSpeed(journey.speedLy * (this.exploration.warping ? WARP_FACTOR : 1));
    this.ui.distance.textContent = formatLightYears(this.distance);
    element('distance-au').textContent = this.distance < 0.1 ? `${(this.distance * LY_IN_AU).toFixed(2)} AU` : 'CINEMATIC HYPERDRIVE';
    this.ui.multiplier.textContent = `×${multiplierFor(this.cores)} MULTIPLIER`;
    this.ui.zone.textContent = journey.zone.name;
    element('zone-counter').textContent = `COSMIC ATLAS / ${String(journey.index + 1).padStart(2, '0')} OF ${JOURNEY_ZONES.length}`;
    this.ui.subtitle.textContent = journey.zone.subtitle;
    this.ui.detail.textContent = journey.zone.detail;
    element('route-note').textContent = JOURNEY_ROUTE_NOTE;
    this.ui.progress.value = journey.progress;
    element('sector').textContent = `FLIGHT ${Math.round(speed * 10)} · ESC TO PAUSE`;
  }

  private formatScore(score: number): string { return String(score).padStart(6, '0'); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseFire();
    this.releasePointer();
    cancelAnimationFrame(this.frameId);
    this.events.abort();
    this.audio.dispose();
    this.player.dispose();
    this.obstacles.dispose();
    this.stars.dispose();
    this.particles.dispose();
    this.debris.dispose();
    this.nebula.dispose();
    this.cosmos.dispose();
    this.explorationEffects.dispose();
    this.spawner.dispose();
    this.visitors.dispose();
    this.horizonEffects.dispose();
    this.scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material.dispose());
      }
    });
    this.scene.clear();
    this.composer.passes.forEach(pass => pass.dispose());
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
