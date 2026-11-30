import React, { useState, useEffect } from 'react';
import { BikeSkinId, PlayerSaveData } from '../types';
import {
  BIKE_SKINS,
  UPGRADE_COSTS,
  loadPlayerSave,
  savePlayerSave,
} from '../storage';
import { soundFX } from '../gameEngine';
import {
  X,
  Check,
  LockSimple,
  Flame,
  ShieldCheck,
  Magnet,
  ArrowCounterClockwise,
} from '@phosphor-icons/react';

export interface LoadoutPanelProps {
  activeTab: 'BIKES' | 'UPGRADES';
  onTabChange: (tab: 'BIKES' | 'UPGRADES') => void;
  save: PlayerSaveData;
  previewSkinId: BikeSkinId;
  onPreviewSkin: (skinId: BikeSkinId) => void;
  onSaveUpdated: (newSave: PlayerSaveData) => void;
  showTabs?: boolean;
}

export const LoadoutPanel: React.FC<LoadoutPanelProps> = ({
  activeTab,
  onTabChange,
  save,
  previewSkinId,
  onPreviewSkin,
  onSaveUpdated,
  showTabs = true,
}) => {
  const skinList = Object.values(BIKE_SKINS);
  const inspectedSpec = BIKE_SKINS[previewSkinId] || BIKE_SKINS[save.selectedSkin];

  const persistSave = (next: PlayerSaveData) => {
    savePlayerSave(next);
    onSaveUpdated(next);
  };

  const handleInspectSkin = (skinId: BikeSkinId) => {
    onPreviewSkin(skinId);
    soundFX.playSwerve();
    if (save.unlockedSkins.includes(skinId) && save.selectedSkin !== skinId) {
      persistSave({ ...save, selectedSkin: skinId });
    }
  };

  const handleUnlockOrEquipSkin = (skinId: BikeSkinId) => {
    const spec = BIKE_SKINS[skinId];
    const isUnlocked = save.unlockedSkins.includes(skinId);
    onPreviewSkin(skinId);

    if (isUnlocked) {
      soundFX.playSwerve();
      persistSave({ ...save, selectedSkin: skinId });
      return;
    }

    if (save.walletNaira >= spec.price) {
      soundFX.playCheckpointFanfare();
      persistSave({
        ...save,
        walletNaira: save.walletNaira - spec.price,
        unlockedSkins: [...save.unlockedSkins, skinId],
        selectedSkin: skinId,
      });
    }
  };

  const handleBuyUpgrade = (key: 'nitroLevel' | 'shieldLevel' | 'magnetLevel') => {
    const currentLevel = save[key];
    if (currentLevel >= 5) return;
    const cost = UPGRADE_COSTS[currentLevel];
    if (save.walletNaira < cost) return;

    soundFX.playPowerUp(
      key === 'nitroLevel' ? 'BOOSTER' : key === 'shieldLevel' ? 'SHIELD' : 'MAGNET'
    );
    persistSave({
      ...save,
      walletNaira: save.walletNaira - cost,
      [key]: currentLevel + 1,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {showTabs && (
        <div className="grid grid-cols-2 gap-1 bg-white/5 p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => onTabChange('BIKES')}
            className={`py-2 px-3 rounded-md text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
              activeTab === 'BIKES'
                ? 'bg-white text-neutral-950'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Bikes ({save.unlockedSkins.length}/{skinList.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('UPGRADES')}
            className={`py-2 px-3 rounded-md text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
              activeTab === 'UPGRADES'
                ? 'bg-white text-neutral-950'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Upgrades
          </button>
        </div>
      )}

      {/* BIKES (7 Tiers — Escalating Specs & Prices) */}
      {activeTab === 'BIKES' && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1.5 max-h-[260px] sm:max-h-[320px] overflow-y-auto pr-1">
            {skinList.map((skin) => {
              const isUnlocked = save.unlockedSkins.includes(skin.id);
              const isEquipped = save.selectedSkin === skin.id;
              const isInspecting = previewSkinId === skin.id;
              const canAfford = save.walletNaira >= skin.price;

              return (
                <div
                  key={skin.id}
                  onClick={() => handleInspectSkin(skin.id)}
                  className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    isInspecting
                      ? 'bg-white/10 border-white/40'
                      : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-7 rounded-full shrink-0 border border-white/25"
                      style={{ backgroundColor: skin.primaryColor }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {skin.name}
                      </div>
                      <p className="text-[10px] text-white/50 truncate">
                        {skin.payoutMult > 1
                          ? `${Math.round((skin.payoutMult - 1) * 100)}% Cash Bonus • ${skin.tagline}`
                          : skin.tagline}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUnlockOrEquipSkin(skin.id);
                    }}
                    disabled={!isUnlocked && !canAfford}
                    className={`shrink-0 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      isEquipped
                        ? 'bg-white/15 text-white'
                        : isUnlocked
                        ? 'bg-white text-neutral-950 hover:bg-white/90'
                        : canAfford
                        ? 'bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950'
                        : 'bg-white/5 text-white/30 cursor-not-allowed'
                    }`}
                  >
                    {isEquipped ? (
                      <>
                        <Check weight="bold" className="w-3 h-3" />
                        <span>Active</span>
                      </>
                    ) : isUnlocked ? (
                      <span>Equip</span>
                    ) : (
                      <>
                        <LockSimple weight="bold" className="w-3 h-3" />
                        <span className="font-mono">₦{skin.price.toLocaleString()}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Live Gameplay Spec Readout for Inspected Bike */}
          <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3 mt-0.5 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-white">{inspectedSpec.name}</span>
              <span className="font-mono text-[#F5C400]">
                {inspectedSpec.payoutMult.toFixed(2)}x Payout
              </span>
            </div>
            <StatBar label="Handling" value={inspectedSpec.handlingStat} />
            <StatBar label="Top Speed" value={inspectedSpec.speedStat} />
            <StatBar label="Payout" value={inspectedSpec.payoutStat} />
          </div>
        </div>
      )}

      {/* UPGRADES */}
      {activeTab === 'UPGRADES' && (
        <div className="flex flex-col gap-2">
          <UpgradeCard
            icon={<Flame weight="duotone" className="w-4 h-4 text-white/85" />}
            title="Nitro Boost"
            stat={`${(3.5 + (save.nitroLevel - 1) * 0.85).toFixed(1)}s duration`}
            level={save.nitroLevel}
            wallet={save.walletNaira}
            onUpgrade={() => handleBuyUpgrade('nitroLevel')}
          />

          <UpgradeCard
            icon={<ShieldCheck weight="duotone" className="w-4 h-4 text-white/85" />}
            title="Juju Shield"
            stat={
              save.shieldLevel >= 3
                ? `${(10 + (save.shieldLevel - 1) * 2.5).toFixed(0)}s + Start Shield`
                : `${(10 + (save.shieldLevel - 1) * 2.5).toFixed(0)}s duration`
            }
            level={save.shieldLevel}
            wallet={save.walletNaira}
            onUpgrade={() => handleBuyUpgrade('shieldLevel')}
          />

          <UpgradeCard
            icon={<Magnet weight="duotone" className="w-4 h-4 text-white/85" />}
            title="Naira Magnet"
            stat={`${(9 + (save.magnetLevel - 1) * 2.0).toFixed(0)}s pull range`}
            level={save.magnetLevel}
            wallet={save.walletNaira}
            onUpgrade={() => handleBuyUpgrade('magnetLevel')}
          />
        </div>
      )}
    </div>
  );
};

const StatBar: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="flex items-center gap-3">
    <span className="w-20 text-[11px] text-white/55">{label}</span>
    <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
      <div
        className="h-full bg-white rounded-full transition-all duration-300"
        style={{ width: `${value}%` }}
      />
    </div>
    <span className="w-7 text-right text-[11px] font-mono text-white/75">{value}</span>
  </div>
);

interface UpgradeCardProps {
  icon: React.ReactNode;
  title: string;
  stat: string;
  level: number;
  wallet: number;
  onUpgrade: () => void;
}

const UpgradeCard: React.FC<UpgradeCardProps> = ({
  icon,
  title,
  stat,
  level,
  wallet,
  onUpgrade,
}) => {
  const isMax = level >= 5;
  const cost = isMax ? 0 : UPGRADE_COSTS[level];
  const canAfford = !isMax && wallet >= cost;

  return (
    <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-lg bg-white/5 shrink-0">{icon}</div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">
              {title}
            </div>
            <div className="text-[11px] text-white/50 truncate">{stat}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onUpgrade}
          disabled={isMax || !canAfford}
          className={`shrink-0 py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isMax
              ? 'bg-white/10 text-white/60 cursor-default'
              : canAfford
              ? 'bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950'
              : 'bg-white/5 text-white/30 cursor-not-allowed'
          }`}
        >
          {isMax ? 'Max' : <span className="font-mono">₦{cost.toLocaleString()}</span>}
        </button>
      </div>

      {/* Clean 5-Segment Level Bar */}
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((tier) => (
          <div
            key={tier}
            className={`h-1 flex-1 rounded-full ${
              tier <= level ? 'bg-[#F5C400]' : 'bg-white/10'
            }`}
          />
        ))}
        <span className="ml-2 text-[10px] font-mono text-white/50">Lv.{level}</span>
      </div>
    </div>
  );
};

interface GarageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveUpdated: (newSave: PlayerSaveData) => void;
  onPreviewSkinChange?: (skinId: BikeSkinId | null) => void;
  onDeployNow?: () => void;
}

/**
 * Minimalist Side Loadout Drawer (used between runs while keeping the 3D bike visible)
 */
export const GarageModal: React.FC<GarageModalProps> = ({
  isOpen,
  onClose,
  onSaveUpdated,
  onPreviewSkinChange,
  onDeployNow,
}) => {
  const [save, setSave] = useState<PlayerSaveData>(() => loadPlayerSave());
  const [tab, setTab] = useState<'BIKES' | 'UPGRADES'>('BIKES');
  const [previewSkin, setPreviewSkin] = useState<BikeSkinId>(save.selectedSkin);

  useEffect(() => {
    if (isOpen) {
      const fresh = loadPlayerSave();
      setSave(fresh);
      setPreviewSkin(fresh.selectedSkin);
      onPreviewSkinChange?.(fresh.selectedSkin);
    } else {
      onPreviewSkinChange?.(null);
    }
  }, [isOpen, onPreviewSkinChange]);

  if (!isOpen) return null;

  const handleSaveUpdate = (next: PlayerSaveData) => {
    setSave(next);
    onSaveUpdated(next);
  };

  const handlePreview = (skinId: BikeSkinId) => {
    setPreviewSkin(skinId);
    onPreviewSkinChange?.(skinId);
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex flex-col sm:flex-row justify-end sm:justify-start animate-fadeIn">
      <div
        onClick={onClose}
        className="pointer-events-auto absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-r from-neutral-950/90 via-neutral-950/40 to-transparent"
      />

      <div className="pointer-events-auto relative z-10 w-full sm:w-[370px] max-h-[80vh] sm:max-h-full sm:h-full bg-[#111114]/92 backdrop-blur-xl border-t sm:border-t-0 sm:border-r border-white/10 p-5 flex flex-col justify-between overflow-y-auto">
        <div>
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
            <div>
              <h2 className="text-base font-bold uppercase tracking-wider text-white">
                Loadout
              </h2>
              <span className="font-mono text-xs text-[#F5C400]">
                ₦{save.walletNaira.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-white/80 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <LoadoutPanel
            activeTab={tab}
            onTabChange={setTab}
            save={save}
            previewSkinId={previewSkin}
            onPreviewSkin={handlePreview}
            onSaveUpdated={handleSaveUpdate}
          />
        </div>

        <div className="pt-4 mt-4 border-t border-white/10">
          {onDeployNow ? (
            <button
              type="button"
              onClick={onDeployNow}
              className="w-full py-3 px-5 bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950 font-bold text-sm uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ArrowCounterClockwise weight="bold" className="w-4 h-4" />
              <span>Retry Run</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 px-5 bg-[#F5C400] hover:bg-[#FFD01A] text-neutral-950 font-bold text-sm uppercase tracking-wider rounded-xl transition-colors cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
