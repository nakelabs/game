import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type ModelSlotId = 'bike' | 'danfo' | 'keke' | 'brt' | 'taxi' | 'vip_suv';

export interface ModelSlotConfig {
  file: string;
  enabled?: boolean;
  rotationY?: number; // Extra yaw rotation in radians (e.g. Math.PI to flip front/back)
  scaleMultiplier?: number;
  autoAlignLengthToZ?: boolean; // Defaults to true: auto-rotates sideways-exported vehicles so length aligns down highway Z!
}

export type ModelsManifest = Partial<Record<ModelSlotId, ModelSlotConfig>>;

interface TargetDimensions {
  width: number;
  minHeight: number;
  maxLength: number;
}

// Calibrated to the 3.73m-wide Lagos highway lanes and 2.25m-tall Okada rider
const TARGET_DIMS: Record<ModelSlotId, TargetDimensions> = {
  bike: { width: 1.05, minHeight: 1.78, maxLength: 2.2 },
  danfo: { width: 2.52, minHeight: 2.65, maxLength: 6.2 },
  keke: { width: 1.82, minHeight: 2.15, maxLength: 3.9 },
  brt: { width: 2.85, minHeight: 3.15, maxLength: 8.6 },
  taxi: { width: 2.38, minHeight: 1.72, maxLength: 5.2 },
  vip_suv: { width: 2.52, minHeight: 2.22, maxLength: 6.4 },
};

/**
 * Studio-Grade `.glb` 3D Model Loader & Auto-Normalization Pipeline.
 *
 * Reads `./models/models.json` and loads any enabled `.glb` (uncompressed or Draco-compressed)
 * from `public/models/`. Automatically:
 * - Aligns sideways-exported vehicles so their long axis runs down the highway (-Z/+Z)
 * - Scales uniformly to real-world Lagos vehicle dimensions
 * - Centers X/Z and grounds the lowest tire vertex flush at y = 0
 * - Attaches a crisp ground contact shadow & disables shadow-map casting on ultra-high-poly (>25k tri) meshes for smooth FPS
 */
