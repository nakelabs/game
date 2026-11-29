import React, { useState, useCallback } from 'react';
import { AppPhase, BikeSkinId, PlayerSaveData } from './types';
import { VideoPlayer } from './components/VideoPlayer';
import { GameCanvas } from './components/GameCanvas';
import { LoadoutPanel } from './components/GarageModal';
import { BIKE_SKINS, loadPlayerSave } from './storage';
import { soundFX } from './gameEngine';
import { Play, Trophy, SlidersHorizontal } from '@phosphor-icons/react';

type LobbyTab = 'PLAY' | 'BIKES' | 'UPGRADES';

export const App: React.FC = () => {
  const [phase, setPhase] = useState<AppPhase>('START');
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('PLAY');
  const [saveData, setSaveData] = useState<PlayerSaveData>(() => loadPlayerSave());
  const [saveVersion, setSaveVersion] = useState(0);
  const [previewSkinId, setPreviewSkinId] = useState<BikeSkinId>(
    () => loadPlayerSave().selectedSkin
  );

  const tryEnterMobileFullscreen = useCallback(() => {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      try {
        const req = docEl.requestFullscreen?.() ?? docEl.webkitRequestFullscreen?.();
        if (req && typeof (req as Promise<void>).catch === 'function') {
          (req as Promise<void>).catch(() => {});
        }
      } catch {
        // Ignore on browsers that restrict Fullscreen API (e.g. iOS Safari)
      }
    }
  }, []);

  const handleStartDelivery = useCallback(() => {
    soundFX.playSwerve();
    tryEnterMobileFullscreen();
    setPreviewSkinId(loadPlayerSave().selectedSkin);
    setPhase('VIDEO');
  }, [tryEnterMobileFullscreen]);

  const handleQuickDeploy = useCallback(() => {
    soundFX.playSwerve();
    tryEnterMobileFullscreen();
    setPreviewSkinId(loadPlayerSave().selectedSkin);
    setPhase('PLAYING');
  }, [tryEnterMobileFullscreen]);

  const handleVideoEnd = useCallback(() => {
    setPhase('PLAYING');
  }, []);

  const handleReturnToLobby = useCallback(() => {
    const fresh = loadPlayerSave();
    setSaveData(fresh);
    setPreviewSkinId(fresh.selectedSkin);
    setSaveVersion((v) => v + 1);
    setPhase('START');
  }, []);

  const handleSaveUpdated = useCallback((nextSave: PlayerSaveData) => {
    setSaveData(nextSave);
    setSaveVersion((v) => v + 1);
  }, []);

  const handleTabSwitch = (nextTab: LobbyTab) => {
    soundFX.playSwerve();
    setLobbyTab(nextTab);
    if (nextTab === 'PLAY') {
      setPreviewSkinId(saveData.selectedSkin);
    }
  };

  return (
    <main className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-black select-none">
      {/* Always-Mounted 60fps Three.js 3D Highway & Live 3D Showcase */}
      <GameCanvas
        isPrewarmed={true}
        isActive={phase === 'PLAYING'}
        isLobby={phase === 'START'}
        previewSkinId={phase === 'START' ? previewSkinId : null}
        saveVersion={saveVersion}
        initialGracePeriodMs={1500}
        onRewatchIntro={handleStartDelivery}
        onReturnToLobby={handleReturnToLobby}
      />

      {/* Fullscreen Intro Video Player */}
      <VideoPlayer
        isPlaying={phase === 'VIDEO'}
        isFadingOut={phase === 'PLAYING'}
        onPrewarm={() => {}}
        onVideoEnd={handleVideoEnd}
      />

      {/* Minimalist, Modern 3D Lobby */}
      {phase === 'START' && (
        <div className="absolute inset-0 z-40 pointer-events-none flex flex-col justify-between">
          {/* Subtle Top & Bottom Gradient Vignettes */}
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-neutral-950/80 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-neutral-950/85 to-transparent" />

          {/* 1. CLEAN TOP NAVIGATION BAR */}
          <header className="relative z-10 pointer-events-auto w-full px-5 sm:px-8 pt-4 sm:pt-6 flex flex-wrap items-center justify-between gap-3">
            {/* Simple Wordmark */}
            <div>
              <h1
                className="text-lg sm:text-xl font-black uppercase tracking-wider text-white leading-none"
                style={{ fontFamily: '"Black Ops One", "Impact", sans-serif' }}
              >
                AGBERO EXPRESS
              </h1>
              <span className="text-[11px] text-white/50 block mt-0.5">
                Lagos Rush Hour
              </span>
            </div>

            {/* Minimal 3-Tab Switcher */}
            <nav className="order-3 sm:order-2 w-full sm:w-auto flex items-center gap-1 bg-[#111114]/80 backdrop-blur-md p-1 rounded-xl border border-white/10">
              {(['PLAY', 'BIKES', 'UPGRADES'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTabSwitch(t)}
                  className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                    lobbyTab === t
                      ? 'bg-white text-neutral-950'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {t === 'PLAY' ? 'Lobby' : t === 'BIKES' ? 'Bikes' : 'Upgrades'}
                </button>
              ))}
            </nav>

            {/* Clean Stats & Wallet */}
            <div className="order-2 sm:order-3 flex items-center gap-2">
              {saveData.bestDistanceMeters > 0 && (
                <div className="flex items-center gap-1.5 bg-[#111114]/80 backdrop-blur-md text-white/80 px-3 py-1.5 rounded-lg font-mono text-xs border border-white/10">
                  <Trophy weight="duotone" className="w-4 h-4 text-white/65" />
                  <span>{saveData.bestDistanceMeters.toLocaleString()}m</span>
                </div>
              )}
              <div className="bg-[#111114]/80 backdrop-blur-md text-[#F5C400] border border-white/10 px-3.5 py-1.5 rounded-lg font-mono font-bold text-xs">
                ₦{saveData.walletNaira.toLocaleString()}
              </div>
            </div>
          </header>

          {/* 2. MIDDLE STAGE: Desktop Left Dock OR Mobile Tap-to-Start Zone */}
          <div className="relative z-10 flex-1 flex items-end sm:items-center px-5 sm:px-8 py-3 overflow-hidden">
            {lobbyTab === 'PLAY' ? (
              <>
                {/* Mobile: Full-Area Tap to Start (Positioned safely above any bottom URL bar) */}
                <div
                  onClick={handleStartDelivery}
                  className="pointer-events-auto sm:hidden w-full h-full flex flex-col items-center justify-end pb-14 gap-3 cursor-pointer"
                >
                  <div className="px-6 py-2.5 rounded-full bg-[#111114]/75 backdrop-blur-md border border-white/15 text-white text-xs font-semibold uppercase tracking-[0.22em] animate-pulse">
                    Tap anywhere to start
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleQuickDeploy();
                    }}
                    className="px-4 py-1.5 rounded-full bg-white/10 active:bg-white/20 text-white/75 text-[11px] font-medium tracking-wide"
                  >
                    Skip Intro
                  </button>
                </div>

                {/* Desktop: Minimal Active Bike & Upgrades Card */}
                <div className="pointer-events-auto hidden sm:flex flex-col gap-3 w-[280px] bg-[#111114]/75 backdrop-blur-md border border-white/10 rounded-2xl p-4">
                  <div>
                    <span className="text-[11px] text-white/45 block">Active Bike</span>
                    <span className="text-sm font-semibold text-white">
                      {BIKE_SKINS[saveData.selectedSkin].name}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10 text-center">
                    <div className="bg-white/[0.04] rounded-lg py-2">
                      <span className="block text-[10px] text-white/45">Nitro</span>
                      <span className="font-mono text-xs font-semibold text-white">
                        Lv.{saveData.nitroLevel}
                      </span>
                    </div>
                    <div className="bg-white/[0.04] rounded-lg py-2">
                      <span className="block text-[10px] text-white/45">Shield</span>
                      <span className="font-mono text-xs font-semibold text-white">
                        Lv.{saveData.shieldLevel}
                      </span>
                    </div>
                    <div className="bg-white/[0.04] rounded-lg py-2">
                      <span className="block text-[10px] text-white/45">Magnet</span>
                      <span className="font-mono text-xs font-semibold text-white">
                        Lv.{saveData.magnetLevel}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleTabSwitch('BIKES')}
                    className="w-full py-2 px-3 bg-white/10 hover:bg-white/15 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal weight="bold" className="w-4 h-4 text-white/75" />
                    <span>Customize</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="pointer-events-auto w-full sm:w-[350px] max-h-[52vh] sm:max-h-[68vh] overflow-y-auto bg-[#111114]/82 backdrop-blur-xl border border-white/10 rounded-2xl p-4">
                <LoadoutPanel
                  activeTab={lobbyTab === 'UPGRADES' ? 'UPGRADES' : 'BIKES'}
                  onTabChange={(t) => setLobbyTab(t)}
                  save={saveData}
                  previewSkinId={previewSkinId}
                  onPreviewSkin={setPreviewSkinId}
                  onSaveUpdated={handleSaveUpdated}
                  showTabs={false}
                />
              </div>
            )}
          </div>

          {/* 3. CLEAN BOTTOM ACTION BAR (Desktop always; Mobile only when browsing Bikes/Upgrades) */}
          <footer
            className={`relative z-10 pointer-events-auto w-full px-5 sm:px-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-7 items-center justify-between gap-3 ${
              lobbyTab === 'PLAY' ? 'hidden sm:flex' : 'flex'
            }`}
          >
            <span className="hidden sm:block text-xs text-white/45">
              A/D or Arrows to Steer • Hold S for Wheelie • Space for Horn
            </span>

            <div className="w-full sm:w-auto flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={handleQuickDeploy}
                className="py-3.5 px-4 bg-[#111114]/80 hover:bg-white/15 backdrop-blur-md text-white/80 hover:text-white text-xs font-semibold uppercase tracking-wider rounded-xl border border-white/15 transition-colors cursor-pointer shrink-0"
              >
                Skip Intro
              </button>

              <button
                type="button"
                onClick={handleStartDelivery}
                className="flex-1 sm:flex-initial py-3.5 px-9 bg-[#F5C400] hover:bg-[#FFD01A] active:scale-[0.99] text-neutral-950 font-bold text-sm uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Play weight="fill" className="w-4 h-4" />
                <span>Play</span>
              </button>
            </div>
          </footer>
        </div>
      )}
    </main>
  );
};

export default App;
