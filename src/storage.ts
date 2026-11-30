import { BikeSkinId, BikeSkinSpec, PlayerSaveData } from './types';

const STORAGE_KEY = 'agbero_express_save_v2';

export const BIKE_SKINS: Record<BikeSkinId, BikeSkinSpec> = {
  RED_BOXER: {
    id: 'RED_BOXER',
    name: 'Mainland Red Boxer',
    tagline: 'Standard Obalende courier workhorse.',
    price: 0,
    primaryColor: '#DC2626',
    secondaryColor: '#991B1B',
    accentColor: '#F5C400',
    beamColor: 'rgba(255, 230, 128, 0.45)',
    handlingStat: 72,
    speedStat: 74,
    payoutStat: 65,
    handlingMult: 1.0,
    speedMult: 1.0,
    payoutMult: 1.0,
  },
  LAGOS_GREEN: {
    id: 'LAGOS_GREEN',
    name: 'Yaba Emerald 150',
    tagline: 'Tuned mainland commuter with quick lane agility.',
    price: 12000,
    primaryColor: '#16A34A',
    secondaryColor: '#14532D',
    accentColor: '#F8FAFC',
    beamColor: 'rgba(220, 252, 231, 0.48)',
    handlingStat: 78,
    speedStat: 78,
    payoutStat: 72,
    handlingMult: 1.06,
    speedMult: 1.04,
    payoutMult: 1.08,
  },
  OBALENDE_BLUE: {
    id: 'OBALENDE_BLUE',
    name: 'Obalende Cobalt GT',
    tagline: 'Dual-disc street runner built for tight traffic gaps.',
    price: 28000,
    primaryColor: '#2563EB',
    secondaryColor: '#1E3A8A',
    accentColor: '#F5C400',
    beamColor: 'rgba(191, 219, 254, 0.50)',
    handlingStat: 84,
    speedStat: 83,
    payoutStat: 78,
    handlingMult: 1.12,
    speedMult: 1.08,
    payoutMult: 1.15,
  },
  GOLD_AGBERO: {
    id: 'GOLD_AGBERO',
    name: 'Chairman Gold Edition',
    tagline: '24K Danfo-gold chrome fairing & VIP payout bonus.',
    price: 55000,
    primaryColor: '#F5C400',
    secondaryColor: '#B45309',
    accentColor: '#111114',
    beamColor: 'rgba(255, 200, 30, 0.55)',
    handlingStat: 89,
    speedStat: 88,
    payoutStat: 85,
    handlingMult: 1.18,
    speedMult: 1.12,
    payoutMult: 1.25,
  },
  STEALTH_BLACK: {
    id: 'STEALTH_BLACK',
    name: 'Lekki Matte Phantom',
    tagline: 'Carbon-black night stealth interceptor.',
    price: 95000,
    primaryColor: '#3F3F46',
    secondaryColor: '#18181B',
    accentColor: '#F5C400',
    beamColor: 'rgba(244, 244, 245, 0.55)',
    handlingStat: 93,
    speedStat: 92,
    payoutStat: 90,
    handlingMult: 1.24,
    speedMult: 1.16,
    payoutMult: 1.35,
  },
  CYBER_LAGOS: {
    id: 'CYBER_LAGOS',
    name: 'Eko Atlantic Neon 2099',
    tagline: 'Twin-turbo plasma fairing for relentless highway pace.',
    price: 160000,
    primaryColor: '#06B6D4',
    secondaryColor: '#4C1D95',
    accentColor: '#F8FAFC',
    beamColor: 'rgba(0, 245, 212, 0.58)',
    handlingStat: 96,
    speedStat: 96,
    payoutStat: 95,
    handlingMult: 1.3,
    speedMult: 1.2,
    payoutMult: 1.45,
  },
  VI_ROYAL: {
    id: 'VI_ROYAL',
    name: 'Victoria Island Apex',
    tagline: 'Bespoke pearl-white & rose-gold flagship hyperbike.',
    price: 260000,
    primaryColor: '#F8FAFC',
    secondaryColor: '#E11D48',
    accentColor: '#F5C400',
    beamColor: 'rgba(255, 245, 230, 0.65)',
    handlingStat: 100,
    speedStat: 100,
    payoutStat: 100,
    handlingMult: 1.36,
    speedMult: 1.25,
    payoutMult: 1.6,
  },
};

export const UPGRADE_COSTS = [0, 1200, 2500, 4800, 8500]; // Level 1 -> 5

const DEFAULT_SAVE: PlayerSaveData = {
  walletNaira: 500,
  highScoreNaira: 0,
  bestDistanceMeters: 0,
  unlockedSkins: ['RED_BOXER'],
  selectedSkin: 'RED_BOXER',
  nitroLevel: 1,
  shieldLevel: 1,
  magnetLevel: 1,
};

export function loadPlayerSave(): PlayerSaveData {
  if (typeof window === 'undefined') return { ...DEFAULT_SAVE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
    return {
      walletNaira:
        typeof parsed.walletNaira === 'number' ? parsed.walletNaira : DEFAULT_SAVE.walletNaira,
      highScoreNaira: typeof parsed.highScoreNaira === 'number' ? parsed.highScoreNaira : 0,
      bestDistanceMeters:
        typeof parsed.bestDistanceMeters === 'number' ? parsed.bestDistanceMeters : 0,
      unlockedSkins:
        Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0
          ? parsed.unlockedSkins
          : ['RED_BOXER'],
      selectedSkin:
        parsed.selectedSkin && BIKE_SKINS[parsed.selectedSkin]
          ? parsed.selectedSkin
          : 'RED_BOXER',
      nitroLevel: Math.min(5, Math.max(1, parsed.nitroLevel || 1)),
      shieldLevel: Math.min(5, Math.max(1, parsed.shieldLevel || 1)),
      magnetLevel: Math.min(5, Math.max(1, parsed.magnetLevel || 1)),
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function savePlayerSave(data: PlayerSaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
