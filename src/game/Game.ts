import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PlayerShip } from './PlayerShip';
import { FrameLoop } from './FrameLoop';
import { flightView } from './FlightView';
import { AdaptiveDisplay, displayProfile } from './DisplayProfile';
import { TouchJoystick } from './TouchJoystick';
import type { ScreenPages } from './ScreenPages';
import { ObstacleManager, ObstacleUpdate } from './ObstacleManager';
import { Starfield } from './Starfield';
import { Audio } from './Audio';
import { Particles } from './Particles';
import { DebrisEffects, type DebrisImpact } from './DebrisEffects';
import { NebulaDust } from './NebulaDust';
import { FLIGHT_SCORE_KEY, multiplierFor, readBest, speedAtTime } from './rules';
import { SkillCombo, COMBO_SECONDS } from './SkillCombo';
import { EncounterDirector } from './EncounterDirector';
import { CosmicScenery } from './CosmicScenery';
import { formatLightYears, formatWarpSpeed, journeyAt, LY_IN_AU, JOURNEY_ZONES } from './journey';
import { Exploration, WARP_FACTOR } from './Exploration';
import { ExplorationEffects } from './ExplorationEffects';
import { ObjectSpawner } from './ObjectSpawner';
import { AlienRaiders } from './AlienRaiders';
import { HullIntegrity } from './HullIntegrity';
import { HorizonTransit } from './HorizonTransit';
import { HorizonEffects } from './HorizonEffects';
import { ZONE_SECONDS, localizedJourneyZone, localizedRouteNote } from './journey';
import { applyLanguage, readLanguage, saveLanguage, localizeStatus, type Language } from './Localization';
import { StageAnnouncement } from './StageAnnouncement';
import { CloudScores, type RunTicket } from './CloudScores';
import { LeaderboardPanel } from './LeaderboardPanel';

export type GameState = 'MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element: ${id}`);
  return node as T;
}

export class Game {
  private readonly cloud = new CloudScores();
  private readonly leaderboard = new LeaderboardPanel(this.cloud);
  private runTicket: RunTicket | null = null;
  private launching = false;
  private guestBest = 0;
  private language: Language = 'th';
  private readonly announcement = new StageAnnouncement();
  private abilityMessage: [string, string] = ['คลิกขวา / WARP · ต้องใช้ 50 พลังงาน (2 คอร์)', 'Right click / WARP · Costs 50 energy (2 cores)'];
  private toastMessage: [string, string] = ['', ''];
  private state: GameState = 'MENU';
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly player: PlayerShip;
  private readonly obstacles: ObstacleManager;
  private readonly normalObstacles = new ObstacleUpdate();
  private readonly phasedObstacles = new ObstacleUpdate();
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
  private lastDamageAmount = 0;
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
  private readonly loop = new FrameLoop(dt => this.frame(dt));
  private readonly joystick = new TouchJoystick();
  private readonly joystickView = element('touch-joystick');
  private readonly joystickKnob = element('joystick-knob');
  private cameraDepth = 15;
  private cameraHeight = 2;
  private portrait = false;
  private contextLost = false;
  private renderWidth = 0;
  private renderHeight = 0;
  private renderRatio = 0;
  private hudElapsed = 0;
  private readonly adaptiveDisplay = new AdaptiveDisplay();
  private readonly touchDisplay = matchMedia('(pointer: coarse)');
  private disposed = false;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private readonly pages: ScreenPages | undefined;

  constructor(pages?: ScreenPages) {
    this.pages = pages;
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
    try { this.guestBest = readBest(window.localStorage, FLIGHT_SCORE_KEY); } catch { this.guestBest = 0; }
    this.best = this.guestBest;
    this.cloud.subscribe(() => this.refreshBest());
    element('menu-best').textContent = this.formatScore(this.best);
    this.ui.best.textContent = this.formatScore(this.best);
    this.bindEvents();
    try { this.language = readLanguage(window.localStorage, navigator.language); }
    catch { this.language = readLanguage(null, navigator.language); }
    this.changeLanguage(this.language);
    this.loop.setVisible(!document.hidden);
    this.resize();
    this.loop.setRunning(true);
  }

  private refreshBest(): void {
    this.best = this.cloud.client ? this.cloud.best : this.guestBest;
    const waiting = this.cloud.status === 'loading' || this.cloud.busy || this.cloud.hasPending;
    element<HTMLButtonElement>('launch').disabled = waiting;
    element<HTMLButtonElement>('retry').disabled = waiting;
    for (const id of ['menu-best', 'hud-best', 'final-best']) element(id).textContent = this.formatScore(this.best);
    const label = document.querySelector('.personal-best .micro-label');
    if (label) label.textContent = this.cloud.client
      ? this.text('คะแนนสูงสุดออนไลน์ของผู้เล่นนี้ · V2', 'THIS PLAYER’S ONLINE BEST · V2')
      : this.text('คะแนนในเครื่อง · V2', 'LOCAL BEST · V2');
  }

