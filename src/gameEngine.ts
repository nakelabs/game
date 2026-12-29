import {
  Obstacle,
  ObstacleType,
  PowerUpItem,
  PowerUpType,
  CollectibleItem,
  RoadHazard,
  LandmarkGate,
  VipConvoyState,
  BossDanfoState,
  DeliveryMissionState,
  SpeechBubble,
  LaneIndex,
  PlayerState,
  SpeedLine,
  RainDrop,
  FloatingCallout,
  ExhaustParticle,
  GameHUDData,
  LoadedAssets,
  PlayerSaveData,
} from './types';
import { BIKE_SKINS, loadPlayerSave, savePlayerSave } from './storage';

// Internal logical resolution (16:9 HD)
export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 720;

// Road geometry in logical pixels
export const ROAD_CENTER_X = LOGICAL_WIDTH / 2;
export const ROAD_WIDTH = 560;
export const ROAD_LEFT = ROAD_CENTER_X - ROAD_WIDTH / 2;
export const ROAD_RIGHT = ROAD_CENTER_X + ROAD_WIDTH / 2;
export const LANE_WIDTH = ROAD_WIDTH / 3;

export const LANE_CENTERS: [number, number, number] = [
  ROAD_LEFT + LANE_WIDTH * 0.5,
  ROAD_LEFT + LANE_WIDTH * 1.5,
  ROAD_LEFT + LANE_WIDTH * 2.5,
];

const DANFO_SLOGANS = [
  'VI - LEKKI',
  'NO TIME',
  'OSHA PRA',
  'CMS - ECO',
  'GOD DEY',
  '3RD MAINLAND',
  'AGBERO KING',
];

const KEKE_SLOGANS = ['EXPRESS', 'SHARP GUY', 'ONE CHANCE', 'NO WAHALA'];

const PIDGIN_SLANGS = [
  'E CHOKE!',
  'NO GREE FOR ANYBODY!',
  'OSHEY CHAIRMAN!',
  'OWA O! ENTER WITH CHANGE!',
  'WETIN DEY TRANSPORTER!',
  'CLEAR ROAD FOR OKADA!',
  'SHARP DISPATCH!',
  'LAGOS NO DEY CARRY LAST!',
];

const BOSS_TAUNTS = [
  'I BE AGBERO CHAIRMAN! COMOT!',
  'TAKE CRATE! NO PASS ME!',
  '3RD MAINLAND NA MY OFFICE!',
  'YOU THINK SAY YOUR OKADA FAST?!',
];

const DELIVERY_CONTRACTS = [
  {
    title: 'Hot Jollof Pack',
    pickupName: 'Mama Put Ojuelegba',
    destination: 'Yaba Tech Hub',
    senderName: 'Iya Basira',
    reward: 550,
  },
  {
    title: 'Express Phone Box',
    pickupName: 'Computer Village',
    destination: 'Obalende Park',
    senderName: 'Chidi Gadgets',
    reward: 700,
  },
  {
    title: 'Suya & Chilled Drinks',
    pickupName: 'Mallam Musa Grill',
    destination: 'Surulere Estate',
    senderName: 'Mallam Musa',
    reward: 600,
  },
  {
    title: 'Urgent Legal Docs',
    pickupName: 'Marina Chambers',
    destination: 'VI Eko Tower',
    senderName: 'Barrister Tunde',
    reward: 950,
  },
  {
    title: 'Ankara Fashion Bag',
    pickupName: 'Balogun Market',
    destination: 'Lekki Phase 1 Gate',
    senderName: 'Alhaja Kemi',
    reward: 850,
  },
];

const STAGES = [
  {
    index: 1,
    name: 'OJUELEGBA • LAGOS MAINLAND',
    checkpointTitle: 'OBALENDE LAGOON CAUSEWAY',
    checkpointSub: 'STAGE 1 CLEARED! +₦750 CONTRACT BONUS',
  },
  {
    index: 2,
    name: 'OBALENDE • LAGOON CAUSEWAY',
    checkpointTitle: 'VICTORIA ISLAND NIGHT MARKET',
    checkpointSub: 'STAGE 2 CLEARED! +₦1,200 CONTRACT BONUS',
  },
  {
    index: 3,
    name: 'VICTORIA ISLAND NIGHT RUSH',
    checkpointTitle: 'EKO ATLANTIC VIP TERMINAL',
    checkpointSub: 'STAGE 3 CLEARED! +₦2,000 VIP BONUS',
  },
];

// Synthesized Web Audio sound effects + Continuous Engine Audio & Procedural Afrobeats Synth Groove
class SoundFX {
  private ctx: AudioContext | null = null;
  public isMuted = false;

  // Continuous 2-Stroke Okada Engine Oscillator Nodes
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private isEngineRunning = false;

  // Procedural Lagos Afrobeats / Percussion Synth Sequencer
  private beatAccum = 0;
  private beatStep = 0;

  private getContext(): AudioContext | null {
    if (this.isMuted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => { });
    }
    return this.ctx;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this.stopContinuousAudio();
    }
    return this.isMuted;
  }

  public startContinuousAudio() {
    if (this.isMuted || this.isEngineRunning) return;
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(58, ctx.currentTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, ctx.currentTime);

      gain.gain.setValueAtTime(0.028, ctx.currentTime);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      this.engineOsc = osc;
      this.engineGain = gain;
      this.isEngineRunning = true;
    } catch {
      // Ignore
    }
  }

  public stopContinuousAudio() {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // Ignore
      }
      this.engineOsc = null;
    }
    this.engineGain = null;
    this.isEngineRunning = false;
  }

  /**
   * Updates continuous Okada engine RPM pitch & drives the 122 BPM Lagos Afrobeats Percussion Synth Groove
   */
  public updateEngineAndGroove(
    dt: number,
    speedKmh: number,
    isBoosting: boolean,
    isWheelie: boolean
  ) {
    if (this.isMuted) return;
    if (!this.isEngineRunning) {
      this.startContinuousAudio();
    }
    const ctx = this.getContext();
    if (!ctx) return;

    // 1. Modulate 2-Stroke Okada Engine Pitch (with simulated 4-speed gearbox shifts)
    if (this.engineOsc && this.engineGain) {
      const gearMod = ((speedKmh - 70) % 28) / 28;
      const baseHz = 52 + (speedKmh - 70) * 0.48 + gearMod * 18;
      const targetHz = baseHz * (isBoosting ? 1.38 : 1) * (isWheelie ? 1.15 : 1);
      this.engineOsc.frequency.setTargetAtTime(targetHz, ctx.currentTime, 0.06);
      this.engineGain.gain.setTargetAtTime(
        isBoosting ? 0.042 : 0.026,
        ctx.currentTime,
        0.08
      );
    }

    // 2. Procedural 122 BPM Afrobeats / Lagos Clavé Percussion Sequencer (16th note = ~0.122s)
    const stepInterval = isBoosting ? 0.105 : 0.122;
    this.beatAccum += dt;
    if (this.beatAccum >= stepInterval) {
      this.beatAccum -= stepInterval;
      this.triggerAfrobeatStep(ctx, this.beatStep % 16, speedKmh > 125 || isBoosting);
      this.beatStep = (this.beatStep + 1) % 16;
    }
  }

  private triggerAfrobeatStep(ctx: AudioContext, step: number, highIntensity: boolean) {
    try {
      const now = ctx.currentTime;
      // Four-on-the-floor syncopated Lagos Kick (steps 0, 3, 6, 8, 12)
      if (step === 0 || step === 3 || step === 8 || step === 12) {
        const kick = ctx.createOscillator();
        const kGain = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, now);
        kick.frequency.exponentialRampToValueAtTime(36, now + 0.09);
        kGain.gain.setValueAtTime(0.065, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        kick.connect(kGain);
        kGain.connect(ctx.destination);
        kick.start(now);
        kick.stop(now + 0.09);
      }

      // Afrobeats Woodblock / Rim Clavé Pattern (steps 2, 5, 9, 12, 14)
      if (step === 2 || step === 5 || step === 9 || step === 14) {
        const rim = ctx.createOscillator();
        const rGain = ctx.createGain();
        rim.type = 'triangle';
        rim.frequency.setValueAtTime(step === 9 ? 920 : 740, now);
        rGain.gain.setValueAtTime(0.025, now);
        rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        rim.connect(rGain);
        rGain.connect(ctx.destination);
        rim.start(now);
        rim.stop(now + 0.035);
      }

      // Syncopated Log-Drum / Sub Bass Pluck during Rush Hour
      if (highIntensity && (step === 0 || step === 6 || step === 10 || step === 14)) {
        const bassNotes = [110, 130.81, 146.83, 164.81];
        const freq = bassNotes[(step / 2) % bassNotes.length];
        const bass = ctx.createOscillator();
        const bGain = ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(freq, now);
        bGain.gain.setValueAtTime(0.038, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        bass.connect(bGain);
        bGain.connect(ctx.destination);
        bass.start(now);
        bass.stop(now + 0.1);
      }
    } catch {
      // Ignore
    }
  }

  playSirenWail() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(580, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(960, ctx.currentTime + 0.18);
      osc.frequency.linearRampToValueAtTime(580, ctx.currentTime + 0.36);

      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Ignore
    }
  }

  playSwerve() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(290, ctx.currentTime + 0.09);

      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch {
      // Ignore
    }
  }

  playNearMiss() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.16);

      gain.gain.setValueAtTime(0.11, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch {
      // Ignore
    }
  }

  // Authentic Lagos Danfo Dual-Tone Air Horn ("PA-PAA!")
  playDanfoHorn() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      for (const freq of [370, 466]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(0.07, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
      }
    } catch {
      // Ignore
    }
  }

  // Player Agbero Air-Horn Shockwave Blast
  playAgberoHornBlast() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      for (const freq of [293.66, 440, 587.33]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.08, ctx.currentTime + 0.34);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.36);
      }
    } catch {
      // Ignore
    }
  }

  playCoinPickup(isParcel = false) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = isParcel ? 660 : 880;
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      osc.frequency.setValueAtTime(baseFreq * 1.25, ctx.currentTime + 0.05);

      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
    } catch {
      // Ignore
    }
  }

  playPotholeJolt() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {
      // Ignore
    }
  }

  playPowerUp(type: PowerUpType) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'BOOSTER' ? 'sawtooth' : 'sine';
      if (type === 'BOOSTER') {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.28);
      } else if (type === 'MAGNET') {
        osc.frequency.setValueAtTime(400, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(760, ctx.currentTime + 0.24);
      } else {
        osc.frequency.setValueAtTime(340, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(680, ctx.currentTime + 0.22);
      }

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch {
      // Ignore
    }
  }

  playSmash() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(190, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.22);

      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch {
      // Ignore
    }
  }

  playCheckpointFanfare() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const start = ctx.currentTime + idx * 0.08;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.14, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {
      // Ignore
    }
  }

  playCrash() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.35);

      gain.gain.setValueAtTime(0.28, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // Ignore
    }
  }
}

export const soundFX = new SoundFX();

