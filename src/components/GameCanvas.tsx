import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  AgberoGameEngine,
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  soundFX,
} from '../gameEngine';
import { AgberoRenderer3D } from '../renderer3d';
import { shareOrDownloadPosReceipt } from '../receiptGenerator';
import { BikeSkinId, GameHUDData, PlayerSaveData } from '../types';
import { GarageModal } from './GarageModal';
import {
  ArrowCounterClockwise,
  FilmStrip,
  ShieldCheck,
  Flame,
  Magnet,
  Megaphone,
  SlidersHorizontal,
  Trophy,
  SpeakerHigh,
  SpeakerSlash,
  House,
  Receipt,
} from '@phosphor-icons/react';

interface GameCanvasProps {
  isPrewarmed?: boolean;
  isActive: boolean;
  isLobby?: boolean;
  previewSkinId?: BikeSkinId | null;
  saveVersion?: number;
  initialGracePeriodMs?: number;
  onRewatchIntro?: () => void;
  onReturnToLobby?: () => void;
}

const INITIAL_HUD: GameHUDData = {
  stageIndex: 1,
  stageName: 'OJUELEGBA • LAGOS MAINLAND',
  distanceRemaining: 2500,
  distanceTraveled: 0,
  cashEarned: 200,
  walletNaira: 500,
  highScoreNaira: 0,
  bestDistanceMeters: 0,
  speedKmh: 75,
  nearMissCount: 0,
  comboMultiplier: 1,
  hornCharge: 100,
  isWheelie: false,
  isBraking: false,
  slipstreamProgress: 0,
  missionPhase: 'IDLE',
  missionTitle: null,
  missionPickupName: null,
  missionDestination: null,
  missionSenderName: null,
  missionOfferTimer: 0,
  missionDistanceLeft: 0,
  missionTargetLane: null,
  missionReward: 550,
  playerLane: 1,
  minimapTraffic: [],
  deliveriesCompleted: 0,
  blackoutsSurvived: 0,
  bikeName: 'Red Boxer 100',
  routeLabel: 'Ojuelegba → Yaba',
  bossActive: false,
  bossTimeRemaining: 0,
  vipConvoyWarningLane: null,
  hasShield: false,
  shieldTimeRemaining: 0,
  boosterTimeRemaining: 0,
  magnetTimeRemaining: 0,
  isNewRecord: false,
  canRevive: false,
  reviveCost: 150,
  isGameOver: false,
  isVictory: false,
};