  private saveRun(): void {
    const ticket = this.runTicket;
    this.runTicket = null;
    if (ticket) void this.cloud.finishRun(ticket, this.score, this.activeSeconds);
    else if (!this.cloud.client) {
      this.guestBest = Math.max(this.guestBest, Math.floor(this.score));
      try { localStorage.setItem(FLIGHT_SCORE_KEY, String(this.guestBest)); } catch { /* Keep guest best in memory. */ }
    }
    this.refreshBest();
  }

  private text(th: string, en: string): string { return this.language === 'th' ? th : en; }

  private setAbility(th: string, en: string): void {
    this.abilityMessage = [th, en];
    this.ui.abilityStatus.textContent = this.text(th, en);
  }

  private changeLanguage(language: Language): void {
    this.language = language;
    try { saveLanguage(window.localStorage, language); } catch { /* Storage may be disabled. */ }
    this.keys.clear();
    this.releaseFire();
    this.releasePointer();
    applyLanguage(language);
    this.pages?.setLanguage(language);
    this.leaderboard.setLanguage(language);
    this.refreshBest();
    this.updateSoundControls();
    this.updateHud(speedAtTime(this.elapsed));
    this.ui.abilityStatus.textContent = this.text(...this.abilityMessage);
    this.ui.toast.textContent = this.text(...this.toastMessage);
    this.updateReading();
    this.updateSummary();
    this.renderAnnouncement();
  }

  private updateReading(): void {
    const region = journeyAt(this.routeTime);
    const zone = localizedJourneyZone(region.zone, this.language);
    element('reading-region').textContent = `${this.text('ความรู้ระหว่างทาง', 'COSMIC ATLAS')} · ${region.index + 1}/${JOURNEY_ZONES.length} · ${zone.name}`;
    element('reading-title').textContent = zone.subtitle;
    element('reading-fact').textContent = zone.detail;
    if (this.horizon.phase === 'STORM' || this.horizon.phase === 'EXIT') {
      element('reading-title').textContent = this.text('ขอบฟ้าเหตุการณ์และหลุมขาว', 'Event horizons and white holes');
      element('reading-fact').textContent = this.text('ขอบฟ้าเหตุการณ์คือขอบเขตที่แสงไม่สามารถหนีออกจากหลุมดำได้ หลุมขาวยังเป็นแนวคิดทางทฤษฎีที่ไม่พบหลักฐานยืนยัน ฉากพายุ สายฟ้า และการเดินทางเชื่อมหลุมดำกับหลุมขาวในเกมเป็นจินตนาการไซไฟ', 'An event horizon is the boundary beyond which light cannot escape a black hole. White holes remain theoretical, with no confirmed observations. The storm, lightning and travel between black and white holes in this game are science fiction.');
    }
  }

  private updateSummary(): void {
    element('final-time').textContent = `${this.activeSeconds.toFixed(1)} ${this.text('วินาที', 's')}`;
    element('final-cause').textContent = `${this.text('สาเหตุ', 'Cause')}: ${this.text(this.lastDamage, this.lastDamage === 'กระสุนเอเลี่ยน' ? 'Alien projectile' : this.lastDamage === 'ชนยานเอเลี่ยน' ? 'Alien collision' : 'Obstacle collision')} · ${this.text('ความคงทนหมด', 'Hull depleted')}`;
    element('final-tip').textContent = this.combo.best < 3
      ? this.text('เป้าหมายรอบหน้า: ต่อคอมโบให้ถึง 3 ด้วยคอร์หรือเป้าหมายภายใน 5 วินาที', 'Next goal: reach a chain of 3 with cores or targets within 5 seconds')
      : this.text(`เป้าหมายรอบหน้า: ทำคอมโบให้ถึง ${this.combo.best + 1} · Warp ช่วยหนี แต่ไม่ได้โบนัสผ่านสนามแบบสมบูรณ์`, `Next goal: reach a chain of ${this.combo.best + 1} · Warp helps you escape, but forfeits the perfect-field bonus`);
  }

  private renderAnnouncement(): void {
    const notice = element('stage-announcement');
    notice.hidden = this.announcement.remaining <= 0;
    if (notice.hidden) return;
    const region = journeyAt(this.routeTime);
    const text = `${this.text('เข้าสู่', 'ENTERING')} ${String(region.index + 1).padStart(2, '0')} · ${localizedJourneyZone(region.zone, this.language).name}`;
    if (notice.textContent !== text) notice.textContent = text;
    notice.style.opacity = String(Math.min(1, this.announcement.remaining / 0.5));
  }

  private spawnObject(): void {
    if (this.state === 'PLAYING' && this.spawner.spawn(this.player.group.position)) this.audio.fire();
  }