export class AgberoGameEngine {
  public player: PlayerState;
  public saveData: PlayerSaveData;
  public obstacles: Obstacle[] = [];
  public powerUps: PowerUpItem[] = [];
  public collectibles: CollectibleItem[] = [];
  public hazards: RoadHazard[] = [];
  public landmarks: LandmarkGate[] = [];
  public speedLines: SpeedLine[] = [];
  public rainDrops: RainDrop[] = [];
  public callouts: FloatingCallout[] = [];
  public speechBubbles: SpeechBubble[] = [];
  public exhaustParticles: ExhaustParticle[] = [];
  public skidMarks: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }> = [];
  public bikeGhostTrail: Array<{ x: number; y: number; tilt: number; alpha: number }> = [];
  public cameraZoom = 1.0; // Smoothly zooms out slightly during Nitro / 145+ km/h

  // 1. Authentic Lagos Boss Encounters & Emergency Events
  public vipConvoy: VipConvoyState = {
    active: false,
    lane: 1,
    warningTimer: 0,
    y: LOGICAL_HEIGHT + 240,
    sirenPhase: 0,
  };
  public bossDanfo: BossDanfoState = {
    active: false,
    lane: 1,
    targetLane: 1,
    x: LANE_CENTERS[1],
    y: -250,
    timeRemaining: 0,
    throwTimer: 0,
    moveTimer: 0,
    tauntText: BOSS_TAUNTS[0],
  };
  private nextVipConvoyMilestone = 1350; // Triggers every ~1,400m
  private nextBossMilestone = 2200; // Triggers before stage checkpoints
  private nextSpeechId = 1;
  private pidginBubbleCooldown = 4.5;

  // Input Buffering & Smooth Brake Control
  private bufferedLaneDir: -1 | 0 | 1 = 0;
  private bufferedLaneTimer = 0;
  private brakeSpeedFactor = 1.0;

  // Live Interactive Dispatch System (OFFER -> Accept/Reject -> PICKUP from NPC -> DROPOFF)
  public mission: DeliveryMissionState = {
    active: false,
    phase: 'IDLE',
    title: DELIVERY_CONTRACTS[0].title,
    pickupName: DELIVERY_CONTRACTS[0].pickupName,
    destination: DELIVERY_CONTRACTS[0].destination,
    senderName: DELIVERY_CONTRACTS[0].senderName,
    pickupLane: 2,
    dropoffLane: 0,
    targetLane: 2,
    pickupDistanceM: 320,
    dropoffDistanceM: 820,
    targetDistanceM: 320,
    rewardNaira: DELIVERY_CONTRACTS[0].reward,
    offerTimeRemaining: 0,
    cooldownTimer: 2.2,
    dropZoneY: null,
    handedOff: false,
    completed: false,
    interactionType: 'NONE',
    interactionProgress: 0,
  };
  private missionCount = 0;
  public deliveriesCompleted = 0;
  public blackoutsSurvived = 0;

  public roadScrollOffset = 0;
  public barrierScrollOffset = 0;
  public asphaltGrainOffset = 0;
  public sceneryScrollOffset = 0;

  // Gameplay progression & Multi-Stage Lagos Route
  public baseScrollSpeed = 420; // Comfortable, forgiving starting speed (pixels per second)
  public maxScrollSpeed = 980; // Controlled, smooth Rush Hour top speed
  public currentScrollSpeed = 420;
  public elapsedTime = 0;
  public difficultyLevel = 1; // 1 to 10 progressive difficulty tier
  public stageIndex = 1; // 1: 3rd Mainland, 2: Eko Bridge, 3: Lekki-Ikoyi Monsoon
  public stageDistanceLeg = 2500; // Every 2,500m transitions to the next Lagos Bridge stage
  public nextStageMilestone = 2500;

  // Power-Up, Horn Blast & Combo Mechanics
  public hasShield = false;
  public shieldTimeRemaining = 0;
  public boosterTimeRemaining = 0;
  public magnetTimeRemaining = 0;
  public hornCharge = 100; // Starts at 100% ready to use! Recharges over time & near-misses
  public hornShockwaveRadius = 0;
  public hornShockwaveAlpha = 0;
  public comboMultiplier = 1;
  private comboResetTimer = 0;

  // HUD metrics
  public distanceTraveled = 0;
  public cashEarned = 200; // Realistic Lagos dispatch base flag-fall fare ₦200
  public nearMissCount = 0;
  public isNewRecord = false;

  // Spawning & Smart Vehicle Positioning
  private nextObstacleId = 1;
  private nextPowerUpId = 1;
  private nextCollectibleId = 1;
  private nextHazardId = 1;
  private nextCalloutId = 1;
  private distanceSinceLastWave = 360;
  private distanceSinceLastPowerUp = 150;
  private distanceSinceLastCollectible = 0;
  private distanceSinceLastHazard = 0;
  private nextPowerUpThreshold = 2300;
  private currentWaveSpacing = 760;
  private lastOpenLane: LaneIndex = 1;
  public gracePeriodSeconds = 1.5;

  // Crash, Revive & Shake states
  public isGameOver = false;
  public isVictory = false;
  public hasRevivedThisRun = false;
  public readonly reviveCost = 150;
  public shakeTimeRemaining = 0;
  public shakeIntensity = 0;
  public crashFlashAlpha = 0;
  public impactX = 0;
  public impactY = 0;
  public roadCurve = 0; // Smooth -1..1 horizontal 3D highway bend
  public roadCrest = 0; // Smooth -1..1 vertical 3D bridge arch/elevation

  private assets: LoadedAssets = {
    playerBike: null,
    danfo: null,
    keke: null,
    barricade: null,
  };

  private onHUDUpdate: (hud: GameHUDData) => void;
  private lastHudSyncTime = 0;

  // AAA Next-Gen 2.5D Graphics State: Cached Procedural Micro-Aggregate Asphalt Pattern & Dynamic Camera Sway
  private asphaltPattern: CanvasPattern | null = null;
  private cameraBankAngle = 0;
  private cameraParallaxX = 0;

  constructor(onHUDUpdate: (hud: GameHUDData) => void, initialGracePeriodMs = 1500) {
    this.onHUDUpdate = onHUDUpdate;
    this.gracePeriodSeconds = initialGracePeriodMs / 1000;
    this.saveData = loadPlayerSave();
    this.player = this.createInitialPlayer();
    this.initSpeedLines();
    this.initRainDrops();
    this.initProceduralAsphaltPattern();
    this.loadOptionalAssets();
  }

  /**
   * Generates a high-frequency procedural asphalt aggregate & bitumin tar-speckle tile pattern once
   * so the road surface looks like a real next-gen game material at 60fps.
   */
  private initProceduralAsphaltPattern() {
    if (typeof document === 'undefined') return;
    try {
      const tile = document.createElement('canvas');
      tile.width = 128;
      tile.height = 128;
      const tctx = tile.getContext('2d');
      if (!tctx) return;

      tctx.fillStyle = '#211E29';
      tctx.fillRect(0, 0, 128, 128);

      // Micro-stone aggregate & dark bitumen flecks
      for (let i = 0; i < 420; i++) {
        const px = Math.random() * 128;
        const py = Math.random() * 128;
        const isLight = Math.random() > 0.55;
        tctx.fillStyle = isLight
          ? 'rgba(255, 248, 230, 0.055)'
          : 'rgba(8, 7, 12, 0.22)';
        tctx.fillRect(px, py, isLight ? 1.5 : 2, isLight ? 2 : 3);
      }

      // Fine vertical tire-polish micro-grooves
      tctx.strokeStyle = 'rgba(255, 200, 110, 0.03)';
      tctx.lineWidth = 1;
      for (let gx = 4; gx < 128; gx += 12) {
        tctx.beginPath();
        tctx.moveTo(gx, 0);
        tctx.lineTo(gx, 128);
        tctx.stroke();
      }

      this.asphaltPattern = tctx.createPattern(tile, 'repeat');
    } catch {
      this.asphaltPattern = null;
    }
  }

  public reloadSaveData() {
    this.saveData = loadPlayerSave();
    this.syncHUD(true);
  }

  private createInitialPlayer(): PlayerState {
    return {
      currentLane: 1,
      x: LANE_CENTERS[1],
      vx: 0,
      targetX: LANE_CENTERS[1],
      // Aligned at ~78% from top of the viewport to match the final rear-view frame of story.mp4
      y: Math.round(LOGICAL_HEIGHT * 0.78),
      width: 68,
      height: 124,
      tiltAngle: 0,
      bobPhase: 0,
      wobbleTimer: 0,
      isWheelie: false,
      isBraking: false,
      wheelieTime: 0,
      slipstreamProgress: 0,
      slipstreamBoostTimer: 0,
    };
  }

  private initSpeedLines() {
    this.speedLines = [];
    for (let i = 0; i < 28; i++) {
      const isLeft = i % 2 === 0;
      const x = isLeft
        ? Math.random() * (ROAD_LEFT - 50) + 15
        : ROAD_RIGHT + 50 + Math.random() * (LOGICAL_WIDTH - ROAD_RIGHT - 65);
      this.speedLines.push({
        x,
        y: Math.random() * LOGICAL_HEIGHT,
        length: 50 + Math.random() * 95,
        speed: 1.1 + Math.random() * 0.65,
        alpha: 0.15 + Math.random() * 0.35,
      });
    }
  }

  private initRainDrops() {
    this.rainDrops = [];
    for (let i = 0; i < 65; i++) {
      this.rainDrops.push({
        x: Math.random() * (LOGICAL_WIDTH + 400) - 200,
        y: Math.random() * (LOGICAL_HEIGHT + 800) - 400,
        length: 25 + Math.random() * 35,
        speed: 950 + Math.random() * 450,
      });
    }
  }

  private loadOptionalAssets() {
    const assetMap: Array<{ key: keyof LoadedAssets; src: string }> = [
      { key: 'playerBike', src: './assets/player_bike.png' },
      { key: 'danfo', src: './assets/danfo.png' },
      { key: 'keke', src: './assets/keke.png' },
      { key: 'barricade', src: './assets/barricade.png' },
    ];

    assetMap.forEach(({ key, src }) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0) {
          this.assets[key] = img;
        }
      };
      img.onerror = () => {
        this.assets[key] = null;
      };
      img.src = src;
    });
  }

  public resetRun(gracePeriodMs?: number) {
    if (gracePeriodMs !== undefined) {
      this.gracePeriodSeconds = gracePeriodMs / 1000;
    }
    this.saveData = loadPlayerSave();
    this.player = this.createInitialPlayer();
    this.obstacles = [];
    this.powerUps = [];
    this.collectibles = [];
    this.hazards = [];
    this.landmarks = [];
    this.callouts = [];
    this.speechBubbles = [];
    this.exhaustParticles = [];
    this.skidMarks = [];
    this.bikeGhostTrail = [];
    this.cameraZoom = 1.0;
    this.vipConvoy = {
      active: false,
      lane: 1,
      warningTimer: 0,
      y: LOGICAL_HEIGHT + 240,
      sirenPhase: 0,
    };
    this.bossDanfo = {
      active: false,
      lane: 1,
      targetLane: 1,
      x: LANE_CENTERS[1],
      y: -250,
      timeRemaining: 0,
      throwTimer: 0,
      moveTimer: 0,
      tauntText: BOSS_TAUNTS[0],
    };
    this.nextVipConvoyMilestone = 1350;
    this.nextBossMilestone = 2200;
    this.pidginBubbleCooldown = 4.5;
    this.bufferedLaneDir = 0;
    this.bufferedLaneTimer = 0;
    this.brakeSpeedFactor = 1.0;
    this.missionCount = 0;
    this.deliveriesCompleted = 0;
    this.blackoutsSurvived = 0;
    this.mission = this.createIdleMission(2.2);
    this.roadScrollOffset = 0;
    this.barrierScrollOffset = 0;
    this.asphaltGrainOffset = 0;
    this.sceneryScrollOffset = 0;
    this.currentScrollSpeed = this.baseScrollSpeed;
    this.elapsedTime = 0;

    // If player upgraded Shield to Level 3+, start run with a complimentary 6s Shield!
    if (this.saveData.shieldLevel >= 3) {
      this.hasShield = true;
      this.shieldTimeRemaining = 6 + (this.saveData.shieldLevel - 3) * 2;
    } else {
      this.hasShield = false;
      this.shieldTimeRemaining = 0;
    }

    this.boosterTimeRemaining = 0;
    this.magnetTimeRemaining = 0;
    this.hornCharge = 100;
    this.hornShockwaveRadius = 0;
    this.hornShockwaveAlpha = 0;
    this.comboMultiplier = 1;
    this.comboResetTimer = 0;
    this.distanceTraveled = 0;
    this.cashEarned = 200;
    this.nearMissCount = 0;
    this.isNewRecord = false;
    this.difficultyLevel = 1;
    this.stageIndex = 1;
    this.nextStageMilestone = this.stageDistanceLeg;
    this.distanceSinceLastWave = 360;
    this.distanceSinceLastPowerUp = 150;
    this.distanceSinceLastCollectible = 0;
    this.distanceSinceLastHazard = 0;
    this.nextPowerUpThreshold = 2300;
    this.currentWaveSpacing = 760;
    this.lastOpenLane = 1;
    this.isGameOver = false;
    this.isVictory = false;
    this.hasRevivedThisRun = false;
    this.roadCurve = 0;
    this.roadCrest = 0;
    this.shakeTimeRemaining = 0;
    this.shakeIntensity = 0;
    this.crashFlashAlpha = 0;
    this.syncHUD(true);
  }

  /**
   * 4. Second-Chance "Oga Settle!" Revive Mechanic
   * Allows the player to pay ₦150 once per run from their current earnings (or wallet) to bribe LASTMA / repair
   * the bike, blast away all surrounding traffic, activate a 4-second Juju Shield, and continue the run!
   */
  public reviveRun(): boolean {
    if (!this.isGameOver || this.hasRevivedThisRun) return false;

    const totalAvailable = Math.round(this.cashEarned) + this.saveData.walletNaira;
    if (totalAvailable < this.reviveCost) return false;

    // Deduct ₦150 from run earnings first (and wallet if needed); note triggerCollision already banked finalCash
    this.saveData.walletNaira = Math.max(0, this.saveData.walletNaira - Math.round(this.cashEarned));
    if (this.cashEarned >= this.reviveCost) {
      this.cashEarned -= this.reviveCost;
    } else {
      const remainder = this.reviveCost - Math.round(this.cashEarned);
      this.cashEarned = 0;
      this.saveData.walletNaira = Math.max(0, this.saveData.walletNaira - remainder);
    }
    savePlayerSave(this.saveData);

    this.hasRevivedThisRun = true;
    this.isGameOver = false;
    this.player.isWheelie = false;
    this.player.wobbleTimer = 0;

    // Clear all nearby obstacles & hazards and grant a 4.0s Agbero Juju Shield + Horn Shockwave
    this.obstacles = this.obstacles.filter((o) => o.y < -180);
    this.hazards = [];
    this.vipConvoy.active = false;
    this.hasShield = true;
    this.shieldTimeRemaining = Math.max(this.shieldTimeRemaining, 4.0);
    this.hornCharge = 100;
    this.hornShockwaveRadius = 24;
    this.hornShockwaveAlpha = 1.0;

    soundFX.playPowerUp('SHIELD');
    this.callouts.push({
      id: this.nextCalloutId++,
      text: 'OGA SETTLED! CLEAR ROAD! SHIELD ACTIVE!',
      x: ROAD_CENTER_X,
      y: this.player.y - 95,
      color: '#00F5D4',
      life: 1.45,
    });
    this.syncHUD(true);
    return true;
  }

  private createIdleMission(cooldownSec: number): DeliveryMissionState {
    const spec = DELIVERY_CONTRACTS[this.missionCount % DELIVERY_CONTRACTS.length];
    return {
      active: false,
      phase: 'IDLE',
      title: spec.title,
      pickupName: spec.pickupName,
      destination: spec.destination,
      senderName: spec.senderName,
      pickupLane: 2,
      dropoffLane: 0,
      targetLane: 2,
      pickupDistanceM: 0,
      dropoffDistanceM: 0,
      targetDistanceM: 0,
      rewardNaira: spec.reward,
      offerTimeRemaining: 0,
      cooldownTimer: cooldownSec,
      dropZoneY: null,
      handedOff: false,
      completed: false,
      interactionType: 'NONE',
      interactionProgress: 0,
    };
  }

  private createMissionOffer(): DeliveryMissionState {
    const spec = DELIVERY_CONTRACTS[this.missionCount % DELIVERY_CONTRACTS.length];
    this.missionCount += 1;
    // Curb lanes (0 = Left Curb, 2 = Right Curb) so the Sender & Customer NPCs stand right on the sidewalk!
    const pickupLane: LaneIndex = this.missionCount % 2 === 0 ? 0 : 2;
    const dropoffLane: LaneIndex = pickupLane === 0 ? 2 : 0;
    const baseDist = Math.round(this.distanceTraveled);
    const pickupDist = baseDist + 260 + (this.missionCount % 3) * 45;
    const dropoffDist = pickupDist + 460 + (this.missionCount % 2) * 80;
    return {
      active: true,
      phase: 'OFFER',
      title: spec.title,
      pickupName: spec.pickupName,
      destination: spec.destination,
      senderName: spec.senderName,
      pickupLane,
      dropoffLane,
      targetLane: pickupLane,
      pickupDistanceM: pickupDist,
      dropoffDistanceM: dropoffDist,
      targetDistanceM: pickupDist,
      rewardNaira: spec.reward + Math.min(450, (this.stageIndex - 1) * 150),
      offerTimeRemaining: 9.0,
      cooldownTimer: 0,
      dropZoneY: null,
      handedOff: false,
      completed: false,
      interactionType: 'NONE',
      interactionProgress: 0,
    };
  }

  public acceptMissionOffer() {
    if (this.isGameOver || this.mission.phase !== 'OFFER') return;
    const baseDist = Math.round(this.distanceTraveled);
    const pickupDist = baseDist + 250;
    const dropoffDist = pickupDist + 480;
    this.mission.phase = 'PICKUP';
    this.mission.pickupDistanceM = pickupDist;
    this.mission.dropoffDistanceM = dropoffDist;
    this.mission.targetLane = this.mission.pickupLane;
    this.mission.targetDistanceM = pickupDist;
    this.mission.dropZoneY = null;
    this.mission.handedOff = false;
    soundFX.playCoinPickup();
    this.callouts.push({
      id: this.nextCalloutId++,
      text: `ACCEPTED! PICKUP AT ${this.mission.pickupName.toUpperCase()}`,
      x: ROAD_CENTER_X,
      y: this.player.y - 96,
      color: '#38BDF8',
      life: 1.45,
    });
    this.syncHUD(true);
  }

  public rejectMissionOffer() {
    if (this.isGameOver || this.mission.phase !== 'OFFER') return;
    this.mission = this.createIdleMission(6.5);
    this.callouts.push({
      id: this.nextCalloutId++,
      text: 'ORDER DECLINED — WAITING FOR NEXT DISPATCH',
      x: ROAD_CENTER_X,
      y: this.player.y - 88,
      color: '#94A3B8',
      life: 1.15,
    });
    this.syncHUD(true);
  }

  public moveLane(direction: -1 | 1) {
    if (this.isGameOver) return;
    // Input buffering: if still mid-swerve (>42% of a lane away), queue this tap so rapid double-swipes never drop!
    const distFromTarget = Math.abs(this.player.targetX - this.player.x);
    if (distFromTarget > LANE_WIDTH * 0.42) {
      this.bufferedLaneDir = direction;
      this.bufferedLaneTimer = 0.28;
      return;
    }
    this.executeLaneMove(direction);
  }

  private executeLaneMove(direction: -1 | 1) {
    const nextLane = Math.max(0, Math.min(2, this.player.currentLane + direction)) as LaneIndex;
    if (nextLane !== this.player.currentLane) {
      // If Slipstream Draft Meter was full (100%) when swerving out from behind a bus, trigger SLIPSTREAM SLINGSHOT!
      if (this.player.slipstreamProgress >= 85) {
        this.player.slipstreamProgress = 0;
        this.player.slipstreamBoostTimer = 1.65;
        const slingBonus = 60 + (this.comboMultiplier - 1) * 15;
        this.cashEarned += slingBonus;
        soundFX.playPowerUp('BOOSTER');
        this.callouts.push({
          id: this.nextCalloutId++,
          text: `SLIPSTREAM SLINGSHOT! +₦${slingBonus}`,
          x: this.player.x,
          y: this.player.y - 82,
          color: '#00F5D4',
          life: 1.15,
        });
      }
      this.player.currentLane = nextLane;
      this.player.targetX = LANE_CENTERS[nextLane];
      soundFX.playSwerve();
    }
  }

  public setBraking(active: boolean) {
    if (this.isGameOver) {
      this.player.isBraking = false;
      return;
    }
    this.player.isBraking = active;
    if (active && this.player.isWheelie) {
      this.player.isWheelie = false;
    }
  }

  /**
   * 2. High-Risk / High-Reward Stunt: One-Wheelie Overdrive
   * Holding S / ArrowDown or the WHEELIE button pops the Okada onto its rear wheel:
   * - Doubles all cash & near-miss rewards (2X)
   * - Hops cleanly over Lagos potholes without wobbling
   * - Slightly reduces horizontal steering lerp speed for high-risk skill expression!
   */
  public setWheelie(active: boolean) {
    if (this.isGameOver) {
      this.player.isWheelie = false;
      return;
    }
    if (active && !this.player.isWheelie) {
      this.player.isWheelie = true;
      this.spawnSpeechBubble('ONE-WHEELIE STUNT! 2X PAY!', this.player.x, this.player.y - 75);
    } else if (!active && this.player.isWheelie) {
      this.player.isWheelie = false;
    }
  }

  public spawnSpeechBubble(text: string, x: number, y: number, isBoss = false) {
    // Replace any existing non-boss bubble so the canvas never gets cluttered with overlapping text
    if (!isBoss) {
      this.speechBubbles = this.speechBubbles.filter((b) => b.isBoss);
    }
    this.speechBubbles.push({
      id: this.nextSpeechId++,
      text,
      x,
      y,
      life: 1.25,
      isBoss,
    });
  }

  /**
   * Active Skill: Agbero Air-Horn Shockwave ("CLEAR ROAD!")
   * Forces the nearest vehicle ahead in the player's lane to swerve into an adjacent lane or get blasted aside!
   */
  public triggerHornBlast() {
    if (this.isGameOver || this.hornCharge < 100) return;

    this.hornCharge = 0;
    this.hornShockwaveRadius = 20;
    this.hornShockwaveAlpha = 1.0;
    this.shakeTimeRemaining = 0.2;
    this.shakeIntensity = 10;
    soundFX.playAgberoHornBlast();

    // Find obstacles ahead of player in the same or adjacent lane within 560px
    let clearedAny = false;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      if (obs.y < this.player.y && this.player.y - obs.y < 580) {
        if (obs.lane === this.player.currentLane) {
          clearedAny = true;
          if (obs.type === 'BARRICADE') {
            // Blast barricade apart
            this.smashObstacle(i, obs.x, obs.y, 'HORN BLAST CLEARED ROAD! +₦40', '#FFCC00', 40);
          } else {
            // Force Danfo or Keke to swerve frantically out of the player's lane!
            const altLanes = ([0, 1, 2] as LaneIndex[]).filter((l) => l !== obs.lane);
            const targetLane = altLanes[Math.floor(Math.random() * altLanes.length)];
            obs.targetLane = targetLane;
            obs.lane = targetLane;
            obs.isSwitchingLane = true;
            obs.blinkerTimer = 0;
            this.cashEarned += 40;
          }
        }
      }
    }

    this.callouts.push({
      id: this.nextCalloutId++,
      text: clearedAny ? 'AGBERO HORN! CLEAR ROAD! +₦40' : 'COMOT BODY! CLEAR ROAD!',
      x: this.player.x,
      y: this.player.y - 80,
      color: '#FFCC00',
      life: 1.15,
    });
    this.syncHUD(true);
  }

  public update(dt: number, isActive = true) {
    const safeDt = Math.min(dt, 0.05);

    if (this.shakeTimeRemaining > 0) {
      this.shakeTimeRemaining = Math.max(0, this.shakeTimeRemaining - safeDt);
    }
    if (this.crashFlashAlpha > 0) {
      this.crashFlashAlpha = Math.max(0, this.crashFlashAlpha - safeDt * 2.4);
    }
    if (this.hornShockwaveAlpha > 0) {
      this.hornShockwaveRadius += safeDt * 920;
      this.hornShockwaveAlpha = Math.max(0, this.hornShockwaveAlpha - safeDt * 2.3);
    }

    if (this.isGameOver) {
      soundFX.stopContinuousAudio();
      return;
    }

    if (!isActive) {
      soundFX.stopContinuousAudio();
    }

    // Power-up & Horn timers
    if (isActive) {
      if (this.boosterTimeRemaining > 0) {
        this.boosterTimeRemaining = Math.max(0, this.boosterTimeRemaining - safeDt);
      }
      if (this.shieldTimeRemaining > 0) {
        this.shieldTimeRemaining = Math.max(0, this.shieldTimeRemaining - safeDt);
        if (this.shieldTimeRemaining === 0) {
          this.hasShield = false;
        }
      }
      if (this.magnetTimeRemaining > 0) {
        this.magnetTimeRemaining = Math.max(0, this.magnetTimeRemaining - safeDt);
      }
      if (this.comboResetTimer > 0) {
        this.comboResetTimer = Math.max(0, this.comboResetTimer - safeDt);
        if (this.comboResetTimer === 0) {
          this.comboMultiplier = 1;
        }
      }
      if (this.player.wobbleTimer > 0) {
        this.player.wobbleTimer = Math.max(0, this.player.wobbleTimer - safeDt);
      }
      if (this.player.slipstreamBoostTimer > 0) {
        this.player.slipstreamBoostTimer = Math.max(
          0,
          this.player.slipstreamBoostTimer - safeDt
        );
      }
      if (this.player.isWheelie) {
        this.player.wheelieTime += safeDt;
      } else {
        this.player.wheelieTime = 0;
      }
      // Passive horn charge (fills in ~8 seconds, plus +30% per near-miss)
      if (this.hornCharge < 100) {
        this.hornCharge = Math.min(100, this.hornCharge + safeDt * 12.5);
      }
      // Ambient Lagos Pidgin Slang Speech Bubbles (spaced out so canvas stays clean)
      this.pidginBubbleCooldown -= safeDt;
      if (this.pidginBubbleCooldown <= 0) {
        this.pidginBubbleCooldown = 11.0 + Math.random() * 6.0;
        const slang = PIDGIN_SLANGS[Math.floor(Math.random() * PIDGIN_SLANGS.length)];
        this.spawnSpeechBubble(slang, this.player.x, this.player.y - 78);
      }
    }

    const isBoosting =
      this.boosterTimeRemaining > 0 || this.player.slipstreamBoostTimer > 0;
    const boostMultiplier =
      this.boosterTimeRemaining > 0
        ? 1.65
        : this.player.slipstreamBoostTimer > 0
          ? 1.35
          : 1.0;
    const wheelieMultiplier = this.player.isWheelie ? 2.0 : 1.0;

    // Progressive Difficulty Scaling over Time & Distance (Smooth, forgiving ramp over 140s / 4,500m)
    const activeRunTime = isActive ? Math.max(0, this.elapsedTime - this.gracePeriodSeconds) : 0;
    const timeFactor = Math.min(1, activeRunTime / 140);
    const distFactor = Math.min(1, this.distanceTraveled / 4500);
    const difficultyProgress = isActive
      ? Math.min(1, timeFactor * 0.55 + distFactor * 0.45)
      : 0;

    const newLevel = Math.min(10, 1 + Math.floor(difficultyProgress * 9));
    if (isActive && newLevel > this.difficultyLevel) {
      this.difficultyLevel = newLevel;
      if (newLevel === 3 || newLevel === 6 || newLevel === 9) {
        this.callouts.push({
          id: this.nextCalloutId++,
          text:
            newLevel >= 9
              ? 'PEAK RUSH HOUR! MAX SPEED!'
              : `TRAFFIC INTENSIFIES // LEVEL ${newLevel}`,
          x: ROAD_CENTER_X,
          y: this.player.y - 115,
          color: '#FF2E2E',
          life: 1.35,
        });
      }
    }

    if (isActive) {
      this.elapsedTime += safeDt;
    }

    const activeBikeSpec = BIKE_SKINS[this.saveData.selectedSkin] || BIKE_SKINS.RED_BOXER;
    const effectiveMaxSpeed = this.maxScrollSpeed * activeBikeSpec.speedMult;
    const targetBaseSpeed =
      this.baseScrollSpeed + (effectiveMaxSpeed - this.baseScrollSpeed) * difficultyProgress;
    // Smooth Brake / Slow-Down factor (halts smoothly to 0 during NPC Pickup/Drop-Off interaction!)
    const isInteracting = this.mission.interactionType !== 'NONE';
    const targetBrake = isInteracting
      ? 0.0
      : isActive && this.player.isBraking && this.boosterTimeRemaining <= 0
        ? 0.62
        : 1.0;
    const brakeLerp = isInteracting ? 15 : 10;
    this.brakeSpeedFactor += (targetBrake - this.brakeSpeedFactor) * Math.min(1, brakeLerp * safeDt);
    this.currentScrollSpeed = targetBaseSpeed * boostMultiplier * this.brakeSpeedFactor;
    this.currentWaveSpacing = 780 - difficultyProgress * 220;

    const frameScroll = this.currentScrollSpeed * safeDt;
    // Continuous unwrapped scroll accumulators prevent any modular jump / road snapping in 3D!
    this.roadScrollOffset += frameScroll;
    this.barrierScrollOffset += frameScroll;
    this.asphaltGrainOffset += frameScroll;
    this.sceneryScrollOffset += frameScroll;

    // Steady, Eye-Friendly 3D Chase Camera (Zero dizzying horizon roll or constant zoom breathing)
    const targetZoom = isBoosting ? 0.965 : 1.0;
    this.cameraZoom += (targetZoom - this.cameraZoom) * Math.min(1, 3.5 * safeDt);

    const targetParallaxX = (ROAD_CENTER_X - this.player.x) * 0.08;
    this.cameraParallaxX += (targetParallaxX - this.cameraParallaxX) * Math.min(1, 6.5 * safeDt);

    this.cameraBankAngle = 0;

    // 2. Smooth 3D Highway Curvature & Bridge Arch Elevation (Gradual bends & rises over 3rd Mainland spans)
    if (isActive && this.distanceTraveled > 80) {
      const d = this.distanceTraveled;
      const targetCurve =
        Math.sin(d * 0.0022) * 0.65 + Math.sin(d * 0.0051) * 0.35;
      const targetCrest = Math.sin(d * 0.0034) * 0.85;
      this.roadCurve += (targetCurve - this.roadCurve) * Math.min(1, 2.2 * safeDt);
      this.roadCrest += (targetCrest - this.roadCrest) * Math.min(1, 2.2 * safeDt);
    } else {
      this.roadCurve += (0 - this.roadCurve) * Math.min(1, 3.0 * safeDt);
      this.roadCrest += (0 - this.roadCrest) * Math.min(1, 3.0 * safeDt);
    }

    if (isActive) {
      const metersDelta = frameScroll * 0.055;
      this.distanceTraveled += metersDelta;
      // Realistic Lagos courier meter rate scaled by equipped bike payout tier!
      this.cashEarned +=
        metersDelta *
        (isBoosting ? 0.55 : 0.35) *
        wheelieMultiplier *
        activeBikeSpec.payoutMult;

      // Update continuous 2-stroke Okada engine RPM pitch & 122 BPM Afrobeats percussion groove
      const liveSpeedKmh = Math.round(
        75 +
        ((this.currentScrollSpeed - this.baseScrollSpeed) /
          (this.maxScrollSpeed - this.baseScrollSpeed)) *
        85
      );
      soundFX.updateEngineAndGroove(
        safeDt,
        liveSpeedKmh,
        isBoosting,
        this.player.isWheelie
      );

      // Check VIP Siren Convoy Milestone (~every 1,050m)
      if (
        !this.vipConvoy.active &&
        !this.bossDanfo.active &&
        this.distanceTraveled >= this.nextVipConvoyMilestone
      ) {
        this.nextVipConvoyMilestone += 1050 + Math.random() * 350;
        this.startVipConvoyEvent();
      }

      // Check Agbero Chairman King Danfo Boss Encounter (~every 1,800m)
      if (
        !this.bossDanfo.active &&
        !this.vipConvoy.active &&
        this.distanceTraveled >= this.nextBossMilestone
      ) {
        this.nextBossMilestone += 2500;
        this.startBossDanfoEncounter();
      }

      // Check Stage Checkpoint Milestone (every 2,500m)
      if (this.distanceTraveled >= this.nextStageMilestone) {
        this.advanceStageCheckpoint();
      }
    }

    // Critically-Damped S-Curve Motorcycle Swerve & Smooth Velocity-Driven Carve Lean:
    // Zero frame-1 tilt snapping — smoothly rolls into the turn, carves across the lane, and plants cleanly!
    const prevX = this.player.x;
    const dx = this.player.targetX - this.player.x;
    const baseOmega = isBoosting ? 24.5 : this.player.isWheelie ? 16.0 : 21.0;
    const omega = baseOmega * activeBikeSpec.handlingMult;
    const expTerm = Math.exp(-omega * safeDt);
    const errX = this.player.x - this.player.targetX;
    const tempVel = (this.player.vx + omega * errX) * safeDt;
    this.player.x = this.player.targetX + (errX + tempVel) * expTerm;
    this.player.vx = (this.player.vx - omega * tempVel) * expTerm;
    if (Math.abs(this.player.targetX - this.player.x) < 0.15 && Math.abs(this.player.vx) < 2) {
      this.player.x = this.player.targetX;
      this.player.vx = 0;
    }

    // Consume buffered double-tap / rapid swipe lane input as soon as bike nears current target lane
    if (this.bufferedLaneTimer > 0) {
      this.bufferedLaneTimer = Math.max(0, this.bufferedLaneTimer - safeDt);
      if (this.bufferedLaneTimer === 0) {
        this.bufferedLaneDir = 0;
      } else if (
        this.bufferedLaneDir !== 0 &&
        Math.abs(this.player.targetX - this.player.x) <= LANE_WIDTH * 0.42
      ) {
        const queuedDir = this.bufferedLaneDir;
        this.bufferedLaneDir = 0;
        this.bufferedLaneTimer = 0;
        this.executeLaneMove(queuedDir);
      }
    }

    // Live Interactive Dispatch System: IDLE -> OFFER (Accept/Reject) -> PICKUP (NPC Parcel Hand-Off) -> DROPOFF
    if (isActive) {
      if (this.mission.phase === 'IDLE') {
        this.mission.cooldownTimer -= safeDt;
        if (this.mission.cooldownTimer <= 0) {
          this.mission = this.createMissionOffer();
          soundFX.playCoinPickup();
          this.syncHUD(true);
        }
      } else if (this.mission.phase === 'OFFER') {
        this.mission.offerTimeRemaining -= safeDt;
        if (this.mission.offerTimeRemaining <= 0) {
          this.mission = this.createIdleMission(6.0);
          this.syncHUD(true);
        }
      } else if (this.mission.phase === 'PICKUP' || this.mission.phase === 'DROPOFF') {
        const isPickup = this.mission.phase === 'PICKUP';
        if (
          this.mission.dropZoneY === null &&
          this.distanceTraveled >= this.mission.targetDistanceM - 85
        ) {
          // Spawn glowing 3D Pickup or Drop-Off Zone with NPC far ahead on the curb lane
          this.mission.dropZoneY = -1420;
          this.obstacles = this.obstacles.filter(
            (o) => !(o.lane === this.mission.targetLane && o.y < -1000)
          );
        } else if (this.mission.dropZoneY !== null) {
          if (this.mission.interactionType !== 'NONE') {
            // Active 1.3s Stop-and-Handoff Interaction beside the Curb NPC!
            this.mission.dropZoneY += (this.player.y - this.mission.dropZoneY) * Math.min(1, 12 * safeDt);
            this.mission.interactionProgress = Math.min(
              1,
              this.mission.interactionProgress + safeDt / 1.3
            );
            // Keep rider 100% safe during the hand-off animation
            this.gracePeriodSeconds = Math.max(this.gracePeriodSeconds, this.elapsedTime + 0.35);

            if (this.mission.interactionProgress >= 1) {
              if (this.mission.interactionType === 'PICKUP') {
                this.mission.handedOff = true;
                this.mission.phase = 'DROPOFF';
                this.mission.targetLane = this.mission.dropoffLane;
                this.mission.dropoffDistanceM = Math.round(this.distanceTraveled) + 460;
                this.mission.targetDistanceM = this.mission.dropoffDistanceM;
                this.mission.dropZoneY = null;
                this.mission.interactionType = 'NONE';
                this.mission.interactionProgress = 0;
                this.player.slipstreamBoostTimer = Math.max(this.player.slipstreamBoostTimer, 0.85);
                soundFX.playPowerUp('MAGNET');
                this.callouts.push({
                  id: this.nextCalloutId++,
                  text: `PARCEL LOADED! HEAD TO ${this.mission.destination.toUpperCase()}!`,
                  x: this.player.x,
                  y: this.player.y - 98,
                  color: '#38BDF8',
                  life: 1.65,
                });
                this.syncHUD(true);
              } else {
                // Delivery Complete! Pay out Naira scaled by bike payout multiplier!
                this.mission.completed = true;
                this.deliveriesCompleted += 1;
                const bikeSpec = BIKE_SKINS[this.saveData.selectedSkin] || BIKE_SKINS.RED_BOXER;
                const payout = Math.round(this.mission.rewardNaira * bikeSpec.payoutMult);
                this.cashEarned += payout;
                this.player.slipstreamBoostTimer = Math.max(this.player.slipstreamBoostTimer, 1.25);
                soundFX.playCheckpointFanfare();
                this.callouts.push({
                  id: this.nextCalloutId++,
                  text: `DELIVERED TO ${this.mission.destination.toUpperCase()}! +₦${payout}`,
                  x: this.player.x,
                  y: this.player.y - 95,
                  color: '#F5C400',
                  life: 1.65,
                });
                this.mission = this.createIdleMission(5.0);
                this.syncHUD(true);
              }
            }
          } else {
            this.mission.dropZoneY += frameScroll;
            const zoneX = LANE_CENTERS[this.mission.targetLane];
            const inZone =
              Math.abs(this.player.x - zoneX) < LANE_WIDTH * 0.58 &&
              Math.abs(this.player.y - this.mission.dropZoneY) < 112;

            if (isPickup && !this.mission.handedOff && inZone) {
              // Trigger Smooth Brake-to-Stop + NPC Parcel Hand-Off Animation!
              this.mission.interactionType = 'PICKUP';
              this.mission.interactionProgress = 0;
              this.gracePeriodSeconds = Math.max(this.gracePeriodSeconds, this.elapsedTime + 1.8);
              this.obstacles = this.obstacles.filter(
                (o) => !(o.lane === this.mission.targetLane && Math.abs(o.y - this.player.y) < 340)
              );
              const pickupQuotes = [
                'Abeg rush am! Hot order!',
                'Handle am well o! Ride safe!',
                'Customer dey wait! Sharp sharp!',
              ];
              this.speechBubbles.push({
                id: this.nextSpeechId++,
                text: `${this.mission.senderName}: "${pickupQuotes[this.missionCount % pickupQuotes.length]}"`,
                x: zoneX + (this.mission.targetLane === 0 ? -70 : 70),
                y: this.player.y - 115,
                life: 1.5,
              });
              soundFX.playCoinPickup();
              this.syncHUD(true);
            } else if (!isPickup && !this.mission.completed && inZone) {
              // Trigger Smooth Brake-to-Stop + Customer Drop-Off Hand-Off Animation!
              this.mission.interactionType = 'DROPOFF';
              this.mission.interactionProgress = 0;
              this.gracePeriodSeconds = Math.max(this.gracePeriodSeconds, this.elapsedTime + 1.8);
              this.obstacles = this.obstacles.filter(
                (o) => !(o.lane === this.mission.targetLane && Math.abs(o.y - this.player.y) < 340)
              );
              const dropQuotes = [
                'Sharp guy! God bless you!',
                'Correct rider! Fast delivery!',
                'You too much! Thanks bro!',
              ];
              this.speechBubbles.push({
                id: this.nextSpeechId++,
                text: `Customer: "${dropQuotes[this.missionCount % dropQuotes.length]}"`,
                x: zoneX + (this.mission.targetLane === 0 ? -70 : 70),
                y: this.player.y - 115,
                life: 1.5,
              });
              soundFX.playCoinPickup();
              this.syncHUD(true);
            } else if (this.mission.dropZoneY > LOGICAL_HEIGHT + 340) {
              this.callouts.push({
                id: this.nextCalloutId++,
                text: isPickup
                  ? `MISSED PICKUP AT ${this.mission.pickupName.toUpperCase()}!`
                  : `MISSED DROP-OFF AT ${this.mission.destination.toUpperCase()}!`,
                x: ROAD_CENTER_X,
                y: this.player.y - 88,
                color: '#94A3B8',
                life: 1.25,
              });
              this.mission = this.createIdleMission(4.8);
              this.syncHUD(true);
            }
          }
        }
      }
    }

    const wobbleAngle =
      this.player.wobbleTimer > 0 ? Math.sin(this.elapsedTime * 34) * 0.14 : 0;
    const targetTilt =
      Math.max(-0.27, Math.min(0.27, (this.player.vx / 1450) * 0.3)) + wobbleAngle;
    const tiltBlend = 1 - Math.exp(-22 * safeDt);
    this.player.tiltAngle += (targetTilt - this.player.tiltAngle) * tiltBlend;
    this.player.bobPhase += safeDt * (16 + difficultyProgress * 10 + (isBoosting ? 12 : 0));

    // Record tire skid marks & emit orange footpeg lean sparks during sharp high-speed lane swerves
    if (Math.abs(dx) > 18) {
      this.skidMarks.push({
        x1: prevX,
        y1: this.player.y + 32 - frameScroll * 0.5,
        x2: this.player.x,
        y2: this.player.y + 32,
        alpha: 0.48,
      });

      if (Math.abs(this.player.tiltAngle) > 0.16 && Math.random() < 0.75) {
        const sparkSide = this.player.tiltAngle > 0 ? 20 : -20;
        this.exhaustParticles.push({
          x: this.player.x + sparkSide,
          y: this.player.y + 4,
          vx: (Math.random() - 0.5) * 130 + sparkSide * 3,
          vy: 180 + Math.random() * 140,
          radius: 2.5 + Math.random() * 2.5,
          life: 0,
          maxLife: 0.18 + Math.random() * 0.1,
          color: Math.random() > 0.4 ? '#FFCC00' : '#FF5500',
        });
      }
    }

    // Update scrolling tire skid marks
    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      const sk = this.skidMarks[i];
      sk.y1 += frameScroll;
      sk.y2 += frameScroll;
      sk.alpha -= safeDt * 0.65;
      if (sk.alpha <= 0 || sk.y1 > LOGICAL_HEIGHT + 400) {
        this.skidMarks.splice(i, 1);
      }
    }

    // Update Nitro Afterimage Ghost Trail
    if (isBoosting) {
      this.bikeGhostTrail.push({
        x: this.player.x,
        y: this.player.y,
        tilt: this.player.tiltAngle,
        alpha: 0.42,
      });
    }
    for (let i = this.bikeGhostTrail.length - 1; i >= 0; i--) {
      const g = this.bikeGhostTrail[i];
      g.y += frameScroll * 0.55;
      g.alpha -= safeDt * 2.6;
      if (g.alpha <= 0) {
        this.bikeGhostTrail.splice(i, 1);
      }
    }

    // Exhaust particles
    const spawnChance = isBoosting ? 0.95 : 0.7;
    if (Math.random() < spawnChance) {
      this.exhaustParticles.push({
        x: this.player.x + (Math.random() - 0.5) * (isBoosting ? 16 : 10),
        y: this.player.y + this.player.height * 0.45,
        vx: (Math.random() - 0.5) * 40,
        vy: (isBoosting ? 260 : 150) + Math.random() * 100,
        radius: (isBoosting ? 6 : 4) + Math.random() * 5,
        life: 0,
        maxLife: (isBoosting ? 0.34 : 0.28) + Math.random() * 0.14,
        color: isBoosting
          ? Math.random() > 0.35
            ? '#00F5D4'
            : '#38BDF8'
          : Math.random() > 0.35
            ? '#FFB703'
            : '#E5E5E5',
      });
    }

    for (let i = this.exhaustParticles.length - 1; i >= 0; i--) {
      const p = this.exhaustParticles[i];
      p.life += safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.radius += safeDt * 14;
      if (p.life >= p.maxLife) {
        this.exhaustParticles.splice(i, 1);
      }
    }

    // Prevent same-lane vehicle overlap/bunching in traffic
    this.enforceTrafficSpacing(safeDt);

    // Update ambient speed lines
    for (const line of this.speedLines) {
      line.y += frameScroll * line.speed * (isBoosting ? 1.45 : 1);
      if (line.y > LOGICAL_HEIGHT + 550) {
        line.y = -500 - line.length - Math.random() * 80;
      }
    }

    // Update Stage 3 Monsoon Raindrops
    if (this.stageIndex >= 3) {
      for (const drop of this.rainDrops) {
        drop.y += drop.speed * safeDt;
        drop.x -= 110 * safeDt;
        if (drop.y > LOGICAL_HEIGHT + 400) {
          drop.y = -400;
          drop.x = Math.random() * (LOGICAL_WIDTH + 400) - 200;
        }
      }
    }

    if (!isActive) {
      return;
    }

    // Spawn obstacle waves, Naira trails, road hazards, and power-ups after initialGracePeriodMs
    if (this.elapsedTime >= this.gracePeriodSeconds) {
      this.distanceSinceLastWave += frameScroll;
      if (this.distanceSinceLastWave >= this.currentWaveSpacing) {
        this.distanceSinceLastWave = 0;
        this.spawnWave(difficultyProgress);
      }

      // Spawn Naira Cash Trails & Express Parcels in open lanes
      this.distanceSinceLastCollectible += frameScroll;
      if (this.distanceSinceLastCollectible >= 920) {
        this.distanceSinceLastCollectible = 0;
        this.spawnCollectibleTrail();
      }

      // Spawn Lagos Potholes & Water Puddles occasionally
      this.distanceSinceLastHazard += frameScroll;
      if (this.distanceSinceLastHazard >= 1750) {
        this.distanceSinceLastHazard = 0;
        this.spawnRoadHazard();
      }

      // Tactical Power-Up Spawning (More frequent so players regularly get Shields, Nitro & Magnets)
      if (this.powerUps.length === 0 && this.boosterTimeRemaining <= 0) {
        this.distanceSinceLastPowerUp += frameScroll;
        if (this.distanceSinceLastPowerUp >= this.nextPowerUpThreshold) {
          this.distanceSinceLastPowerUp = 0;
          this.nextPowerUpThreshold = 2300 + Math.random() * 900 + difficultyProgress * 500;
          this.spawnPowerUp();
        }
      }
    }

    // Update Landmark Overhead Gates
    for (let i = this.landmarks.length - 1; i >= 0; i--) {
      const lm = this.landmarks[i];
      lm.y += frameScroll;
      if (lm.y > LOGICAL_HEIGHT + 600) {
        this.landmarks.splice(i, 1);
      }
    }

    // Update & Collect Naira Bundles & Express Parcels (with Owo Magnet pull!)
    const isMagnetActive = this.magnetTimeRemaining > 0;
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const item = this.collectibles[i];
      item.y += frameScroll;
      item.spinPhase += safeDt * 7;

      if (isMagnetActive && item.y > -120 && item.y < this.player.y + 120) {
        const dxToPlayer = this.player.x - item.x;
        const dyToPlayer = this.player.y - item.y;
        const dist = Math.hypot(dxToPlayer, dyToPlayer);
        if (dist < 460) {
          item.magnetized = true;
          item.x += (dxToPlayer / Math.max(1, dist)) * 780 * safeDt;
          item.y += (dyToPlayer / Math.max(1, dist)) * 780 * safeDt;
        }
      }

      const distX = Math.abs(this.player.x - item.x);
      const distY = Math.abs(this.player.y - item.y);
      if (distX < this.player.width * 0.68 + 22 && distY < this.player.height * 0.55 + 22) {
        // Realistic Naira & Parcel pickup value (soft combo bonus instead of runaway multiplication)
        const reward = Math.round(item.value * (1 + (this.comboMultiplier - 1) * 0.25));
        this.cashEarned += reward;
        soundFX.playCoinPickup(item.type === 'PARCEL');
        if (item.type === 'PARCEL') {
          this.hornCharge = Math.min(100, this.hornCharge + 20);
          this.callouts.push({
            id: this.nextCalloutId++,
            text: `VIP PARCEL! +₦${reward}`,
            x: this.player.x,
            y: this.player.y - 65,
            color: '#00F5D4',
            life: 0.95,
          });
        }
        this.collectibles.splice(i, 1);
        continue;
      }

      if (item.y > LOGICAL_HEIGHT + 550) {
        this.collectibles.splice(i, 1);
      }
    }

    // Update Road Surface Hazards (Potholes & Puddles - non-lethal jolt + wobble; Wheelie hops right over potholes!)
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const haz = this.hazards[i];
      haz.y += frameScroll;
      const hazX = LANE_CENTERS[haz.lane];

      if (
        !haz.triggered &&
        this.boosterTimeRemaining <= 0 &&
        Math.abs(this.player.x - hazX) < (this.player.width + haz.width) * 0.38 &&
        Math.abs(this.player.y - haz.y) < (this.player.height + haz.height) * 0.35
      ) {
        haz.triggered = true;
        if (this.player.isWheelie) {
          this.cashEarned += 30;
          this.callouts.push({
            id: this.nextCalloutId++,
            text: 'WHEELIE HOP OVER POTHOLE! +₦30',
            x: this.player.x,
            y: this.player.y - 75,
            color: '#00F5D4',
            life: 0.95,
          });
        } else {
          this.player.wobbleTimer = 0.65;
          this.shakeTimeRemaining = 0.22;
          this.shakeIntensity = 12;
          soundFX.playPotholeJolt();
          this.callouts.push({
            id: this.nextCalloutId++,
            text: haz.type === 'POTHOLE' ? 'LAGOS POTHOLE! HOLD BAR!' : 'SPLASH! SLIPPERY!',
            x: this.player.x,
            y: this.player.y - 70,
            color: '#FF9500',
            life: 0.9,
          });
        }
      }

      if (haz.y > LOGICAL_HEIGHT + 550) {
        this.hazards.splice(i, 1);
      }
    }

    // Update & Collect Power-Ups
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      pu.y += this.currentScrollSpeed * 0.85 * safeDt;
      pu.pulsePhase += safeDt * 8;

      const puX = LANE_CENTERS[pu.lane];
      const distX = Math.abs(this.player.x - puX);
      const distY = Math.abs(this.player.y - pu.y);

      if (
        distX < this.player.width * 0.65 + pu.radius &&
        distY < this.player.height * 0.55 + pu.radius
      ) {
        this.activatePowerUp(pu.type);
        this.powerUps.splice(i, 1);
        continue;
      }

      if (pu.y > LOGICAL_HEIGHT + 550) {
        this.powerUps.splice(i, 1);
      }
    }

    // Update obstacles, Lane-Switching Danfo AI & check collisions
    // Forgiving 3D hitbox (65% width, 54% height) so slight visual overlaps with 3D bus roofs/hoods never cause unfair crashes
    const playerHalfW = (this.player.width * 0.65) / 2;
    const playerHalfH = (this.player.height * 0.54) / 2;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.y += this.currentScrollSpeed * obs.speedMultiplier * safeDt;

      // Danfo & Keke Diesel Exhaust Smoke Puffs
      if (obs.type !== 'BARRICADE' && obs.y > -220 && obs.y < LOGICAL_HEIGHT && Math.random() < 0.25) {
        this.exhaustParticles.push({
          x: obs.x + (obs.type === 'DANFO' ? -obs.width * 0.28 : 0) + (Math.random() - 0.5) * 6,
          y: obs.y + obs.height * 0.5 + 4,
          vx: (Math.random() - 0.5) * 24,
          vy: 70 + Math.random() * 50,
          radius: 4.5 + Math.random() * 4,
          life: 0,
          maxLife: 0.34,
          color: obs.type === 'DANFO' ? '#475569' : '#94A3B8',
        });
      }

      // Lane-Switching Danfo Blinker & Swerve AI (Only switches high up the road y < 140 so player has plenty of time to react)
      if (obs.laneSwitchDirection !== 0 && !obs.hasSwitchedLane && obs.y > -80 && obs.y < 140) {
        if (obs.blinkerTimer > 0) {
          obs.blinkerTimer = Math.max(0, obs.blinkerTimer - safeDt);
          if (obs.blinkerTimer === 0) {
            // Check if target lane is open AND ensure switching won't close the last open escape lane across all 3 lanes!
            const targetBlocked = this.obstacles.some(
              (other) =>
                other.id !== obs.id &&
                (other.lane === obs.targetLane || other.targetLane === obs.targetLane) &&
                Math.abs(other.y - obs.y) < 380
            );
            const otherThirdLane = ([0, 1, 2] as LaneIndex[]).find(
              (l) => l !== obs.lane && l !== obs.targetLane
            )!;
            const thirdLaneBlockedNearby = this.obstacles.some(
              (other) =>
                other.id !== obs.id &&
                (other.lane === otherThirdLane || other.targetLane === otherThirdLane) &&
                Math.abs(other.y - obs.y) < 420
            );

            if (!targetBlocked && !thirdLaneBlockedNearby && obs.y < 115) {
              obs.isSwitchingLane = true;
              obs.lane = obs.targetLane;
              soundFX.playDanfoHorn();
            } else {
              obs.laneSwitchDirection = 0;
              obs.hasSwitchedLane = true;
            }
          }
        }
      }

      if (obs.isSwitchingLane) {
        const targetX = LANE_CENTERS[obs.targetLane];
        const diffX = targetX - obs.x;
        obs.x += diffX * Math.min(1, 6.2 * safeDt);
        if (Math.abs(diffX) < 2) {
          obs.x = targetX;
          obs.isSwitchingLane = false;
          obs.hasSwitchedLane = true;
          obs.laneSwitchDirection = 0;
        }
      }

      const obsCenterX = obs.x;
      const obsHalfW = (obs.width * 0.66) / 2;
      const obsHalfH = (obs.height * 0.54) / 2;

      const distX = Math.abs(this.player.x - obsCenterX);
      const distY = Math.abs(this.player.y - obs.y);

      // Fair AABB Collision Check (80% of visual dimensions)
      if (distX < playerHalfW + obsHalfW && distY < playerHalfH + obsHalfH) {
        if (this.boosterTimeRemaining > 0) {
          this.smashObstacle(i, obsCenterX, obs.y, 'NITRO SMASH! +₦60', '#00F5D4', 60);
          continue;
        } else if (this.hasShield) {
          this.hasShield = false;
          this.shieldTimeRemaining = 0;
          this.smashObstacle(i, obsCenterX, obs.y, 'SHIELD SAVED YOU!', '#38BDF8', 25);
          continue;
        } else {
          this.triggerCollision(
            (this.player.x + obsCenterX) / 2,
            (this.player.y + obs.y) / 2
          );
          return;
        }
      }

      // Near-miss reward check with realistic Combo & Wheelie bonus
      const visualHalfW = (this.player.width + obs.width) / 2;
      const visualHalfH = (this.player.height + obs.height) / 2;
      if (!obs.nearMissed && distY < visualHalfH * 0.95 && distX < visualHalfW + 42) {
        obs.nearMissed = true;
        this.nearMissCount += 1;
        this.hornCharge = Math.min(100, this.hornCharge + 24);
        this.comboMultiplier = Math.min(5, this.comboMultiplier + 1);
        this.comboResetTimer = 4.5;
        const bonus = Math.round((25 + (this.comboMultiplier - 1) * 10) * wheelieMultiplier);
        this.cashEarned += bonus;
        soundFX.playNearMiss();
        this.callouts.push({
          id: this.nextCalloutId++,
          text: this.player.isWheelie
            ? `WHEELIE SWERVE 2X! +₦${bonus}`
            : this.comboMultiplier > 1
              ? `${this.comboMultiplier}X SHARP SWERVE! +₦${bonus}`
              : `SHARP SWERVE! +₦${bonus}`,
          x: this.player.x,
          y: this.player.y - 68,
          color: this.player.isWheelie ? '#00F5D4' : '#FFCC00',
          life: 1.0,
        });
      }

      if (!obs.passed && obs.y - obs.height / 2 > this.player.y + this.player.height / 2) {
        obs.passed = true;
        this.cashEarned += 10 * wheelieMultiplier;
      }

      if (obs.y - obs.height > LOGICAL_HEIGHT + 550) {
        this.obstacles.splice(i, 1);
      }
    }

    // 2. Slipstream / Tailgate Drafting Detection:
    // Riding directly behind a Danfo or Keke within 260px charges the Slipstream Draft Meter!
    const draftingTarget = this.obstacles.find(
      (o) =>
        o.type !== 'BARRICADE' &&
        Math.abs(o.x - this.player.x) < 42 &&
        o.y < this.player.y &&
        this.player.y - (o.y + o.height / 2) < 250 &&
        this.player.y - (o.y + o.height / 2) > 20
    );
    if (draftingTarget) {
      this.player.slipstreamProgress = Math.min(
        100,
        this.player.slipstreamProgress + safeDt * 78
      );
    } else {
      this.player.slipstreamProgress = Math.max(
        0,
        this.player.slipstreamProgress - safeDt * 45
      );
    }

    // 1A. Update VIP Politician Siren Convoy ("Oga Siren")
    this.updateVipConvoy(safeDt);

    // 1B. Update Danfo "Agbero Chairman" Boss Chase
    this.updateBossDanfo(safeDt);

    // Update Comic Speech Bubbles
    for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
      const sb = this.speechBubbles[i];
      sb.y -= 28 * safeDt;
      sb.life -= safeDt;
      if (sb.life <= 0) {
        this.speechBubbles.splice(i, 1);
      }
    }

    // Update floating comic callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.y -= 58 * safeDt;
      c.life -= safeDt * 1.2;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }

    if (this.elapsedTime - this.lastHudSyncTime >= 0.125) {
      this.lastHudSyncTime = this.elapsedTime;
      this.syncHUD(false);
    }
  }

  /**
   * 1A. VIP Politician / Siren Convoy ("Oga Siren")
   * Flashes a 2.0s rear-approach warning at the bottom of a lane before a black armored SUV convoy
   * rockets upward from behind at 2x speed, smashing every vehicle in that lane!
   */
  private startVipConvoyEvent() {
    const lane = Math.floor(Math.random() * 3) as LaneIndex;
    this.vipConvoy = {
      active: true,
      lane,
      warningTimer: 2.75,
      y: LOGICAL_HEIGHT + 240,
      sirenPhase: 0,
    };
    soundFX.playSirenWail();
    this.callouts.push({
      id: this.nextCalloutId++,
      text: '⚠️ VIP SIREN CONVOY COMING FROM BEHIND!',
      x: ROAD_CENTER_X,
      y: this.player.y - 125,
      color: '#FF2E2E',
      life: 1.4,
    });
    this.syncHUD(true);
  }

  private updateVipConvoy(dt: number) {
    if (!this.vipConvoy.active) return;

    this.vipConvoy.sirenPhase += dt * 18;
    if (this.vipConvoy.warningTimer > 0) {
      const prevWarn = this.vipConvoy.warningTimer;
      this.vipConvoy.warningTimer = Math.max(0, this.vipConvoy.warningTimer - dt);
      if (Math.floor(prevWarn * 2.5) !== Math.floor(this.vipConvoy.warningTimer * 2.5)) {
        soundFX.playSirenWail();
      }
      return;
    }

    // Rocket upward from bottom of screen to top
    this.vipConvoy.y -= 1050 * dt;
    const convoyX = LANE_CENTERS[this.vipConvoy.lane];

    // Smash any traffic obstacles in the VIP Convoy's lane!
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      if (obs.lane === this.vipConvoy.lane && Math.abs(obs.y - this.vipConvoy.y) < 150) {
        this.smashObstacle(i, obs.x, obs.y, 'VIP CONVOY CLEARED LANE!', '#38BDF8', 20);
      }
    }

    // Check collision with Player if player didn't move out of the VIP Convoy's lane
    if (
      Math.abs(this.player.x - convoyX) < 58 &&
      Math.abs(this.player.y - this.vipConvoy.y) < 110
    ) {
      if (this.boosterTimeRemaining > 0) {
        this.cashEarned += 80;
      } else if (this.hasShield) {
        this.hasShield = false;
        this.shieldTimeRemaining = 0;
        this.vipConvoy.active = false;
        this.callouts.push({
          id: this.nextCalloutId++,
          text: 'SHIELD BLOCKED VIP CONVOY!',
          x: this.player.x,
          y: this.player.y - 80,
          color: '#38BDF8',
          life: 1.1,
        });
        return;
      } else {
        this.triggerCollision(convoyX, this.player.y);
        return;
      }
    }

    if (this.vipConvoy.y < -350) {
      this.vipConvoy.active = false;
      this.cashEarned += 100;
      this.callouts.push({
        id: this.nextCalloutId++,
        text: 'DODGED OGA SIREN! +₦100',
        x: this.player.x,
        y: this.player.y - 75,
        color: '#00F5D4',
        life: 1.1,
      });
      this.syncHUD(true);
    }
  }

  /**
   * 1B. Danfo "Agbero Chairman" Boss Chase
   * Armored King Danfo Bus appears ahead at top of the screen for 15 seconds, swerving across lanes
   * and dropping roadblock crates/barricades before peeling off with a +₦4,000 survival bounty!
   */
  private startBossDanfoEncounter() {
    this.bossDanfo = {
      active: true,
      lane: 1,
      targetLane: 1,
      x: LANE_CENTERS[1],
      y: -1450,
      timeRemaining: 14.0,
      throwTimer: 2.2,
      moveTimer: 2.0,
      tauntText: BOSS_TAUNTS[0],
    };
    soundFX.playDanfoHorn();
    this.spawnSpeechBubble(BOSS_TAUNTS[0], LANE_CENTERS[1], 110, true);
    this.callouts.push({
      id: this.nextCalloutId++,
      text: '⚠️ BOSS: AGBERO CHAIRMAN KING DANFO!',
      x: ROAD_CENTER_X,
      y: this.player.y - 130,
      color: '#FFCC00',
      life: 1.6,
    });
    this.syncHUD(true);
  }

  private updateBossDanfo(dt: number) {
    if (!this.bossDanfo.active) return;

    // Slide into menacing top-of-screen position (y = 125)
    if (this.bossDanfo.timeRemaining > 0) {
      this.bossDanfo.y += (125 - this.bossDanfo.y) * Math.min(1, 4.5 * dt);
      this.bossDanfo.timeRemaining = Math.max(0, this.bossDanfo.timeRemaining - dt);

      // Lateral movement between lanes
      const targetX = LANE_CENTERS[this.bossDanfo.targetLane];
      this.bossDanfo.x += (targetX - this.bossDanfo.x) * Math.min(1, 6.5 * dt);

      this.bossDanfo.moveTimer -= dt;
      if (this.bossDanfo.moveTimer <= 0) {
        this.bossDanfo.moveTimer = 1.8 + Math.random() * 1.1;
        const lanes: LaneIndex[] = [0, 1, 2];
        const nextLane = lanes[Math.floor(Math.random() * lanes.length)];
        this.bossDanfo.targetLane = nextLane;
        this.bossDanfo.lane = nextLane;

        if (Math.random() < 0.55) {
          const taunt = BOSS_TAUNTS[Math.floor(Math.random() * BOSS_TAUNTS.length)];
          this.bossDanfo.tauntText = taunt;
          this.spawnSpeechBubble(taunt, this.bossDanfo.x, this.bossDanfo.y + 115, true);
          soundFX.playDanfoHorn();
        }
      }

      // Drop hazard barricade / market crate from rear of Boss Danfo
      this.bossDanfo.throwTimer -= dt;
      if (this.bossDanfo.throwTimer <= 0) {
        this.bossDanfo.throwTimer = 2.45;
        const dropLane = this.bossDanfo.lane;
        const dropY = this.bossDanfo.y + 100;
        // Guarantee at least one adjacent escape lane is completely clear around dropY!
        const occupiedLanesNearDrop = new Set<number>();
        for (const o of this.obstacles) {
          if (Math.abs(o.y - dropY) < 380) {
            occupiedLanesNearDrop.add(o.lane);
            occupiedLanesNearDrop.add(o.targetLane);
          }
        }
        if (this.vipConvoy.active) {
          occupiedLanesNearDrop.add(this.vipConvoy.lane);
        }

        if (!occupiedLanesNearDrop.has(dropLane) && occupiedLanesNearDrop.size < 2) {
          this.obstacles.push({
            id: this.nextObstacleId++,
            type: 'BARRICADE',
            lane: dropLane,
            x: LANE_CENTERS[dropLane],
            targetLane: dropLane,
            laneSwitchDirection: 0,
            blinkerTimer: 0,
            isSwitchingLane: false,
            hasSwitchedLane: false,
            y: dropY,
            width: 112,
            height: 60,
            speedMultiplier: 0.72,
            passed: false,
            nearMissed: false,
            label: 'BOSS CRATE',
          });
        }
      }

      if (this.bossDanfo.timeRemaining === 0) {
        this.cashEarned += 500;
        soundFX.playCheckpointFanfare();
        this.callouts.push({
          id: this.nextCalloutId++,
          text: 'BOSS SURVIVED! +₦500 CHAIRMAN BOUNTY!',
          x: ROAD_CENTER_X,
          y: this.player.y - 120,
          color: '#00F5D4',
          life: 1.65,
        });
      }
    } else {
      // Peel off forward off the top of the screen
      this.bossDanfo.y -= 650 * dt;
      if (this.bossDanfo.y < -280) {
        this.bossDanfo.active = false;
        this.syncHUD(true);
      }
    }
  }

  private advanceStageCheckpoint() {
    const currentStageDef = STAGES[(this.stageIndex - 1) % STAGES.length];
    const bonus = this.stageIndex === 1 ? 750 : this.stageIndex === 2 ? 1200 : 2000;
    this.cashEarned += bonus;
    this.stageIndex += 1;
    this.nextStageMilestone += this.stageDistanceLeg;
    soundFX.playCheckpointFanfare();

    // Spawn physical Overhead Landmark Toll Gate banner far out on the horizon so it approaches smoothly
    this.landmarks.push({
      id: Date.now(),
      title: currentStageDef.checkpointTitle,
      subtitle: currentStageDef.checkpointSub,
      y: -1420,
    });

    this.callouts.push({
      id: this.nextCalloutId++,
      text: `${currentStageDef.checkpointSub}`,
      x: ROAD_CENTER_X,
      y: this.player.y - 120,
      color: '#00F5D4',
      life: 1.6,
    });
    this.syncHUD(true);
  }

  private enforceTrafficSpacing(_dt: number) {
    const minSameLaneGap = 285;
    for (let lane = 0; lane < 3; lane++) {
      const laneObs = this.obstacles
        .filter((o) => o.lane === lane)
        .sort((a, b) => b.y - a.y);

      for (let i = 1; i < laneObs.length; i++) {
        const ahead = laneObs[i - 1];
        const behind = laneObs[i];
        const minAllowedY = ahead.y - (ahead.height / 2 + behind.height / 2 + 185);
        if (behind.y > minAllowedY || ahead.y - behind.y < minSameLaneGap) {
          behind.y = Math.min(behind.y, minAllowedY);
          behind.speedMultiplier = Math.min(behind.speedMultiplier, ahead.speedMultiplier);
        }
      }
    }

    // Escape-Path Guarantee Solver ("Always a Way Out"):
    // Smoothly slows down the furthest-back vehicle in any impending 3-lane cluster far ahead (-1500..player.y)
    // so vehicles never teleport or snap vertically in 3D!
    for (const anchor of this.obstacles) {
      if (anchor.y > this.player.y + 80 || anchor.y < -1500) continue;

      const laneBlockers: Array<Obstacle | null> = [null, null, null];
      for (const other of this.obstacles) {
        if (Math.abs(other.y - anchor.y) < 340) {
          const existing = laneBlockers[other.lane];
          if (!existing || Math.abs(other.y - anchor.y) < Math.abs(existing.y - anchor.y)) {
            laneBlockers[other.lane] = other;
          }
        }
      }

      // Also count an active VIP Convoy warning/rush lane as blocked
      const vipBlockedLane = this.vipConvoy.active ? this.vipConvoy.lane : -1;
      const blockedLaneCount =
        (laneBlockers[0] || vipBlockedLane === 0 ? 1 : 0) +
        (laneBlockers[1] || vipBlockedLane === 1 ? 1 : 0) +
        (laneBlockers[2] || vipBlockedLane === 2 ? 1 : 0);

      if (blockedLaneCount >= 3) {
        // Choose the obstacle furthest up the road (smallest y) that isn't in the VIP lane and smoothly ease it back
        const candidates = laneBlockers.filter(
          (o): o is Obstacle => o !== null && o.lane !== vipBlockedLane
        );
        if (candidates.length > 0) {
          candidates.sort((a, b) => a.y - b.y);
          const toPushBack = candidates[0];
          const remaining = candidates.filter((o) => o.id !== toPushBack.id);
          const minRemainingY =
            remaining.length > 0
              ? Math.min(...remaining.map((o) => o.y))
              : anchor.y;

          const targetSafeY = minRemainingY - 365;
          if (toPushBack.y > targetSafeY) {
            toPushBack.y += (targetSafeY - toPushBack.y) * Math.min(1, 5.5 * _dt);
          }
          toPushBack.speedMultiplier = Math.min(toPushBack.speedMultiplier, 0.52);
          toPushBack.isSwitchingLane = false;
          toPushBack.laneSwitchDirection = 0;
        }
      }
    }
  }

  private activatePowerUp(type: PowerUpType) {
    soundFX.playPowerUp(type);
    // Apply garage upgrade levels to power-up durations!
    const nitroDuration = 4.2 + (this.saveData.nitroLevel - 1) * 0.85;
    const shieldDuration = 12.0 + (this.saveData.shieldLevel - 1) * 2.5;
    const magnetDuration = 9.0 + (this.saveData.magnetLevel - 1) * 2.0;

    if (type === 'BOOSTER') {
      this.boosterTimeRemaining = nitroDuration;
      this.cashEarned += 80;
      this.shakeTimeRemaining = 0.18;
      this.shakeIntensity = 9;
      this.callouts.push({
        id: this.nextCalloutId++,
        text: 'NITRO BOOSTER! INVINCIBLE SPEED!',
        x: this.player.x,
        y: this.player.y - 75,
        color: '#00F5D4',
        life: 1.25,
      });
    } else if (type === 'MAGNET') {
      this.magnetTimeRemaining = magnetDuration;
      this.cashEarned += 60;
      this.callouts.push({
        id: this.nextCalloutId++,
        text: 'OWO MAGNET! PULLING ALL NAIRA!',
        x: this.player.x,
        y: this.player.y - 75,
        color: '#A855F7',
        life: 1.25,
      });
    } else {
      this.hasShield = true;
      this.shieldTimeRemaining = shieldDuration;
      this.cashEarned += 60;
      this.callouts.push({
        id: this.nextCalloutId++,
        text: 'AGBERO JUJU SHIELD ACTIVE!',
        x: this.player.x,
        y: this.player.y - 75,
        color: '#38BDF8',
        life: 1.25,
      });
    }
    this.syncHUD(true);
  }

  private smashObstacle(
    index: number,
    obsX: number,
    obsY: number,
    message: string,
    color: string,
    cashBonus: number
  ) {
    this.obstacles.splice(index, 1);
    this.cashEarned += cashBonus;
    this.shakeTimeRemaining = 0.24;
    this.shakeIntensity = 14;
    this.crashFlashAlpha = 0.45;
    soundFX.playSmash();

    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * 2 * i) / 16;
      const speed = 160 + Math.random() * 180;
      this.exhaustParticles.push({
        x: obsX,
        y: obsY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 7 + Math.random() * 6,
        life: 0,
        maxLife: 0.35,
        color: i % 2 === 0 ? '#FFCC00' : color,
      });
    }

    this.callouts.push({
      id: this.nextCalloutId++,
      text: message,
      x: this.player.x,
      y: this.player.y - 75,
      color,
      life: 1.15,
    });
    this.syncHUD(true);
  }

  private spawnWave(difficulty: number) {
    const allLanes: LaneIndex[] = [0, 1, 2];
    const vipBlockedLane = this.vipConvoy.active ? this.vipConvoy.lane : -1;
    const reachableOpenLanes = allLanes.filter(
      (lane) => Math.abs(lane - this.lastOpenLane) <= 1 && lane !== vipBlockedLane
    );
    const openPool =
      reachableOpenLanes.length > 0
        ? reachableOpenLanes
        : allLanes.filter((lane) => lane !== vipBlockedLane);
    const designatedOpenLane =
      openPool[Math.floor(Math.random() * openPool.length)] ?? this.lastOpenLane;
    this.lastOpenLane = designatedOpenLane;

    const candidateObstacleLanes = allLanes.filter(
      (lane) => lane !== designatedOpenLane && lane !== vipBlockedLane
    );
    if (Math.random() < 0.5) {
      candidateObstacleLanes.reverse();
    }

    // Early game is mostly 1 vehicle per wave; 2-vehicle waves ramp up gradually later in the run
    const twoLaneProbability = 0.08 + difficulty * 0.42;
    const desiredCount = Math.min(
      candidateObstacleLanes.length,
      Math.random() < twoLaneProbability ? 2 : 1
    );

    for (let i = 0; i < desiredCount; i++) {
      const lane = candidateObstacleLanes[i];
      const sameLaneBlocked = this.obstacles.some(
        (existing) => existing.lane === lane && existing.y < -950
      );
      if (sameLaneBlocked) continue;

      const type = this.pickObstacleType(difficulty, i);
      const spec = this.getObstacleSpec(type, difficulty);
      // Spawn far out on the 3D bridge horizon (-1480px => ~88m ahead) so buses never pop in abruptly!
      // Stagger 2-vehicle waves vertically by 260-340px so the player can easily weave diagonally between them!
      const staggerOffset = i === 1 ? -(260 + Math.random() * 80) : 0;
      const spawnY = -1460 - spec.height / 2 + staggerOffset;

      // Ensure spawning this vehicle does not create a 3-lane blockade with any existing vehicles near spawnY
      const occupiedLanesNearSpawn = new Set<number>([lane]);
      if (vipBlockedLane !== -1) {
        occupiedLanesNearSpawn.add(vipBlockedLane);
      }
      for (const existing of this.obstacles) {
        if (Math.abs(existing.y - spawnY) < 345) {
          occupiedLanesNearSpawn.add(existing.lane);
          occupiedLanesNearSpawn.add(existing.targetLane);
        }
      }
      if (occupiedLanesNearSpawn.size >= 3) {
        continue;
      }

      const overlapsPowerUp = this.powerUps.some(
        (pu) => pu.lane === lane && Math.abs(pu.y - spawnY) < 180
      );
      if (overlapsPowerUp) continue;

      // Determine if this Danfo will signal and switch lanes (only on single-vehicle waves at difficulty > 0.30)
      let laneSwitchDirection: -1 | 0 | 1 = 0;
      let targetLane: LaneIndex = lane;
      let blinkerTimer = 0;

      if (
        type === 'DANFO' &&
        desiredCount === 1 &&
        difficulty > 0.30 &&
        Math.random() < 0.24
      ) {
        const possibleTargets = allLanes.filter(
          (l) => Math.abs(l - lane) === 1 && l !== vipBlockedLane
        ) as LaneIndex[];
        if (possibleTargets.length > 0) {
          targetLane = possibleTargets[Math.floor(Math.random() * possibleTargets.length)];
          laneSwitchDirection = (targetLane - lane) as -1 | 1;
          blinkerTimer = 1.25; // Flashes amber turn signal for 1.25s before swerving early up the road
        }
      }

      this.obstacles.push({
        id: this.nextObstacleId++,
        type,
        lane,
        x: LANE_CENTERS[lane],
        targetLane,
        laneSwitchDirection,
        blinkerTimer,
        isSwitchingLane: false,
        hasSwitchedLane: false,
        y: spawnY,
        width: spec.width,
        height: spec.height,
        speedMultiplier: spec.speedMultiplier,
        passed: false,
        nearMissed: false,
        label: spec.label,
      });
    }
  }

  private spawnCollectibleTrail() {
    // Spawn a line of 3-4 Naira notes (or a high-value VIP Parcel) far out on the horizon in the open slalom lane
    const lane = this.lastOpenLane;
    const blocked = this.obstacles.some((o) => o.lane === lane && o.y < -1050);
    if (blocked) return;

    const isParcel = Math.random() < 0.22;
    if (isParcel) {
      this.collectibles.push({
        id: this.nextCollectibleId++,
        type: 'PARCEL',
        lane,
        x: LANE_CENTERS[lane],
        y: -1380,
        value: 80,
        spinPhase: 0,
        magnetized: false,
      });
    } else {
      const count = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        this.collectibles.push({
          id: this.nextCollectibleId++,
          type: 'NAIRA',
          lane,
          x: LANE_CENTERS[lane],
          y: -1350 - i * 74,
          value: 20,
          spinPhase: i * 0.6,
          magnetized: false,
        });
      }
    }
  }

  private spawnRoadHazard() {
    const candidateLanes: LaneIndex[] = [0, 1, 2];
    const clearLanes = candidateLanes.filter(
      (lane) => !this.obstacles.some((o) => o.lane === lane && o.y < -1050)
    );
    if (clearLanes.length === 0) return;

    const lane = clearLanes[Math.floor(Math.random() * clearLanes.length)];
    const type = this.stageIndex >= 3 || Math.random() < 0.4 ? 'PUDDLE' : 'POTHOLE';

    this.hazards.push({
      id: this.nextHazardId++,
      type,
      lane,
      y: -1360,
      width: 68,
      height: 46,
      triggered: false,
    });
  }

  private spawnPowerUp() {
    if (this.powerUps.length > 0) return;

    const candidateLanes: LaneIndex[] = [0, 1, 2];
    const clearLanes = candidateLanes.filter(
      (lane) => !this.obstacles.some((o) => o.lane === lane && o.y < -1050)
    );
    if (clearLanes.length === 0) return;

    const lane = clearLanes[Math.floor(Math.random() * clearLanes.length)];
    const r = Math.random();
    let type: PowerUpType = 'BOOSTER';
    if (!this.hasShield && r < 0.36) {
      type = 'SHIELD';
    } else if (this.magnetTimeRemaining <= 0 && r >= 0.36 && r < 0.66) {
      type = 'MAGNET';
    }

    this.powerUps.push({
      id: this.nextPowerUpId++,
      type,
      lane,
      y: -1360,
      radius: 28,
      pulsePhase: 0,
    });
  }

  private pickObstacleType(difficulty: number, slotIndex: number): ObstacleType {
    const r = Math.random();
    if (slotIndex === 1 && r > 0.72) {
      return r > 0.86 ? 'TAXI' : 'DANFO';
    }
    if (r < 0.34 + difficulty * 0.04) return 'DANFO';
    if (r < 0.52) return 'BRT';
    if (r < 0.72) return 'TAXI';
    if (r < 0.88 - difficulty * 0.04) return 'KEKE';
    return 'BARRICADE';
  }

  private getObstacleSpec(
    type: ObstacleType,
    difficulty: number
  ): {
    width: number;
    height: number;
    speedMultiplier: number;
    label?: string;
  } {
    const variance = (Math.random() - 0.5) * 0.06;
    switch (type) {
      case 'DANFO':
        return {
          width: 102,
          height: 186,
          speedMultiplier: 0.6 + difficulty * 0.08 + variance,
          label: DANFO_SLOGANS[Math.floor(Math.random() * DANFO_SLOGANS.length)],
        };
      case 'BRT':
        return {
          width: 108,
          height: 245,
          speedMultiplier: 0.55 + difficulty * 0.06 + variance * 0.5,
          label: 'LAGOS BRT',
        };
      case 'TAXI':
        return {
          width: 92,
          height: 152,
          speedMultiplier: 0.67 + difficulty * 0.08 + variance,
          label: 'LAGOS CAB',
        };
      case 'KEKE':
        return {
          width: 82,
          height: 128,
          speedMultiplier: 0.7 + difficulty * 0.08 + variance,
          label: KEKE_SLOGANS[Math.floor(Math.random() * KEKE_SLOGANS.length)],
        };
      case 'BARRICADE':
        return {
          width: 116,
          height: 64,
          speedMultiplier: 1.0,
          label: 'LASG STOP',
        };
    }
  }

  private triggerCollision(impactX: number, impactY: number) {
    this.isGameOver = true;
    this.player.isWheelie = false;
    this.impactX = impactX;
    this.impactY = impactY;
    this.shakeTimeRemaining = 0.42;
    this.shakeIntensity = 22;
    this.crashFlashAlpha = 0.85;
    soundFX.stopContinuousAudio();
    soundFX.playCrash();

    // Bank earned Naira & update persistent High Scores in localStorage!
    const finalCash = Math.round(this.cashEarned);
    const finalDist = Math.round(this.distanceTraveled);
    this.saveData.walletNaira += finalCash;
    if (finalCash > this.saveData.highScoreNaira) {
      this.saveData.highScoreNaira = finalCash;
      this.isNewRecord = true;
    }
    if (finalDist > this.saveData.bestDistanceMeters) {
      this.saveData.bestDistanceMeters = finalDist;
    }
    savePlayerSave(this.saveData);

    this.syncHUD(true);
  }

  private syncHUD(force: boolean) {
    if (!force && this.isGameOver) return;
    const distanceRemaining = Math.max(
      0,
      Math.round(this.nextStageMilestone - this.distanceTraveled)
    );
    const speedKmh = Math.round(
      75 +
      ((this.currentScrollSpeed - this.baseScrollSpeed) /
        (this.maxScrollSpeed - this.baseScrollSpeed)) *
      85
    );
    const stageDef = STAGES[(this.stageIndex - 1) % STAGES.length];

    this.onHUDUpdate({
      stageIndex: this.stageIndex,
      stageName: stageDef.name,
      distanceRemaining,
      distanceTraveled: Math.round(this.distanceTraveled),
      cashEarned: Math.round(this.cashEarned),
      walletNaira: this.saveData.walletNaira,
      highScoreNaira: this.saveData.highScoreNaira,
      bestDistanceMeters: this.saveData.bestDistanceMeters,
      speedKmh,
      nearMissCount: this.nearMissCount,
      comboMultiplier: this.comboMultiplier,
      hornCharge: Math.round(this.hornCharge),
      isWheelie: this.player.isWheelie,
      isBraking: this.player.isBraking,
      slipstreamProgress: Math.round(this.player.slipstreamProgress),
      missionPhase: this.mission.phase,
      missionTitle: this.mission.phase !== 'IDLE' ? this.mission.title : null,
      missionPickupName: this.mission.phase !== 'IDLE' ? this.mission.pickupName : null,
      missionDestination: this.mission.phase !== 'IDLE' ? this.mission.destination : null,
      missionSenderName: this.mission.phase !== 'IDLE' ? this.mission.senderName : null,
      missionOfferTimer: Number(Math.max(0, this.mission.offerTimeRemaining).toFixed(1)),
      missionDistanceLeft:
        this.mission.phase === 'PICKUP' || this.mission.phase === 'DROPOFF'
          ? Math.max(0, Math.round(this.mission.targetDistanceM - this.distanceTraveled))
          : 0,
      missionTargetLane:
        this.mission.phase === 'PICKUP' || this.mission.phase === 'DROPOFF'
          ? this.mission.targetLane
          : null,
      missionReward: this.mission.rewardNaira,
      playerLane: this.player.currentLane,
      minimapTraffic: this.obstacles
        .filter((o) => o.y < this.player.y + 40 && o.y > -1250)
        .slice(0, 6)
        .map((o) => ({
          lane: o.lane,
          normDist: Math.max(0, Math.min(1, (this.player.y - o.y) / 1450)),
          isBus: o.type === 'DANFO' || o.type === 'BRT',
        })),
      deliveriesCompleted: this.deliveriesCompleted,
      blackoutsSurvived: Math.max(
        this.blackoutsSurvived,
        Math.floor(this.distanceTraveled / 420)
      ),
      bikeName: (BIKE_SKINS[this.saveData.selectedSkin] || BIKE_SKINS.RED_BOXER).name,
      routeLabel:
        this.stageIndex >= 3
          ? 'Ojuelegba → Victoria Island'
          : this.stageIndex === 2
          ? 'Ojuelegba → Obalende'
          : 'Ojuelegba → Yaba',
      bossActive: this.bossDanfo.active && this.bossDanfo.timeRemaining > 0,
      bossTimeRemaining: Number(this.bossDanfo.timeRemaining.toFixed(1)),
      vipConvoyWarningLane:
        this.vipConvoy.active && this.vipConvoy.warningTimer > 0
          ? this.vipConvoy.lane
          : null,
      hasShield: this.hasShield,
      shieldTimeRemaining: Number(this.shieldTimeRemaining.toFixed(1)),
      boosterTimeRemaining: Number(this.boosterTimeRemaining.toFixed(1)),
      magnetTimeRemaining: Number(this.magnetTimeRemaining.toFixed(1)),
      isNewRecord: this.isNewRecord,
      canRevive:
        this.isGameOver &&
        !this.hasRevivedThisRun &&
        Math.round(this.cashEarned) + this.saveData.walletNaira >= this.reviveCost,
      reviveCost: this.reviveCost,
      isGameOver: this.isGameOver,
      isVictory: this.isVictory,
    });
  }

  // ============================================================================
  // FULL 3D BEHIND-THE-BIKE PERSPECTIVE RENDERING ENGINE (WITH LAGOS SKYLINE)
  // ============================================================================

  /**
   * Projects a 2D logical highway coordinate (worldX, worldY) into 3D Behind-the-Bike Camera Space:
   * - Includes smooth 3D Highway Curvature (roadCurve) and Bridge Arch Elevation (roadCrest) that bend
   *   and crest the highway toward the horizon while keeping the foreground player lane at 0 offset!
   * - Horizon line sits at y = 218 (top 30% of screen is the 3D Lagos Island Skyline, Sunset & Bridge Towers).
   * - Camera sits behind the player's Okada at y = 562 (scale = 1.0).
   */
  private project3D(worldX: number, worldY: number): {
    x: number;
    y: number;
    scale: number;
    depthT: number;
  } {
    const HORIZON_Y = 218;
    const PLAYER_REF_Y = 562;
    const MIN_WORLD_Y = -480;

    // Normalized depth t: 0 at distant spawn horizon (-480), 1.0 at player bike (562), >1.0 near bottom camera
    const rawT = (worldY - MIN_WORLD_Y) / (PLAYER_REF_Y - MIN_WORLD_Y);
    const clampedT = Math.max(0.01, rawT);

    // Smooth perspective foreshortening curve so distant traffic approaches naturally from the horizon
    const perspT = Math.pow(clampedT, 1.38);
    const scale = 0.22 + 0.78 * perspT;

    // Distance factor ahead of the player bike (0 at player bike, 1.0 at horizon)
    const distAhead = Math.max(0, 1 - Math.min(1, clampedT));
    // Smooth quadratic road bend & bridge arch crest
    const curveOffsetX = this.roadCurve * 105 * Math.pow(distAhead, 1.85);
    const crestOffsetY = -this.roadCrest * 22 * Math.sin(distAhead * Math.PI);

    const screenY = HORIZON_Y + (PLAYER_REF_Y - HORIZON_Y) * perspT + crestOffsetY;
    const screenX = ROAD_CENTER_X + curveOffsetX + (worldX - ROAD_CENTER_X) * scale;

    return { x: screenX, y: screenY, scale, depthT: clampedT };
  }

  public render(ctx: CanvasRenderingContext2D) {
    const canvasW = ctx.canvas.width || LOGICAL_WIDTH;
    const canvasH = ctx.canvas.height || LOGICAL_HEIGHT;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const MIN_VISIBLE_ROAD_CORRIDOR = ROAD_WIDTH + 150;
    const coverScale = Math.max(canvasW / LOGICAL_WIDTH, canvasH / LOGICAL_HEIGHT);
    const maxSafeHorizontalScale = canvasW / MIN_VISIBLE_ROAD_CORRIDOR;
    const baseScale = Math.min(coverScale, maxSafeHorizontalScale);
    const scale = baseScale * this.cameraZoom;

    ctx.save();
    ctx.fillStyle = '#09070F';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Steady 3D Chase-Cam Lateral Follow (No whole-screen rotation or sub-pixel jitter)
    const offsetX = Math.round(
      (canvasW - LOGICAL_WIDTH * scale) / 2 + this.cameraParallaxX * scale
    );
    const offsetY = Math.round((canvasH - LOGICAL_HEIGHT * scale) / 2);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    if (this.shakeTimeRemaining > 0) {
      const progress = this.shakeTimeRemaining / 0.42;
      const mag = Math.min(5, this.shakeIntensity * 0.45) * progress;
      const shakeX = Math.sin(this.elapsedTime * 45) * mag;
      const shakeY = Math.cos(this.elapsedTime * 38) * mag;
      ctx.translate(shakeX, shakeY);
    }

    const visibleLeft = -offsetX / scale - 120;
    const visibleTop = -offsetY / scale - 120;
    const visibleW = canvasW / scale + 240;
    const visibleH = canvasH / scale + 240;

    // 1. 3D Horizon Skybox, Volumetric Clouds, Detailed Lagos Island Skyscrapers & Lagoon Water
    this.draw3DSkyAndHorizon(ctx, visibleLeft, visibleTop, visibleW);

    // 2. 3D Perspective Segmented Expressway, Realistic Asphalt Material, Concrete Barriers & Streetlights
    this.draw3DExpressway(ctx);

    // 3. 3D Projected Skid Marks, Specular Headlight/Tail-Light Road Reflections & Road Hazards
    this.drawSkidMarks(ctx);
    this.drawAsphaltReflections(ctx);
    this.drawRoadHazards(ctx);

    // 4. Depth-Sorted 3D Collectibles, Power-Ups, Exhaust Particles, Traffic Vehicles & Bosses (Back-to-Front Painter's Algorithm)
    this.drawCollectibles(ctx);
    this.drawPowerUps(ctx);
    this.drawExhaustParticles(ctx);

    // Render Boss Danfo at horizon before closer traffic if active
    this.drawBossDanfo(ctx);

    const sortedObstacles = [...this.obstacles].sort((a, b) => a.y - b.y);
    for (const obs of sortedObstacles) {
      this.drawObstacle(ctx, obs);
    }

    this.drawVipConvoy(ctx);

    // 5. 3D Rear-Chase Player Okada & Rider in Foreground
    this.drawBikeGhostTrail(ctx);
    this.drawPlayerBike(ctx);
    this.drawSlipstreamDraftMeter(ctx);
    this.drawHornShockwave(ctx);
    this.drawLandmarkGates(ctx);
    this.drawRainWeather(ctx);

    // 6. AAA Additive HDR Bloom, Volumetric Streetlight Cones & Lens Vignette
    this.drawPostProcessingLightingPass(
      ctx,
      -offsetX / scale,
      -offsetY / scale,
      canvasW / scale,
      canvasH / scale
    );

    this.drawSpeechBubbles(ctx);
    this.drawFloatingCallouts(ctx);

    if (this.boosterTimeRemaining > 0) {
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.45)';
      ctx.lineWidth = 14;
      ctx.strokeRect(-offsetX / scale, -offsetY / scale, canvasW / scale, canvasH / scale);
    }

    if (this.isGameOver) {
      const pCrash = this.project3D(this.impactX, this.impactY);
      this.drawCrashImpactGraphic(ctx, pCrash.x, pCrash.y);
    }

    if (this.crashFlashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 204, 0, ${this.crashFlashAlpha * 0.45})`;
      ctx.fillRect(visibleLeft, visibleTop, visibleW, visibleH);
    }

    ctx.restore();
  }

  /**
   * Transparent 2D Comic/HUD Overlay rendered on top of the Three.js WebGL 3D Canvas:
   * Draws Pidgin speech bubbles, floating "+₦" swerve callouts, slipstream draft meter,
   * VIP Convoy countdown banner, Nitro speed border, and "GBOSA!" crash starburst!
   */
  public renderOverlay2D(ctx: CanvasRenderingContext2D) {
    const canvasW = ctx.canvas.width || LOGICAL_WIDTH;
    const canvasH = ctx.canvas.height || LOGICAL_HEIGHT;
    ctx.clearRect(0, 0, canvasW, canvasH);

    const MIN_VISIBLE_ROAD_CORRIDOR = ROAD_WIDTH + 150;
    const coverScale = Math.max(canvasW / LOGICAL_WIDTH, canvasH / LOGICAL_HEIGHT);
    const maxSafeHorizontalScale = canvasW / MIN_VISIBLE_ROAD_CORRIDOR;
    const baseScale = Math.min(coverScale, maxSafeHorizontalScale);
    const scale = baseScale * this.cameraZoom;

    ctx.save();
    const offsetX = Math.round(
      (canvasW - LOGICAL_WIDTH * scale) / 2 + this.cameraParallaxX * scale
    );
    const offsetY = Math.round((canvasH - LOGICAL_HEIGHT * scale) / 2);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // VIP Convoy Rear Warning Countdown Pill
    if (this.vipConvoy.active && this.vipConvoy.warningTimer > 0) {
      const cx = LANE_CENTERS[this.vipConvoy.lane];
      const pWarn = this.project3D(cx, 635);
      const isRedFlash = Math.floor(this.vipConvoy.sirenPhase) % 2 === 0;
      ctx.fillStyle = isRedFlash ? '#FF2E2E' : '#2563EB';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 4;
      this.fillRoundedRect(ctx, pWarn.x - 72, pWarn.y - 24, 144, 44, 8);
      this.strokeRoundedRect(ctx, pWarn.x - 72, pWarn.y - 24, 144, 44, 8);

      ctx.fillStyle = '#FFFDF7';
      ctx.font = '900 12px "Black Ops One", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('▲ OGA SIREN ▲', pWarn.x, pWarn.y - 7);
      ctx.font = '900 10px "JetBrains Mono", monospace';
      ctx.fillText(
        `CLEAR LANE ${this.vipConvoy.warningTimer.toFixed(1)}s`,
        pWarn.x,
        pWarn.y + 9
      );
    }

    this.drawSlipstreamDraftMeter(ctx);
    this.drawSpeechBubbles(ctx);
    this.drawFloatingCallouts(ctx);

    // Subtle Radial Speed Lines at screen edges from 80+ KM/H (sells real Lagos rush-hour velocity!)
    if (this.currentScrollSpeed > 440 && !this.isGameOver && this.mission.interactionType === 'NONE') {
      const speedFactor = Math.min(1, (this.currentScrollSpeed - 440) / 500);
      const isBoost = this.boosterTimeRemaining > 0;
      const lineAlpha = isBoost ? 0.34 : 0.08 + speedFactor * 0.16;
      ctx.save();
      ctx.strokeStyle = isBoost
        ? `rgba(0, 245, 212, ${lineAlpha})`
        : `rgba(255, 232, 185, ${lineAlpha})`;
      ctx.lineWidth = isBoost ? 2.4 : 1.5;
      const cx = LOGICAL_WIDTH / 2;
      const cy = LOGICAL_HEIGHT * 0.42;
      const count = isBoost ? 14 : 8;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (this.elapsedTime * 0.6) % 0.4;
        const phase = (this.elapsedTime * (isBoost ? 4.8 : 2.6) + i * 0.37) % 1;
        const rInner = 290 + phase * 180;
        const rOuter = rInner + (isBoost ? 145 : 65 + speedFactor * 55);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
        ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.boosterTimeRemaining > 0) {
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.45)';
      ctx.lineWidth = 14;
      ctx.strokeRect(-offsetX / scale, -offsetY / scale, canvasW / scale, canvasH / scale);
    }

    if (this.isGameOver) {
      const pCrash = this.project3D(this.impactX, this.impactY);
      this.drawCrashImpactGraphic(ctx, pCrash.x, pCrash.y);
    }

    if (this.crashFlashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 204, 0, ${this.crashFlashAlpha * 0.42})`;
      ctx.fillRect(
        -offsetX / scale - 80,
        -offsetY / scale - 80,
        canvasW / scale + 160,
        canvasH / scale + 160
      );
    }

    ctx.restore();
  }

  /**
   * 1. Renders the 3D Horizon Skybox, Layered Dusk Clouds, Volumetric Sun/Neon Moon,
   * Photorealistic Victoria Island Skyscraper Skyline, Lekki-Ikoyi Cable-Stay Bridge Pylons,
   * and Textured 3rd Mainland Lagoon Water with Sun-Path Reflections & Bridge Support Piers.
   */
  private draw3DSkyAndHorizon(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    width: number
  ) {
    const HORIZON_Y = 218;
    const stageMod = (this.stageIndex - 1) % 3;
    const vanishX = ROAD_CENTER_X + this.roadCurve * 105;

    // Sky Gradient above Horizon
    const skyGrad = ctx.createLinearGradient(0, Math.min(0, top), 0, HORIZON_Y);
    if (stageMod === 0) {
      // Stage 1: Lagos Golden Hour Sunset
      skyGrad.addColorStop(0, '#0B0617');
      skyGrad.addColorStop(0.38, '#2C0F34');
      skyGrad.addColorStop(0.72, '#8F242C');
      skyGrad.addColorStop(0.92, '#E06419');
      skyGrad.addColorStop(1, '#FFAC2E');
    } else if (stageMod === 1) {
      // Stage 2: Eko Bridge Neon Cyberpunk Dusk
      skyGrad.addColorStop(0, '#04040E');
      skyGrad.addColorStop(0.45, '#110C2E');
      skyGrad.addColorStop(0.82, '#340E4D');
      skyGrad.addColorStop(1, '#00F5D4');
    } else {
      // Stage 3: Lekki-Ikoyi Monsoon Storm Sky
      skyGrad.addColorStop(0, '#030711');
      skyGrad.addColorStop(0.5, '#0D1B30');
      skyGrad.addColorStop(0.85, '#1B3556');
      skyGrad.addColorStop(1, '#38BDF8');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(left, top, width, HORIZON_Y - top + 4);

    // Layered Atmospheric Horizon Cloud Bands
    const cloudDrift = (this.elapsedTime * 6) % 320;
    const cloudColor =
      stageMod === 0
        ? 'rgba(255, 140, 50, 0.14)'
        : stageMod === 1
          ? 'rgba(168, 85, 247, 0.14)'
          : 'rgba(56, 189, 248, 0.12)';
    ctx.fillStyle = cloudColor;
    for (let cx = left - 160 + cloudDrift; cx < left + width + 160; cx += 280) {
      ctx.beginPath();
      ctx.ellipse(cx, HORIZON_Y - 125, 130, 14, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 85, HORIZON_Y - 92, 105, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Giant Glowing Sunset / Synthwave Sun Disc at the Vanishing Point
    const sunY = HORIZON_Y - 38;
    const sunRadius = 86;
    const sunGrad = ctx.createRadialGradient(vanishX, sunY, 8, vanishX, sunY, sunRadius * 1.65);
    if (stageMod === 0) {
      sunGrad.addColorStop(0, '#FFFDF5');
      sunGrad.addColorStop(0.38, '#FFD633');
      sunGrad.addColorStop(0.7, 'rgba(255, 82, 18, 0.48)');
      sunGrad.addColorStop(1, 'rgba(255, 69, 0, 0)');
    } else {
      sunGrad.addColorStop(0, '#F0F9FF');
      sunGrad.addColorStop(0.42, '#00F5D4');
      sunGrad.addColorStop(0.72, 'rgba(168, 85, 247, 0.45)');
      sunGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(vanishX, sunY, sunRadius * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Iconic Lekki-Ikoyi A-Frame Cable-Stay Suspension Bridge Tower with Steel Cross-Bracing & Aviation Beacons
    const towerX = vanishX;
    const towerTopY = HORIZON_Y - 152;
    ctx.strokeStyle = 'rgba(22, 17, 36, 0.9)';
    ctx.lineWidth = 2.2;
    for (let c = 1; c <= 8; c++) {
      ctx.beginPath();
      ctx.moveTo(towerX - 3, towerTopY + 16 + c * 2);
      ctx.lineTo(towerX - 42 - c * 34, HORIZON_Y);
      ctx.moveTo(towerX + 3, towerTopY + 16 + c * 2);
      ctx.lineTo(towerX + 42 + c * 34, HORIZON_Y);
      ctx.stroke();
    }

    // Center A-Frame Concrete Pylon with 3D Edge Rim-Lighting
    const pylonGrad = ctx.createLinearGradient(towerX - 34, towerTopY, towerX + 34, HORIZON_Y);
    pylonGrad.addColorStop(0, '#1D182B');
    pylonGrad.addColorStop(0.5, '#0F0C18');
    pylonGrad.addColorStop(1, '#231B33');
    ctx.fillStyle = pylonGrad;
    ctx.beginPath();
    ctx.moveTo(towerX - 7, towerTopY);
    ctx.lineTo(towerX + 7, towerTopY);
    ctx.lineTo(towerX + 36, HORIZON_Y);
    ctx.lineTo(towerX + 21, HORIZON_Y);
    ctx.lineTo(towerX, towerTopY + 44);
    ctx.lineTo(towerX - 21, HORIZON_Y);
    ctx.lineTo(towerX - 36, HORIZON_Y);
    ctx.closePath();
    ctx.fill();

    // Horizontal Pylon Cross-Strut & Red Aircraft Warning Beacon at Peak
    ctx.fillRect(towerX - 18, towerTopY + 76, 36, 7);
    const beaconPulse = 0.55 + 0.45 * Math.sin(this.elapsedTime * 8);
    ctx.fillStyle = `rgba(255, 35, 35, ${beaconPulse})`;
    ctx.beginPath();
    ctx.arc(towerX, towerTopY - 2, 4, 0, Math.PI * 2);
    ctx.fill();

    // Distant Lagos Island / Victoria Island Skyscraper Skyline with 3D Depth faces & Rooftop Masts
    const buildings = [
      { dx: -510, w: 48, h: 74, spire: true },
      { dx: -450, w: 40, h: 102, spire: false },
      { dx: -398, w: 56, h: 62, spire: false },
      { dx: -332, w: 44, h: 122, spire: true },
      { dx: -278, w: 50, h: 82, spire: false },
      { dx: -218, w: 36, h: 52, spire: false },
      { dx: 185, w: 42, h: 62, spire: false },
      { dx: 235, w: 52, h: 114, spire: true },
      { dx: 296, w: 38, h: 82, spire: false },
      { dx: 344, w: 60, h: 96, spire: true },
      { dx: 414, w: 46, h: 68, spire: false },
      { dx: 470, w: 54, h: 104, spire: false },
    ];

    const skyParallax = vanishX * 0.4 + ROAD_CENTER_X * 0.6;
    for (const b of buildings) {
      const bx = skyParallax + b.dx;
      const by = HORIZON_Y - b.h;

      // Main Building Front Facade
      const bGrad = ctx.createLinearGradient(bx, by, bx + b.w, HORIZON_Y);
      bGrad.addColorStop(0, '#161324');
      bGrad.addColorStop(1, '#0B0913');
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, by, b.w, b.h);

      // 3D Sun-Lit Inner Side Edge on Building
      const isLeftBuilding = b.dx < 0;
      ctx.fillStyle =
        stageMod === 0 ? 'rgba(255, 165, 50, 0.25)' : 'rgba(0, 245, 212, 0.22)';
      ctx.fillRect(isLeftBuilding ? bx + b.w - 3 : bx, by, 3, b.h);

      // Rooftop Communication Mast & Red Aviation Beacon
      if (b.spire) {
        ctx.strokeStyle = '#262138';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx + b.w / 2, by);
        ctx.lineTo(bx + b.w / 2, by - 16);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 46, 46, ${beaconPulse})`;
        ctx.beginPath();
        ctx.arc(bx + b.w / 2, by - 17, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing Glass Curtain-Wall Office Windows
      ctx.fillStyle = stageMod === 1 ? 'rgba(0, 245, 212, 0.48)' : 'rgba(255, 208, 70, 0.45)';
      for (let wy = by + 8; wy < HORIZON_Y - 8; wy += 10) {
        for (let wx = bx + 5; wx < bx + b.w - 7; wx += 9) {
          if ((wx + wy) % 3 !== 0) {
            ctx.fillRect(wx, wy, 4, 4.5);
          }
        }
      }
    }

    // Lagos Lagoon Water Stretching from Horizon Downward on Both Sides of the Bridge
    const waterGrad = ctx.createLinearGradient(0, HORIZON_Y, 0, LOGICAL_HEIGHT + 400);
    if (stageMod === 0) {
      waterGrad.addColorStop(0, '#4A2034');
      waterGrad.addColorStop(0.22, '#23162E');
      waterGrad.addColorStop(0.65, '#110C1C');
      waterGrad.addColorStop(1, '#07060C');
    } else if (stageMod === 1) {
      waterGrad.addColorStop(0, '#1B1442');
      waterGrad.addColorStop(0.3, '#0C0C26');
      waterGrad.addColorStop(1, '#04040B');
    } else {
      waterGrad.addColorStop(0, '#162F4D');
      waterGrad.addColorStop(0.3, '#0B182B');
      waterGrad.addColorStop(1, '#040811');
    }
    ctx.fillStyle = waterGrad;
    ctx.fillRect(left, HORIZON_Y, width, LOGICAL_HEIGHT - HORIZON_Y + 500);

    // Shoreline Horizon Mist & Shimmering Lagoon Water Reflections
    const mistGrad = ctx.createLinearGradient(0, HORIZON_Y - 6, 0, HORIZON_Y + 26);
    mistGrad.addColorStop(0, 'rgba(255, 190, 100, 0)');
    mistGrad.addColorStop(
      0.5,
      stageMod === 0 ? 'rgba(255, 160, 60, 0.22)' : 'rgba(0, 245, 212, 0.16)'
    );
    mistGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(left, HORIZON_Y - 6, width, 32);

    ctx.strokeStyle =
      stageMod === 1 ? 'rgba(0, 245, 212, 0.14)' : 'rgba(255, 185, 55, 0.16)';
    const waterDrift = (this.sceneryScrollOffset * 0.18) % 160;
    for (let wy = -380 + waterDrift; wy < 820; wy += 160) {
      const pLeft = this.project3D(ROAD_LEFT - 180, wy);
      const pRight = this.project3D(ROAD_RIGHT + 180, wy);
      ctx.lineWidth = Math.max(1, 2.5 * pLeft.scale);
      ctx.beginPath();
      ctx.moveTo(pLeft.x - 130 * pLeft.scale, pLeft.y);
      ctx.lineTo(pLeft.x - 20 * pLeft.scale, pLeft.y);
      ctx.moveTo(pRight.x + 20 * pRight.scale, pRight.y);
      ctx.lineTo(pRight.x + 130 * pRight.scale, pRight.y);
      ctx.stroke();
    }
  }

  /**
   * 2. Renders the 3D Perspective Segmented Highway with Photorealistic Worn Asphalt Texturing,
   * Oil/Bitumen Center Streaks, Concrete Bridge Piers Descending into the Lagoon,
   * Weathered Concrete Jersey Barriers, Rumble Strips & Metallic 3D Streetlight Poles.
   */
  private draw3DExpressway(ctx: CanvasRenderingContext2D) {
    const FAR_Y = -480;
    const NEAR_Y = 920;

    // 0. 3rd Mainland Bridge Heavy Concrete Support Piers descending from under the bridge deck into the Lagoon
    const pierPeriod = 320;
    const pierOffset = this.asphaltGrainOffset % pierPeriod;
    for (let wy = FAR_Y + pierOffset; wy < NEAR_Y - 120; wy += pierPeriod) {
      const pL = this.project3D(ROAD_LEFT - 26, wy);
      const pR = this.project3D(ROAD_RIGHT + 26, wy);
      const pierW = Math.max(6, 26 * pL.scale);
      const pierH = Math.max(16, 115 * pL.scale);

      const pierGradL = ctx.createLinearGradient(pL.x - pierW, 0, pL.x + pierW, 0);
      pierGradL.addColorStop(0, '#0D0B12');
      pierGradL.addColorStop(0.5, '#272433');
      pierGradL.addColorStop(1, '#12101A');
      ctx.fillStyle = pierGradL;
      ctx.fillRect(pL.x - pierW / 2, pL.y, pierW, pierH);
      ctx.fillRect(pR.x - pierW / 2, pR.y, pierW, pierH);
    }

    // 1 & 2. Render Segmented 3D Curved & Arched Bridge Apron + Realistic Multi-Tone Asphalt Road Deck
    const deckStep = 65;
    for (let wy = FAR_Y; wy < NEAR_Y; wy += deckStep) {
      const wyNext = Math.min(NEAR_Y, wy + deckStep + 2);
      const pFL = this.project3D(ROAD_LEFT, wy);
      const pFR = this.project3D(ROAD_RIGHT, wy);
      const pNL = this.project3D(ROAD_LEFT, wyNext);
      const pNR = this.project3D(ROAD_RIGHT, wyNext);

      // Bridge Concrete Under-Deck Apron Slice with subtle bevel
      ctx.fillStyle = '#15131D';
      ctx.beginPath();
      ctx.moveTo(pFL.x - 44 * pFL.scale, pFL.y);
      ctx.lineTo(pFR.x + 44 * pFR.scale, pFR.y);
      ctx.lineTo(pNR.x + 44 * pNR.scale, pNR.y);
      ctx.lineTo(pNL.x - 44 * pNL.scale, pNL.y);
      ctx.closePath();
      ctx.fill();

      // Main 3D Asphalt Slice with Horizontal Depth & Crown Shading
      const sliceGrad = ctx.createLinearGradient(pNL.x, 0, pNR.x, 0);
      sliceGrad.addColorStop(0, '#181622');
      sliceGrad.addColorStop(0.15, '#252232');
      sliceGrad.addColorStop(0.5, '#2A2738');
      sliceGrad.addColorStop(0.85, '#252232');
      sliceGrad.addColorStop(1, '#181622');
      ctx.fillStyle = sliceGrad;
      ctx.beginPath();
      ctx.moveTo(pFL.x, pFL.y);
      ctx.lineTo(pFR.x, pFR.y);
      ctx.lineTo(pNR.x, pNR.y);
      ctx.lineTo(pNL.x, pNL.y);
      ctx.closePath();
      ctx.fill();

      // Realistic Dual Tire-Wear Polish Tracks & Center Dark Oil/Bitumen Drip Strip per Lane
      for (let lane = 0; lane < 3; lane++) {
        const laneX = LANE_CENTERS[lane];

        // Dark oil/tar center strip where vehicle engines drip
        const pOil1 = this.project3D(laneX, wy);
        const pOil2 = this.project3D(laneX, wyNext);
        ctx.strokeStyle = 'rgba(10, 9, 15, 0.32)';
        ctx.lineWidth = Math.max(4, 24 * pOil2.scale);
        ctx.beginPath();
        ctx.moveTo(pOil1.x, pOil1.y);
        ctx.lineTo(pOil2.x, pOil2.y);
        ctx.stroke();

        // Left & Right polished tire tracks in each lane
        for (const wheelTrackOffset of [-34, 34]) {
          const pT1 = this.project3D(laneX + wheelTrackOffset, wy);
          const pT2 = this.project3D(laneX + wheelTrackOffset, wyNext);
          ctx.strokeStyle = 'rgba(255, 210, 110, 0.048)';
          ctx.lineWidth = Math.max(3, 18 * pT2.scale);
          ctx.beginPath();
          ctx.moveTo(pT1.x, pT1.y);
          ctx.lineTo(pT2.x, pT2.y);
          ctx.stroke();
        }
      }
    }

    // 2B. 3D Projected Asphalt Micro-Aggregate Tar Speckles & Sealed Road Cracks (Moves smoothly in 3D perspective!)
    const specklePeriod = 140;
    const speckleOffset = this.asphaltGrainOffset % specklePeriod;
    for (let wy = FAR_Y + speckleOffset; wy < NEAR_Y; wy += specklePeriod) {
      const rowSeed = Math.round((wy - this.asphaltGrainOffset) / specklePeriod);
      for (let lane = 0; lane < 3; lane++) {
        const lx = LANE_CENTERS[lane] + ((rowSeed * 37 + lane * 53) % 76) - 38;
        const pSpeck = this.project3D(lx, wy);
        if (pSpeck.scale > 0.3) {
          // Tar patch / aggregate fleck
          ctx.fillStyle = 'rgba(255, 245, 220, 0.08)';
          ctx.fillRect(
            pSpeck.x,
            pSpeck.y,
            Math.max(1.5, 6 * pSpeck.scale),
            Math.max(1, 2.5 * pSpeck.scale)
          );
          ctx.fillStyle = 'rgba(8, 7, 12, 0.35)';
          ctx.fillRect(
            pSpeck.x - 14 * pSpeck.scale,
            pSpeck.y + 4 * pSpeck.scale,
            Math.max(2, 9 * pSpeck.scale),
            Math.max(1, 3 * pSpeck.scale)
          );
        }
      }
    }

    // Horizontal 3rd Mainland Bridge Steel Expansion Joints with Metallic Specular Highlight
    const seamPeriod = 220;
    const seamOffset = this.asphaltGrainOffset % seamPeriod;
    for (let wy = FAR_Y + seamOffset; wy < NEAR_Y; wy += seamPeriod) {
      const pL = this.project3D(ROAD_LEFT, wy);
      const pR = this.project3D(ROAD_RIGHT, wy);
      ctx.strokeStyle = 'rgba(9, 8, 13, 0.72)';
      ctx.lineWidth = Math.max(1.2, 3.8 * pL.scale);
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
      ctx.stroke();

      // Metallic expansion joint lip highlight
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
      ctx.lineWidth = Math.max(0.8, 1.6 * pL.scale);
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y + 2 * pL.scale);
      ctx.lineTo(pR.x, pR.y + 2 * pL.scale);
      ctx.stroke();
    }

    // 3. 3D Perspective Yellow & Black Hazard Rumble Strips + Concrete Jersey Barriers
    const segWorldLen = 110;
    const segOffset = this.barrierScrollOffset % segWorldLen;
    const barrierW = 36;
    const stripW = 14;

    for (let wy = FAR_Y + segOffset; wy < NEAR_Y; wy += segWorldLen) {
      const wyNext = wy + segWorldLen;
      const isYellow = Math.floor((wy - this.barrierScrollOffset) / segWorldLen) % 2 === 0;

      // Left & Right Rumble Strip Quads
      this.draw3DQuad(
        ctx,
        ROAD_LEFT,
        wy,
        ROAD_LEFT + stripW,
        wyNext,
        isYellow ? '#FFCC00' : '#0D0C10',
        '#0D0C10'
      );
      this.draw3DQuad(
        ctx,
        ROAD_RIGHT - stripW,
        wy,
        ROAD_RIGHT,
        wyNext,
        isYellow ? '#FFCC00' : '#0D0C10',
        '#0D0C10'
      );

      // Left & Right Raised 3D Concrete Side Barriers
      this.draw3DBarrierSegment(ctx, ROAD_LEFT - barrierW, ROAD_LEFT, wy, wyNext - 3, true);
      this.draw3DBarrierSegment(ctx, ROAD_RIGHT, ROAD_RIGHT + barrierW, wy, wyNext - 3, false);
    }

    // 4. 3D Perspective White Dashed Lane Dividers & Cat's-Eye Reflectors
    const dividerX1 = ROAD_LEFT + LANE_WIDTH;
    const dividerX2 = ROAD_LEFT + LANE_WIDTH * 2;
    const dashPeriod = 150;
    const dashLen = 78;
    const dashOffset = this.roadScrollOffset % dashPeriod;

    for (let wy = FAR_Y + dashOffset; wy < NEAR_Y; wy += dashPeriod) {
      for (const divX of [dividerX1, dividerX2]) {
        this.draw3DQuad(
          ctx,
          divX - 5,
          wy,
          divX + 5,
          wy + dashLen,
          '#FFFDF7',
          '#0D0C10'
        );

        // Amber Cat's-Eye Reflector Stud between dashes
        const studP = this.project3D(divX, wy + dashLen + 26);
        const studW = Math.max(2, 9 * studP.scale);
        const studH = Math.max(1.5, 6 * studP.scale);
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(studP.x - studW / 2, studP.y - studH / 2, studW, studH);
      }
    }

    // 5. 3D Vertical Highway Streetlight Poles & Cantilever Lamps Rising from the Barriers
    const polePeriod = 240;
    const poleOffset = this.asphaltGrainOffset % polePeriod;
    const stageMod = (this.stageIndex - 1) % 3;
    const lampBulbColor = stageMod === 1 ? '#00F5D4' : '#FFCC00';

    for (let wy = FAR_Y + poleOffset; wy < NEAR_Y - 60; wy += polePeriod) {
      for (const isLeft of [true, false]) {
        const baseX = isLeft ? ROAD_LEFT - 32 : ROAD_RIGHT + 32;
        const pBase = this.project3D(baseX, wy);
        const poleH = 175 * pBase.scale;
        const armReach = (isLeft ? 1 : -1) * 72 * pBase.scale;

        ctx.strokeStyle = '#2B2838';
        ctx.lineWidth = Math.max(1.5, 6 * pBase.scale);
        ctx.beginPath();
        ctx.moveTo(pBase.x, pBase.y);
        ctx.lineTo(pBase.x, pBase.y - poleH);
        ctx.lineTo(pBase.x + armReach, pBase.y - poleH - 8 * pBase.scale);
        ctx.stroke();

        // Glowing 3D Streetlight Fixture Head
        const lampX = pBase.x + armReach;
        const lampY = pBase.y - poleH - 8 * pBase.scale;
        ctx.fillStyle = lampBulbColor;
        ctx.beginPath();
        ctx.arc(lampX, lampY, Math.max(2, 7 * pBase.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private draw3DQuad(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    fill: string,
    stroke?: string
  ) {
    const pTL = this.project3D(x1, y1);
    const pTR = this.project3D(x2, y1);
    const pBR = this.project3D(x2, y2);
    const pBL = this.project3D(x1, y2);

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pTL.x, pTL.y);
    ctx.lineTo(pTR.x, pTR.y);
    ctx.lineTo(pBR.x, pBR.y);
    ctx.lineTo(pBL.x, pBL.y);
    ctx.closePath();
    ctx.fill();

    if (stroke && pBL.scale > 0.32) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1, 2.5 * pBL.scale);
      ctx.stroke();
    }
  }

  private draw3DBarrierSegment(
    ctx: CanvasRenderingContext2D,
    x1: number,
    x2: number,
    y1: number,
    y2: number,
    isLeft: boolean
  ) {
    const pTL = this.project3D(x1, y1);
    const pTR = this.project3D(x2, y1);
    const pBR = this.project3D(x2, y2);
    const pBL = this.project3D(x1, y2);

    const hFar = 26 * pTL.scale;
    const hNear = 26 * pBL.scale;

    // Inner traffic-facing vertical concrete wall with realistic weathered gradient & grime at base
    const wallGrad = ctx.createLinearGradient(0, pBR.y - hNear, 0, pBR.y);
    wallGrad.addColorStop(0, '#726D82');
    wallGrad.addColorStop(0.65, '#524E61');
    wallGrad.addColorStop(1, '#2D2A37');
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(pTR.x, pTR.y);
      ctx.lineTo(pBR.x, pBR.y);
      ctx.lineTo(pBR.x, pBR.y - hNear);
      ctx.lineTo(pTR.x, pTR.y - hFar);
    } else {
      ctx.moveTo(pTL.x, pTL.y);
      ctx.lineTo(pBL.x, pBL.y);
      ctx.lineTo(pBL.x, pBL.y - hNear);
      ctx.lineTo(pTL.x, pTL.y - hFar);
    }
    ctx.closePath();
    ctx.fill();

    // Raised Top Beveled Cap of Concrete Jersey Barrier
    const capGrad = ctx.createLinearGradient(pBL.x, 0, pBR.x, 0);
    capGrad.addColorStop(0, isLeft ? '#847E96' : '#B5B0C4');
    capGrad.addColorStop(1, isLeft ? '#B5B0C4' : '#847E96');
    ctx.fillStyle = capGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = Math.max(1, 2.5 * pBL.scale);
    ctx.beginPath();
    ctx.moveTo(pTL.x, pTL.y - hFar);
    ctx.lineTo(pTR.x, pTR.y - hFar);
    ctx.lineTo(pBR.x, pBR.y - hNear);
    ctx.lineTo(pBL.x, pBL.y - hNear);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Top Galvanized Steel Bridge Handrail Pipe above the concrete barrier
    if (pBL.scale > 0.25) {
      const railFar = 40 * pTL.scale;
      const railNear = 40 * pBL.scale;
      const railXFar = isLeft ? (pTL.x + pTR.x) * 0.5 : (pTL.x + pTR.x) * 0.5;
      const railXNear = isLeft ? (pBL.x + pBR.x) * 0.5 : (pBL.x + pBR.x) * 0.5;

      // Vertical rail stanchion post
      ctx.strokeStyle = '#3F3C4D';
      ctx.lineWidth = Math.max(1, 2.2 * pBL.scale);
      ctx.beginPath();
      ctx.moveTo(railXNear, pBR.y - hNear);
      ctx.lineTo(railXNear, pBR.y - railNear);
      ctx.stroke();

      // Continuous metallic handrail bar
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = Math.max(1, 2.5 * pBL.scale);
      ctx.beginPath();
      ctx.moveTo(railXFar, pTR.y - railFar);
      ctx.lineTo(railXNear, pBR.y - railNear);
      ctx.stroke();
    }

    // Glowing Amber Barrier Reflector
    const refX = isLeft ? (pTR.x + pBR.x) / 2 : (pTL.x + pBL.x) / 2;
    const refY = (pTR.y + pBR.y) / 2 - (hFar + hNear) * 0.28;
    ctx.fillStyle = '#FF5500';
    ctx.fillRect(
      refX - 2 * pBL.scale,
      refY - 3 * pBL.scale,
      Math.max(1.5, 4.5 * pBL.scale),
      Math.max(2, 6.5 * pBL.scale)
    );
  }

  /**
   * Tire Skid Marks left on asphalt during sharp high-speed lane swerves (3D Projected)
   */
  private drawSkidMarks(ctx: CanvasRenderingContext2D) {
    if (this.skidMarks.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const sk of this.skidMarks) {
      const p1 = this.project3D(sk.x1, sk.y1);
      const p2 = this.project3D(sk.x2, sk.y2);
      ctx.strokeStyle = `rgba(13, 12, 16, ${Math.max(0, sk.alpha)})`;
      ctx.lineWidth = Math.max(2, 9 * p2.scale);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Specular Wet-Asphalt Reflections of Vehicle Tail-Lights & Headlights (3D Projected)
   */
  private drawAsphaltReflections(ctx: CanvasRenderingContext2D) {
    ctx.save();
    const wetness = this.stageIndex >= 3 ? 0.34 : this.stageIndex === 2 ? 0.24 : 0.16;

    for (const obs of this.obstacles) {
      if (obs.type === 'BARRICADE') continue;
      const pObs = this.project3D(obs.x, obs.y);
      const s = pObs.scale;
      const hw = (obs.width * s) / 2;
      const hh = (obs.height * s * 0.72) / 2;

      // Forward Golden Headlight Cone on Asphalt ahead of Danfo & Keke
      const headLen = 110 * s;
      const headGrad = ctx.createLinearGradient(
        pObs.x,
        pObs.y - hh,
        pObs.x,
        pObs.y - hh - headLen
      );
      headGrad.addColorStop(0, `rgba(255, 224, 102, ${wetness * 1.3})`);
      headGrad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.moveTo(pObs.x - hw * 0.7, pObs.y - hh);
      ctx.lineTo(pObs.x - hw * 1.15, pObs.y - hh - headLen);
      ctx.lineTo(pObs.x + hw * 1.15, pObs.y - hh - headLen);
      ctx.lineTo(pObs.x + hw * 0.7, pObs.y - hh);
      ctx.closePath();
      ctx.fill();

      // Rear Crimson Tail-Light Specular Smear on Asphalt behind Danfo & Keke
      const tailLen = 68 * s;
      const tailGrad = ctx.createLinearGradient(
        pObs.x,
        pObs.y + hh,
        pObs.x,
        pObs.y + hh + tailLen
      );
      tailGrad.addColorStop(0, `rgba(255, 46, 46, ${wetness * 1.45})`);
      tailGrad.addColorStop(1, 'rgba(255, 46, 46, 0)');
      ctx.fillStyle = tailGrad;
      ctx.fillRect(pObs.x - hw + 4 * s, pObs.y + hh, 20 * s, tailLen);
      ctx.fillRect(pObs.x + hw - 24 * s, pObs.y + hh, 20 * s, tailLen);
    }

    ctx.restore();
  }

  /**
   * 3-Frame Translucent Afterimage Ghost Trail behind the Biker during Nitro Boost (3D Projected)
   */
  private drawBikeGhostTrail(ctx: CanvasRenderingContext2D) {
    if (this.bikeGhostTrail.length === 0) return;
    const { width, height } = this.player;
    for (const g of this.bikeGhostTrail) {
      const pG = this.project3D(g.x, g.y);
      ctx.save();
      ctx.translate(pG.x, pG.y);
      ctx.scale(pG.scale, pG.scale);
      ctx.rotate(g.tilt);
      ctx.globalAlpha = Math.max(0, g.alpha * 0.55);
      ctx.fillStyle = '#00F5D4';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, width * 0.42, height * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawRoadHazards(ctx: CanvasRenderingContext2D) {
    for (const haz of this.hazards) {
      const pHaz = this.project3D(LANE_CENTERS[haz.lane], haz.y);
      ctx.save();
      ctx.translate(pHaz.x, pHaz.y);
      // Perspective foreshortening on flat road hazards
      ctx.scale(pHaz.scale, pHaz.scale * 0.65);

      if (haz.type === 'POTHOLE') {
        ctx.fillStyle = '#0D0C10';
        ctx.strokeStyle = '#474450';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, haz.width / 2, haz.height / 2, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1E1B24';
        ctx.beginPath();
        ctx.ellipse(0, 3, haz.width * 0.35, haz.height * 0.32, 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
        ctx.strokeStyle = '#0D0C10';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, haz.width / 2 + 4, haz.height / 2, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.ellipse(-8, -4, 12, 4, -0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawCollectibles(ctx: CanvasRenderingContext2D) {
    for (const item of this.collectibles) {
      const pItem = this.project3D(item.x, item.y);
      const bounce = Math.sin(item.spinPhase) * 4 * pItem.scale;
      ctx.save();
      ctx.translate(pItem.x, pItem.y - 12 * pItem.scale + bounce);
      ctx.scale(pItem.scale, pItem.scale);

      if (item.type === 'NAIRA') {
        ctx.fillStyle = 'rgba(22, 163, 74, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#16A34A';
        ctx.strokeStyle = '#0D0C10';
        ctx.lineWidth = 3.5;
        this.fillRoundedRect(ctx, -18, -11, 36, 22, 5);
        this.strokeRoundedRect(ctx, -18, -11, 36, 22, 5);

        ctx.fillStyle = '#FFCC00';
        ctx.fillRect(-5, -11, 10, 22);

        ctx.fillStyle = '#FFFDF7';
        ctx.font = '900 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('₦', 0, 0.5);
      } else {
        ctx.fillStyle = 'rgba(0, 245, 212, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFCC00';
        ctx.strokeStyle = '#0D0C10';
        ctx.lineWidth = 4;
        this.fillRoundedRect(ctx, -17, -15, 34, 30, 6);
        this.strokeRoundedRect(ctx, -17, -15, 34, 30, 6);

        ctx.fillStyle = '#FF2E2E';
        ctx.fillRect(-17, -3, 34, 6);
        ctx.fillRect(-3, -15, 6, 30);
      }

      ctx.restore();
    }
  }

  private drawPowerUps(ctx: CanvasRenderingContext2D) {
    for (const pu of this.powerUps) {
      const pPu = this.project3D(LANE_CENTERS[pu.lane], pu.y);
      const pulseScale = (1 + Math.sin(pu.pulsePhase) * 0.09) * pPu.scale;

      ctx.save();
      ctx.translate(pPu.x, pPu.y - 16 * pPu.scale);
      ctx.scale(pulseScale, pulseScale);

      const isBooster = pu.type === 'BOOSTER';
      const isMagnet = pu.type === 'MAGNET';
      const primaryColor = isBooster ? '#00F5D4' : isMagnet ? '#A855F7' : '#38BDF8';
      const secondaryColor = isBooster ? '#FF2E2E' : '#FFCC00';

      ctx.fillStyle = isBooster
        ? 'rgba(0, 245, 212, 0.22)'
        : isMagnet
          ? 'rgba(168, 85, 247, 0.24)'
          : 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, pu.radius + 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(13, 12, 16, 0.75)';
      ctx.beginPath();
      ctx.arc(4, 6, pu.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0D0C10';
      ctx.beginPath();
      ctx.arc(0, 0, pu.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.fillStyle = secondaryColor;
      ctx.beginPath();
      ctx.arc(0, 0, pu.radius - 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0D0C10';
      ctx.font = '900 12px "Black Ops One", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isBooster ? 'NITRO' : isMagnet ? 'MAGNET' : 'SHIELD', 0, 1);

      ctx.restore();
    }
  }

  private drawExhaustParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.exhaustParticles) {
      const p3 = this.project3D(p.x, p.y);
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = Math.max(1, 2.5 * p3.scale);
      ctx.beginPath();
      ctx.arc(p3.x, p3.y - 10 * p3.scale, Math.max(1.5, p.radius * p3.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle) {
    const pObs = this.project3D(obs.x, obs.y);

    ctx.save();
    // Anchor at projected 3D road position and scale by 3D perspective depth!
    // Apply 0.78 vertical foreshortening so vehicles look like 3D behind-the-bike rear/3/4 models
    ctx.translate(pObs.x, pObs.y - 18 * pObs.scale);
    ctx.scale(pObs.scale, pObs.scale * 0.78);

    if (obs.isSwitchingLane) {
      const targetX = LANE_CENTERS[obs.targetLane];
      const tilt = ((targetX - obs.x) / LANE_WIDTH) * 0.22;
      ctx.rotate(tilt);
    }

    if (obs.type === 'DANFO') {
      if (this.assets.danfo) {
        ctx.drawImage(this.assets.danfo, -obs.width / 2, -obs.height / 2, obs.width, obs.height);
      } else {
        this.drawFallbackDanfo(ctx, obs.width, obs.height, obs.label || 'VI - LEKKI', obs);
      }
    } else if (obs.type === 'KEKE') {
      if (this.assets.keke) {
        ctx.drawImage(this.assets.keke, -obs.width / 2, -obs.height / 2, obs.width, obs.height);
      } else {
        this.drawFallbackKeke(ctx, obs.width, obs.height, obs.label || 'EXPRESS', obs);
      }
    } else {
      if (this.assets.barricade) {
        ctx.drawImage(
          this.assets.barricade,
          -obs.width / 2,
          -obs.height / 2,
          obs.width,
          obs.height
        );
      } else {
        this.drawFallbackBarricade(ctx, obs.width, obs.height);
      }
    }

    ctx.restore();
  }

  /**
   * 1A. True 3D Rear-Chase Elevation Lagos Danfo Bus Model:
   * - Tall 3D rear vertical doors facing the player camera, rear window with passenger silhouettes,
   *   perspective side wall with open sliding door & Agbero conductor when in Left/Right lane,
   *   roof luggage rack with spare tire & market sacks, rear bumper stickers ("NO PADDY FOR JUNGLE"),
   *   and glowing 3D brake lights + turn-signal blinkers.
   */
  private drawFallbackDanfo(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    slogan: string,
    obs: Obstacle
  ) {
    const hw = w / 2;
    const hh = h / 2;

    // 3D Lateral Perspective Extrusion based on lane offset from camera centerline
    const cameraCenterX = ROAD_CENTER_X - this.cameraParallaxX * 1.5;
    const perspX = Math.max(-22, Math.min(22, ((cameraCenterX - obs.x) / LANE_WIDTH) * 16));

    // 1. Soft 3D Ground Shadow Under Tires & Chassis
    ctx.fillStyle = 'rgba(6, 5, 10, 0.82)';
    this.fillRoundedRect(ctx, -hw - 6, -hh + 18, w + 12, h - 4, 16);

    // 2. Dual Rear Rubber Tires & Mudflaps Under Rear Bumper
    ctx.fillStyle = '#111016';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -hw + 4, hh - 16, 18, 26, 4);
    this.strokeRoundedRect(ctx, -hw + 4, hh - 16, 18, 26, 4);
    this.fillRoundedRect(ctx, hw - 22, hh - 16, 18, 26, 4);
    this.strokeRoundedRect(ctx, hw - 22, hh - 16, 18, 26, 4);

    // 3. 3D Perspective Side Wall (Visible when Danfo is to the Left or Right of the Camera)
    if (Math.abs(perspX) > 2.5) {
      const isRightSideVisible = perspX > 0;
      const sideX = isRightSideVisible ? hw - 4 : -hw - Math.abs(perspX);
      const sideW = Math.abs(perspX) + 4;

      ctx.fillStyle = '#C98A00';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 4;
      this.fillRoundedRect(ctx, sideX, -hh + 10, sideW, h - 18, 8);
      this.strokeRoundedRect(ctx, sideX, -hh + 10, sideW, h - 18, 8);

      // Black waist stripe along 3D side wall
      ctx.fillStyle = '#0D0C10';
      ctx.fillRect(sideX, 8, sideW, 14);

      // 3D Side Passenger Windows
      ctx.fillStyle = '#0F172A';
      const winX = isRightSideVisible ? hw : -hw - Math.abs(perspX) + 3;
      const winW = Math.max(4, Math.abs(perspX) - 4);
      ctx.fillRect(winX, -hh + 28, winW, 24);
      ctx.fillRect(winX, -hh + 60, winW, 26);

      // Iconic Lagos Danfo Conductor ("Agbero") leaning out of the right passenger door!
      if (isRightSideVisible && perspX > 6) {
        ctx.fillStyle = '#FF2E2E';
        ctx.strokeStyle = '#0D0C10';
        ctx.lineWidth = 3;
        this.fillRoundedRect(ctx, hw + 2, -6, 11, 24, 4);
        this.strokeRoundedRect(ctx, hw + 2, -6, 11, 24, 4);
        ctx.fillStyle = '#FFCC00';
        ctx.beginPath();
        ctx.arc(hw + 8, -12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 4. Foreshortened 3D Top Roof & Stacked Roof Luggage Rack (Top 28% of vehicle)
    const roofTopY = -hh;
    const roofBottomY = -hh + 52;
    const roofGrad = ctx.createLinearGradient(-hw, roofTopY, hw, roofBottomY);
    roofGrad.addColorStop(0, '#FFE47A');
    roofGrad.addColorStop(1, '#F2B200');
    ctx.fillStyle = roofGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-hw + 12, roofTopY);
    ctx.lineTo(hw - 12, roofTopY);
    ctx.lineTo(hw - 2, roofBottomY);
    ctx.lineTo(-hw + 2, roofBottomY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Roof Cargo Rack with Spare Tire & Blue Market Sack
    ctx.strokeStyle = '#1E1D24';
    ctx.lineWidth = 3;
    ctx.strokeRect(-hw + 16, roofTopY + 8, w - 32, 34);

    ctx.fillStyle = '#2563EB';
    ctx.strokeStyle = '#0D0C10';
    this.fillRoundedRect(ctx, -24, roofTopY + 12, 22, 22, 4);
    this.strokeRoundedRect(ctx, -24, roofTopY + 12, 22, 22, 4);

    ctx.fillStyle = '#18181F';
    ctx.beginPath();
    ctx.ellipse(12, roofTopY + 24, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 5. Tall 3D Rear Vertical Bus Body Facing Camera with Automotive Metallic Paint & Weathering
    const rearTopY = -hh + 44;
    const rearH = h - 46;
    const bodyGrad = ctx.createLinearGradient(-hw, rearTopY, hw, rearTopY);
    bodyGrad.addColorStop(0, '#FFE052');
    bodyGrad.addColorStop(0.22, '#FFCC00');
    bodyGrad.addColorStop(0.75, '#E6A200');
    bodyGrad.addColorStop(1, '#B37700');

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5;
    this.fillRoundedRect(ctx, -hw, rearTopY, w, rearH, 12);
    this.strokeRoundedRect(ctx, -hw, rearTopY, w, rearH, 12);

    // Metallic Automotive Specular Vertical Sheen on Left Body Curve & Corrugated Steel Ribs
    ctx.fillStyle = 'rgba(255, 253, 240, 0.35)';
    ctx.fillRect(-hw + 6, rearTopY + 18, 5, rearH - 36);

    ctx.strokeStyle = 'rgba(130, 82, 0, 0.35)';
    ctx.lineWidth = 1.5;
    for (let ribY = rearTopY + 72; ribY < hh - 34; ribY += 6) {
      ctx.beginPath();
      ctx.moveTo(-hw + 5, ribY);
      ctx.lineTo(hw - 5, ribY);
      ctx.stroke();
    }

    // Center Vertical Rear Double-Door Seam, Steel Hinges & Chrome Latch Handle
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, rearTopY + 22);
    ctx.lineTo(0, hh - 20);
    ctx.stroke();

    // Door Hinges & Chrome Handle
    ctx.fillStyle = '#334155';
    ctx.fillRect(-5, rearTopY + 36, 10, 4);
    ctx.fillRect(-5, hh - 46, 10, 4);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-7, hh - 62, 6, 3);

    // Top Black & Yellow Route Header Board ("VI - LEKKI", "CMS - OBALENDE")
    ctx.fillStyle = '#0D0C10';
    this.fillRoundedRect(ctx, -hw + 8, rearTopY + 5, w - 16, 18, 4);
    ctx.fillStyle = '#FFCC00';
    ctx.font = '900 9.5px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(slogan, 0, rearTopY + 14.5);

    // 6. 3D Rear Split Glass Window with Rubber Gasket Seal, Passenger Silhouettes & Sky Glare
    const winY = rearTopY + 27;
    const winH = 38;
    const glassGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
    glassGrad.addColorStop(0, '#090F1D');
    glassGrad.addColorStop(0.6, '#15233D');
    glassGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = glassGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4;
    this.fillRoundedRect(ctx, -hw + 10, winY, w / 2 - 13, winH, 5);
    this.strokeRoundedRect(ctx, -hw + 10, winY, w / 2 - 13, winH, 5);
    this.fillRoundedRect(ctx, 3, winY, w / 2 - 13, winH, 5);
    this.strokeRoundedRect(ctx, 3, winY, w / 2 - 13, winH, 5);

    // Silhouettes of Danfo passengers & headrests seen through rear window
    ctx.fillStyle = '#0B111E';
    ctx.beginPath();
    ctx.arc(-22, winY + 18, 7.5, 0, Math.PI * 2);
    ctx.arc(20, winY + 18, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-31, winY + 25, 18, 11);
    ctx.fillRect(11, winY + 25, 18, 11);

    // Diagonal sky reflection streak on both rear glass panes
    ctx.fillStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-hw + 14, winY + 3);
    ctx.lineTo(-hw + 25, winY + 3);
    ctx.lineTo(-hw + 17, winY + winH - 3);
    ctx.lineTo(-hw + 12, winY + winH - 3);
    ctx.moveTo(10, winY + 3);
    ctx.lineTo(20, winY + 3);
    ctx.lineTo(12, winY + winH - 3);
    ctx.lineTo(7, winY + winH - 3);
    ctx.closePath();
    ctx.fill();

    // 7. Classic Lagos Black & Red Waist Stripes, Weathering Rust/Soot & Rear Bumper Sticker
    const waistY = winY + winH + 7;
    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(-hw + 3, waistY, w - 6, 18);

    ctx.fillStyle = '#FF2E2E';
    ctx.fillRect(-hw + 6, waistY + 18, w - 12, 5);

    // Diesel exhaust soot smudge near bottom-left tailpipe
    const sootGrad = ctx.createRadialGradient(-hw + 18, hh - 18, 2, -hw + 18, hh - 18, 22);
    sootGrad.addColorStop(0, 'rgba(12, 11, 16, 0.55)');
    sootGrad.addColorStop(1, 'rgba(12, 11, 16, 0)');
    ctx.fillStyle = sootGrad;
    ctx.fillRect(-hw + 2, hh - 38, 34, 28);

    // Iconic Danfo Slogan Decal across the black rear beltline
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '900 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NO PADDY FOR JUNGLE', 0, waistY + 9.5);

    // 8. 3D Rear Tail-Light Clusters with Glowing Inner Bulb Cores, Reverse Lamps & Nigerian License Plate
    const lightY = hh - 32;
    // Left Tail-Light Housing
    ctx.fillStyle = '#B91C1C';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -hw + 6, lightY, 26, 14, 3);
    this.strokeRoundedRect(ctx, -hw + 6, lightY, 26, 14, 3);
    ctx.fillStyle = '#FF9500';
    ctx.fillRect(-hw + 7, lightY + 2, 7, 10);
    ctx.fillStyle = '#FF4D4D';
    ctx.fillRect(-hw + 15, lightY + 2, 10, 10);
    ctx.fillStyle = '#FFF5F5';
    ctx.fillRect(-hw + 18, lightY + 4, 4, 5);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-hw + 26, lightY + 3, 4, 8);

    // Right Tail-Light Housing
    ctx.fillStyle = '#B91C1C';
    this.fillRoundedRect(ctx, hw - 32, lightY, 26, 14, 3);
    this.strokeRoundedRect(ctx, hw - 32, lightY, 26, 14, 3);
    ctx.fillStyle = '#FF9500';
    ctx.fillRect(hw - 14, lightY + 2, 7, 10);
    ctx.fillStyle = '#FF4D4D';
    ctx.fillRect(hw - 25, lightY + 2, 10, 10);
    ctx.fillStyle = '#FFF5F5';
    ctx.fillRect(hw - 22, lightY + 4, 4, 5);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(hw - 30, lightY + 3, 4, 8);

    // Center Lagos Commercial Yellow/Black Number Plate ("LSR-882X")
    ctx.fillStyle = '#FFCC00';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    ctx.fillRect(-16, lightY + 1, 32, 12);
    ctx.strokeRect(-16, lightY + 1, 32, 12);
    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(-12, lightY + 5, 24, 4);

    // 9. Heavy Black & Red Striped Steel Rear Bumper + Exhaust Pipe
    ctx.fillStyle = '#18171F';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4;
    this.fillRoundedRect(ctx, -hw - 2, hh - 15, w + 4, 14, 5);
    this.strokeRoundedRect(ctx, -hw - 2, hh - 15, w + 4, 14, 5);

    // Red/White reflective chevron hazards on rear bumper
    ctx.fillStyle = '#FF2E2E';
    ctx.fillRect(-hw + 8, hh - 11, 16, 6);
    ctx.fillRect(hw - 24, hh - 11, 16, 6);
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(-8, hh - 11, 16, 6);

    // Flashing Amber Turn-Signal Blinker Warning Arrow when Danfo is about to cut lanes!
    if ((obs.blinkerTimer > 0 || obs.isSwitchingLane) && obs.laneSwitchDirection !== 0) {
      const blinkOn = Math.floor(this.elapsedTime * 14) % 2 === 0;
      if (blinkOn) {
        const sideX = obs.laneSwitchDirection < 0 ? -hw - 15 : hw + 15;
        ctx.fillStyle = '#FF9500';
        ctx.strokeStyle = '#0D0C10';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sideX, lightY + 6, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0D0C10';
        ctx.font = '900 13px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(obs.laneSwitchDirection < 0 ? '◀' : '▶', sideX, lightY + 6);
      }
    }
  }

  /**
   * 1B. True 3D Rear-Chase Elevation Keke Napep (Yellow Lagos Tricycle) Model:
   * - Arched black tarpaulin canopy seen from behind, clear rear vinyl window showing driver/passengers,
   *   yellow steel tailgate with slogan & spare wheel mounted on the back, and wide rear tires.
   */
  private drawFallbackKeke(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    slogan: string,
    obs?: Obstacle
  ) {
    const hw = w / 2;
    const hh = h / 2;

    const cameraCenterX = ROAD_CENTER_X - this.cameraParallaxX * 1.5;
    const obsX = obs ? obs.x : ROAD_CENTER_X;
    const perspX = Math.max(-16, Math.min(16, ((cameraCenterX - obsX) / LANE_WIDTH) * 12));

    // 1. Soft 3D Ground Shadow
    ctx.fillStyle = 'rgba(6, 5, 10, 0.80)';
    this.fillRoundedRect(ctx, -hw - 4, -hh + 20, w + 8, h - 8, 12);

    // 2. Left & Right Rear Tricycle Wheels & Mudguards
    ctx.fillStyle = '#14131A';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -hw - 3, hh - 20, 13, 24, 4);
    this.strokeRoundedRect(ctx, -hw - 3, hh - 20, 13, 24, 4);
    this.fillRoundedRect(ctx, hw - 10, hh - 20, 13, 24, 4);
    this.strokeRoundedRect(ctx, hw - 10, hh - 20, 13, 24, 4);

    // 3. 3D Side Open Passenger Entry Frame when Keke is in Left or Right lane
    if (Math.abs(perspX) > 2.5) {
      const isRightSide = perspX > 0;
      const sideX = isRightSide ? hw - 4 : -hw - Math.abs(perspX);
      const sideW = Math.abs(perspX) + 4;
      ctx.fillStyle = '#D99B00';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3.5;
      this.fillRoundedRect(ctx, sideX, -hh + 18, sideW, h - 28, 8);
      this.strokeRoundedRect(ctx, sideX, -hh + 18, sideW, h - 28, 8);

      // Open side passenger arch
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(
        isRightSide ? hw - 1 : -hw - Math.abs(perspX) + 3,
        -hh + 34,
        Math.max(3, Math.abs(perspX) - 3),
        38
      );
    }

    // 4. Arched 3D Black Leatherette Tarpaulin Roof Canopy with Stitching Ribs
    const canopyTopY = -hh + 6;
    const canopyMidY = 6;
    const canopyGrad = ctx.createLinearGradient(-hw, canopyTopY, hw, canopyMidY);
    canopyGrad.addColorStop(0, '#272631');
    canopyGrad.addColorStop(0.5, '#1B1A22');
    canopyGrad.addColorStop(1, '#121117');
    ctx.fillStyle = canopyGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-hw + 12, canopyTopY);
    ctx.quadraticCurveTo(0, canopyTopY - 8, hw - 12, canopyTopY);
    ctx.lineTo(hw - 2, canopyMidY);
    ctx.lineTo(-hw + 2, canopyMidY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tarpaulin horizontal seam ribs & yellow top trim strip
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-hw + 10, canopyTopY + 11);
    ctx.lineTo(hw - 10, canopyTopY + 11);
    ctx.stroke();

    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(-hw + 14, canopyTopY + 4, w - 28, 6);

    // Clear Rear Vinyl Window with Rider & Passenger Silhouettes + Sky Glare
    const winW = w - 26;
    const winH = 28;
    const winY = canopyTopY + 16;
    ctx.fillStyle = '#0D1526';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -winW / 2, winY, winW, winH, 6);
    this.strokeRoundedRect(ctx, -winW / 2, winY, winW, winH, 6);

    ctx.fillStyle = '#253248';
    ctx.beginPath();
    ctx.arc(0, winY + 13, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-10, winY + 19, 20, 8);

    // Vinyl window diagonal sheen
    ctx.fillStyle = 'rgba(125, 211, 252, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-winW / 2 + 5, winY + 3);
    ctx.lineTo(-winW / 2 + 14, winY + 3);
    ctx.lineTo(-winW / 2 + 8, winY + winH - 3);
    ctx.lineTo(-winW / 2 + 3, winY + winH - 3);
    ctx.closePath();
    ctx.fill();

    // 5. Lower Yellow Steel Rear Tailgate & Engine Tub Facing Camera with Metallic Paint &Louvers
    const tubGrad = ctx.createLinearGradient(-hw, canopyMidY, hw, canopyMidY);
    tubGrad.addColorStop(0, '#FFE052');
    tubGrad.addColorStop(0.35, '#FFCC00');
    tubGrad.addColorStop(0.8, '#D99B00');
    tubGrad.addColorStop(1, '#A67200');
    ctx.fillStyle = tubGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5;
    this.fillRoundedRect(ctx, -hw, canopyMidY - 2, w, hh - canopyMidY - 4, 10);
    this.strokeRoundedRect(ctx, -hw, canopyMidY - 2, w, hh - canopyMidY - 4, 10);

    // Metallic highlight strip on left curve of Keke body
    ctx.fillStyle = 'rgba(255, 253, 240, 0.35)';
    ctx.fillRect(-hw + 5, canopyMidY + 4, 4, hh - canopyMidY - 16);

    // Slogan Banner Plate on Rear Tailgate ("GOD DEY", "NO TIME")
    ctx.fillStyle = '#0D0C10';
    this.fillRoundedRect(ctx, -hw + 10, canopyMidY + 5, w - 20, 15, 4);
    ctx.fillStyle = '#FFCC00';
    ctx.font = '900 9px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(slogan, 0, canopyMidY + 13);

    // Rear-Mounted Spare Keke Wheel on Tailgate with Chrome Hubcap Bolts
    ctx.fillStyle = '#18181F';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, hh - 24, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(0, hh - 24, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0D0C10';
    ctx.beginPath();
    ctx.arc(0, hh - 24, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Left & Right Glowing Red Brake Lights with Inner Bulb Core & Chrome Bumper Bar
    for (const lx of [-hw + 6, hw - 22]) {
      ctx.fillStyle = '#B91C1C';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3;
      this.fillRoundedRect(ctx, lx, hh - 22, 16, 10, 3);
      this.strokeRoundedRect(ctx, lx, hh - 22, 16, 10, 3);
      ctx.fillStyle = '#FF4D4D';
      ctx.fillRect(lx + 2, hh - 20, 8, 6);
      ctx.fillStyle = '#FF9500';
      ctx.fillRect(lx + 10, hh - 20, 4, 6);
    }

    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-hw + 8, hh - 10, w - 16, 4);
  }

  private drawFallbackBarricade(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const hw = w / 2;
    const hh = h / 2;

    ctx.fillStyle = 'rgba(13, 12, 16, 0.78)';
    this.fillRoundedRect(ctx, -hw + 7, -hh + 11, w, h - 6, 8);

    ctx.fillStyle = '#3F3D4A';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4;
    ctx.fillRect(-hw + 12, -hh, 15, h);
    ctx.strokeRect(-hw + 12, -hh, 15, h);
    ctx.fillRect(hw - 27, -hh, 15, h);
    ctx.strokeRect(hw - 27, -hh, 15, h);

    const boardY = -hh + 10;
    const boardH = 36;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-hw, boardY, w, boardH);
    ctx.clip();

    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(-hw, boardY, w, boardH);

    ctx.fillStyle = '#FF2E2E';
    const stripeW = 22;
    for (let sx = -hw - 30; sx < hw + 30; sx += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(sx, boardY + boardH);
      ctx.lineTo(sx + 18, boardY);
      ctx.lineTo(sx + 18 + stripeW, boardY);
      ctx.lineTo(sx + stripeW, boardY + boardH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5;
    ctx.strokeRect(-hw, boardY, w, boardH);

    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(-26, boardY + 8, 52, 20);
    ctx.fillStyle = '#FFCC00';
    ctx.font = '900 10px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LASG STOP', 0, boardY + 18);

    const pulse = 0.65 + 0.35 * Math.sin(this.elapsedTime * 14);
    for (const bx of [-hw + 19, hw - 19]) {
      ctx.fillStyle = `rgba(255, 204, 0, ${pulse})`;
      ctx.beginPath();
      ctx.arc(bx, boardY - 3, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
  }

  private drawPlayerBike(ctx: CanvasRenderingContext2D) {
    const { x, y, width, height, tiltAngle, bobPhase, isWheelie } = this.player;
    const pBike = this.project3D(x, y);
    const isBoosting =
      this.boosterTimeRemaining > 0 || this.player.slipstreamBoostTimer > 0;
    const engineBob = Math.sin(bobPhase * 0.45) * 0.45;
    const skin = BIKE_SKINS[this.saveData.selectedSkin] || BIKE_SKINS.RED_BOXER;

    ctx.save();
    ctx.translate(pBike.x, pBike.y + engineBob);
    ctx.rotate(tiltAngle * 0.85);

    // If popping a ONE-WHEELIE Overdrive Stunt, pitch front of bike upward & rear tire down in 3D!
    if (isWheelie) {
      ctx.translate(0, -14);
      ctx.scale(1.08, 1.04);
    }

    const hw = width / 2;
    const hh = height / 2;

    // 0. ONE-WHEELIE 2X OVERDRIVE GOLDEN STUNT RING ON 3D ASPHALT
    if (isWheelie) {
      ctx.strokeStyle = '#FFCC00';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(0, 26, width * 0.78, width * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 1. 3D Forward Headlight Beam Cone Projecting Ahead onto the Highway
    const beamGrad = ctx.createLinearGradient(0, -hh + 10, 0, -hh - 175);
    beamGrad.addColorStop(0, isBoosting ? 'rgba(0, 245, 212, 0.62)' : skin.beamColor);
    beamGrad.addColorStop(1, 'rgba(255, 204, 0, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-12, -hh + 14);
    ctx.lineTo(-56, -hh - 175);
    ctx.lineTo(56, -hh - 175);
    ctx.lineTo(12, -hh + 14);
    ctx.closePath();
    ctx.fill();

    // 2. 3D Perspective Ground Shadow Under Bike
    ctx.fillStyle = 'rgba(8, 7, 12, 0.84)';
    ctx.beginPath();
    ctx.ellipse(4, 24, hw * 0.78, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Wide 3D Handlebars, Brake Levers & Bar-End Rearview Mirrors (Ahead of Rider)
    const barY = isWheelie ? -hh - 6 : -hh + 14;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw - 8, barY + 5);
    ctx.lineTo(-14, barY - 2);
    ctx.lineTo(14, barY - 2);
    ctx.lineTo(hw + 8, barY + 5);
    ctx.stroke();

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-hw - 2, barY + 4);
    ctx.lineTo(0, barY - 2);
    ctx.lineTo(hw + 2, barY + 4);
    ctx.stroke();

    // Glowing Digital Speedometer Cluster between handlebars
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 2.5;
    this.fillRoundedRect(ctx, -9, barY - 8, 18, 9, 3);
    this.strokeRoundedRect(ctx, -9, barY - 8, 18, 9, 3);
    ctx.fillStyle = '#00F5D4';
    ctx.fillRect(-6, barY - 5, 12, 3);

    // Left & Right 3D Side Mirrors on stalks
    for (const side of [-1, 1]) {
      const mx = side * (hw + 6);
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(side * (hw - 4), barY + 2);
      ctx.lineTo(mx, barY - 10);
      ctx.stroke();

      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(mx, barY - 12, 7.5, 5, side * -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Handguards in Selected Garage Skin Color
    ctx.fillStyle = skin.primaryColor;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    this.fillRoundedRect(ctx, -hw - 10, barY + 1, 13, 8, 3);
    this.strokeRoundedRect(ctx, -hw - 10, barY + 1, 13, 8, 3);
    this.fillRoundedRect(ctx, hw - 3, barY + 1, 13, 8, 3);
    this.strokeRoundedRect(ctx, hw - 3, barY + 1, 13, 8, 3);

    // 4. Sculpted Fuel Tank & Rider Knees Gripping Tank (Seen in 3D Rear-Chase Elevation)
    const tankGrad = ctx.createLinearGradient(-18, 0, 18, 0);
    tankGrad.addColorStop(0, skin.primaryColor);
    tankGrad.addColorStop(0.5, skin.secondaryColor);
    tankGrad.addColorStop(1, '#0D0C10');
    ctx.fillStyle = tankGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4;
    this.fillRoundedRect(ctx, -17, barY + 3, 34, 22, 9);
    this.strokeRoundedRect(ctx, -17, barY + 3, 34, 22, 9);

    // Rider Knees & Boots tucked against bike frame
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -25, -8, 10, 22, 5);
    this.strokeRoundedRect(ctx, -25, -8, 10, 22, 5);
    this.fillRoundedRect(ctx, 15, -8, 10, 22, 5);
    this.strokeRoundedRect(ctx, 15, -8, 10, 22, 5);

    // 5. Rider Arms Reaching Forward to Grips
    ctx.strokeStyle = '#1E1D26';
    ctx.lineWidth = 9.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-19, -12);
    ctx.lineTo(-hw - 2, barY + 4);
    ctx.moveTo(19, -12);
    ctx.lineTo(hw + 2, barY + 4);
    ctx.stroke();

    // 6. Rider Back & Torso in Iconic Yellow Agbero Reflective Vest with Fabric Creases & Leather Jacket Sleeves
    const torsoY = isWheelie ? -24 : -20;
    const vestGrad = ctx.createLinearGradient(-22, torsoY, 22, torsoY);
    vestGrad.addColorStop(0, '#FFE052');
    vestGrad.addColorStop(0.25, '#FFCC00');
    vestGrad.addColorStop(0.75, '#E6A800');
    vestGrad.addColorStop(1, '#B88200');
    ctx.fillStyle = vestGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-21, torsoY);
    ctx.lineTo(21, torsoY);
    ctx.lineTo(17, torsoY + 32);
    ctx.lineTo(-17, torsoY + 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle fabric crease shadow lines on rider's back
    ctx.strokeStyle = 'rgba(120, 75, 0, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-8, torsoY + 10);
    ctx.lineTo(-4, torsoY + 26);
    ctx.moveTo(8, torsoY + 12);
    ctx.lineTo(5, torsoY + 25);
    ctx.stroke();

    // Reflective Silver/White 3M High-Vis X-Straps & Waistband on Rider's Back
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-16, torsoY + 25, 32, 4);
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, torsoY + 4);
    ctx.lineTo(12, torsoY + 26);
    ctx.moveTo(14, torsoY + 4);
    ctx.lineTo(-12, torsoY + 26);
    ctx.stroke();

    // 7. Rider Crash Helmet (3D Spherical Gloss Gradient, Racing Stripe & Aero Vent)
    const helmY = torsoY - 10;
    const helmGrad = ctx.createRadialGradient(-5, helmY - 5, 2, 0, helmY, 16);
    helmGrad.addColorStop(0, '#FFFFFF');
    helmGrad.addColorStop(0.25, skin.primaryColor);
    helmGrad.addColorStop(0.8, skin.secondaryColor);
    helmGrad.addColorStop(1, '#09080D');
    ctx.fillStyle = helmGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, helmY, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet Racing Stripe & Rear Carbon Aero Vent
    ctx.fillStyle = skin.accentColor;
    ctx.fillRect(-3.5, helmY - 14, 7, 26);
    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(-7, helmY + 4, 14, 4);

    // Clear-coat specular highlight arc on top-left of helmet dome
    ctx.fillStyle = 'rgba(255, 253, 247, 0.82)';
    ctx.beginPath();
    ctx.ellipse(-6, helmY - 6, 4.5, 2.5, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // Fluttering Red/Skin-Colored Dispatch Scarf whipping backward in the wind
    const scarfWave = Math.sin(this.elapsedTime * 20) * 6;
    ctx.fillStyle = skin.primaryColor;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, helmY + 11);
    ctx.quadraticCurveTo(-18, helmY + 20 + scarfWave, -15 + scarfWave, helmY + 33);
    ctx.lineTo(-2, helmY + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 8. 3D Rear Tire, Swingarm, Twin Coil Shock Absorbers & Dual Brushed-Chrome Exhaust Pipes
    // Left & Right Rear Suspension Coil Springs
    for (const shockX of [-12, 12]) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(shockX, 6);
      ctx.lineTo(shockX, 26);
      ctx.stroke();

      // Red/Gold suspension coil ribs
      ctx.strokeStyle = skin.accentColor;
      ctx.lineWidth = 2;
      for (let sy = 10; sy <= 22; sy += 4) {
        ctx.beginPath();
        ctx.moveTo(shockX - 2.5, sy);
        ctx.lineTo(shockX + 2.5, sy + 1.5);
        ctx.stroke();
      }
    }

    // Dual Brushed-Chrome Exhaust Canisters pointing straight back at camera
    for (const exX of [-18, 18]) {
      const chromeGrad = ctx.createLinearGradient(exX - 5, 14, exX + 5, 14);
      chromeGrad.addColorStop(0, '#64748B');
      chromeGrad.addColorStop(0.45, '#F1F5F9');
      chromeGrad.addColorStop(1, '#334155');
      ctx.fillStyle = chromeGrad;
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3.5;
      this.fillRoundedRect(ctx, exX - 4.5, 14, 9, 24, 4);
      this.strokeRoundedRect(ctx, exX - 4.5, 14, 9, 24, 4);

      // Glowing Exhaust Tailpipe Opening facing camera
      ctx.fillStyle = isBoosting ? '#00F5D4' : '#FF5500';
      ctx.beginPath();
      ctx.arc(exX, 34, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // NITRO BOOSTER 3D HYPER-FLAME JETS BLASTING TOWARD CAMERA
    if (isBoosting) {
      const flameLen = 38 + Math.random() * 22;
      const flameGrad = ctx.createLinearGradient(0, 32, 0, 32 + flameLen);
      flameGrad.addColorStop(0, '#FFFDF7');
      flameGrad.addColorStop(0.35, '#00F5D4');
      flameGrad.addColorStop(0.75, '#2563EB');
      flameGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.fillStyle = flameGrad;

      for (const fx of [-18, 18]) {
        ctx.beginPath();
        ctx.moveTo(fx - 7, 34);
        ctx.lineTo(fx, 34 + flameLen);
        ctx.lineTo(fx + 7, 34);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Fat 3D Rear Motorcycle Tire with Sidewall Highlight & Chevron Tread Pattern
    const tireGrad = ctx.createLinearGradient(-11, 12, 11, 12);
    tireGrad.addColorStop(0, '#0D0C12');
    tireGrad.addColorStop(0.3, '#23222E');
    tireGrad.addColorStop(0.7, '#181720');
    tireGrad.addColorStop(1, '#0A090E');
    ctx.fillStyle = tireGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4.5;
    this.fillRoundedRect(ctx, -11, 12, 22, 35, 8);
    this.strokeRoundedRect(ctx, -11, 12, 22, 35, 8);

    // Animated spinning V-chevron rear tire tread grooves
    const treadScroll = (this.roadScrollOffset * 0.5) % 8;
    ctx.strokeStyle = '#38364A';
    ctx.lineWidth = 2;
    for (let ty = 15 + treadScroll; ty < 43; ty += 8) {
      ctx.beginPath();
      ctx.moveTo(-8, ty + 2);
      ctx.lineTo(0, ty - 1);
      ctx.lineTo(8, ty + 2);
      ctx.stroke();
    }

    // 9. 3D Rear "EXPRESS" Courier Cargo Box (With Top Face + Rear Face Facing Camera!)
    const boxW = 42;
    const boxY = 0;
    // Top Lid of 3D Cargo Box
    ctx.fillStyle = skin.secondaryColor;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-boxW / 2 + 4, boxY - 6);
    ctx.lineTo(boxW / 2 - 4, boxY - 6);
    ctx.lineTo(boxW / 2, boxY + 3);
    ctx.lineTo(-boxW / 2, boxY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear Vertical Face of Cargo Box Facing Camera
    ctx.fillStyle = skin.primaryColor;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 4.5;
    this.fillRoundedRect(ctx, -boxW / 2, boxY + 1, boxW, 22, 5);
    this.strokeRoundedRect(ctx, -boxW / 2, boxY + 1, boxW, 22, 5);

    // Yellow "EXPRESS" Plate on Rear Face of Cargo Box
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(-boxW / 2 + 4, boxY + 6, boxW - 8, 12);
    ctx.fillStyle = '#0D0C10';
    ctx.font = '900 8.5px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXPRESS', 0, boxY + 12.5);

    // Bright Glowing LED Brake / Tail-Light Bar & Nigerian License Plate under Cargo Box
    ctx.fillStyle = isBoosting ? '#00F5D4' : '#FF2E2E';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    this.fillRoundedRect(ctx, -14, boxY + 22, 28, 7, 3);
    this.strokeRoundedRect(ctx, -14, boxY + 22, 28, 7, 3);

    // White/Green Lagos Okada Number Plate ("LSD-404K")
    ctx.fillStyle = '#FFFDF7';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-9, boxY + 29, 18, 8);
    ctx.strokeRect(-9, boxY + 29, 18, 8);
    ctx.fillStyle = '#15803D';
    ctx.fillRect(-7, boxY + 31, 14, 4);

    // 10. Active Owo Magnet Aura Ring in 3D Perspective
    if (this.magnetTimeRemaining > 0) {
      const magPulse = 0.55 + Math.sin(this.elapsedTime * 12) * 0.25;
      ctx.strokeStyle = `rgba(168, 85, 247, ${magPulse})`;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.ellipse(0, 12, width * 0.98, width * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 11. Active AGBERO JUJU SHIELD Energy Dome
    if (this.hasShield) {
      this.drawShieldAura(ctx, width, height);
    }

    ctx.restore();
  }

  private drawShieldAura(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const pulse = 0.78 + Math.sin(this.elapsedTime * 10) * 0.22;
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.78, height * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 204, 0, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 0.68, height * 0.54, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 1A. Draw VIP Politician Siren Convoy ("Oga Siren") Warning Strip & Armored Black SUV in 3D Perspective
   */
  private drawVipConvoy(ctx: CanvasRenderingContext2D) {
    if (!this.vipConvoy.active) return;
    const cx = LANE_CENTERS[this.vipConvoy.lane];
    const isRedFlash = Math.floor(this.vipConvoy.sirenPhase) % 2 === 0;

    ctx.save();
    // If still in 2.0s warning phase, draw 3D perspective flashing Red/Blue Siren Danger Lane Quad & Bottom Alert Pill
    if (this.vipConvoy.warningTimer > 0) {
      const laneLeft = cx - LANE_WIDTH / 2 + 8;
      const laneRight = cx + LANE_WIDTH / 2 - 8;
      this.draw3DQuad(
        ctx,
        laneLeft,
        -480,
        laneRight,
        880,
        isRedFlash ? 'rgba(255, 46, 46, 0.24)' : 'rgba(37, 99, 235, 0.24)'
      );

      const pWarn = this.project3D(cx, 635);
      ctx.fillStyle = isRedFlash ? '#FF2E2E' : '#2563EB';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 4;
      this.fillRoundedRect(ctx, pWarn.x - 72, pWarn.y - 24, 144, 44, 8);
      this.strokeRoundedRect(ctx, pWarn.x - 72, pWarn.y - 24, 144, 44, 8);

      ctx.fillStyle = '#FFFDF7';
      ctx.font = '900 12px "Black Ops One", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('▲ OGA SIREN ▲', pWarn.x, pWarn.y - 7);
      ctx.font = '900 10px "JetBrains Mono", monospace';
      ctx.fillText(`CLEAR LANE ${this.vipConvoy.warningTimer.toFixed(1)}s`, pWarn.x, pWarn.y + 9);
      ctx.restore();
      return;
    }

    // Draw Black Armored VIP Politician Prado / V8 SUV rocketing forward in 3D perspective
    const pVip = this.project3D(cx, this.vipConvoy.y);
    const w = 96;
    const h = 176;
    const hw = w / 2;
    const hh = h / 2;
    ctx.translate(pVip.x, pVip.y - 18 * pVip.scale);
    ctx.scale(pVip.scale, pVip.scale * 0.78);

    // High-beam Xenon Headlight cones projecting UPWARD toward horizon
    const beamGrad = ctx.createLinearGradient(0, -hh, 0, -hh - 210);
    beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-hw + 10, -hh);
    ctx.lineTo(-hw - 25, -hh - 210);
    ctx.lineTo(hw + 25, -hh - 210);
    ctx.lineTo(hw - 10, -hh);
    ctx.closePath();
    ctx.fill();

    // SUV Drop Shadow
    ctx.fillStyle = 'rgba(13, 12, 16, 0.8)';
    this.fillRoundedRect(ctx, -hw + 10, -hh + 12, w, h, 14);

    // Glossy Black Armored SUV Body
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 5.5;
    this.fillRoundedRect(ctx, -hw, -hh, w, h, 14);
    this.strokeRoundedRect(ctx, -hw, -hh, w, h, 14);

    // Chrome Bull-Bar on Front Nose
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3.5;
    this.fillRoundedRect(ctx, -hw + 14, -hh - 6, w - 28, 10, 4);
    this.strokeRoundedRect(ctx, -hw + 14, -hh - 6, w - 28, 10, 4);

    // Tinted Presidential Windshield & Roof
    ctx.fillStyle = '#1E293B';
    this.fillRoundedRect(ctx, -hw + 12, -hh + 22, w - 24, 30, 6);
    ctx.fillStyle = '#1F2937';
    this.fillRoundedRect(ctx, -hw + 14, -hh + 54, w - 28, h - 82, 8);
    this.strokeRoundedRect(ctx, -hw + 14, -hh + 54, w - 28, h - 82, 8);

    // Flashing Red & Blue Police Lightbar on SUV Roof
    ctx.fillStyle = isRedFlash ? '#FF2E2E' : '#2563EB';
    ctx.fillRect(-26, -hh + 64, 24, 10);
    ctx.fillStyle = isRedFlash ? '#2563EB' : '#FF2E2E';
    ctx.fillRect(2, -hh + 64, 24, 10);
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 3;
    ctx.strokeRect(-26, -hh + 64, 52, 10);

    // Glowing Red/Blue Siren Halo
    ctx.fillStyle = isRedFlash
      ? 'rgba(255, 46, 46, 0.35)'
      : 'rgba(37, 99, 235, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -hh + 69, 48, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * 1B. Draw "Agbero Chairman" Armored King Danfo Boss Bus in 3D Perspective
   */
  private drawBossDanfo(ctx: CanvasRenderingContext2D) {
    if (!this.bossDanfo.active) return;

    const pBoss = this.project3D(this.bossDanfo.x, this.bossDanfo.y);
    // Keep Boss Danfo clearly readable ahead on the 3D highway
    const bossScale = Math.max(0.56, pBoss.scale);
    const w = 118;
    const h = 198;
    const hw = w / 2;
    const hh = h / 2;

    ctx.save();
    ctx.translate(pBoss.x, pBoss.y - 18 * bossScale);
    ctx.scale(bossScale, bossScale * 0.78);

    // Drop Shadow
    ctx.fillStyle = 'rgba(13, 12, 16, 0.82)';
    this.fillRoundedRect(ctx, -hw + 12, -hh + 14, w, h, 16);

    // Armored Gold & Crimson King Danfo Chassis
    const bossGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
    bossGrad.addColorStop(0, '#FFCC00');
    bossGrad.addColorStop(0.5, '#F59E0B');
    bossGrad.addColorStop(1, '#B45309');
    ctx.fillStyle = bossGrad;
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 6;
    this.fillRoundedRect(ctx, -hw, -hh, w, h, 16);
    this.strokeRoundedRect(ctx, -hw, -hh, w, h, 16);

    // Heavy Black & Red Chairman Stripes
    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(-hw + 4, -hh + 18, 12, h - 36);
    ctx.fillRect(hw - 16, -hh + 18, 12, h - 36);
    ctx.fillStyle = '#FF2E2E';
    ctx.fillRect(-hw + 16, -hh + 24, 5, h - 48);
    ctx.fillRect(hw - 21, -hh + 24, 5, h - 48);

    // Armored Roof Cage & "CHAIRMAN" Crown Banner
    ctx.fillStyle = '#1E1D26';
    this.fillRoundedRect(ctx, -hw + 20, -hh + 34, w - 40, h - 72, 8);
    this.strokeRoundedRect(ctx, -hw + 20, -hh + 34, w - 40, h - 72, 8);

    ctx.fillStyle = '#FF2E2E';
    ctx.fillRect(-hw + 24, hh - 68, w - 48, 22);
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '900 11px "Black Ops One", "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KING AGBERO', 0, hh - 57);

    // Rear Hazard Drop Ramp
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(-hw + 14, hh - 16, w - 28, 10);

    ctx.restore();
  }

  /**
   * 2. Draw Slipstream / Tailgate Drafting Arc Meter around Biker in 3D Perspective
   */
  private drawSlipstreamDraftMeter(ctx: CanvasRenderingContext2D) {
    if (this.player.slipstreamProgress <= 5) return;
    const pct = this.player.slipstreamProgress / 100;
    const pBike = this.project3D(this.player.x, this.player.y);

    ctx.save();
    ctx.translate(pBike.x, pBike.y);

    // 3D Aerodynamic Wind Cone Streaming off Vehicle Ahead toward Player Bike
    ctx.strokeStyle = `rgba(0, 245, 212, ${0.28 + pct * 0.55})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-18, -68);
    ctx.lineTo(-42, 28);
    ctx.moveTo(18, -68);
    ctx.lineTo(42, 28);
    ctx.stroke();

    // Circular Draft Charge Meter above Rider's Helmet
    ctx.fillStyle = '#0D0C10';
    ctx.strokeStyle = pct >= 0.85 ? '#00F5D4' : '#FFCC00';
    ctx.lineWidth = 3;
    this.fillRoundedRect(ctx, -44, -76, 88, 16, 4);
    this.strokeRoundedRect(ctx, -44, -76, 88, 16, 4);

    ctx.fillStyle = pct >= 0.85 ? '#00F5D4' : '#FFCC00';
    ctx.fillRect(-41, -73, 82 * pct, 10);

    ctx.fillStyle = '#0D0C10';
    ctx.font = '900 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pct >= 0.85 ? 'SWERVE NOW!' : 'DRAFTING...', 0, -68);

    ctx.restore();
  }

  /**
   * 3. Draw Comic-Book Pidgin Slang Speech Bubbles in 3D Perspective
   */
  private drawSpeechBubbles(ctx: CanvasRenderingContext2D) {
    for (const sb of this.speechBubbles) {
      const pSb = this.project3D(sb.x, sb.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, sb.life * 1.2));
      ctx.font = '900 12px "Inter", sans-serif';
      const textW = ctx.measureText(sb.text).width;
      const boxW = textW + 24;
      const boxH = 28;
      const bx = pSb.x;
      const by = Math.max(185, pSb.y - 36 * pSb.scale);

      // Hard Comic Shadow
      ctx.fillStyle = '#0D0C10';
      this.fillRoundedRect(ctx, bx - boxW / 2 + 4, by - boxH / 2 + 4, boxW, boxH, 8);

      // Speech Bubble Box
      ctx.fillStyle = sb.isBoss ? '#FF2E2E' : '#FFFDF7';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 3.5;
      this.fillRoundedRect(ctx, bx - boxW / 2, by - boxH / 2, boxW, boxH, 8);
      this.strokeRoundedRect(ctx, bx - boxW / 2, by - boxH / 2, boxW, boxH, 8);

      // Speech Bubble Pointer Triangle
      ctx.beginPath();
      ctx.moveTo(bx - 6, by + boxH / 2);
      ctx.lineTo(bx, by + boxH / 2 + 8);
      ctx.lineTo(bx + 6, by + boxH / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = sb.isBoss ? '#FFFDF7' : '#0D0C10';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sb.text, bx, by);

      ctx.restore();
    }
  }

  private drawHornShockwave(ctx: CanvasRenderingContext2D) {
    if (this.hornShockwaveAlpha <= 0) return;
    const pBike = this.project3D(this.player.x, this.player.y - 25);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 204, 0, ${this.hornShockwaveAlpha})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(
      pBike.x,
      pBike.y,
      this.hornShockwaveRadius,
      this.hornShockwaveRadius * 0.55,
      0,
      Math.PI * 1.1,
      Math.PI * 1.9
    );
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Draw 3D Overhead Highway Gantry & Nigerian Green/White Expressway Signboard Spanning the 3D Road
   */
  private drawLandmarkGates(ctx: CanvasRenderingContext2D) {
    for (const lm of this.landmarks) {
      if (lm.y < -480 || lm.y > 760) continue;
      const pLeft = this.project3D(ROAD_LEFT - 18, lm.y);
      const pRight = this.project3D(ROAD_RIGHT + 18, lm.y);
      const pCenter = this.project3D(ROAD_CENTER_X, lm.y);
      const s = pCenter.scale;
      const pillarH = 148 * s;
      const beamY = pCenter.y - pillarH;
      const beamH = 44 * s;
      const spanW = pRight.x - pLeft.x;

      ctx.save();
      // Left & Right Vertical Steel Gantry Support Pillars anchored to concrete barriers
      ctx.fillStyle = '#1E1D26';
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = Math.max(2, 4 * s);
      const pillarW = Math.max(5, 14 * s);
      ctx.fillRect(pLeft.x - pillarW / 2, beamY, pillarW, pillarH);
      ctx.strokeRect(pLeft.x - pillarW / 2, beamY, pillarW, pillarH);
      ctx.fillRect(pRight.x - pillarW / 2, beamY, pillarW, pillarH);
      ctx.strokeRect(pRight.x - pillarW / 2, beamY, pillarW, pillarH);

      // Overhead Steel Truss Crossbeam Spanning All 3 Lanes
      ctx.fillStyle = '#1E1D26';
      ctx.fillRect(pLeft.x - pillarW / 2, beamY - beamH / 2, spanW + pillarW, beamH);
      ctx.strokeRect(pLeft.x - pillarW / 2, beamY - beamH / 2, spanW + pillarW, beamH);

      // Green & White Nigerian Federal Highway Signboard mounted on Overhead Gantry
      const signPad = 24 * s;
      const signH = 34 * s;
      ctx.fillStyle = '#15803D';
      ctx.fillRect(pLeft.x + signPad, beamY - signH / 2, spanW - signPad * 2, signH);
      ctx.strokeStyle = '#FFFDF7';
      ctx.lineWidth = Math.max(1.5, 2.5 * s);
      ctx.strokeRect(pLeft.x + signPad, beamY - signH / 2, spanW - signPad * 2, signH);

      ctx.fillStyle = '#FFFDF7';
      ctx.font = `900 ${Math.max(8, Math.round(15 * s))}px "Black Ops One", "Impact", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lm.title, pCenter.x, beamY);
      ctx.restore();
    }
  }

  /**
   * AAA Next-Gen 3D Post-Processing Lighting & Shader Pass:
   * - Additive ('screen') HDR Bloom for vehicle brake lights, anamorphic horizontal lens flares,
   *   3D projected streetlight pools sweeping across the highway, player headlight bloom,
   *   and atmospheric horizon depth haze + edge vignette.
   */
  private drawPostProcessingLightingPass(
    ctx: CanvasRenderingContext2D,
    visibleLeft: number,
    visibleTop: number,
    visibleW: number,
    visibleH: number
  ) {
    const stageMod = (this.stageIndex - 1) % 3;
    const isBoosting =
      this.boosterTimeRemaining > 0 || this.player.slipstreamBoostTimer > 0;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // 1. 3D Projected Volumetric Overhead Streetlight Pools along Left/Right Lanes (Crisp, non-hazy intensity)
    const poleSpacing = 240;
    const offset = this.asphaltGrainOffset % poleSpacing;
    const lampColorInner =
      stageMod === 1
        ? 'rgba(0, 245, 212, 0.09)'
        : stageMod === 2
          ? 'rgba(56, 189, 248, 0.08)'
          : 'rgba(255, 180, 40, 0.09)';

    for (let y = -450 + offset; y < 820; y += poleSpacing) {
      const pLeftLamp = this.project3D(ROAD_LEFT + 55, y);
      const pRightLamp = this.project3D(ROAD_RIGHT - 55, y);
      const rL = Math.max(20, 125 * pLeftLamp.scale);
      const rR = Math.max(20, 125 * pRightLamp.scale);

      const leftPool = ctx.createRadialGradient(
        pLeftLamp.x,
        pLeftLamp.y,
        4,
        pLeftLamp.x,
        pLeftLamp.y,
        rL
      );
      leftPool.addColorStop(0, lampColorInner);
      leftPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = leftPool;
      ctx.fillRect(pLeftLamp.x - rL, pLeftLamp.y - rL * 0.6, rL * 2, rL * 1.2);

      const rightPool = ctx.createRadialGradient(
        pRightLamp.x,
        pRightLamp.y,
        4,
        pRightLamp.x,
        pRightLamp.y,
        rR
      );
      rightPool.addColorStop(0, lampColorInner);
      rightPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rightPool;
      ctx.fillRect(pRightLamp.x - rR, pRightLamp.y - rR * 0.6, rR * 2, rR * 1.2);
    }

    // 2. Additive 3D HDR Brake-Light & Turn-Signal Bloom Halos on Traffic Vehicles
    for (const obs of this.obstacles) {
      if (obs.type === 'BARRICADE') continue;
      const pObs = this.project3D(obs.x, obs.y);
      const s = pObs.scale;
      const hw = (obs.width / 2) * s;
      const hh = (obs.height / 2) * s * 0.78;

      for (const lx of [pObs.x - hw + 14 * s, pObs.x + hw - 14 * s]) {
        const ly = pObs.y - 18 * s + hh - 4 * s;
        const rad = Math.max(8, 28 * s);
        const tailBloom = ctx.createRadialGradient(lx, ly, 2, lx, ly + 4 * s, rad);
        tailBloom.addColorStop(0, 'rgba(255, 60, 60, 0.36)');
        tailBloom.addColorStop(0.45, 'rgba(255, 30, 30, 0.12)');
        tailBloom.addColorStop(1, 'rgba(255, 0, 0, 0)');
        ctx.fillStyle = tailBloom;
        ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
      }
    }

    // 3. Player Okada Headlight 3D Bloom (Clean & sharp so the bike stays crystal-clear)
    const pBike = this.project3D(this.player.x, this.player.y);
    const playerBloom = ctx.createRadialGradient(
      pBike.x,
      pBike.y - 45,
      8,
      pBike.x,
      pBike.y - 70,
      isBoosting ? 130 : 95
    );
    playerBloom.addColorStop(
      0,
      isBoosting ? 'rgba(0, 245, 212, 0.18)' : 'rgba(255, 215, 90, 0.12)'
    );
    playerBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = playerBloom;
    ctx.fillRect(pBike.x - 140, pBike.y - 200, 280, 240);

    // 4. Subtle Horizon Atmospheric Glow (Kept tight to horizon so incoming traffic is never blurry or washed out)
    const horizonY = 218;
    const horizonGrad = ctx.createLinearGradient(0, horizonY - 45, 0, horizonY + 45);
    if (stageMod === 0) {
      horizonGrad.addColorStop(0, 'rgba(255, 145, 30, 0)');
      horizonGrad.addColorStop(0.5, 'rgba(255, 125, 25, 0.11)');
      horizonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else if (stageMod === 1) {
      horizonGrad.addColorStop(0, 'rgba(140, 50, 255, 0)');
      horizonGrad.addColorStop(0.5, 'rgba(0, 245, 212, 0.10)');
      horizonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      horizonGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      horizonGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.10)');
      horizonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(visibleLeft - 40, horizonY - 45, visibleW + 80, 90);

    ctx.restore();

    // 5. Cinematic Camera Lens Edge Vignette (Darkens outer screen edges so the center 3D highway pops)
    ctx.save();
    const centerX = visibleLeft + visibleW / 2;
    const centerY = visibleTop + visibleH / 2;
    const outerRadius = Math.hypot(visibleW, visibleH) * 0.56;
    const vignette = ctx.createRadialGradient(
      centerX,
      centerY,
      outerRadius * 0.52,
      centerX,
      centerY,
      outerRadius
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(6, 5, 11, 0.58)');
    ctx.fillStyle = vignette;
    ctx.fillRect(visibleLeft - 40, visibleTop - 40, visibleW + 80, visibleH + 80);
    ctx.restore();
  }

  private drawRainWeather(ctx: CanvasRenderingContext2D) {
    if (this.stageIndex < 3) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 2;
    for (const drop of this.rainDrops) {
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 6, drop.y + drop.length);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFloatingCallouts(ctx: CanvasRenderingContext2D) {
    // Only render the most recent 2 callouts in 3D space so text never piles up on the road
    const visibleCallouts = this.callouts.slice(-2);
    for (const c of visibleCallouts) {
      const pCall = this.project3D(c.x, c.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
      ctx.font = '900 15px "Black Ops One", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const cy = Math.max(165, pCall.y - 24);
      ctx.strokeStyle = '#0D0C10';
      ctx.lineWidth = 5;
      ctx.strokeText(c.text, pCall.x, cy);

      ctx.fillStyle = c.color;
      ctx.fillText(c.text, pCall.x, cy);
      ctx.restore();
    }
  }

  private drawCrashImpactGraphic(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);

    const spikes = 12;
    const outerR = 78;
    const innerR = 40;

    ctx.fillStyle = '#FFCC00';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / spikes;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF2E2E';
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR * 0.68 : innerR * 0.68;
      const angle = (i * Math.PI) / spikes + 0.15;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 22px "Black Ops One", "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 6;
    ctx.strokeText('GBOSA!', 0, 0);
    ctx.fillStyle = '#FFFDF7';
    ctx.fillText('GBOSA!', 0, 0);

    ctx.restore();
  }

  private fillRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }

  private strokeRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.stroke();
  }
}