export const GameCanvas: React.FC<GameCanvasProps> = ({
  isPrewarmed = false,
  isActive,
  isLobby = false,
  previewSkinId = null,
  saveVersion = 0,
  initialGracePeriodMs = 1500,
  onRewatchIntro,
  onReturnToLobby,
}) => {
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderer3dRef = useRef<AgberoRenderer3D | null>(null);
  const engineRef = useRef<AgberoGameEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);
  const isActiveRef = useRef(isActive);
  const isLobbyShowcaseRef = useRef(isLobby);
  const previewSkinRef = useRef<BikeSkinId | null>(previewSkinId);

  const [hud, setHud] = useState<GameHUDData>(INITIAL_HUD);
  const [showFailureModal, setShowFailureModal] = useState(false);
  const [isLoadoutOpen, setIsLoadoutOpen] = useState(false);
  const [drawerPreviewSkin, setDrawerPreviewSkin] = useState<BikeSkinId | null>(null);
  const [isMuted, setIsMuted] = useState(() => soundFX.isMuted);
  const [showControlsHint, setShowControlsHint] = useState(true);
  const [receiptStatus, setReceiptStatus] = useState<'idle' | 'shared' | 'downloaded'>('idle');
  const [isReceiptUnrolled, setIsReceiptUnrolled] = useState(false);

  useEffect(() => {
    isLobbyShowcaseRef.current = Boolean(isLobby || isLoadoutOpen);
    previewSkinRef.current = isLoadoutOpen ? drawerPreviewSkin : previewSkinId;
  }, [isLobby, isLoadoutOpen, drawerPreviewSkin, previewSkinId]);

  useEffect(() => {
    engineRef.current?.reloadSaveData();
  }, [saveVersion]);

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = soundFX.toggleMute();
    setIsMuted(nextMuted);
  };

  useEffect(() => {
    isActiveRef.current = isActive;
    if (isActive && engineRef.current) {
      engineRef.current.reloadSaveData();
      setShowControlsHint(true);
      const timer = window.setTimeout(() => setShowControlsHint(false), 3800);
      return () => window.clearTimeout(timer);
    } else if (!isActive) {
      soundFX.stopContinuousAudio();
    }
    return () => {
      soundFX.stopContinuousAudio();
    };
  }, [isActive]);

  useEffect(() => {
    if (hud.isGameOver || isLoadoutOpen) {
      soundFX.stopContinuousAudio();
    }
  }, [hud.isGameOver, isLoadoutOpen]);

  const handleHUDUpdate = useCallback((nextHud: GameHUDData) => {
    setHud(nextHud);
  }, []);

  useEffect(() => {
    if (hud.isGameOver) {
      setIsReceiptUnrolled(false);
      const timer = window.setTimeout(() => {
        setShowFailureModal(true);
      }, 340);
      return () => window.clearTimeout(timer);
    } else {
      setShowFailureModal(false);
      setIsReceiptUnrolled(false);
    }
  }, [hud.isGameOver]);

  // Initialize engine + Three.js WebGL 3D PBR renderer once & keep viewport dimensions synced
  useEffect(() => {
    const engine = new AgberoGameEngine(handleHUDUpdate, initialGracePeriodMs);
    engineRef.current = engine;

    let renderer3d: AgberoRenderer3D | null = null;
    if (webglCanvasRef.current) {
      try {
        renderer3d = new AgberoRenderer3D(webglCanvasRef.current);
        renderer3dRef.current = renderer3d;
      } catch {
        renderer3dRef.current = null;
      }
    }

    const syncCanvasSize = () => {
      const overlay = overlayCanvasRef.current;
      const webgl = webglCanvasRef.current;
      const rect = (overlay || webgl)?.getBoundingClientRect();
      const cssW = Math.max(320, rect?.width || window.innerWidth);
      const cssH = Math.max(320, rect?.height || window.innerHeight);

      if (renderer3dRef.current) {
        renderer3dRef.current.setSize(cssW, cssH);
      }

      if (overlay) {
        const isMobileViewport =
          window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
        const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1 : 1.25);
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (overlay.width !== targetW || overlay.height !== targetH) {
          overlay.width = targetW;
          overlay.height = targetH;
        }
      }

      if (engineRef.current) {
        if (renderer3dRef.current) {
          renderer3dRef.current.render(
            engineRef.current,
            0.016,
            isLobbyShowcaseRef.current,
            previewSkinRef.current
          );
          const octx = overlay?.getContext('2d');
          if (octx) {
            if (isLobbyShowcaseRef.current) {
              octx.clearRect(0, 0, overlay!.width, overlay!.height);
            } else {
              engineRef.current.renderOverlay2D(octx);
            }
          }
        } else {
          const fallbackCtx = overlay?.getContext('2d');
          if (fallbackCtx) engineRef.current.render(fallbackCtx);
        }
      }
    };

    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);
    window.addEventListener('orientationchange', syncCanvasSize);

    return () => {
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('orientationchange', syncCanvasSize);
      renderer3d?.dispose();
      renderer3dRef.current = null;
    };
  }, [handleHUDUpdate, initialGracePeriodMs]);

  // Start / manage the smooth 60fps requestAnimationFrame loop
  const shouldRunLoop = isPrewarmed || isActive || isLobby;

  useEffect(() => {
    if (!shouldRunLoop) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const overlay = overlayCanvasRef.current;
    const engine = engineRef.current;
    if (!overlay || !engine) return;

    const overlayCtx = overlay.getContext('2d');
    lastFrameTimeRef.current = performance.now();

    const loop = (now: number) => {
      const prev = lastFrameTimeRef.current ?? now;
      const dt = (now - prev) / 1000;
      lastFrameTimeRef.current = now;

      const inShowcase = isLobbyShowcaseRef.current;
      engine.update(dt, isActiveRef.current && !isLoadoutOpen);

      if (renderer3dRef.current) {
        renderer3dRef.current.render(engine, dt, inShowcase, previewSkinRef.current);
        if (overlayCtx) {
          if (inShowcase) {
            overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
          } else {
            engine.renderOverlay2D(overlayCtx);
          }
        }
      } else if (overlayCtx) {
        engine.render(overlayCtx);
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [shouldRunLoop, isLoadoutOpen]);

  // Keyboard controls: ArrowLeft / ArrowRight, A / D, S / ArrowDown for Wheelie, W / ArrowUp / Space for Horn
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine || isLoadoutOpen) return;

      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        engine.moveLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        engine.moveLane(1);
      } else if ((e.key === 's' || e.key === 'S') && !engine.isGameOver) {
        e.preventDefault();
        engine.setWheelie(true);
      } else if (
        (e.key === 'ArrowDown' || e.key === 'b' || e.key === 'B') &&
        !engine.isGameOver
      ) {
        e.preventDefault();
        engine.setBraking(true);
      } else if (
        (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp' || e.key === ' ') &&
        !engine.isGameOver
      ) {
        e.preventDefault();
        engine.triggerHornBlast();
      } else if (
        (e.key === 'y' || e.key === 'Y' || e.key === 'Enter') &&
        !engine.isGameOver &&
        engine.mission.phase === 'OFFER'
      ) {
        e.preventDefault();
        engine.acceptMissionOffer();
      } else if (
        (e.key === 'n' || e.key === 'N' || e.key === 'x' || e.key === 'X') &&
        !engine.isGameOver &&
        engine.mission.phase === 'OFFER'
      ) {
        e.preventDefault();
        engine.rejectMissionOffer();
      } else if (
        (e.key === 'Enter' || e.key === ' ') &&
        engine.isGameOver &&
        showFailureModal
      ) {
        e.preventDefault();
        if (!isReceiptUnrolled) {
          soundFX.playSwerve();
          setIsReceiptUnrolled(true);
        } else {
          handleRetryRun();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        engine.setWheelie(false);
      } else if (e.key === 'ArrowDown' || e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        engine.setBraking(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isActive, showFailureModal, isLoadoutOpen, isReceiptUnrolled]);

  // Intuitive Mobile UX:
  // - Swipe Left / Right OR simply Tap Left / Right half of the screen to steer!
  // - Swipe Up to blast Horn!
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isActive || hud.isGameOver || isLoadoutOpen) return;
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartYRef.current = touch.clientY;
    touchStartTimeRef.current = performance.now();
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isActive || hud.isGameOver || isLoadoutOpen) return;
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;

    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaY = touch.clientY - touchStartYRef.current;
    const elapsed = performance.now() - touchStartTimeRef.current;

    const engine = engineRef.current;
    if (!engine) return;

    if (Math.abs(deltaX) > 22 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) {
        engine.moveLane(-1);
      } else {
        engine.moveLane(1);
      }
    } else if (deltaY < -35 && Math.abs(deltaY) > Math.abs(deltaX)) {
      engine.triggerHornBlast();
    } else if (Math.abs(deltaX) < 15 && Math.abs(deltaY) < 15 && elapsed < 260) {
      const screenMid = window.innerWidth / 2;
      if (touch.clientX < screenMid) {
        engine.moveLane(-1);
      } else {
        engine.moveLane(1);
      }
    }

    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  const handleHornClick = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    engineRef.current?.triggerHornBlast();
  };

  const handleShareReceipt = async () => {
    const result = await shareOrDownloadPosReceipt(hud);
    setReceiptStatus(result);
    window.setTimeout(() => setReceiptStatus('idle'), 2600);
  };

  const handleRetryRun = () => {
    setShowFailureModal(false);
    setReceiptStatus('idle');
    setIsLoadoutOpen(false);
    if (engineRef.current) {
      engineRef.current.resetRun(initialGracePeriodMs);
      lastFrameTimeRef.current = performance.now();
    }
  };

  const handleReviveRun = () => {
    if (!engineRef.current) return;
    const revived = engineRef.current.reviveRun();
    if (revived) {
      setShowFailureModal(false);
      lastFrameTimeRef.current = performance.now();
    }
  };

  const handleRewatchIntroClick = () => {
    setShowFailureModal(false);
    setIsLoadoutOpen(false);
    if (engineRef.current) {
      engineRef.current.resetRun(initialGracePeriodMs);
    }
    onRewatchIntro?.();
  };

  const handleReturnToLobbyClick = () => {
    setShowFailureModal(false);
    setIsLoadoutOpen(false);
    if (engineRef.current) {
      engineRef.current.resetRun(initialGracePeriodMs);
    }
    onReturnToLobby?.();
  };

  const handleLoadoutSaveUpdated = (nextSave: PlayerSaveData) => {
    engineRef.current?.reloadSaveData();
    setHud((prev) => ({ ...prev, walletNaira: nextSave.walletNaira }));
  };

  return (
    <div
      className="absolute inset-0 w-full h-full select-none touch-none overflow-hidden bg-black"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Real-Time Three.js WebGL 3D PBR Highway & 3D Loadout Showcase Canvas */}
      <canvas
        ref={webglCanvasRef}
        className="absolute inset-0 w-full h-full block"
      />

      {/* Transparent High-DPI 2D Overlay Canvas for Speech Bubbles, Callouts & Draft Meter */}
      <canvas
        ref={overlayCanvasRef}
        width={LOGICAL_WIDTH}
        height={LOGICAL_HEIGHT}
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />

      {/* GTA 6-Style Peripheral HUD (Clean Open Sky & Road Center, Corner Clusters) */}
      <div
        className={`absolute inset-0 z-10 pointer-events-none transition-opacity duration-300 ${isActive && !isLobby ? 'opacity-100' : 'opacity-0'
          }`}
      >
        {/* TOP-LEFT: Ultra-Clean Compact Dispatch Request Card & Active Objective Pill */}
        {!hud.isGameOver && hud.missionPhase === 'OFFER' && hud.missionTitle && (
          <div className="pointer-events-auto absolute top-[max(0.85rem,env(safe-area-inset-top))] left-4 sm:top-6 sm:left-7 bg-[#05060A]/96 border border-white/16 rounded-2xl w-[236px] sm:w-[272px] shadow-[0_14px_38px_rgba(0,0,0,0.82)] overflow-hidden">
            <div className="px-3.5 pt-3 pb-2.5">
              {/* Row 1: Order Title + Payout & Timer */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/45 leading-none">
                    New Order • {Math.ceil(hud.missionOfferTimer)}s
                  </div>
                  <div className="text-[13px] sm:text-sm font-bold text-white truncate mt-1 leading-tight">
                    {hud.missionTitle}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-black text-[#F5C400] bg-[#F5C400]/12 px-2 py-1 rounded-lg">
                  +₦{hud.missionReward}
                </span>
              </div>

              {/* Row 2: Clean Single-Line Route Summary (Pickup -> Drop-Off) */}
              <div className="flex items-center gap-1.5 mt-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                <span className="text-white/85 font-medium truncate">{hud.missionPickupName}</span>
                <span className="text-white/35 shrink-0">→</span>
                <span className="text-white/85 font-medium truncate">{hud.missionDestination}</span>
              </div>

              {/* Row 3: Sleek Compact Actions */}
              <div className="grid grid-cols-2 gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    engineRef.current?.rejectMissionOffer();
                  }}
                  className="py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-white/70 hover:text-white font-semibold text-[11px] transition-colors cursor-pointer"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    engineRef.current?.acceptMissionOffer();
                  }}
                  className="py-1.5 rounded-lg bg-[#F5C400] hover:bg-[#ffd538] text-neutral-950 font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Accept
                </button>
              </div>
            </div>

            {/* Hairline Countdown Bar */}
            <div className="w-full h-[2.5px] bg-white/[0.07]">
              <div
                className="h-full bg-[#F5C400] transition-all duration-100"
                style={{ width: `${Math.min(100, (hud.missionOfferTimer / 9) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {!hud.isGameOver &&
          (hud.missionPhase === 'PICKUP' || hud.missionPhase === 'DROPOFF') &&
          hud.missionTitle && (
            <div className="absolute top-[max(0.85rem,env(safe-area-inset-top))] left-4 sm:top-6 sm:left-7 bg-[#05060A]/95 border border-white/16 rounded-xl px-3 py-2 max-w-[228px] sm:max-w-[260px] shadow-[0_12px_28px_rgba(0,0,0,0.78)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${hud.missionPhase === 'PICKUP' ? 'bg-sky-400' : 'bg-[#F5C400]'
                      }`}
                  />
                  <span
                    className={`text-[9px] font-bold uppercase tracking-[0.14em] ${hud.missionPhase === 'PICKUP' ? 'text-sky-400' : 'text-[#F5C400]'
                      }`}
                  >
                    {hud.missionPhase === 'PICKUP' ? 'Pickup Parcel' : 'Drop-Off'}
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold text-[#F5C400]">
                  +₦{hud.missionReward}
                </span>
              </div>
              <div className="text-xs font-semibold text-white truncate mt-0.5">
                {hud.missionPhase === 'PICKUP' ? hud.missionPickupName : hud.missionDestination}
              </div>
              <div className="flex items-center justify-between mt-1 text-[10px] font-mono">
                <span className="text-white/55 tabular-nums">
                  {hud.missionDistanceLeft > 0
                    ? `${hud.missionDistanceLeft}m ahead`
                    : 'ARRIVING'}
                </span>
                {hud.missionDistanceLeft <= 160 && hud.missionTargetLane !== null && (
                  <span
                    className={`font-bold ${hud.missionPhase === 'PICKUP' ? 'text-sky-400' : 'text-[#F5C400]'
                      }`}
                  >
                    {hud.missionTargetLane === 0
                      ? '← LEFT'
                      : hud.missionTargetLane === 1
                        ? 'CENTER'
                        : 'RIGHT →'}
                  </span>
                )}
              </div>
            </div>
          )}

        {/* TOP-RIGHT: Classic GTA Cash Readout, Combo Badge, District Name & Audio Mute */}
        <div className="absolute top-[max(0.85rem,env(safe-area-inset-top))] right-4 sm:top-6 sm:right-7 flex flex-col items-end gap-1">
          <div className="flex items-center gap-2.5">
            {hud.comboMultiplier > 1 && (
              <span className="bg-[#F5C400] text-neutral-950 text-[11px] font-mono font-black px-2 py-0.5 rounded-md shadow">
                {hud.comboMultiplier}X
              </span>
            )}

            <div className="font-mono font-black text-2xl sm:text-3xl tracking-tight text-white tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
              <span className="text-[#F5C400] mr-0.5">₦</span>
              {hud.cashEarned.toLocaleString()}
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
              className="pointer-events-auto p-2 rounded-lg bg-[#05060A]/92 hover:bg-white/20 border border-white/14 text-white/85 hover:text-white transition-colors cursor-pointer"
            >
              {isMuted ? (
                <SpeakerSlash weight="bold" className="w-4 h-4" />
              ) : (
                <SpeakerHigh weight="bold" className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-white/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            STAGE {hud.stageIndex} • {hud.stageName}
          </div>
        </div>

        {/* TOP-CENTER: Only visible for Boss Alert or brief run-start controls hint */}
        <div className="absolute inset-x-0 top-[max(0.85rem,env(safe-area-inset-top))] sm:top-6 flex flex-col items-center gap-2">
          {hud.bossActive && (
            <div className="bg-[#111114]/85 backdrop-blur-md border border-[#F5C400]/60 text-[#F5C400] rounded-full px-4 py-1 text-[11px] font-mono font-bold uppercase tracking-wider shadow-lg animate-pulse">
              BOSS DANFO • {hud.bossTimeRemaining.toFixed(0)}s
            </div>
          )}

          {showControlsHint && !hud.isGameOver && (
            <div className="bg-[#111114]/70 backdrop-blur-sm text-white/75 text-[11px] px-3.5 py-1 rounded-full border border-white/10 animate-fadeIn">
              Tap or Swipe Left/Right to Steer • Hold Wheelie for 2X
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT: GTA-Style Route Progress Radar Block + Active Power-Up Bars + Wheelie */}
        {!hud.isGameOver && (
          <div className="absolute left-4 sm:left-7 bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-7 flex flex-col items-start gap-2">
            {/* Compact Wheelie & Brake Hold Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setWheelie(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setWheelie(false);
                }}
                onPointerLeave={() => engineRef.current?.setWheelie(false)}
                onPointerCancel={() => engineRef.current?.setWheelie(false)}
                className={`pointer-events-auto px-3 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border ${hud.isWheelie
                  ? 'bg-[#F5C400] text-neutral-950 border-[#F5C400] scale-95'
                  : 'bg-[#0B0C12]/88 hover:bg-[#141620] text-white/90 border-white/15'
                  }`}
              >
                <Flame
                  weight="fill"
                  className={`w-3.5 h-3.5 ${hud.isWheelie ? 'text-neutral-950' : 'text-[#F5C400]'}`}
                />
                <span>2X</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setBraking(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setBraking(false);
                }}
                onPointerLeave={() => engineRef.current?.setBraking(false)}
                onPointerCancel={() => engineRef.current?.setBraking(false)}
                className={`pointer-events-auto px-3 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all cursor-pointer border ${hud.isBraking
                  ? 'bg-white text-neutral-950 border-white scale-95'
                  : 'bg-[#0B0C12]/88 hover:bg-[#141620] text-white/80 border-white/15'
                  }`}
              >
                Brake
              </button>
            </div>

            {/* Crisp GTA / Waze-Style Vector SVG Lagos Street GPS Mini-Map */}
            <div className="w-[172px] sm:w-[210px] bg-[#05060A]/96 border border-white/16 rounded-2xl overflow-hidden shadow-[0_14px_38px_rgba(0,0,0,0.82)]">
              <div className="relative w-full h-[106px] sm:h-[118px] bg-[#0E1118]">
                <svg
                  viewBox="0 0 200 116"
                  className="w-full h-full block"
                  aria-label="Lagos Live GPS Map"
                >
                  {/* City Map Ground & Lagoon Tint (Stage 2) */}
                  <rect width="200" height="116" fill={hud.stageIndex % 3 === 2 ? '#0B1826' : '#0E1118'} />

                  {/* Stylized Lagos Side-Streets & City Blocks flanking the Expressway */}
                  <g fill="#171B26" stroke="#1E2433" strokeWidth="1">
                    <rect x="6" y="8" width="38" height="22" rx="3" />
                    <rect x="10" y="38" width="34" height="26" rx="3" />
                    <rect x="4" y="72" width="40" height="34" rx="3" />
                    <rect x="156" y="6" width="38" height="28" rx="3" />
                    <rect x="156" y="42" width="34" height="24" rx="3" />
                    <rect x="156" y="74" width="38" height="32" rx="3" />
                  </g>

                  {/* Side Feeder Streets */}
                  <g stroke="#22283A" strokeWidth="4">
                    <line x1="0" y1="34" x2="52" y2="34" />
                    <line x1="0" y1="68" x2="52" y2="68" />
                    <line x1="148" y1="38" x2="200" y2="38" />
                    <line x1="148" y1="70" x2="200" y2="70" />
                  </g>

                  {/* 3-Lane Lagos Expressway Corridor */}
                  <rect x="52" y="0" width="96" height="116" fill="#1D2230" />
                  {/* Warm Shoulder Lines */}
                  <line x1="54" y1="0" x2="54" y2="116" stroke="#F5C400" strokeOpacity="0.55" strokeWidth="1.5" />
                  <line x1="146" y1="0" x2="146" y2="116" stroke="#F5C400" strokeOpacity="0.55" strokeWidth="1.5" />
                  {/* Dashed Lane Dividers */}
                  <line x1="84" y1="0" x2="84" y2="116" stroke="#FFFFFF" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="5 5" />
                  <line x1="116" y1="0" x2="116" y2="116" stroke="#FFFFFF" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="5 5" />

                  {/* Live Curved GPS Route Line from Player Bike to Active Pickup/Drop-Off Pin */}
                  {(hud.missionPhase === 'PICKUP' || hud.missionPhase === 'DROPOFF') &&
                    hud.missionTargetLane !== null && (() => {
                      const px = 68 + hud.playerLane * 32;
                      const tx = 68 + hud.missionTargetLane * 32;
                      const ty = Math.max(18, Math.min(82, 92 - (hud.missionDistanceLeft / 450) * 72));
                      const routeColor = hud.missionPhase === 'PICKUP' ? '#38BDF8' : '#F5C400';
                      return (
                        <g>
                          <path
                            d={`M ${px} 96 C ${px} ${(96 + ty) / 2}, ${tx} ${(96 + ty) / 2}, ${tx} ${ty}`}
                            fill="none"
                            stroke={routeColor}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeOpacity="0.85"
                          />
                          {/* Target Map Pin */}
                          <circle cx={tx} cy={ty} r="9" fill={routeColor} fillOpacity="0.2" />
                          <circle cx={tx} cy={ty} r="5.5" fill={routeColor} stroke="#0A0B10" strokeWidth="1.5" />
                        </g>
                      );
                    })()}

                  {/* Nearby Traffic Vehicles */}
                  {hud.minimapTraffic.map((t, idx) => {
                    const vx = 68 + t.lane * 32;
                    const vy = 92 - t.normDist * 78;
                    return (
                      <rect
                        key={idx}
                        x={vx - (t.isBus ? 4.5 : 3.5)}
                        y={vy - (t.isBus ? 7 : 5)}
                        width={t.isBus ? 9 : 7}
                        height={t.isBus ? 14 : 10}
                        rx="2"
                        fill={t.isBus ? '#F59E0B' : '#CBD5E1'}
                        fillOpacity={t.isBus ? 0.9 : 0.72}
                      />
                    );
                  })}

                  {/* Player Bike Radar Pulse + Navigation Arrow */}
                  {(() => {
                    const px = 68 + hud.playerLane * 32;
                    return (
                      <g transform={`translate(${px}, 96)`}>
                        <circle r="11" fill="#F5C400" fillOpacity="0.14" />
                        <polygon points="0,-8 6,6 0,3 -6,6" fill="#F5C400" stroke="#0A0B10" strokeWidth="1.2" />
                      </g>
                    );
                  })()}
                </svg>

                {/* Minimal Floating Compass & Live Target Pill */}
                <div className="absolute top-1.5 left-2 right-2 flex items-center justify-between pointer-events-none">
                  <span className="px-1.5 py-0.5 rounded bg-[#0A0B10]/85 border border-white/10 font-mono text-[8px] font-bold text-white/70">
                    N
                  </span>
                  {(hud.missionPhase === 'PICKUP' || hud.missionPhase === 'DROPOFF') && (
                    <span
                      className={`px-1.5 py-0.5 rounded bg-[#0A0B10]/85 border font-mono text-[8px] font-bold ${hud.missionPhase === 'PICKUP'
                        ? 'border-sky-400/40 text-sky-400'
                        : 'border-[#F5C400]/40 text-[#F5C400]'
                        }`}
                    >
                      {hud.missionPhase === 'PICKUP' ? 'PICKUP' : 'DROP'} • {hud.missionDistanceLeft}m
                    </span>
                  )}
                </div>
              </div>

              {/* Compact Footer: Distance & Stage Progress Strip */}
              <div className="px-2.5 py-2 border-t border-white/10">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono font-bold text-xs sm:text-sm text-white tabular-nums">
                    {hud.distanceTraveled.toLocaleString()}m
                  </span>
                  <span className="font-mono text-[9px] text-white/50 tabular-nums">
                    {hud.distanceRemaining.toLocaleString()}m left
                  </span>
                </div>

                {/* Stage Route Progress Strip */}
                <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-[#F5C400] rounded-full transition-all duration-150"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(4, ((2500 - hud.distanceRemaining) / 2500) * 100)
                      )}%`,
                    }}
                  />
                </div>

                {/* Thin GTA-Style Active Power-Up Bars (Shield / Nitro / Magnet) */}
                {(hud.hasShield || hud.boosterTimeRemaining > 0 || hud.magnetTimeRemaining > 0) && (
                  <div className="flex flex-col gap-1.5 mt-2 pt-2 border-t border-white/10">
                    {hud.hasShield && (
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck weight="fill" className="w-3 h-3 text-white shrink-0" />
                        <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-white rounded-full"
                            style={{ width: `${Math.min(100, (hud.shieldTimeRemaining / 14) * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[9px] text-white/75 w-6 text-right">
                          {hud.shieldTimeRemaining.toFixed(0)}s
                        </span>
                      </div>
                    )}

                    {hud.boosterTimeRemaining > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Flame weight="fill" className="w-3 h-3 text-[#F5C400] shrink-0" />
                        <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#F5C400] rounded-full"
                            style={{ width: `${Math.min(100, (hud.boosterTimeRemaining / 6) * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[9px] text-[#F5C400] w-6 text-right">
                          {hud.boosterTimeRemaining.toFixed(1)}s
                        </span>
                      </div>
                    )}

                    {hud.magnetTimeRemaining > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Magnet weight="duotone" className="w-3 h-3 text-white/80 shrink-0" />
                        <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-white/80 rounded-full"
                            style={{ width: `${Math.min(100, (hud.magnetTimeRemaining / 12) * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[9px] text-white/75 w-6 text-right">
                          {hud.magnetTimeRemaining.toFixed(0)}s
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* BOTTOM-RIGHT: GTA 6 Digital Speedometer + Segmented RPM Bar + Horn Blast */}
        {!hud.isGameOver && (
          <div className="absolute right-4 sm:right-7 bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-7 flex flex-col items-end gap-2">
            {/* Horn Blast Button */}
            <button
              type="button"
              onClick={handleHornClick}
              disabled={hud.hornCharge < 100}
              className={`pointer-events-auto relative overflow-hidden px-3.5 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border ${hud.hornCharge >= 100
                ? 'bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950 border-[#F5C400]'
                : 'bg-[#0B0C12]/88 text-white/45 border-white/10 cursor-not-allowed'
                }`}
            >
              {hud.hornCharge < 100 && (
                <div
                  className="absolute inset-y-0 left-0 bg-white/15 transition-all"
                  style={{ width: `${hud.hornCharge}%` }}
                />
              )}
              <Megaphone weight="bold" className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">
                {hud.hornCharge >= 100 ? 'Horn' : `${hud.hornCharge}%`}
              </span>
            </button>

            {/* GTA 6 Digital Speedometer & 12-Segment RPM Velocity Strip */}
            <div className="flex flex-col items-end bg-[#05060A]/96 border border-white/16 rounded-xl px-3.5 py-2 shadow-[0_12px_28px_rgba(0,0,0,0.8)] min-w-[124px] sm:min-w-[148px]">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono font-black italic text-3xl sm:text-4xl leading-none text-white tabular-nums tracking-tighter">
                  {hud.speedKmh}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/50">
                  KM/H
                </span>
              </div>

              {/* 12-Segment Velocity / RPM Bar */}
              <div className="w-full flex items-center gap-[3px] mt-2">
                {Array.from({ length: 12 }).map((_, idx) => {
                  const speedRatio = Math.min(1, Math.max(0, (hud.speedKmh - 65) / 110));
                  const litCount = Math.max(1, Math.round(speedRatio * 12));
                  const isLit = idx < litCount;
                  const isHighRpm = idx >= 9 || hud.boosterTimeRemaining > 0;
                  return (
                    <div
                      key={idx}
                      className={`h-1.5 flex-1 rounded-[2px] transition-colors ${isLit
                        ? isHighRpm
                          ? 'bg-[#F5C400]'
                          : 'bg-white'
                        : 'bg-white/12'
                        }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Pure Curled & Torn-Edge Nigerian POS Thermal Receipt (Starts Rolled Up -> Tap to Unroll!) */}
      {showFailureModal && !isLoadoutOpen && (
        <div
          className="absolute inset-0 z-20 bg-black/72 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => {
            if (!isReceiptUnrolled) {
              soundFX.playSwerve();
              setIsReceiptUnrolled(true);
            }
          }}
        >
          {/* Hidden SVG clipPath defining jagged torn top/bottom + organic bendy/curled left & right paper sides */}
          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <clipPath id="tornCurledReceiptClip" clipPathUnits="objectBoundingBox">
                <path d="M 0.014,0.018 L 0.045,0.003 L 0.08,0.017 L 0.118,0.002 L 0.155,0.016 L 0.195,0.004 L 0.235,0.017 L 0.275,0.002 L 0.315,0.016 L 0.355,0.003 L 0.395,0.017 L 0.435,0.002 L 0.478,0.016 L 0.52,0.003 L 0.562,0.017 L 0.605,0.002 L 0.648,0.016 L 0.69,0.004 L 0.732,0.017 L 0.775,0.002 L 0.818,0.016 L 0.86,0.003 L 0.902,0.017 L 0.945,0.003 L 0.986,0.018 C 0.999,0.22 0.974,0.44 0.988,0.68 C 0.998,0.82 0.982,0.92 0.986,0.982 L 0.955,0.997 L 0.92,0.983 L 0.882,0.998 L 0.845,0.984 L 0.805,0.996 L 0.765,0.983 L 0.725,0.998 L 0.685,0.984 L 0.645,0.997 L 0.605,0.983 L 0.565,0.998 L 0.522,0.984 L 0.48,0.997 L 0.438,0.983 L 0.395,0.998 L 0.352,0.984 L 0.31,0.996 L 0.268,0.983 L 0.225,0.998 L 0.182,0.984 L 0.14,0.997 L 0.098,0.983 L 0.055,0.997 L 0.014,0.982 C 0.002,0.80 0.026,0.56 0.010,0.34 C 0.001,0.20 0.018,0.09 0.014,0.018 Z" />
              </clipPath>
            </defs>
          </svg>

          <div
            className={`w-full max-w-[344px] flex flex-col items-center transition-transform duration-500 ease-out drop-shadow-[0_26px_48px_rgba(0,0,0,0.85)] ${
              isReceiptUnrolled ? '-rotate-[1deg]' : 'rotate-[1.5deg] cursor-pointer hover:scale-[1.03]'
            }`}
          >
            {/* Unrolling Thermal Paper Receipt Container */}
            <div
              className="w-full overflow-hidden transition-[max-height] duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ maxHeight: isReceiptUnrolled ? '760px' : '82px' }}
            >
              {/* Single Organic Curled Thermal Paper Receipt Slip */}
              <div
                className="relative w-full bg-[#FAF6EC] text-[#141418] px-6 py-7 font-mono"
                style={{ clipPath: 'url(#tornCurledReceiptClip)' }}
              >
                {/* Subtle Paper-Roll Curl Shading & Crease Lighting Overlay */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(120,96,60,0.09) 0%, rgba(255,255,255,0.18) 18%, rgba(110,85,50,0.06) 44%, rgba(255,255,255,0.14) 68%, rgba(95,72,42,0.12) 100%)',
                  }}
                />
                <div className="relative z-10">
                  {/* Merchant Header */}
                <div className="text-center pb-2.5 border-b border-dashed border-neutral-400">
                  {hud.isNewRecord && (
                    <div className="inline-flex items-center gap-1 bg-[#141418] text-[#F5C400] text-[9px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-sm mb-1.5">
                      <Trophy weight="fill" className="w-3 h-3" />
                      <span>New Personal Best</span>
                    </div>
                  )}
                  <div className="font-black text-xl tracking-[0.12em] leading-none">
                    AGBERO EXPRESS
                  </div>
                  <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest mt-1">
                    {hud.routeLabel}
                  </div>
                </div>

                {/* Big Total Earnings */}
                <div className="text-center py-3 border-b border-dashed border-neutral-400">
                  <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-neutral-500">
                    Total Run Earnings
                  </div>
                  <div className="font-black text-4xl tracking-tight text-[#141418] tabular-nums mt-0.5">
                    ₦{hud.cashEarned.toLocaleString()}
                  </div>
                </div>

                {/* Thermal Line Items */}
                <div className="py-2.5 space-y-1.5 text-[11px] border-b border-dashed border-neutral-400">
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-bold">BIKE</span>
                    <span className="font-bold uppercase">{hud.bikeName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-bold">DISTANCE</span>
                    <span className="font-bold tabular-nums">{hud.distanceTraveled.toLocaleString()}m</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-bold">NEAR MISSES</span>
                    <span className="font-bold tabular-nums">{hud.nearMissCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500 font-bold">BLACKOUTS SURVIVED</span>
                    <span className="font-bold tabular-nums">{hud.blackoutsSurvived}</span>
                  </div>
                </div>

                {/* Stamped POS Status Box */}
                <div
                  className={`my-3 py-2 px-2.5 border-2 text-center font-black text-xs tracking-wider uppercase ${
                    hud.isVictory
                      ? 'border-emerald-700 text-emerald-700 bg-emerald-700/5'
                      : 'border-red-700 text-red-700 bg-red-700/5'
                  }`}
                >
                  {hud.isVictory
                    ? 'STATUS: APPROVED'
                    : `CRASHED AT ${hud.speedKmh} KM/H`}
                </div>

                {/* Action Buttons Cleanly Printed on Receipt */}
                <div className="flex flex-col gap-1.5 pt-0.5 font-sans">
                  <button
                    type="button"
                    onClick={handleRetryRun}
                    className="w-full py-2.5 px-4 bg-[#141418] hover:bg-black active:scale-[0.99] text-[#F5C400] font-black text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <ArrowCounterClockwise weight="bold" className="w-4 h-4" />
                    <span>Retry Run</span>
                  </button>

                  {hud.canRevive && (
                    <button
                      type="button"
                      onClick={handleReviveRun}
                      className="w-full py-2 px-3 bg-[#F5C400] hover:bg-[#ffd538] active:scale-[0.99] text-[#141418] font-bold text-xs rounded-lg flex items-center justify-between transition-all cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck weight="fill" className="w-4 h-4" />
                        <span>Settle LASTMA</span>
                      </span>
                      <span className="font-mono text-[11px] font-black">
                        -₦{hud.reviveCost}
                      </span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleShareReceipt}
                      className="py-2 px-2.5 bg-neutral-900/10 hover:bg-neutral-900/18 text-[#141418] font-bold text-[11px] rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Receipt weight="bold" className="w-3.5 h-3.5" />
                      <span>
                        {receiptStatus === 'shared'
                          ? 'Shared!'
                          : receiptStatus === 'downloaded'
                          ? 'Saved PNG!'
                          : 'Share Slip'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsLoadoutOpen(true)}
                      className="py-2 px-2.5 bg-neutral-900/10 hover:bg-neutral-900/18 text-[#141418] font-bold text-[11px] rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal weight="bold" className="w-3.5 h-3.5" />
                      <span>Loadout</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-4 pt-1 text-[10px] font-mono font-bold text-neutral-500">
                    {onReturnToLobby && (
                      <button
                        type="button"
                        onClick={handleReturnToLobbyClick}
                        className="hover:text-[#141418] flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <House weight="bold" className="w-3 h-3" />
                        <span>LOBBY</span>
                      </button>
                    )}
                    {onRewatchIntro && (
                      <button
                        type="button"
                        onClick={handleRewatchIntroClick}
                        className="hover:text-[#141418] flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <FilmStrip weight="bold" className="w-3 h-3" />
                        <span>INTRO</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Thermal Barcode Footer */}
                <div className="mt-3 pt-2 border-t border-dashed border-neutral-400 flex flex-col items-center">
                  <div className="flex items-stretch gap-[2px] h-6 opacity-85">
                    {[2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 2, 3, 1, 2, 1, 3, 2, 1, 2].map(
                      (w, idx) => (
                        <span
                          key={idx}
                          className="bg-[#141418] inline-block"
                          style={{ width: `${w * 2}px` }}
                        />
                      )
                    )}
                  </div>
                  <span className="text-[8px] font-bold text-neutral-500 tracking-widest mt-1">
                    CUSTOMER COPY • NO REFUNDS • GOD DEY
                  </span>
                </div>
              </div>
              </div>
            </div>

            {/* 3D Cylindrical Rolled-Up Thermal Paper Cylinder (rides down & vanishes as receipt unrolls!) */}
            <div
              className={`relative w-[96%] -mt-3 transition-all duration-500 ease-out ${
                isReceiptUnrolled
                  ? 'h-0 opacity-0 scale-y-0 pointer-events-none'
                  : 'h-12 opacity-100 scale-y-100'
              }`}
            >
              <div
                className="w-full h-full rounded-full border border-amber-900/20 shadow-[0_12px_24px_rgba(0,0,0,0.65)] relative overflow-hidden"
                style={{
                  background:
                    'linear-gradient(180deg, #E7DEC9 0%, #FFFDF7 26%, #F6EFE0 56%, #CFC2A8 88%, #B2A388 100%)',
                }}
              >
                {/* Right-end hollow spiral paper-roll core */}
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-8 rounded-full bg-[#D9CEB8] border border-amber-950/25 flex items-center justify-center">
                  <div className="w-2.5 h-4 rounded-full bg-[#3A3028]/75" />
                </div>
              </div>
            </div>

            {/* Subtle Tap-to-Unroll Prompt Pill while Rolled Up */}
            {!isReceiptUnrolled && (
              <div className="mt-4 px-4 py-1.5 rounded-full bg-[#06070B]/90 border border-[#F5C400]/40 text-[#F5C400] font-mono text-[11px] font-bold uppercase tracking-widest animate-pulse shadow-lg">
                Tap Receipt to Unroll
              </div>
            )}
          </div>
        </div>
      )}

      {/* Call of Duty-Style 3D Tactical Loadout Drawer */}
      <GarageModal
        isOpen={isLoadoutOpen}
        onClose={() => setIsLoadoutOpen(false)}
        onSaveUpdated={handleLoadoutSaveUpdated}
        onPreviewSkinChange={setDrawerPreviewSkin}
        onDeployNow={handleRetryRun}
      />
    </div>
  );
};