  private readonly clearObstacle = (bounds: THREE.Box3): boolean => {
    const obstacle = this.obstacles.targetIn(bounds, this.clearancePosition);
    const alien = this.visitors.targetIn(bounds, this.alienPosition);
    if (alien && (!obstacle || this.alienPosition.z > this.clearancePosition.z)) {
      this.hitFeedback = 0.18;
      const hit = this.visitors.hit();
      if (hit) {
        this.particles.burst(hit.position, hit.destroyed, hit.color);
        if (hit.destroyed) {
          this.audio.alienDestroyed();
          this.cleared++;
          this.score += 300;
          this.recordSkill();
          this.setAbility('ยานเอเลี่ยนตก +300', 'ALIEN CRAFT DESTROYED +300');
        } else {
          this.audio.impact();
          this.setAbility('ยานเอเลี่ยนเสียหาย · ยิงซ้ำเพื่อทำลาย', 'ALIEN DAMAGED · Keep firing to destroy');
        }
      }
      return true;
    }
    if (!obstacle || !this.obstacles.clearOverlapping(bounds, this.clearancePosition, this.debrisImpact)) return false;
    if (this.debrisImpact.destroyed) {
      this.debris.burst(this.clearancePosition, this.debrisImpact);
      this.audio.shatter(this.debrisImpact.kind);
      this.cleared++;
      this.score += 100;
      this.recordSkill();
      this.setAbility('เคลียร์สิ่งกีดขวาง +100', 'DEBRIS CLEARED +100');
    } else {
      this.audio.impact();
      const health = this.debrisImpact.health ?? 0;
      const maxHealth = this.debrisImpact.maxHealth ?? 1;
      const damage = maxHealth - health;
      const status = damage <= Math.ceil(maxHealth / 3) ? 'แตกร้าวเล็กน้อย' : damage <= Math.ceil(maxHealth * 2 / 3) ? 'แตกร้าวปานกลาง' : 'แตกร้าวมาก';
      const englishStatus = damage <= Math.ceil(maxHealth / 3) ? 'LIGHT CRACKS' : damage <= Math.ceil(maxHealth * 2 / 3) ? 'MODERATE CRACKS' : 'SEVERE CRACKS';
      this.setAbility(`${status} · ${health}/${maxHealth}`, `${englishStatus} · ${health}/${maxHealth}`);
    }
    this.hitFeedback = 0.18;
    return true;
  };

  private recordSkill(): void {
    const bonus = this.combo.record();
    this.score += bonus;
    if (this.combo.count % 3 === 0) {
      this.showFeedback(`คอมโบ ${this.combo.count} · โบนัสทักษะ +${bonus}`, `COMBO ${this.combo.count} · SKILL BONUS +${bonus}`);
      this.audio.pickup(Math.min(8, Math.floor(this.combo.count / 3) + 1));
    }
  }

  private showFeedback(th: string, en: string): void {
    this.toastMessage = [th, en];
    this.ui.toast.textContent = this.text(th, en);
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
    this.announcement.reset();
    element('stage-announcement').hidden = true;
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
      this.setAbility('เริ่มวาร์ป · หนีเอเลี่ยนสำเร็จ', 'WARP ENGAGED · Escaped the raider');
    } else {
      if (this.exploration.warping) this.setAbility('วาร์ปกำลังทำงาน', 'Warp already active');
      else this.setAbility(`พลังงานไม่พอ: ${this.exploration.energy}/50 · เก็บอีก ${Math.ceil((50 - this.exploration.energy) / 25)} คอร์`, `Not enough energy: ${this.exploration.energy}/50 · Collect ${Math.ceil((50 - this.exploration.energy) / 25)} more cores`);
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
    this.audio.horizon(false);
    this.horizonEffects.reset();
    this.setCosmicVisibility(true);
    element('horizon-status').hidden = true;
    element('visitor-warning').hidden = true;
    this.setAbility('คลิกขวา / WARP · ต้องใช้ 50 พลังงาน (2 คอร์)', 'Right click / WARP · Costs 50 energy (2 cores)');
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
    this.loop.setRunning(false);
    this.releaseFire();
    this.keys.clear();
    this.releasePointer();
    this.audio.suspend();
    this.updateReading();
    document.querySelectorAll<HTMLButtonElement>('.topbar [data-language-option]').forEach(button => { button.inert = true; });
    this.ui.pause.hidden = false;
    this.pages?.show('pause-screen');
    this.ui.hud.inert = true;
    this.ui.mute.inert = true;
    this.ui.volume.inert = true;
    element('continue').focus({ preventScroll: true });
  }

