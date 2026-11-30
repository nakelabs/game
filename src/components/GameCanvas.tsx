import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  AgberoGameEngine,
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  soundFX,
} from '../gameEngine';
import { AgberoRenderer3D } from '../renderer3d';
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
  missionTitle: 'Hot Jollof → Yaba',
  missionDistanceLeft: 750,
  missionTargetLane: 1,
  missionReward: 450,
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
      const timer = window.setTimeout(() => {
        setShowFailureModal(true);
      }, 340);
      return () => window.clearTimeout(timer);
    } else {
      setShowFailureModal(false);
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
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
        (e.key === 'Enter' || e.key === ' ') &&
        engine.isGameOver &&
        showFailureModal
      ) {
        e.preventDefault();
        handleRetryRun();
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
  }, [isActive, showFailureModal, isLoadoutOpen]);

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

  const handleRetryRun = () => {
    setShowFailureModal(false);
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
        className={`absolute inset-0 z-10 pointer-events-none transition-opacity duration-300 ${
          isActive && !isLobby ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* TOP-LEFT: Minimal GTA Active Delivery Order Tracker */}
        {hud.missionTitle && !hud.isGameOver && (
          <div className="absolute top-[max(0.85rem,env(safe-area-inset-top))] left-4 sm:top-6 sm:left-7 bg-[#111114]/75 backdrop-blur-md border border-white/12 rounded-xl px-3 py-2 max-w-[205px] sm:max-w-[240px] shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-semibold uppercase tracking-widest text-white/50">
                Active Delivery
              </span>
              <span className="font-mono text-[10px] font-bold text-[#F5C400]">
                +₦{hud.missionReward}
              </span>
            </div>
            <div className="text-xs font-semibold text-white truncate mt-0.5">
              {hud.missionTitle}
            </div>
            <div className="flex items-center justify-between mt-1 text-[10px] font-mono">
              <span className="text-white/60 tabular-nums">
                {hud.missionDistanceLeft > 0
                  ? `${hud.missionDistanceLeft}m ahead`
                  : 'DROP ZONE AHEAD'}
              </span>
              {hud.missionDistanceLeft <= 135 && hud.missionTargetLane !== null && (
                <span className="text-[#F5C400] font-bold animate-pulse">
                  {hud.missionTargetLane === 0
                    ? 'LEFT LANE'
                    : hud.missionTargetLane === 1
                    ? 'CENTER LANE'
                    : 'RIGHT LANE'}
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
              className="pointer-events-auto p-2 rounded-lg bg-[#111114]/70 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white/85 hover:text-white transition-colors cursor-pointer"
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
                className={`pointer-events-auto px-3 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border ${
                  hud.isWheelie
                    ? 'bg-[#F5C400] text-neutral-950 border-[#F5C400] scale-95'
                    : 'bg-[#111114]/75 hover:bg-[#111114]/90 text-white/90 border-white/15 backdrop-blur-md'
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
                className={`pointer-events-auto px-3 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider transition-all cursor-pointer border ${
                  hud.isBraking
                    ? 'bg-white text-neutral-950 border-white scale-95'
                    : 'bg-[#111114]/75 hover:bg-[#111114]/90 text-white/80 border-white/15 backdrop-blur-md'
                }`}
              >
                Brake
              </button>
            </div>

            {/* GTA Mini-Route & Armor/Power-Up Bar Stack */}
            <div className="w-[158px] sm:w-[196px] bg-[#111114]/78 backdrop-blur-md border border-white/12 rounded-xl p-2.5 shadow-xl">
              <div className="flex items-baseline justify-between">
                <span className="font-mono font-bold text-sm sm:text-base text-white tabular-nums">
                  {hud.distanceTraveled.toLocaleString()}m
                </span>
                <span className="font-mono text-[10px] text-white/50 tabular-nums">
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
        )}

        {/* BOTTOM-RIGHT: GTA 6 Digital Speedometer + Segmented RPM Bar + Horn Blast */}
        {!hud.isGameOver && (
          <div className="absolute right-4 sm:right-7 bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-7 flex flex-col items-end gap-2">
            {/* Horn Blast Button */}
            <button
              type="button"
              onClick={handleHornClick}
              disabled={hud.hornCharge < 100}
              className={`pointer-events-auto relative overflow-hidden px-3.5 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer border ${
                hud.hornCharge >= 100
                  ? 'bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950 border-[#F5C400]'
                  : 'bg-[#111114]/75 text-white/45 border-white/10 backdrop-blur-md cursor-not-allowed'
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
            <div className="flex flex-col items-end bg-[#111114]/72 backdrop-blur-md border border-white/12 rounded-xl px-3.5 py-2 shadow-xl min-w-[124px] sm:min-w-[148px]">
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
                      className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                        isLit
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

      {/* Minimalist, Modern Post-Run Card (3-color palette: Matte Charcoal, White, Gold) */}
      {showFailureModal && !isLoadoutOpen && (
        <div className="absolute inset-0 z-20 bg-neutral-950/75 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-[360px] bg-[#111114]/95 border border-white/10 rounded-2xl p-6 shadow-2xl">
            {/* Header */}
            <div className="text-center">
              {hud.isNewRecord ? (
                <div className="inline-flex items-center gap-1.5 bg-[#F5C400]/15 text-[#F5C400] text-[11px] font-semibold px-3 py-1 rounded-full mb-2">
                  <Trophy weight="fill" className="w-3.5 h-3.5" />
                  <span>New Personal Best</span>
                </div>
              ) : (
                <span className="text-[11px] font-medium uppercase tracking-widest text-white/45">
                  {hud.stageName}
                </span>
              )}

              <h2 className="text-2xl font-bold tracking-tight text-white mt-1">
                Delivery Failed
              </h2>
            </div>

            {/* Clean 2-Column Run Metrics */}
            <div className="grid grid-cols-2 my-5 bg-white/[0.03] py-3.5 px-4 rounded-xl border border-white/[0.08]">
              <div className="flex flex-col items-center">
                <span className="text-[11px] text-white/45">Earned</span>
                <span className="font-mono font-bold text-xl text-[#F5C400] mt-0.5 tabular-nums">
                  +₦{hud.cashEarned.toLocaleString()}
                </span>
              </div>

              <div className="flex flex-col items-center border-l border-white/10">
                <span className="text-[11px] text-white/45">Distance</span>
                <span className="font-mono font-bold text-xl text-white mt-0.5 tabular-nums">
                  {hud.distanceTraveled.toLocaleString()}m
                </span>
              </div>
            </div>

            {/* Clean Action Stack */}
            <div className="flex flex-col gap-2">
              {hud.canRevive && (
                <button
                  type="button"
                  onClick={handleReviveRun}
                  className="w-full py-3 px-4 bg-white hover:bg-neutral-100 active:scale-[0.99] text-neutral-950 font-semibold text-sm rounded-xl flex items-center justify-between transition-all cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck weight="fill" className="w-4 h-4" />
                    <span>Settle LASTMA & Continue</span>
                  </span>
                  <span className="font-mono text-xs font-bold text-neutral-600">
                    -₦{hud.reviveCost}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRetryRun}
                className="w-full py-3 px-4 bg-[#F5C400] hover:bg-[#FFD01A] active:scale-[0.99] text-neutral-950 font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <ArrowCounterClockwise weight="bold" className="w-4 h-4" />
                <span>Retry Run</span>
              </button>

              <button
                type="button"
                onClick={() => setIsLoadoutOpen(true)}
                className="w-full py-2.5 px-4 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white font-medium text-xs rounded-xl flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal weight="bold" className="w-4 h-4 text-white/75" />
                  <span>Loadout</span>
                </span>
                <span className="font-mono text-xs text-[#F5C400]">
                  ₦{hud.walletNaira.toLocaleString()}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {onReturnToLobby && (
                  <button
                    type="button"
                    onClick={handleReturnToLobbyClick}
                    className="py-2.5 px-3 bg-white/[0.03] hover:bg-white/[0.08] text-white/65 hover:text-white font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <House weight="duotone" className="w-4 h-4" />
                    <span>Lobby</span>
                  </button>
                )}

                {onRewatchIntro && (
                  <button
                    type="button"
                    onClick={handleRewatchIntroClick}
                    className="py-2.5 px-3 bg-white/[0.03] hover:bg-white/[0.08] text-white/65 hover:text-white font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FilmStrip weight="duotone" className="w-4 h-4" />
                    <span>Intro Video</span>
                  </button>
                )}
              </div>
            </div>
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