export class AgberoModelLoader {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private templates: Partial<Record<ModelSlotId, THREE.Group>> = {};
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private taillightGlowTex: THREE.CanvasTexture | null = null;

  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'
    );
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  public async loadManifest(
    onSlotLoaded?: (slot: ModelSlotId, template: THREE.Group) => void
  ): Promise<void> {
    try {
      const res = await fetch('./models/models.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = (await res.json()) as ModelsManifest;
      const entries = Object.entries(manifest) as Array<[ModelSlotId, ModelSlotConfig]>;

      // Load sequentially (lightest/fast ones first) so the browser never spikes memory parsing 140MB simultaneously
      for (const [slot, cfg] of entries) {
        if (!cfg || !cfg.enabled || !cfg.file || !TARGET_DIMS[slot]) continue;
        try {
          const url =
            cfg.file.startsWith('./') || cfg.file.startsWith('/')
              ? cfg.file
              : `./models/${cfg.file}`;
          const gltf = await this.gltfLoader.loadAsync(url);
          const normalized = this.normalizeModel(slot, gltf.scene, cfg);
          this.templates[slot] = normalized;
          onSlotLoaded?.(slot, normalized);
        } catch {
          // Silently fall back to built-in photorealistic/procedural 3D model
        }
      }
    } catch {
      // No manifest present — built-in 3D models remain active
    }
  }

  public hasModel(slot: ModelSlotId): boolean {
    return Boolean(this.templates[slot]);
  }

  public cloneModel(slot: ModelSlotId): THREE.Group | null {
    const tpl = this.templates[slot];
    if (!tpl) return null;
    // Use SkeletonUtils.clone so rigged SkinnedMesh models (like taxi.glb) rebind their skeleton properly
    return SkeletonUtils.clone(tpl) as THREE.Group;
  }

  private normalizeModel(
    slot: ModelSlotId,
    rawScene: THREE.Group,
    cfg: ModelSlotConfig
  ): THREE.Group {
    const container = new THREE.Group();
    container.name = `glb_${slot}`;

    const pivot = new THREE.Group();
    pivot.add(rawScene);

    // 0. Strip studio lights, cameras, and flat backdrop/floor planes (e.g. Maya pPlane2 in keke.glb)
    pivot.updateMatrixWorld(true);
    const toRemove: THREE.Object3D[] = [];
    const tmpMeshBox = new THREE.Box3();
    const tmpMeshSize = new THREE.Vector3();
    rawScene.traverse((obj) => {
      if (obj instanceof THREE.Light || obj instanceof THREE.Camera) {
        toRemove.push(obj);
        return;
      }
      if (obj instanceof THREE.Mesh) {
        tmpMeshBox.setFromObject(obj);
        tmpMeshBox.getSize(tmpMeshSize);
        const maxXZ = Math.max(tmpMeshSize.x, tmpMeshSize.z);
        const isFlatPlane = maxXZ > 0.001 && tmpMeshSize.y < 0.025 * maxXZ;
        if (isFlatPlane) {
          let pathName = obj.name || '';
          let p = obj.parent;
          while (p && p !== pivot) {
            pathName = `${p.name}/${pathName}`;
            p = p.parent;
          }
          if (/(?:^|[^a-z])(pPlane\d*|floor|ground|backdrop|stage|studio)(?:$|[^a-z])/i.test(pathName)) {
            toRemove.push(obj);
          }
        }
      }
    });
    for (const obj of toRemove) {
      obj.parent?.remove(obj);
    }

    // 1. Measure clean bounding box to detect sideways-exported models (X > Z)
    pivot.updateMatrixWorld(true);
    const initBox = new THREE.Box3().setFromObject(pivot);
    const initSize = new THREE.Vector3();
    initBox.getSize(initSize);

    let yaw = typeof cfg.rotationY === 'number' ? cfg.rotationY : 0;
    if (cfg.autoAlignLengthToZ !== false && initSize.x > initSize.z * 1.15) {
      // Vehicle length is along X instead of Z — rotate +90° so +X points forward (-Z) down the highway
      yaw += Math.PI / 2;
    }
    pivot.rotation.y = yaw;
    pivot.updateMatrixWorld(true);

    // 2. Measure rotated bounding box and scale by lane WIDTH first so vehicles look full & imposing
    const box = new THREE.Box3().setFromObject(pivot);
    const size = new THREE.Vector3();
    box.getSize(size);

    const target = TARGET_DIMS[slot];
    const mult = cfg.scaleMultiplier ?? 1;
    const scaleByWidth = size.x > 0.001 ? target.width / size.x : 1;
    const scaleByHeight = size.y > 0.001 ? target.minHeight / size.y : scaleByWidth;
    // Drive uniform X/Y proportions by lane width (with a gentle floor from minHeight so tall vehicles never shrink)
    const scaleXY = Math.max(scaleByWidth, Math.min(scaleByHeight, scaleByWidth * 1.12)) * mult;

    // Keep natural uniform Z length unless a super-long bus exceeds maxLength, then gently cap Z only
    const maxScaleZ = size.z > 0.001 ? (target.maxLength * mult) / size.z : scaleXY;
    const scaleZ = Math.min(scaleXY, maxScaleZ);

    pivot.scale.set(scaleXY, scaleXY, scaleZ);
    pivot.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(pivot);
    const scaledCenter = new THREE.Vector3();
    const scaledSize = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    scaledBox.getSize(scaledSize);

    // 3. Center X/Z cleanly and ground lowest tire vertex flush at y = 0
    pivot.position.x -= scaledCenter.x;
    pivot.position.z -= scaledCenter.z;
    pivot.position.y -= scaledBox.min.y;

    // 4. Count triangles to protect FPS on ultra-high-poly (>25k tri) studio models
    let triCount = 0;
    pivot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const idx = obj.geometry.index;
        const pos = obj.geometry.attributes.position;
        triCount += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
      }
    });
    const allowDynamicShadow = triCount <= 25000;

    pivot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = allowDynamicShadow;
        obj.receiveShadow = allowDynamicShadow;
        // Never frustum-cull SkinnedMeshes (bind-pose bounding spheres can cull rigged models prematurely)
        obj.frustumCulled = !(obj instanceof THREE.SkinnedMesh);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = Math.max(m.envMapIntensity ?? 1, 1.35);
            m.needsUpdate = true;
          }
        }
      }
    });

    container.add(pivot);

    // 5. Heavy, soft-feathered radial ground contact shadow pinning every vehicle's tires to the asphalt!
    const shadowTex = this.getContactShadowTexture();
    const aoGeo = new THREE.PlaneGeometry(
      Math.max(1.5, scaledSize.x * 1.28),
      Math.max(2.1, scaledSize.z * 1.18)
    );
    aoGeo.rotateX(-Math.PI / 2);
    const aoShadow = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    aoShadow.position.set(0, 0.03, 0);
    container.add(aoShadow);

    // 6. Bright Emissive Red Dusk Taillights + Subtle Red Road Reflection Pool on every traffic vehicle!
    if (slot !== 'bike') {
      const glowTex = this.getTaillightGlowTexture();
      const tailY =
        slot === 'brt'
          ? scaledSize.y * 0.28
          : slot === 'danfo'
          ? scaledSize.y * 0.32
          : scaledSize.y * 0.42;
      const tailZ = scaledSize.z * 0.505;
      const tailSpreadX = scaledSize.x * (slot === 'keke' ? 0.32 : 0.36);

      const lensGeo = new THREE.BoxGeometry(0.24, 0.11, 0.05);
      const lensMat = new THREE.MeshBasicMaterial({ color: '#FF2A1F' });
      const haloGeo = new THREE.PlaneGeometry(0.95, 0.72);
      const haloMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      for (const sx of [-tailSpreadX, tailSpreadX]) {
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(sx, tailY, tailZ);
        container.add(lens);

        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(sx, tailY, tailZ + 0.04);
        container.add(halo);
      }

      // Subtle red taillight reflection pool cast onto the dusk asphalt behind the rear bumper
      const reflGeo = new THREE.PlaneGeometry(scaledSize.x * 1.12, 2.25);
      reflGeo.rotateX(-Math.PI / 2);
      const reflMesh = new THREE.Mesh(
        reflGeo,
        new THREE.MeshBasicMaterial({
          map: glowTex,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        })
      );
      reflMesh.position.set(0, 0.036, tailZ + 0.95);
      container.add(reflMesh);
    }

    return container;
  }

  private getContactShadowTexture(): THREE.CanvasTexture {
    if (this.contactShadowTex) return this.contactShadowTex;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    g.addColorStop(0, 'rgba(6, 4, 14, 0.95)');
    g.addColorStop(0.55, 'rgba(8, 5, 18, 0.78)');
    g.addColorStop(0.82, 'rgba(10, 6, 22, 0.32)');
    g.addColorStop(1, 'rgba(10, 6, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.contactShadowTex = new THREE.CanvasTexture(canvas);
    return this.contactShadowTex;
  }

  private getTaillightGlowTexture(): THREE.CanvasTexture {
    if (this.taillightGlowTex) return this.taillightGlowTex;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 70, 50, 0.95)');
    g.addColorStop(0.32, 'rgba(255, 28, 22, 0.55)');
    g.addColorStop(0.68, 'rgba(210, 12, 16, 0.16)');
    g.addColorStop(1, 'rgba(180, 0, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.taillightGlowTex = new THREE.CanvasTexture(canvas);
    return this.taillightGlowTex;
  }

  public dispose() {
    this.contactShadowTex?.dispose();
    this.taillightGlowTex?.dispose();
    this.dracoLoader.dispose();
  }
}