  private resume(): void {
    if (this.state !== 'PAUSED' || this.contextLost || document.hidden || this.portrait) return;
    this.resize();
    this.state = 'PLAYING';
    this.loop.setRunning(true);
    this.keys.clear();
    this.ui.pause.hidden = true;
    document.querySelectorAll<HTMLButtonElement>('.topbar [data-language-option]').forEach(button => { button.inert = false; });
    this.ui.hud.inert = false;
    this.ui.mute.inert = false;
    this.ui.volume.inert = false;
    void this.audio.unlock();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private releasePointer(): void {
    const id = this.joystick.pointerId;
    if (id === null) return;
    this.joystick.release(id);
    this.joystickView.hidden = true;
    this.player.stopSteering();
    if (this.viewport.hasPointerCapture(id)) this.viewport.releasePointerCapture(id);
  }

  private exitToMenu(): void {
    if (this.state !== 'PAUSED') return;
    this.saveRun();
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
    this.pages?.show('menu');
    document.querySelectorAll<HTMLButtonElement>('.topbar [data-language-option]').forEach(button => { button.inert = false; });
    this.ui.flash.style.opacity = '0';
    this.ui.toast.classList.remove('visible');
    element('menu-best').textContent = this.formatScore(this.best);
    this.ui.best.textContent = this.formatScore(this.best);
    element('app').classList.remove('playing');
    this.loop.setRunning(true);
    this.resize();
    element('launch').focus({ preventScroll: true });
  }

  private updateSoundControls(): void {
    const muted = this.audio.muted;
    const volume = Math.round(this.audio.volume * 100);
    this.ui.volume.value = String(volume);
    this.ui.volumeValue.value = `${volume}%`;
    this.ui.mute.setAttribute('aria-pressed', String(muted));
    this.ui.mute.setAttribute('aria-label', muted ? this.text('เปิดเสียง', 'Unmute sound') : this.text('ปิดเสียง', 'Mute sound'));
    element('sound-label').textContent = muted || volume === 0 ? this.text('ปิดเสียง', 'SOUND OFF') : this.text('เปิดเสียง', 'SOUND ON');
  }

  private bindEvents(): void {
    const options = { signal: this.events.signal };
    document.querySelectorAll<HTMLButtonElement>('[data-language-option]').forEach(button => {
      button.addEventListener('click', () => this.changeLanguage(button.dataset.languageOption === 'en' ? 'en' : 'th'), options);
    });
    element('launch').addEventListener('click', () => this.start(), options);
    element('retry').addEventListener('click', () => this.start(), options);
    element('pause-button').addEventListener('click', () => this.pause(), options);
    element('read-fact').addEventListener('click', () => { this.pause(); this.pages?.show('pause-screen', 1); }, options);
    element('continue').addEventListener('click', () => this.resume(), options);
    element('exit-flight').addEventListener('click', () => this.exitToMenu(), options);
    this.ui.warpButton.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.state !== 'PLAYING') return;
      event.preventDefault();
      void this.audio.unlock();
      this.warp();
    }, options);
    this.ui.warpButton.addEventListener('click', event => {
      if (event.detail === 0) this.warp();
    }, options);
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
    window.visualViewport?.addEventListener('resize', this.resize, options);
    this.touchDisplay.addEventListener('change', this.resize, options);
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
          const focusable = [...this.ui.pause.querySelectorAll<HTMLElement>('button, select, summary, [tabindex="0"]')]
            .filter(node => node.getClientRects().length > 0 && !node.matches(':disabled') && node.tabIndex >= 0);
          const index = focusable.indexOf(document.activeElement as HTMLElement);
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length]?.focus();
        }
        return;
      }
      if (event.target instanceof HTMLElement && event.target.closest('.page-tabs, .page-navigation, [role="tabpanel"]')) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || (event.target instanceof HTMLElement && event.target.closest('summary, [data-controls-content], #player-panel, #leaderboard'))) return;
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
      this.releasePointer();
      this.releaseFire();
      this.loop.setVisible(!document.hidden && !this.contextLost);
      if (document.hidden) { this.pause(); this.audio.suspend(); }
      else this.restoreViewport();
    }, options);
    window.addEventListener('pageshow', () => this.restoreViewport(), options);
    window.addEventListener('pagehide', () => {
      this.pause();
      this.loop.setVisible(false);
      this.audio.suspend();
    }, options);
    this.viewport.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.pointerType === 'mouse' || this.state !== 'PLAYING') return;
      const rect = this.viewport.getBoundingClientRect();
      if (!this.joystick.begin(event.pointerId, event.clientX, event.clientY, rect.left, rect.top, rect.width, rect.height)) return;
      event.preventDefault();
      this.player.stopSteering();
      this.joystickView.style.left = `${this.joystick.originX}px`;
      this.joystickView.style.top = `${this.joystick.originY}px`;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
      this.joystickView.hidden = false;
      this.viewport.setPointerCapture(event.pointerId);
      void this.audio.unlock();
    }, options);
    this.viewport.addEventListener('pointermove', event => {
      if (this.state !== 'PLAYING') return;
      if (event.pointerType === 'mouse') {
        if (this.joystick.pointerId !== null) return;
        const rect = this.viewport.getBoundingClientRect();
        this.pointerNdc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
        this.pointerRay.setFromCamera(this.pointerNdc, this.camera);
        if (this.pointerRay.ray.intersectPlane(this.flightPlane, this.pointerWorld)) this.player.pointAt(this.pointerWorld.x, this.pointerWorld.y);
        return;
      }
      if (!this.joystick.move(event.pointerId, event.clientX, event.clientY)) return;
      event.preventDefault();
      this.joystickKnob.style.transform = `translate(${this.joystick.knobX}px, ${this.joystick.knobY}px)`;
      if (this.joystick.x === 0 && this.joystick.y === 0) this.player.stopSteering();
    }, options);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.viewport.addEventListener(name, event => {
        if (this.joystick.pointerId === event.pointerId) this.releasePointer();
      }, options);
    }
    this.renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.contextLost = true;
      this.pause();
      this.releasePointer();
      this.releaseFire();
      this.loop.setVisible(false);
      this.audio.suspend();
      const error = element('error');
      error.textContent = this.text('กำลังกู้คืนภาพเกม… หากภาพไม่กลับมาให้โหลดหน้าใหม่', 'Restoring graphics… Reload if the display does not recover.');
      error.hidden = false;
    }, options);
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.composer.reset();
      this.renderWidth = this.renderHeight = this.renderRatio = 0;
      element('error').hidden = true;
      this.restoreViewport();
    }, options);
  }

  private async start(): Promise<void> {
    if (this.state === 'MENU' && this.pages?.enterMenu()) return;
    if (this.contextLost || document.hidden || this.launching || this.cloud.hasPending || this.cloud.status === 'loading' || this.cloud.busy || this.state === 'PLAYING' || this.state === 'PAUSED' || (this.state === 'GAME_OVER' && this.crashTime < 0.7)) return;
    if (this.state === 'MENU') this.pages?.show('menu');
    if (this.state === 'MENU' && !this.leaderboard.prepareRun()) return;
    void this.audio.unlock();
    this.launching = true;
    element('player-panel').inert = true;
    this.runTicket = await this.cloud.startRun();
    this.launching = false;
    element('player-panel').inert = false;
    if (this.disposed) return;
    void this.audio.unlock();
    this.state = 'PLAYING';
    if (document.hidden) queueMicrotask(() => { if (!this.disposed) this.pause(); });
    this.resetRun();
    this.hull.reset();
    this.damageFlash = 0;
    this.resetExploration();
    this.score = 0;
    this.distance = 0;
    this.elapsed = 0;
    this.routeTime = 0;
    this.announcement.update(0, 0);
    this.cores = 0;
    this.crashTime = 0;
    this.toastTime = 0;
    this.keys.clear();
    this.releasePointer();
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
    this.updateSummary();
    this.announcement.reset();
    element('stage-announcement').hidden = true;
    this.resetExploration();
    this.crashTime = 0;
    this.particles.burst(this.player.group.position, true);
    this.player.group.visible = false;
    this.audio.horizon(false);
    this.audio.crash();
    const finalScore = Math.floor(this.score);
    const isRecord = finalScore > this.best;
    this.saveRun();
    element('final-score').textContent = this.formatScore(finalScore);
    element('final-best').textContent = this.formatScore(this.best);
    element('final-distance').textContent = `${formatLightYears(this.distance)} LY`;
    element('new-record').hidden = !isRecord || !!this.cloud.client;
    this.ui.best.textContent = this.formatScore(this.best);
    this.releasePointer();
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

  private restoreViewport(): void {
    if (this.disposed || document.hidden || this.contextLost) return;
    this.resize();
    this.loop.setVisible(true);
    this.loop.invalidate();
  }

  private readonly resize = (): void => {
    if (this.disposed || document.hidden || this.contextLost) return;
    const width = this.viewport.clientWidth;
    const height = this.viewport.clientHeight;
    // App switching can temporarily report a zero-sized visual viewport.
    if (width < 2 || height < 2) return;
    const sizeChanged = width !== this.renderWidth || height !== this.renderHeight;
    if (sizeChanged) this.releasePointer();
    this.camera.aspect = width / height;
    const view = flightView(this.touchDisplay.matches, this.camera.aspect);
    this.obstacles.setMobileVisuals(this.touchDisplay.matches);
    const menu = this.state === 'MENU';
    this.camera.fov = menu ? 52 : view.fov;
    this.cameraDepth = menu ? (width <= 700 ? 22 : 15) : view.depth;
    this.cameraHeight = menu ? 2 : view.height;
    this.renderer.toneMappingExposure = this.touchDisplay.matches ? 1.4 : 1.3;
    this.bloom.strength = this.touchDisplay.matches ? 0.38 : 0.34;
    this.camera.position.set(0, this.cameraHeight, this.cameraDepth);
    this.camera.lookAt(0, 0, -12);
    this.camera.updateProjectionMatrix();
    const profile = displayProfile(this.touchDisplay.matches, width, height, window.devicePixelRatio);
    element('app').classList.toggle('touch-device', this.touchDisplay.matches);
    if (profile.portrait !== this.portrait) {
      this.releasePointer();
      this.releaseFire();
      if (profile.portrait) this.pause();
      this.portrait = profile.portrait;
    }
    const ratio = profile.pixelRatio * (this.touchDisplay.matches ? this.adaptiveDisplay.scale : 1);
    if (sizeChanged || ratio !== this.renderRatio) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(width, height);
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(width, height);
      this.bloom.setSize(width * Math.min(ratio, profile.bloomRatio), height * Math.min(ratio, profile.bloomRatio));
      this.renderWidth = width;
      this.renderHeight = height;
      this.renderRatio = ratio;
    }
    this.loop.invalidate();
  };

  private readonly frame = (dt: number): void => {
    if (this.disposed || document.hidden || this.contextLost) return;
    if (this.state === 'PAUSED') {
      this.composer.render();
      return;
    }
    this.camera.position.set(0, this.cameraHeight, this.cameraDepth);
    if (this.state === 'MENU') {
      this.cosmos.update(this.reducedMotion ? 0 : dt, 0, true);
      this.player.update(dt, true, this.viewport.clientWidth <= 700);
      this.stars.update(dt, this.reducedMotion ? 1 : 5);
      this.obstacles.update(dt * 0.35, 8, null, false, true, this.normalObstacles);
    } else if (this.state === 'PLAYING') {
      if (this.touchDisplay.matches && this.adaptiveDisplay.update(dt)) this.resize();
      this.activeSeconds += dt;
      this.importantToast = Math.max(0, this.importantToast - dt);
      this.hitFeedback = Math.max(0, this.hitFeedback - dt);
      this.combo.update(dt, this.director.resting);
      this.director.setStage(journeyAt(this.routeTime).zone.name);
      const field = this.director.update(dt, this.horizon.phase !== 'DORMANT' || this.visitors.approaching, this.obstacles.hazardsRemain);
      this.obstacles.setEncounter(this.director.spawnMode, this.director.corridorX, this.director.pattern, this.director.patternSeed);
      if (field.completed) {
        const bonus = field.clean ? 500 : 200;
        this.score += bonus;
        this.showFeedback(`${field.clean ? 'ผ่านสมบูรณ์' : 'ผ่านสนามแล้ว'} +${bonus} · พักเก็บพลังงาน`, `${field.clean ? 'PERFECT FIELD' : 'FIELD COMPLETE'} +${bonus} · Collect energy`);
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
      this.player.steer(
        THREE.MathUtils.clamp(horizontal + this.joystick.x, -1, 1),
        THREE.MathUtils.clamp(vertical + this.joystick.y, -1, 1), dt,
      );
      this.player.setWarp(this.exploration.warping);
      const transit = this.horizon.update(dt, speed, this.player.group.position, journeyAt(this.routeTime).index, JOURNEY_ZONES.length, !this.director.exclusive && !this.visitors.approaching);
      this.player.drag(this.horizon.pull.x, this.horizon.pull.y);
      this.audio.horizon(this.horizon.phase === 'STORM');
      if (transit.entered) this.audio.warp();
      if (transit.destination !== null) {
        this.routeTime = transit.destination * ZONE_SECONDS;
        this.cosmos.reset();
        this.audio.pickup(3);
      }
      this.obstacles.setStage(journeyAt(this.routeTime).zone.name);
      const stageChanged = this.announcement.update(Math.floor(this.routeTime / ZONE_SECONDS), dt);
      if (stageChanged) {
        const notice = element('stage-announcement');
        notice.classList.remove('arriving');
        void notice.offsetWidth;
        notice.classList.add('arriving');
      }
      this.renderAnnouncement();
      this.setCosmicVisibility(this.horizon.phase !== 'STORM');
      this.horizonEffects.update(dt, this.horizon.phase, this.horizon.position, this.horizon.progress);
      element('horizon-status').hidden = this.horizon.phase === 'DORMANT';
      this.player.update(dt, false, false);
      this.stars.update(dt, speed);
      this.debris.update(dt, speed);
      this.nebula.update(dt, speed, this.player.group.position);
      this.spawner.update(dt, speed * dt, this.clearObstacle);
      if (dt > 0 && (this.keys.has('Space') || this.firePointer !== null)) this.spawnObject();
      this.warpPosition.copy(this.previousPosition).lerp(this.player.group.position, dt > 0 ? step.warpSeconds / dt : 0);
      const phased = this.obstacles.update(step.warpSeconds, baseSpeed * WARP_FACTOR, this.warpPosition, true, true, this.phasedObstacles);
      const normal = this.obstacles.update(step.normalSeconds, baseSpeed, this.player.group.position, false, !this.hull.invulnerable, this.normalObstacles);
      this.visitors.update(step.warpSeconds, baseSpeed * WARP_FACTOR, this.warpPosition, true);
      const encounter = this.visitors.update(step.normalSeconds, baseSpeed, this.player.group.position, false, !this.director.exclusive && this.horizon.phase === 'DORMANT');
      if (step.warpSeconds > 0) this.director.forfeitClean();
      if (encounter.fired) this.audio.alienFire();
      element('visitor-warning').hidden = !this.visitors.approaching;
      const damage = normal.crashed || encounter.collided ? 40 : encounter.shotHit ? 20 : 0;
      const damaged = this.hull.damage(damage);
      if (damaged) {
        this.combo.break();
        this.director.forfeitClean();
        this.lastDamage = normal.crashed ? 'ชนสิ่งกีดขวาง' : encounter.collided ? 'ชนยานเอเลี่ยน' : 'กระสุนเอเลี่ยน';
        this.showFeedback(`ความคงทน −${damage} · คอมโบเริ่มใหม่`, `HULL −${damage} · COMBO RESET`);
        this.damageFlash = 0.25;
        this.lastDamageAmount = damage;
        if (this.hull.value > 0) this.audio.impact();
      }
      const elapsed = this.reducedMotion ? 0 : dt;
      this.explorationEffects.update(elapsed, this.exploration.warping, this.player.group.position);
      if (wasWarping && !this.exploration.warping) this.setAbility('สิ้นสุดวาร์ป · กลับมาชนได้ตามปกติ', 'WARP COMPLETE · COLLISIONS RESTORED');
      this.cosmos.update(this.reducedMotion ? 0 : dt, this.routeTime, false);
      this.score += speed * dt * multiplierFor(this.cores) * 0.6;
      for (let i = 0; i < phased.pickups.length + normal.pickups.length; i++) {
        const position = i < phased.pickups.length ? phased.pickups[i]! : normal.pickups[i - phased.pickups.length]!;
        this.cores++;
        this.exploration.collect();
        const multiplier = multiplierFor(this.cores);
        this.score += 100 * multiplier;
        if (!damaged) this.recordSkill();
        this.particles.burst(position);
        this.audio.pickup(multiplier);
        if (this.importantToast === 0) {
          this.toastMessage = [`เก็บพลังงาน +${100 * multiplier}`, `ENERGY CAPTURED +${100 * multiplier}`];
          this.ui.toast.textContent = this.text(...this.toastMessage);
          this.toastTime = 1.2;
        }
      }
      if (!damaged && !this.hull.invulnerable) {
        for (let i = 0; i < normal.nearMisses; i++) {
          this.nearMisses++;
          this.score += 50;
          this.showFeedback('หลบเฉียด +50', 'NEAR MISS +50');
          this.recordSkill();
        }
      }
      this.toastTime = Math.max(0, this.toastTime - dt);
      this.ui.toast.classList.toggle('visible', this.toastTime > 0);
      this.particles.update(dt);
      this.audio.thrust(true, speed);
      this.hudElapsed += dt;
      if (this.hudElapsed >= 0.1 || dt === 0 || damaged) {
        this.hudElapsed = 0;
        this.updateHud(speed);
      }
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
        this.pages?.show('game-over');
        this.ui.hud.hidden = true;
        element('retry').focus({ preventScroll: true });
      }
    }
    this.composer.render();
  };

  private updateHud(speed: number): void {
    this.ui.combo.textContent = this.combo.count > 0 ? `${this.combo.count} ${this.text('คอมโบ', 'CHAIN')}` : this.text('เริ่มต่อคอมโบ', 'BUILD A CHAIN');
    this.ui.comboPanel.classList.toggle('hot', this.combo.count >= 6);
    this.ui.comboTime.value = this.combo.remaining / COMBO_SECONDS;
    const phase = this.director.phase;
    this.ui.fieldNotice.hidden = phase === 'CRUISE';
    this.ui.fieldNotice.dataset.phase = phase;
    const fieldName = `${localizedJourneyZone(journeyAt(this.routeTime).zone, this.language).name} · ${this.text('สนามสิ่งกีดขวาง', 'DEBRIS FIELD')}`;
    const fieldHint = this.text('วัตถุตามบริเวณที่บิน · ตามคอร์ผ่านช่องว่าง', 'Regional debris · Follow cores through gaps');
    const fieldMessage = phase === 'WARNING'
      ? `◇ ${fieldName} · ${fieldHint} · ${this.director.remaining > 0 ? `${this.text('เตรียม', 'Ready in')} ${Math.ceil(this.director.remaining)}s` : this.text('รอทางโล่ง', 'Waiting for clear space')}`
      : phase === 'RECOVERY' ? `✓ ${this.text('พัก', 'RECOVERY')} ${Math.ceil(this.director.remaining)}s · ${this.text('เก็บคอร์ · พักเวลาคอมโบ', 'Collect cores · Chain timer paused')}`
      : `◇ ${fieldName} · ${this.text('ตามคอร์ผ่านช่องว่าง', 'Follow cores through gaps')} · ${phase === 'CLEARING' ? this.text('แนวสุดท้าย', 'Last wave') : `${Math.ceil(this.director.remaining)}s`} · ${this.text('ไม่โดน/ไม่ Warp รับโบนัสเพิ่ม', 'No hits / no Warp for bonus')}`;
    if (this.ui.fieldNotice.textContent !== fieldMessage) this.ui.fieldNotice.textContent = fieldMessage;
    this.ui.score.textContent = this.formatScore(Math.floor(this.score));
    const journey = journeyAt(this.routeTime);
    this.ui.hull.value = this.hull.value;
    this.ui.hullValue.textContent = `${this.hull.value}/100`;
    this.ui.hullPanel.classList.toggle('critical', this.hull.value <= 20);
    this.ui.hullPanel.classList.toggle('protected', this.hull.invulnerable);
    this.ui.hullStatus.textContent = this.hull.invulnerable
      ? this.text(`ยานเสียความคงทน −${this.lastDamageAmount} · ป้องกันซ้ำ 1 วินาที`, `Hull −${this.lastDamageAmount} · Protected for 1 second`)
      : this.text('กระสุน −20 · ชน −40 · ไม่ฟื้นเอง', 'Shots −20 · Collisions −40 · No regeneration');
    const alienStatus = `◇ ${localizeStatus(this.visitors.attackStatus, this.language)}`;
    if (this.ui.alienStatus.textContent !== alienStatus) this.ui.alienStatus.textContent = alienStatus;
    const alienHull = this.visitors.hullRemaining > 0 ? `${this.text('ความคงทน', 'HULL')} ${this.visitors.hullRemaining}/${this.visitors.maxHull}` : '';
    if (this.ui.alienHull.textContent !== alienHull) this.ui.alienHull.textContent = alienHull;
    const horizonNotice = element('horizon-status');
    horizonNotice.textContent = this.horizon.phase === 'APPROACH'
      ? this.text('หลุมดำใกล้เส้นทาง · เข้าใกล้จะถูกดึงดูด · หลบได้', 'Black hole nearby · Gravity pulls at close range · Dodge it')
      : this.horizon.phase === 'STORM'
        ? this.text(`พายุขอบฟ้าเหตุการณ์ ${(8 * (1 - this.horizon.progress)).toFixed(1)}s · ยังต้องหลบสิ่งกีดขวาง · ฉากไซไฟ`, `Horizon storm ${(8 * (1 - this.horizon.progress)).toFixed(1)}s · Keep dodging · Sci-fi scene`)
        : this.text('ออกทางหลุมขาว → ด่านสุ่ม · การเดินทางสมมติ', 'White-hole exit → Random region · Fictional travel');
    this.ui.energy.value = this.exploration.energy;
    this.ui.energyLabel.textContent = `${this.exploration.energy}/100`;
    this.ui.warpButton.setAttribute('aria-disabled', String(this.exploration.warping || this.exploration.energy < 50));
    const warpLabel = this.exploration.warping ? `${this.text('กำลังวาร์ป', 'PHASING')} ${this.exploration.warpRemaining.toFixed(1)}s` : this.exploration.energy < 50 ? `WARP · ${this.text('พลังงาน', 'ENERGY')} ${this.exploration.energy}/50` : this.text('WARP พร้อม · คลิกขวา', 'WARP READY · Right click');
    this.ui.warpButton.setAttribute('aria-label', warpLabel);
    this.ui.warpButton.textContent = this.touchDisplay.matches
      ? `WARP\n${this.exploration.warping ? `${this.exploration.warpRemaining.toFixed(1)}s` : this.exploration.energy < 50 ? `${this.exploration.energy}/50` : this.text('พร้อม', 'READY')}`
      : warpLabel;
    this.ui.fireButton.textContent = this.touchDisplay.matches ? this.text('ยิง\nFIRE', 'HOLD\nFIRE') : this.text('ยิงค้าง · FIRE', 'HOLD FIRE');
    this.ui.speed.textContent = formatWarpSpeed(journey.speedLy * (this.exploration.warping ? WARP_FACTOR : 1));
    this.ui.distance.textContent = formatLightYears(this.distance);
    element('distance-au').textContent = this.distance < 0.1 ? `${(this.distance * LY_IN_AU).toFixed(2)} AU` : this.text('ไฮเปอร์ไดรฟ์สมมติ', 'CINEMATIC HYPERDRIVE');
    this.ui.multiplier.textContent = `×${multiplierFor(this.cores)} ${this.text('ตัวคูณ', 'MULTIPLIER')}`;
    const zone = localizedJourneyZone(journey.zone, this.language);
    this.ui.zone.textContent = zone.name;
    element('zone-counter').textContent = `${this.text('แผนที่จักรวาล', 'COSMIC ATLAS')} / ${String(journey.index + 1).padStart(2, '0')} / ${JOURNEY_ZONES.length}`;
    this.ui.subtitle.textContent = zone.subtitle;
    this.ui.detail.textContent = zone.detail;
    element('route-note').textContent = localizedRouteNote(this.language);
    this.ui.progress.value = journey.progress;
    element('sector').textContent = `${this.text('บิน', 'FLIGHT')} ${Math.round(speed * 10)} · ${this.text('ESC เพื่อพัก', 'ESC TO PAUSE')}`;
  }

  private formatScore(score: number): string { return String(score).padStart(6, '0'); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseFire();
    this.releasePointer();
    this.loop.dispose();
    this.events.abort();
    this.leaderboard.dispose();
    this.cloud.dispose();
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
