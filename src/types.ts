export type AppPhase = 'START' | 'VIDEO' | 'PLAYING';

export type LaneIndex = 0 | 1 | 2; // 0: Left, 1: Center, 2: Right

export type ObstacleType = 'DANFO' | 'KEKE' | 'BARRICADE' | 'BRT' | 'TAXI';

export type PowerUpType = 'BOOSTER' | 'SHIELD' | 'MAGNET';

export type CollectibleType = 'NAIRA' | 'PARCEL';

export type RoadHazardType = 'POTHOLE' | 'PUDDLE';

export type BikeSkinId =
  | 'RED_BOXER'
  | 'LAGOS_GREEN'
  | 'OBALENDE_BLUE'
  | 'GOLD_AGBERO'
  | 'STEALTH_BLACK'
  | 'CYBER_LAGOS'
  | 'VI_ROYAL';

export interface BikeSkinSpec {
  id: BikeSkinId;
  name: string;
  tagline: string;
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  beamColor: string;
  handlingStat: number; // 0-100 display
  speedStat: number;    // 0-100 display
  payoutStat: number;   // 0-100 display
  handlingMult: number; // Real gameplay swerve agility multiplier
  speedMult: number;    // Real gameplay top-speed multiplier
  payoutMult: number;   // Real gameplay Naira earnings multiplier
}

export interface PlayerSaveData {
  walletNaira: number;
  highScoreNaira: number;
  bestDistanceMeters: number;
  unlockedSkins: BikeSkinId[];
  selectedSkin: BikeSkinId;
  nitroLevel: number; // 1 to 5
  shieldLevel: number; // 1 to 5
  magnetLevel: number; // 1 to 5
}

export interface Obstacle {
  id: number;
  type: ObstacleType;
  lane: LaneIndex;
  x: number; // Smooth horizontal coordinate for lane-switching Danfos
  targetLane: LaneIndex;
  laneSwitchDirection: -1 | 0 | 1;
  blinkerTimer: number; // Seconds of amber turn-signal warning before moving
  isSwitchingLane: boolean;
  hasSwitchedLane: boolean;
  y: number;
  width: number;
  height: number;
  speedMultiplier: number; // Relative to road scroll (e.g. Barricade = 1.0, Keke = 0.72, Danfo = 0.65)
  passed: boolean;
  nearMissed: boolean;
  label?: string; // e.g., "CMS - OBALENDE", "NO TIME", "GOD DEY"
}

export interface PowerUpItem {
  id: number;
  type: PowerUpType;
  lane: LaneIndex;
  y: number;
  radius: number;
  pulsePhase: number;
}

export interface CollectibleItem {
  id: number;
  type: CollectibleType;
  lane: LaneIndex;
  x: number;
  y: number;
  value: number;
  spinPhase: number;
  magnetized: boolean;
}

export interface RoadHazard {
  id: number;
  type: RoadHazardType;
  lane: LaneIndex;
  y: number;
  width: number;
  height: number;
  triggered: boolean;
}

export interface LandmarkGate {
  id: number;
  title: string;
  subtitle: string;
  y: number;
}

export interface VipConvoyState {
  active: boolean;
  lane: LaneIndex;
  warningTimer: number; // 2.0s flashing rear siren warning before SUV rockets up
  y: number; // Starts at LOGICAL_HEIGHT + 240 and rockets upward to -350
  sirenPhase: number;
}

export interface BossDanfoState {
  active: boolean;
  lane: LaneIndex;
  targetLane: LaneIndex;
  x: number;
  y: number;
  timeRemaining: number; // 15s survival encounter
  throwTimer: number;
  moveTimer: number;
  tauntText: string;
}

export interface SpeechBubble {
  id: number;
  text: string;
  x: number;
  y: number;
  life: number;
  isBoss?: boolean;
}

export interface SpeedLine {
  x: number;
  y: number;
  length: number;
  speed: number;
  alpha: number;
}

export interface RainDrop {
  x: number;
  y: number;
  length: number;
  speed: number;
}

export interface FloatingCallout {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  life: number; // 0 to 1
}

export interface ExhaustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export type MissionPhase = 'IDLE' | 'OFFER' | 'PICKUP' | 'DROPOFF';

export interface DeliveryMissionState {
  active: boolean;
  phase: MissionPhase;
  title: string;
  pickupName: string;
  destination: string;
  senderName: string;
  pickupLane: LaneIndex;
  dropoffLane: LaneIndex;
  targetLane: LaneIndex;
  pickupDistanceM: number;
  dropoffDistanceM: number;
  targetDistanceM: number;
  rewardNaira: number;
  offerTimeRemaining: number;
  cooldownTimer: number;
  dropZoneY: number | null;
  handedOff: boolean;
  completed: boolean;
  interactionType: 'NONE' | 'PICKUP' | 'DROPOFF';
  interactionProgress: number; // 0 to 1 during 1.3s stop-and-handoff interaction
}

export interface MinimapTrafficBlip {
  lane: LaneIndex;
  normDist: number; // 0 = at player, 1 = far ahead on horizon
  isBus: boolean;
}

export interface PlayerState {
  currentLane: LaneIndex;
  x: number;
  vx: number;
  targetX: number;
  y: number;
  width: number;
  height: number;
  tiltAngle: number; // radians
  bobPhase: number;
  wobbleTimer: number; // Pothole steering wobble effect
  isWheelie: boolean; // High-risk / high-reward 2X cash & pothole-hop stunt
  isBraking: boolean; // Smooth speed control to time tight traffic gaps
  wheelieTime: number;
  slipstreamProgress: number; // 0 to 100 tailgating draft meter
  slipstreamBoostTimer: number;
}

export interface GameHUDData {
  stageIndex: number; // 1: Ojuelegba Mainland, 2: Obalende Lagoon, 3: Victoria Island Night
  stageName: string;
  distanceRemaining: number; // meters to next checkpoint
  distanceTraveled: number; // total meters traveled
  cashEarned: number; // Naira (₦) earned this run
  walletNaira: number; // Total persistent banked Naira
  highScoreNaira: number;
  bestDistanceMeters: number;
  speedKmh: number;
  nearMissCount: number;
  comboMultiplier: number;
  hornCharge: number; // 0 to 100
  isWheelie: boolean;
  isBraking: boolean;
  slipstreamProgress: number; // 0 to 100
  missionPhase: MissionPhase;
  missionTitle: string | null;
  missionPickupName: string | null;
  missionDestination: string | null;
  missionSenderName: string | null;
  missionOfferTimer: number;
  missionDistanceLeft: number;
  missionTargetLane: LaneIndex | null;
  missionReward: number;
  playerLane: LaneIndex;
  minimapTraffic: MinimapTrafficBlip[];
  deliveriesCompleted: number;
  blackoutsSurvived: number;
  bikeName: string;
  routeLabel: string;
  bossActive: boolean;
  bossTimeRemaining: number;
  vipConvoyWarningLane: LaneIndex | null;
  hasShield: boolean;
  shieldTimeRemaining: number; // seconds
  boosterTimeRemaining: number; // seconds
  magnetTimeRemaining: number; // seconds
  isNewRecord: boolean;
  canRevive: boolean;
  reviveCost: number;
  isGameOver: boolean;
  isVictory: boolean;
}

export interface LoadedAssets {
  playerBike: HTMLImageElement | null;
  danfo: HTMLImageElement | null;
  keke: HTMLImageElement | null;
  barricade: HTMLImageElement | null;
}
