import * as THREE from 'three';
import {
  AgberoGameEngine,
  LANE_CENTERS,
  LANE_WIDTH,
  ROAD_CENTER_X,
  ROAD_WIDTH,
} from './gameEngine';
import { BIKE_SKINS } from './storage';
import { BikeSkinId, ObstacleType, PowerUpType } from './types';
import { AgberoModelLoader, ModelSlotId } from './modelLoader';

// Scale factor converting 2D logical highway pixels (560px road width) to 3D meters (11.2m 3-lane bridge)
const WORLD_SCALE = 0.02;
const PLAYER_LOGIC_Y = 562; // Logical Y of player bike

interface PooledObstacleMesh {
  group: THREE.Group;
  type: ObstacleType;
  inUse: boolean;
  blinkerLeft?: THREE.Mesh;
  blinkerRight?: THREE.Mesh;
  brakeGlowLeft?: THREE.PointLight;
}

export class AgberoRenderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Lighting & Atmosphere
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private bikeHeadlight: THREE.SpotLight;
  private bikeHeadlightTarget: THREE.Object3D;
  private bikeHeadlightBeamMesh!: THREE.Mesh;
  private bikeHeadlightBeamMat!: THREE.MeshBasicMaterial;
  private skyMesh: THREE.Mesh;
  private skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunPos: { value: THREE.Vector3 };
  };
  private waterMat: THREE.MeshStandardMaterial;
  private waterNormalTex: THREE.CanvasTexture;
  private roadMat: THREE.MeshStandardMaterial;
  private roadTex: THREE.Texture;
  private roadBumpTex: THREE.CanvasTexture;
  private kerbTex: THREE.CanvasTexture;
  private sidewalkTex: THREE.CanvasTexture;
  private shopfrontTex: THREE.Texture;
  private apartmentTex: THREE.Texture;
  private plazaTex: THREE.Texture;
  private townhouseTex: THREE.Texture;
  private containerTex: THREE.Texture;
  private weatheredPlasterTex: THREE.CanvasTexture;
  private lampGlowTex: THREE.CanvasTexture;
  private ghanaBagTex: THREE.CanvasTexture;
  private danfoRearTex: THREE.Texture;
  private danfoSideTex: THREE.Texture;
  private kekeRearTex: THREE.Texture;
  private bikePhotoTex: THREE.Texture | null = null;
  private bikePhotoSkins: Partial<Record<BikeSkinId, THREE.CanvasTexture>> = {};
  private bikePhotoCardMesh!: THREE.Mesh;
  private bikeProceduralSubgroup!: THREE.Group;
  private bikeGlbGroup: THREE.Group | null = null;
  private modelLoader: AgberoModelLoader;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private lobbyOrbitAngle = 0;
  private animClock = 0;
  private danfoPoolCount = 0;

  // Mobile / Low-Power Hardware Detection & Adaptive Dynamic Resolution Governor
  private isMobile: boolean;
  private currentDpr: number;
  private maxDpr: number;
  private minDpr: number;
  private fpsFrameAcc = 0;
  private fpsTimeAcc = 0;
  private lastStageMod = -1;

  // Dynamic Highway & Sidewalk Ribbon Geometry (supports live 3D roadCurve + roadCrest!)
  private roadRibbonGeo: THREE.BufferGeometry;
  private leftSidewalkGeo: THREE.BufferGeometry;
  private rightSidewalkGeo: THREE.BufferGeometry;
  private leftBarrierGeo: THREE.BufferGeometry;
  private rightBarrierGeo: THREE.BufferGeometry;
  private leftRumbleGeo: THREE.BufferGeometry;
  private rightRumbleGeo: THREE.BufferGeometry;
  private leftRailGeo: THREE.BufferGeometry;
  private rightRailGeo: THREE.BufferGeometry;
  private leftRailMesh!: THREE.Mesh;
  private rightRailMesh!: THREE.Mesh;

  // Bustling Lagos Mainland & Lagoon-Blend Roadside Block System (Buildings, Shops, Umbrellas, Interactive People, Smoke, Palms, NEPA Lines)
  private roadsideBlocks: Array<{
    slotIndex: number;
    side: -1 | 1;
    root: THREE.Group;
    buildingGroup: THREE.Group;
    marketGroup: THREE.Group;
    poleTipWorld: THREE.Vector3;
    bulbMat: THREE.MeshBasicMaterial;
    lampState: 'OK' | 'FLICKER' | 'DEAD';
    lampHalo: THREE.Mesh;
    lampCone: THREE.Mesh;
    lampPool: THREE.Mesh;
    lastWrapZ: number;
    canopies: THREE.Mesh[];
    palmFronds: THREE.Object3D[];
    smokePuffs: Array<{ mesh: THREE.Mesh; offsetPhase: number }>;
    pedestrians: Array<{
      mesh: THREE.Group;
      leftLeg: THREE.Object3D;
      rightLeg: THREE.Object3D;
      leftArm: THREE.Object3D;
      rightArm: THREE.Object3D;
      role: 'JAYWALKER' | 'ROAD_HAWKER' | 'DANFO_HAILER' | 'LASTMA' | 'WHEELBARROW' | 'MARKET';
      baseX: number;
      currentX: number;
      baseZ: number;
      walkRangeZ: number;
      speed: number;
      phase: number;
      reactedThisPass: boolean;
    }>;
  }> = [];
  private skyBirds: Array<{
    group: THREE.Group;
    leftWing: THREE.Object3D;
    rightWing: THREE.Object3D;
    baseX: number;
    baseY: number;
    speedZ: number;
    swayPhase: number;
  }> = [];
  private lastJaywalkShoutTime = 0;
  private nepaWiresGeo!: THREE.BufferGeometry;
  private nepaWiresLines!: THREE.LineSegments;
  private bridgePiers: THREE.Mesh[] = [];
  private horizonGroup: THREE.Group;
  private warningBeacons: THREE.MeshBasicMaterial[] = [];

  // Player 3D Motorcycle & Animated Rider
  private playerGroup: THREE.Group;
  private bikeBodyGroup: THREE.Group;
  private riderUpperBody!: THREE.Group;
  private bikeTailLightMat!: THREE.MeshBasicMaterial;
  private bikeBrakeLight!: THREE.PointLight;
  private rearWheelMesh!: THREE.Mesh;
  private frontWheelMesh!: THREE.Mesh;
  private photoRearTireMesh!: THREE.Mesh;
  private flameLeftMesh!: THREE.Mesh;
  private flameRightMesh!: THREE.Mesh;
  private shieldSphereMesh!: THREE.Mesh;
  private magnetRingMesh!: THREE.Mesh;
  private wheelieRingMesh!: THREE.Mesh;
  private scarfMesh!: THREE.Mesh;
  private currentSkinId: BikeSkinId | null = null;
  private skinPrimaryMat: THREE.MeshStandardMaterial;
  private skinSecondaryMat: THREE.MeshStandardMaterial;
  private skinAccentMat: THREE.MeshStandardMaterial;

  // Overhead Lagos Pedestrian Footbridge & 3D Delivery Drop-Off Zone
  private footbridgeGroup!: THREE.Group;
  private footbridgeWalkers: Array<{
    mesh: THREE.Group;
    leftLeg: THREE.Object3D;
    rightLeg: THREE.Object3D;
    leftArm: THREE.Object3D;
    rightArm: THREE.Object3D;
    dir: -1 | 1;
    speed: number;
    phase: number;
  }> = [];
  private dropZoneGroup!: THREE.Group;
  private dropZoneMat!: THREE.MeshBasicMaterial;
  private dropZonePillarMat!: THREE.MeshBasicMaterial;
  private dropZoneBeaconMesh!: THREE.Mesh;
  private dispatchNpcGroup!: THREE.Group;
  private dispatchNpcLeftArm!: THREE.Object3D;
  private dispatchNpcRightArm!: THREE.Object3D;
  private dispatchParcelMesh!: THREE.Mesh;
  private flyingParcelMesh!: THREE.Mesh;

  // Entity Pools (Zero GC stutter at 60fps!)
  private obstaclePool: PooledObstacleMesh[] = [];
  private collectiblePool: Array<{ group: THREE.Group; type: 'NAIRA' | 'PARCEL'; inUse: boolean }> = [];
  private powerUpPool: Array<{
    group: THREE.Group;
    ringMat: THREE.MeshStandardMaterial;
    coreMat: THREE.MeshStandardMaterial;
    inUse: boolean;
  }> = [];
  private hazardPool: Array<{ group: THREE.Group; type: 'POTHOLE' | 'PUDDLE'; inUse: boolean }> = [];
  private gantryPool: Array<{
    group: THREE.Group;
    signMat: THREE.MeshStandardMaterial;
    lastTitle: string;
    inUse: boolean;
  }> = [];
  private vipSuvGroup: THREE.Group;
  private vipWarningStrip: THREE.Mesh;
  private vipSirenRed!: THREE.Mesh;
  private vipSirenBlue!: THREE.Mesh;
  private vipSirenLight!: THREE.PointLight;
  private bossDanfoGroup: THREE.Group;
  private hornWaveMesh: THREE.Mesh;

  // Particle InstancedMesh (Exhaust smoke + Nitro sparks + Smash debris)
  private particleMesh: THREE.InstancedMesh;
  private dummyMatrix = new THREE.Object3D();
  private rainLines: THREE.LineSegments;

  // Shared Realistic Human NPC Geometries & Materials (Zero per-NPC GPU buffer/shader duplication!)
  private wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16);
  private pedLegGeo = new THREE.CylinderGeometry(0.068, 0.048, 0.68, 8);
  private pedShoeGeo = new THREE.BoxGeometry(0.095, 0.068, 0.19);
  private pedSoleGeo = new THREE.BoxGeometry(0.1, 0.022, 0.2);
  private pedTorsoGeo = new THREE.CylinderGeometry(0.175, 0.138, 0.48, 10);
  private pedShoulderGeo = new THREE.SphereGeometry(0.175, 10, 8);
  private pedBeltGeo = new THREE.CylinderGeometry(0.146, 0.148, 0.07, 10);
  private pedNeckGeo = new THREE.CylinderGeometry(0.045, 0.054, 0.1, 8);
  private pedSleeveGeo = new THREE.CylinderGeometry(0.054, 0.046, 0.2, 8);
  private pedForearmGeo = new THREE.CylinderGeometry(0.04, 0.033, 0.27, 8);
  private pedHandGeo = new THREE.SphereGeometry(0.04, 7, 6);
  private pedHeadGeo = new THREE.SphereGeometry(0.118, 12, 10);
  private pedHairGeo = new THREE.SphereGeometry(0.126, 10, 8);
  private pedShadowGeo = new THREE.CircleGeometry(0.28, 10).rotateX(-Math.PI / 2);
  private pedHairMat = new THREE.MeshStandardMaterial({ color: '#140F0E', roughness: 0.92 });
  private pedShoeMat = new THREE.MeshStandardMaterial({ color: '#18181D', roughness: 0.72 });
  private pedSoleMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 });
  private pedBeltMat = new THREE.MeshStandardMaterial({ color: '#271C16', roughness: 0.65 });
  private pedShadowMat = new THREE.MeshBasicMaterial({
    color: '#060509',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private pedGeleMats = ['#D97706', '#BE123C', '#1D4ED8', '#047857'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 })
  );
  private pedFaceMats: THREE.MeshStandardMaterial[] = [];
  private pedSkinMats: THREE.MeshStandardMaterial[] = [];
  private danfoRearCanvasTex: THREE.CanvasTexture;
  private kekeRearCanvasTex: THREE.CanvasTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        window.innerWidth < 820);

    this.maxDpr = this.isMobile ? 1.15 : 1.35;
    this.minDpr = this.isMobile ? 0.7 : 0.95;
    this.currentDpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.setPixelRatio(this.currentDpr);
    // Ground contact shadows (aoShadow / contactShadow) handle vehicle & bike grounding cleanly at 1/2 GPU cost
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#2A1529', 0.0068);

    this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.45, 230);
    this.camera.position.set(0, 2.85, 6.4);

    // 1. Initialize Procedural Fallback + High-Res Loaded PBR Textures
    const loader = new THREE.TextureLoader();
    this.roadBumpTex = this.createProceduralAsphaltBump();
    const procRoadTex = this.createProceduralRoadAlbedo();
    this.roadTex = procRoadTex;

    loader.load(
      './assets/asphalt_road.jpg',
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        tex.repeat.set(3, 24);
        // Composite crisp 3-lane highway markings onto the photorealistic AI asphalt!
        const composited = this.compositeLaneMarkingsOnAsphalt(tex.image);
        if (composited) {
          this.roadMat.map = composited;
        } else {
          this.roadMat.map = tex;
        }
        this.roadMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Fallback procedural PBR road texture already active
      }
    );

    this.kerbTex = this.createBlackWhiteKerbTexture();
    this.sidewalkTex = this.createSidewalkGroundTexture();
    this.ghanaBagTex = this.createGhanaMustGoTexture();

    const maxAniso = Math.min(
      this.isMobile ? 2 : 4,
      this.renderer.capabilities.getMaxAnisotropy()
    );

    this.weatheredPlasterTex = this.createWeatheredPlasterTexture();
    this.lampGlowTex = this.createLampGlowTexture();

    this.shopfrontTex = this.createProceduralShopfrontFallback();
    loader.load('./assets/lagos_shopfront.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      this.shopfrontTex = tex;
      this.refreshFacadeTextures();
    });

    this.apartmentTex = this.createProceduralApartmentFallback();
    loader.load('./assets/lagos_apartment.jpg', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      this.apartmentTex = tex;
      this.refreshFacadeTextures();
    });

    this.plazaTex = this.apartmentTex;
    loader.load('./assets/lagos_plaza.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      this.plazaTex = tex;
      this.refreshFacadeTextures();
    });

    this.townhouseTex = this.apartmentTex;
    loader.load('./assets/lagos_townhouse.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      this.townhouseTex = tex;
      this.refreshFacadeTextures();
    });

    this.containerTex = this.shopfrontTex;
    loader.load('./assets/lagos_container.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      this.containerTex = tex;
      this.refreshFacadeTextures();
    });

    this.danfoRearCanvasTex = this.createProceduralDanfoRearTexture();
    this.danfoRearTex = this.danfoRearCanvasTex;
    loader.load('./assets/danfo_rear.jpg', (tex) => {
      const keyed = this.keyOutWhiteBackground(tex.image);
      this.danfoRearTex = keyed || tex;
      this.danfoRearTex.colorSpace = THREE.SRGBColorSpace;
      this.refreshPoolRearTextures();
    });

    this.danfoSideTex = this.createProceduralDanfoSideTexture();
    loader.load('./assets/danfo_side.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.danfoSideTex = tex;
      this.refreshPoolRearTextures();
    });

    this.kekeRearCanvasTex = this.createProceduralKekeRearTexture();
    this.kekeRearTex = this.kekeRearCanvasTex;
    loader.load('./assets/keke_cutout_rear.jpg', (tex) => {
      const keyed = this.keyOutMagentaBackground(tex.image, true);
      if (keyed) {
        this.kekeRearTex = keyed;
        this.refreshPoolRearTextures();
      }
    });

    // Photorealistic Okada & Rider sprite with 7 dynamically re-tinted bike finishes!
    loader.load('./assets/bike_rider_rear.jpg', (tex) => {
      const allSkins: BikeSkinId[] = [
        'RED_BOXER',
        'LAGOS_GREEN',
        'OBALENDE_BLUE',
        'GOLD_AGBERO',
        'STEALTH_BLACK',
        'CYBER_LAGOS',
        'VI_ROYAL',
      ];
      for (const skinId of allSkins) {
        const variantTex = this.keyOutMagentaBackground(tex.image, false, skinId);
        if (variantTex) {
          this.bikePhotoSkins[skinId] = variantTex;
        }
      }
      const initialTex =
        this.bikePhotoSkins[this.currentSkinId || 'RED_BOXER'] ||
        this.bikePhotoSkins.RED_BOXER;
      if (initialTex) {
        this.bikePhotoTex = initialTex;
        if (this.bikePhotoCardMesh) {
          const mat = this.bikePhotoCardMesh.material as THREE.MeshStandardMaterial;
          mat.map = this.bikePhotoTex;
          mat.needsUpdate = true;
          this.bikePhotoCardMesh.visible = true;
          if (this.bikeProceduralSubgroup) {
            this.bikeProceduralSubgroup.visible = false;
          }
        }
      }
    });

    this.waterNormalTex = this.createProceduralWaterNormal();

    // 2. Unified Backlit Dusk Lighting with Cool Purple-Blue Twilight Shadow Fill
    this.hemiLight = new THREE.HemisphereLight('#D97848', '#150D2C', 0.62);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FF9442', 1.72);
    this.sunLight.position.set(-5, 9.5, -52);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    this.sunLight.shadow.camera.left = -14;
    this.sunLight.shadow.camera.right = 14;
    this.sunLight.shadow.camera.top = 38;
    this.sunLight.shadow.camera.bottom = -14;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);

    // 3. Atmospheric Sunset / Cyberpunk Sky Dome Shader
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#090514') },
      uMidColor: { value: new THREE.Color('#5A1932') },
      uHorizonColor: { value: new THREE.Color('#FF8C24') },
      uSunColor: { value: new THREE.Color('#FFF6D6') },
      uSunPos: { value: new THREE.Vector3(0, 13, -180) },
    };
    const skyGeo = new THREE.SphereGeometry(185, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunPos;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 2.6, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.38, h));
          col = mix(col, uTopColor, smoothstep(0.35, 0.95, h));

          vec3 sunDir = normalize(uSunPos);
          float sunAmt = max(dot(dir, sunDir), 0.0);
          col += uSunColor * pow(sunAmt, 140.0) * 1.35;
          col += uHorizonColor * pow(sunAmt, 10.0) * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // 4. Lagos Lagoon Reflective 3D Water Plane
    this.waterMat = new THREE.MeshStandardMaterial({
      color: '#1A2438',
      roughness: 0.18,
      metalness: 0.78,
      normalMap: this.waterNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
    });
    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 360), this.waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, -2.6, -110);
    this.scene.add(waterMesh);

    // 5. Distant 3D Lagos Island Skyline & Lekki-Ikoyi Cable-Stay Bridge Pylon
    this.horizonGroup = this.build3DLagosSkylineAndBridge();
    this.scene.add(this.horizonGroup);

    // 6. Dynamic Curved Lagos Highway, Yellow Edge Lines, Black-and-White Kerbs & Bustling Sidewalks
    this.roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTex,
      bumpMap: this.roadBumpTex,
      bumpScale: 0.035,
      roughness: 0.62,
      metalness: 0.14,
    });

    this.roadRibbonGeo = this.createRibbonGeometry(80);
    const roadMesh = new THREE.Mesh(this.roadRibbonGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.sidewalkTex,
      bumpMap: this.roadBumpTex,
      bumpScale: 0.02,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.leftSidewalkGeo = this.createRibbonGeometry(80);
    this.rightSidewalkGeo = this.createRibbonGeometry(80);
    const leftSidewalk = new THREE.Mesh(this.leftSidewalkGeo, sidewalkMat);
    const rightSidewalk = new THREE.Mesh(this.rightSidewalkGeo, sidewalkMat);
    leftSidewalk.receiveShadow = true;
    rightSidewalk.receiveShadow = true;
    this.scene.add(leftSidewalk, rightSidewalk);

    const rumbleMat = new THREE.MeshStandardMaterial({
      color: '#F5C400',
      roughness: 0.52,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.leftRumbleGeo = this.createRibbonGeometry(80);
    this.rightRumbleGeo = this.createRibbonGeometry(80);
    const leftRumble = new THREE.Mesh(this.leftRumbleGeo, rumbleMat);
    const rightRumble = new THREE.Mesh(this.rightRumbleGeo, rumbleMat);
    this.scene.add(leftRumble, rightRumble);

    const kerbMat = new THREE.MeshStandardMaterial({
      map: this.kerbTex,
      roughness: 0.72,
      metalness: 0.06,
    });
    this.leftBarrierGeo = this.createExtrudedWallGeometry(80);
    this.rightBarrierGeo = this.createExtrudedWallGeometry(80);
    const leftBarrier = new THREE.Mesh(this.leftBarrierGeo, kerbMat);
    const rightBarrier = new THREE.Mesh(this.rightBarrierGeo, kerbMat);
    this.scene.add(leftBarrier, rightBarrier);

    const railMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.3,
      metalness: 0.85,
    });
    this.leftRailGeo = this.createRibbonGeometry(80);
    this.rightRailGeo = this.createRibbonGeometry(80);
    this.leftRailMesh = new THREE.Mesh(this.leftRailGeo, railMat);
    this.rightRailMesh = new THREE.Mesh(this.rightRailGeo, railMat);
    this.scene.add(this.leftRailMesh, this.rightRailMesh);

    this.initLagosRoadsideScene();

    // 7. Player 3D Okada Motorcycle & Agbero Dispatch Rider
    this.skinPrimaryMat = new THREE.MeshStandardMaterial({
      color: '#FF2E2E',
      roughness: 0.25,
      metalness: 0.65,
    });
    this.skinSecondaryMat = new THREE.MeshStandardMaterial({
      color: '#B91C1C',
      roughness: 0.32,
      metalness: 0.55,
    });
    this.skinAccentMat = new THREE.MeshStandardMaterial({
      color: '#FFCC00',
      roughness: 0.3,
      metalness: 0.4,
    });

    this.playerGroup = new THREE.Group();
    this.bikeBodyGroup = this.buildPlayerMotorcycle3D();
    this.playerGroup.add(this.bikeBodyGroup);
    this.scene.add(this.playerGroup);

    // Bike Forward Spotlight illuminating the asphalt & rear of Danfo buses ahead!
    this.bikeHeadlight = new THREE.SpotLight('#FFF3C4', 5.5, 42, Math.PI / 5.5, 0.55, 1.2);
    this.bikeHeadlight.position.set(0, 1.05, -0.6);
    this.bikeHeadlightTarget = new THREE.Object3D();
    this.bikeHeadlightTarget.position.set(0, 0.1, -18);
    this.playerGroup.add(this.bikeHeadlight);
    this.playerGroup.add(this.bikeHeadlightTarget);
    this.bikeHeadlight.target = this.bikeHeadlightTarget;

    // Projected Warm Golden Headlight Beam Cone on the Dusk Asphalt (2 triangles — zero GPU lag!)
    this.bikeHeadlightBeamMat = new THREE.MeshBasicMaterial({
      map: this.createHeadlightBeamTexture(),
      color: '#FFE09A',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const beamGeo = new THREE.PlaneGeometry(4.4, 17.5);
    beamGeo.rotateX(-Math.PI / 2);
    this.bikeHeadlightBeamMesh = new THREE.Mesh(beamGeo, this.bikeHeadlightBeamMat);
    this.bikeHeadlightBeamMesh.position.set(0, 0.042, -9.1);
    this.playerGroup.add(this.bikeHeadlightBeamMesh);

    // 8. Special Boss & VIP Convoy 3D Vehicles + Horn Shockwave
    this.vipSuvGroup = this.buildVipArmoredSuv3D();
    this.vipSuvGroup.visible = false;
    this.scene.add(this.vipSuvGroup);

    const warnGeo = new THREE.PlaneGeometry(LANE_WIDTH * WORLD_SCALE * 0.88, 130);
    warnGeo.rotateX(-Math.PI / 2);
    this.vipWarningStrip = new THREE.Mesh(
      warnGeo,
      new THREE.MeshBasicMaterial({
        color: '#FF2E2E',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    this.vipWarningStrip.visible = false;
    this.scene.add(this.vipWarningStrip);

    this.bossDanfoGroup = this.buildBossKingDanfo3D();
    this.bossDanfoGroup.visible = false;
    this.scene.add(this.bossDanfoGroup);

    const waveGeo = new THREE.RingGeometry(0.7, 1.15, 32, 1, Math.PI * 0.15, Math.PI * 0.7);
    waveGeo.rotateX(-Math.PI / 2);
    this.hornWaveMesh = new THREE.Mesh(
      waveGeo,
      new THREE.MeshBasicMaterial({
        color: '#FFCC00',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.hornWaveMesh.visible = false;
    this.scene.add(this.hornWaveMesh);

    // 9. Instanced 3D Particle System (Smoke, Sparks, Crash Debris) & Stage 3 Rain
    const partGeo = new THREE.IcosahedronGeometry(0.16, 1);
    const partMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.75,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, 180);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    this.rainLines = this.build3DRainSystem();
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // 10. Overhead Lagos Pedestrian Footbridge (with walking commuters) & 3D Delivery Drop-Off Zone
    this.initFootbridgeAndDropZone();

    // 11. Real-Time Lagos Sunset IBL Environment Map Reflections (PMREMGenerator)
    this.initSkyEnvironmentReflections();

    // 12. Studio `.glb` 3D Model Pipeline (Auto-loads & normalizes any enabled models in public/models/models.json)
    this.modelLoader = new AgberoModelLoader();
    this.modelLoader.loadManifest((slot) => this.applyLoadedGlbSlot(slot));

    // 13. Pre-Warm 3D Obstacle & Pickup Pools + Compile GPU Shaders Upfront (Zero mid-run frame drops!)
    this.prewarmPools();
  }

  private initSkyEnvironmentReflections() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(20, 16, 12);
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          uTop: { value: new THREE.Color('#2A1230') },
          uMid: { value: new THREE.Color('#C45565') },
          uHoriz: { value: new THREE.Color('#FFA85C') },
          uGround: { value: new THREE.Color('#1B1622') },
        },
        vertexShader: `
          varying vec3 vPos;
          void main() {
            vPos = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uHoriz;
          uniform vec3 uGround;
          varying vec3 vPos;
          void main() {
            float y = vPos.y;
            vec3 col = y < 0.0
              ? mix(uHoriz, uGround, clamp(-y * 2.5, 0.0, 1.0))
              : mix(uHoriz, mix(uMid, uTop, smoothstep(0.2, 0.9, y)), smoothstep(0.0, 0.45, y));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      envScene.add(new THREE.Mesh(envGeo, envMat));
      this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      envGeo.dispose();
      envMat.dispose();
      pmrem.dispose();
    } catch {
      // Ignore if WebGL PMREM unsupported on legacy device
    }
  }

  private applyLoadedGlbSlot(slot: ModelSlotId) {
    if (slot === 'bike') {
      const glbBike = this.modelLoader.cloneModel('bike');
      if (glbBike && this.bikeBodyGroup) {
        if (this.bikeGlbGroup) {
          this.bikeBodyGroup.remove(this.bikeGlbGroup);
        }
        this.bikeGlbGroup = glbBike;
        this.bikeBodyGroup.add(glbBike);
        if (this.bikePhotoCardMesh) this.bikePhotoCardMesh.visible = false;
        if (this.bikeProceduralSubgroup) this.bikeProceduralSubgroup.visible = false;
      }
      return;
    }

    if (slot === 'vip_suv') {
      const glbSuv = this.modelLoader.cloneModel('vip_suv');
      if (glbSuv && this.vipSuvGroup) {
        while (this.vipSuvGroup.children.length > 0) {
          this.vipSuvGroup.remove(this.vipSuvGroup.children[0]);
        }
        this.vipSuvGroup.add(glbSuv);
        if (this.vipSirenRed) this.vipSuvGroup.add(this.vipSirenRed);
        if (this.vipSirenBlue) this.vipSuvGroup.add(this.vipSirenBlue);
        if (this.vipSirenLight) this.vipSuvGroup.add(this.vipSirenLight);
      }
      return;
    }

    const slotToObs: Partial<Record<ModelSlotId, ObstacleType>> = {
      danfo: 'DANFO',
      keke: 'KEKE',
      brt: 'BRT',
      taxi: 'TAXI',
    };
    const obsType = slotToObs[slot];
    if (!obsType) return;

    // Hot-swap all existing pooled meshes of this vehicle type to the loaded studio `.glb`!
    for (const item of this.obstaclePool) {
      if (item.type === obsType) {
        const cloned = this.modelLoader.cloneModel(slot);
        if (!cloned) continue;
        while (item.group.children.length > 0) {
          item.group.remove(item.group.children[0]);
        }
        item.group.add(cloned);
        if (item.blinkerLeft) item.group.add(item.blinkerLeft);
        if (item.blinkerRight) item.group.add(item.blinkerRight);
      }
    }
  }

  private prewarmPools() {
    const prewarmTypes: ObstacleType[] = [
      'DANFO',
      'DANFO',
      'DANFO',
      'BRT',
      'BRT',
      'TAXI',
      'TAXI',
      'KEKE',
      'KEKE',
      'BARRICADE',
      'BARRICADE',
    ];
    for (const t of prewarmTypes) {
      const item = this.acquireObstacleMesh(t);
      item.inUse = false;
      item.group.visible = false;
    }
    this.renderer.compile(this.scene, this.camera);
  }

  public setSize(widthCss: number, heightCss: number) {
    const safeW = Math.max(320, widthCss);
    const safeH = Math.max(320, heightCss);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(safeW, safeH, false);
    this.camera.aspect = safeW / safeH;
    // Automatically widen vertical FOV on narrow portrait phones so all 3 lanes & barriers stay comfortably in frame!
    const baseFov = 54;
    if (this.camera.aspect < 1.0) {
      const portraitBoost = Math.min(26, (1.0 - this.camera.aspect) * 46);
      this.camera.fov = baseFov + portraitBoost;
    } else {
      this.camera.fov = baseFov;
    }
    this.camera.updateProjectionMatrix();
  }

  // Maps logical (worldX, worldY) into 3D Bridge Coordinates (meters) with live Highway Curvature & Arching
  private toWorld3D(logicalX: number, logicalY: number, engine: AgberoGameEngine) {
    const z = (logicalY - PLAYER_LOGIC_Y) * WORLD_SCALE * 2.15;
    // Forward distance ahead of player (z < 0 is ahead toward horizon)
    const distAhead = Math.max(0, -z);
    const normAhead = Math.min(1.85, distAhead / 95);
    const curveX = engine.roadCurve * 13.5 * Math.pow(normAhead, 1.85);
    const crestY = engine.roadCrest * 2.2 * Math.sin(Math.min(1, normAhead) * Math.PI);
    const localX = (logicalX - ROAD_CENTER_X) * WORLD_SCALE;
    return {
      x: localX + curveX,
      y: crestY,
      z,
      distAhead,
      curveSlopeX:
        distAhead > 0.5 ? (engine.roadCurve * 13.5 * 1.85 * Math.pow(normAhead, 0.85)) / 95 : 0,
    };
  }

  public render(
    engine: AgberoGameEngine,
    dt = 0.0165,
    isLobbyShowcase = false,
    previewSkinId?: BikeSkinId | null
  ) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.animClock += safeDt;
    const isBoosting =
      !isLobbyShowcase &&
      (engine.boosterTimeRemaining > 0 || engine.player.slipstreamBoostTimer > 0);
    const stageMod = (engine.stageIndex - 1) % 3;

    // 1. Live Adaptive FPS Governor (keeps phones & integrated-GPU laptops locked smooth)
    this.fpsTimeAcc += safeDt;
    this.fpsFrameAcc += 1;
    if (this.fpsTimeAcc >= 1.6) {
      const avgFrameMs = (this.fpsTimeAcc / Math.max(1, this.fpsFrameAcc)) * 1000;
      if (avgFrameMs > 24 && this.currentDpr > this.minDpr) {
        this.currentDpr = Math.max(this.minDpr, Number((this.currentDpr - 0.15).toFixed(2)));
        this.renderer.setPixelRatio(this.currentDpr);
      } else if (avgFrameMs > 30 && this.renderer.shadowMap.enabled) {
        // Every vehicle keeps its crisp 2-triangle ground contact shadow even without dynamic shadow maps
        this.renderer.shadowMap.enabled = false;
        this.sunLight.castShadow = false;
      } else if (avgFrameMs < 17.2 && this.currentDpr < this.maxDpr) {
        this.currentDpr = Math.min(this.maxDpr, Number((this.currentDpr + 0.1).toFixed(2)));
        this.renderer.setPixelRatio(this.currentDpr);
      }
      this.fpsTimeAcc = 0;
      this.fpsFrameAcc = 0;
    }

    // 2. Update Stage Atmosphere, Sky Shader & Wetness Roughness (only when stage changes)
    if (stageMod !== this.lastStageMod) {
      this.lastStageMod = stageMod;
      this.updateStageLighting(stageMod, engine);
      // Only run expensive real-time SpotLight pass during the dark Rain/Night stage
      this.bikeHeadlight.visible = stageMod === 2;
      this.roadMat.roughness = stageMod === 2 ? 0.24 : stageMod === 1 ? 0.44 : 0.62;
      this.roadMat.metalness = stageMod === 2 ? 0.48 : 0.16;
    }

    // 3. Scroll PBR Road, Sidewalk, Kerb & Water Textures smoothly
    const scrollMeters = engine.roadScrollOffset * WORLD_SCALE * 2.15;
    if (this.roadMat.map) {
      this.roadMat.map.offset.y = -(scrollMeters * 0.085);
    }
    this.roadBumpTex.offset.y = -(scrollMeters * 0.15);
    this.kerbTex.offset.x = scrollMeters * 0.36;
    this.sidewalkTex.offset.y = -(scrollMeters * 0.085);
    this.waterNormalTex.offset.x = this.animClock * 0.03;
    this.waterNormalTex.offset.y = -(scrollMeters * 0.015);

    // 3. Deform 3D Road Deck, Sidewalks, Yellow Shoulder Lines, Kerbs & Continuous NEPA Wires
    this.updateCurvedHighwayGeometry(engine, stageMod);
    this.updateLagosRoadsideBlocks(engine, stageMod, safeDt, isLobbyShowcase);

    // Shift distant skyline/bridge tower to align with curved vanishing point
    const horizonPos = this.toWorld3D(ROAD_CENTER_X, -980, engine);
    this.horizonGroup.position.x = horizonPos.x * 0.85;
    const pulse = 0.45 + 0.55 * Math.sin(this.animClock * 7);
    for (const mat of this.warningBeacons) {
      mat.color.setRGB(1.0, 0.12 * pulse, 0.12 * pulse);
    }

    // 4. Update Player 3D Motorcycle, Loadout Skin, Wheel Spin, Lean & Wheelie Pitch
    this.syncPlayerMotorcycle(engine, safeDt, isBoosting, isLobbyShowcase, previewSkinId);

    // 5. Update Camera: Dt-Smooth Chase Camera with Subtle Turn Carve vs 3D Lobby Showcase
    const playerWorldX = (engine.player.x - ROAD_CENTER_X) * WORLD_SCALE;
    if (isLobbyShowcase) {
      this.lobbyOrbitAngle += safeDt * 0.72;
      const swayX = Math.sin(this.lobbyOrbitAngle) * 0.68;
      const targetLobbyY = 1.56 + Math.cos(this.lobbyOrbitAngle * 0.7) * 0.07;
      const targetLobbyZ = 3.45;
      const camLerp = 1 - Math.exp(-5.5 * safeDt);
      this.camera.position.x += (playerWorldX + swayX - 0.18 - this.camera.position.x) * camLerp;
      this.camera.position.y += (targetLobbyY - this.camera.position.y) * camLerp;
      this.camera.position.z += (targetLobbyZ - this.camera.position.z) * camLerp;
      this.camera.lookAt(playerWorldX - 0.22, 1.02, -3.2);
    } else if (engine.mission.interactionType !== 'NONE') {
      // Cinematic Stop-and-Handoff Camera Pull-In focusing smoothly on the Rider + Curb NPC!
      const curbSide = engine.mission.targetLane === 0 ? -1 : 1;
      const camLerp = 1 - Math.exp(-8.0 * safeDt);
      const targetCamX = playerWorldX + curbSide * 0.62;
      this.camera.position.x += (targetCamX - this.camera.position.x) * camLerp;
      this.camera.position.y += (2.18 - this.camera.position.y) * camLerp;
      this.camera.position.z += (4.55 - this.camera.position.z) * camLerp;
      this.camera.lookAt(playerWorldX + curbSide * 0.85, 1.12, -0.35);
    } else {
      const camFollowX = 1 - Math.exp(-13.5 * safeDt);
      const camFollowYZ = 1 - Math.exp(-9.0 * safeDt);
      const camTargetX = playerWorldX * 0.68;
      this.camera.position.x += (camTargetX - this.camera.position.x) * camFollowX;
      const targetCamY = engine.player.isWheelie ? 2.65 : 2.92;
      const targetCamZ = isBoosting ? 6.95 : 6.25;
      this.camera.position.y += (targetCamY - this.camera.position.y) * camFollowYZ;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * camFollowYZ;

      if (engine.shakeTimeRemaining > 0) {
        const p = engine.shakeTimeRemaining / 0.42;
        const mag = Math.min(0.14, engine.shakeIntensity * 0.007) * p;
        this.camera.position.x += Math.sin(this.animClock * 45) * mag;
        this.camera.position.y += Math.cos(this.animClock * 38) * mag;
      }

      const lookAhead = this.toWorld3D(
        ROAD_CENTER_X + (this.camera.position.x / WORLD_SCALE) * 0.45,
        -95,
        engine
      );
      this.camera.lookAt(lookAhead.x, lookAhead.y + 1.05, -22);
      // Dynamic motorcycle weave bank + speed-reactive FOV kick to sell 84+ KM/H rush!
      this.camera.rotation.z += -engine.player.tiltAngle * 0.088;
      const speedNorm = Math.max(
        0,
        Math.min(1, (engine.currentScrollSpeed - 380) / 560)
      );
      const targetFov = engine.player.isBraking
        ? 53
        : isBoosting
          ? 70
          : 56 + speedNorm * 9.5;
      const nextFov = this.camera.fov + (targetFov - this.camera.fov) * Math.min(1, 6.5 * safeDt);
      if (Math.abs(nextFov - this.camera.fov) > 0.04) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    }

    // Move directional shadow frustum with player X
    this.sunLight.target.position.set(playerWorldX, 0, -14);
    this.sunLight.target.updateMatrixWorld();

    // 6. Sync All 3D Traffic Vehicles (Danfo Buses, Keke Napeps, LASG Barricades)
    this.syncObstacles3D(engine);

    // 7. Sync Collectibles, Power-Ups, Road Hazards, Overhead Toll Gantries, Footbridge, Drop-Off Zone, VIP & Boss
    this.syncCollectiblesAndPowerUps3D(engine);
    this.syncHazardsAndGantries3D(engine);
    this.syncFootbridgeAndDropZone(engine, safeDt, isLobbyShowcase);
    this.syncBossAndVip3D(engine);
    this.syncParticlesAndRain3D(engine);

    this.renderer.render(this.scene, this.camera);
  }

  private updateStageLighting(stageMod: number, _engine: AgberoGameEngine) {
    if (stageMod === 0) {
      // Stage 1: Ojuelegba Backlit Dusk Sunset with Cool Deep-Purple Twilight Shadow Fill
      this.skyUniforms.uTopColor.value.set('#281030');
      this.skyUniforms.uMidColor.value.set('#9E3B56');
      this.skyUniforms.uHorizonColor.value.set('#FF964F');
      this.skyUniforms.uSunColor.value.set('#FFF5D6');
      this.sunLight.color.set('#FF9442');
      this.sunLight.intensity = 1.72;
      this.hemiLight.color.set('#D97848');
      this.hemiLight.groundColor.set('#150D2C');
      this.hemiLight.intensity = 0.62;
      (this.scene.fog as THREE.FogExp2).color.set('#5C273F');
      this.waterMat.color.set('#1E132B');
      if (this.bikeHeadlightBeamMat) this.bikeHeadlightBeamMat.opacity = 0.46;
    } else if (stageMod === 1) {
      // Stage 2: Obalende Lagoon Causeway Deep Golden-Violet Twilight
      this.skyUniforms.uTopColor.value.set('#0B081E');
      this.skyUniforms.uMidColor.value.set('#3E1A4A');
      this.skyUniforms.uHorizonColor.value.set('#F59E0B');
      this.skyUniforms.uSunColor.value.set('#FEF3C7');
      this.sunLight.color.set('#FBBF24');
      this.sunLight.intensity = 1.5;
      this.hemiLight.color.set('#9E6AE6');
      this.hemiLight.groundColor.set('#0D0922');
      this.hemiLight.intensity = 0.56;
      (this.scene.fog as THREE.FogExp2).color.set('#1E1233');
      this.waterMat.color.set('#0F1D35');
      if (this.bikeHeadlightBeamMat) this.bikeHeadlightBeamMat.opacity = 0.58;
    } else {
      // Stage 3: Victoria Island Night Market & Monsoon
      this.skyUniforms.uTopColor.value.set('#040712');
      this.skyUniforms.uMidColor.value.set('#11223E');
      this.skyUniforms.uHorizonColor.value.set('#38BDF8');
      this.skyUniforms.uSunColor.value.set('#BAE6FD');
      this.sunLight.color.set('#7DD3FC');
      this.sunLight.intensity = 1.25;
      this.hemiLight.color.set('#3B82F6');
      this.hemiLight.groundColor.set('#060B18');
      this.hemiLight.intensity = 0.48;
      (this.scene.fog as THREE.FogExp2).color.set('#0C182E');
      this.waterMat.color.set('#08172B');
      if (this.bikeHeadlightBeamMat) this.bikeHeadlightBeamMat.opacity = 0.72;
    }
  }

  private updateCurvedHighwayGeometry(engine: AgberoGameEngine, stageMod: number) {
    const segments = 80;
    const minLogY = -1450;
    const maxLogY = 920;
    const halfRoadM = (ROAD_WIDTH * WORLD_SCALE) / 2; // 5.6m
    const rumbleW = 0.18;
    const kerbW = 0.36;
    const kerbH = 0.21;
    // Stage 2 narrows outer promenade to 8.6m so the Lagoon water glitters right behind waterfront stalls!
    const sidewalkW = stageMod === 1 ? 8.6 : 25.5;

    this.leftRailMesh.visible = stageMod === 1;
    this.rightRailMesh.visible = stageMod === 1;

    const roadPos = this.roadRibbonGeo.attributes.position as THREE.BufferAttribute;
    const lSidePos = this.leftSidewalkGeo.attributes.position as THREE.BufferAttribute;
    const rSidePos = this.rightSidewalkGeo.attributes.position as THREE.BufferAttribute;
    const lRumPos = this.leftRumbleGeo.attributes.position as THREE.BufferAttribute;
    const rRumPos = this.rightRumbleGeo.attributes.position as THREE.BufferAttribute;
    const lRailPos = this.leftRailGeo.attributes.position as THREE.BufferAttribute;
    const rRailPos = this.rightRailGeo.attributes.position as THREE.BufferAttribute;
    const wirePos = this.nepaWiresGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const logY = minLogY + (maxLogY - minLogY) * t;
      const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);

      // 3-Lane Asphalt Road Deck Ribbon
      roadPos.setXYZ(i * 2, c.x - halfRoadM, c.y, c.z);
      roadPos.setXYZ(i * 2 + 1, c.x + halfRoadM, c.y, c.z);

      // Wide Curved Lagos Sidewalks & Market Verges (clean gap from kerb — zero overlap z-fighting!)
      lSidePos.setXYZ(i * 2, c.x - halfRoadM - kerbW - sidewalkW, c.y + 0.14, c.z);
      lSidePos.setXYZ(i * 2 + 1, c.x - halfRoadM - kerbW, c.y + 0.16, c.z);

      rSidePos.setXYZ(i * 2, c.x + halfRoadM + kerbW, c.y + 0.16, c.z);
      rSidePos.setXYZ(i * 2 + 1, c.x + halfRoadM + kerbW + sidewalkW, c.y + 0.14, c.z);

      // Crisp Solid Yellow Road-Shoulder Lines (raised + polygonOffset so zero z-fighting!)
      lRumPos.setXYZ(i * 2, c.x - halfRoadM + 0.08, c.y + 0.025, c.z);
      lRumPos.setXYZ(i * 2 + 1, c.x - halfRoadM + 0.08 + rumbleW, c.y + 0.025, c.z);

      rRumPos.setXYZ(i * 2, c.x + halfRoadM - 0.08 - rumbleW, c.y + 0.025, c.z);
      rRumPos.setXYZ(i * 2 + 1, c.x + halfRoadM - 0.08, c.y + 0.025, c.z);

      // Outer Waterfront Guardrails (Visible in Stage 2 Lagoon Causeway)
      lRailPos.setXYZ(i * 2, c.x - halfRoadM - kerbW - sidewalkW, c.y + 0.86, c.z);
      lRailPos.setXYZ(i * 2 + 1, c.x - halfRoadM - kerbW - sidewalkW + 0.16, c.y + 0.92, c.z);

      rRailPos.setXYZ(i * 2, c.x + halfRoadM + kerbW + sidewalkW - 0.16, c.y + 0.92, c.z);
      rRailPos.setXYZ(i * 2 + 1, c.x + halfRoadM + kerbW + sidewalkW, c.y + 0.86, c.z);

      // Continuous Glitch-Free Overhead NEPA Power Cables (2 wires Left + 2 wires Right with catenary sag)
      const sagPhase = ((logY - engine.roadScrollOffset) / 255) * Math.PI;
      const wireSag = Math.abs(Math.sin(sagPhase)) * 0.28;
      const wireY = c.y + 6.18 - wireSag;
      if (i < segments) {
        const nextLogY = minLogY + (maxLogY - minLogY) * ((i + 1) / segments);
        const cNext = this.toWorld3D(ROAD_CENTER_X, nextLogY, engine);
        const nextSag = Math.abs(Math.sin(((nextLogY - engine.roadScrollOffset) / 255) * Math.PI)) * 0.28;
        const nextWireY = cNext.y + 6.18 - nextSag;
        const baseV = i * 8;
        // Left outer & inner wire
        wirePos.setXYZ(baseV + 0, c.x - halfRoadM - 0.92, wireY, c.z);
        wirePos.setXYZ(baseV + 1, cNext.x - halfRoadM - 0.92, nextWireY, cNext.z);
        wirePos.setXYZ(baseV + 2, c.x - halfRoadM - 1.48, wireY - 0.35, c.z);
        wirePos.setXYZ(baseV + 3, cNext.x - halfRoadM - 1.48, nextWireY - 0.35, cNext.z);
        // Right outer & inner wire
        wirePos.setXYZ(baseV + 4, c.x + halfRoadM + 0.92, wireY, c.z);
        wirePos.setXYZ(baseV + 5, cNext.x + halfRoadM + 0.92, nextWireY, cNext.z);
        wirePos.setXYZ(baseV + 6, c.x + halfRoadM + 1.48, wireY - 0.35, c.z);
        wirePos.setXYZ(baseV + 7, cNext.x + halfRoadM + 1.48, nextWireY - 0.35, cNext.z);
      }

      // Black-and-White Painted Nigerian Street Kerbs
      this.setExtrudedWallCrossSection(
        this.leftBarrierGeo,
        i,
        c.x - halfRoadM - kerbW,
        c.x - halfRoadM,
        c.y,
        kerbH,
        c.z
      );
      this.setExtrudedWallCrossSection(
        this.rightBarrierGeo,
        i,
        c.x + halfRoadM,
        c.x + halfRoadM + kerbW,
        c.y,
        kerbH,
        c.z
      );
    }

    roadPos.needsUpdate = true;
    lSidePos.needsUpdate = true;
    rSidePos.needsUpdate = true;
    lRumPos.needsUpdate = true;
    rRumPos.needsUpdate = true;
    lRailPos.needsUpdate = true;
    rRailPos.needsUpdate = true;
    wirePos.needsUpdate = true;
    this.leftBarrierGeo.attributes.position.needsUpdate = true;
    this.rightBarrierGeo.attributes.position.needsUpdate = true;
  }

  private updateLagosRoadsideBlocks(
    engine: AgberoGameEngine,
    stageMod: number,
    safeDt: number,
    isLobbyShowcase = false
  ) {
    const slotsPerSide = 9;
    const blockPeriod = 255;
    const totalLoop = slotsPerSide * blockPeriod; // 2295 logical units (-1450 to +845)
    const halfRoadM = (ROAD_WIDTH * WORLD_SCALE) / 2; // 5.6m
    const bulbHex = stageMod === 2 ? '#BAE6FD' : '#FFD166';
    const fastLerp = 1 - Math.exp(-9.5 * safeDt);
    const medLerp = 1 - Math.exp(-6.5 * safeDt);

    // 1. Scroll & Curve all 18 Optimized Bustling Lagos Roadside Blocks (9 Left, 9 Right — Zero Allocations!)
    for (const block of this.roadsideBlocks) {
      const sidePhase = block.side > 0 ? blockPeriod * 0.45 : 0;
      const wrapped = (engine.roadScrollOffset + block.slotIndex * blockPeriod + sidePhase) % totalLoop;
      const logY = -1450 + wrapped;
      const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);

      const kerbEdgeX = c.x + block.side * (halfRoadM + 0.36);
      block.root.position.set(kerbEdgeX, c.y + 0.16, c.z);
      block.root.rotation.y = -Math.atan(c.curveSlopeX);

      // Smooth horizon emergence so tall buildings never pop abruptly
      const emerge =
        logY < -1290 ? Math.max(0.01, Math.min(1, (logY + 1450) / 160)) : 1;
      block.root.scale.setScalar(emerge);

      // Stage 1 & 3 show dense buildings + market stalls; Stage 2 alternates buildings with Lagoon vistas
      block.buildingGroup.visible = stageMod !== 1 || block.slotIndex % 2 === 0;

      // Realistic NEPA Streetlights: healthy amber glow, erratic faulty ballast flicker, or completely dead!
      if (block.lampState === 'DEAD') {
        block.bulbMat.color.set('#1E222B');
        block.lampHalo.visible = false;
        block.lampCone.visible = false;
        block.lampPool.visible = false;
      } else if (block.lampState === 'FLICKER') {
        const t = this.animClock * 9.5 + block.slotIndex * 3.7 + block.side * 1.9;
        const sputter =
          Math.sin(t * 2.1) * Math.sin(t * 5.7) + Math.cos(t * 11.3) * 0.45;
        const isLit = sputter > -0.18;
        block.bulbMat.color.set(isLit ? bulbHex : '#2A2226');
        block.lampHalo.visible = isLit;
        block.lampCone.visible = isLit;
        block.lampPool.visible = isLit;
      } else {
        block.bulbMat.color.set(bulbHex);
        block.lampHalo.visible = true;
        block.lampCone.visible = true;
        block.lampPool.visible = true;
      }

      // Detect block wrap back to horizon so jaywalkers reset cleanly for their next road crossing
      if (c.z < block.lastWrapZ - 40) {
        for (const ped of block.pedestrians) {
          ped.reactedThisPass = false;
          if (ped.role === 'JAYWALKER') {
            ped.currentX = -block.side * 1.65;
          } else if (ped.role === 'ROAD_HAWKER') {
            ped.currentX = -block.side * 0.52;
          }
        }
      }
      block.lastWrapZ = c.z;

      // Sway market umbrella canopies & tropical palm fronds in the Lagos breeze
      const clock = this.animClock;
      for (let uIdx = 0; uIdx < block.canopies.length; uIdx++) {
        const can = block.canopies[uIdx];
        can.rotation.z =
          block.side * -0.06 +
          Math.sin(clock * 2.4 + block.slotIndex + uIdx) * 0.045;
      }
      for (let fIdx = 0; fIdx < block.palmFronds.length; fIdx++) {
        const frond = block.palmFronds[fIdx];
        frond.rotation.x =
          0.42 + Math.sin(clock * 2.1 + block.slotIndex + fIdx * 0.9) * 0.12;
      }

      // Billowing charcoal smoke puffs rising from roadside Suya & Mama-Put grills
      for (const puff of block.smokePuffs) {
        const cycle = (clock * 0.65 + puff.offsetPhase) % 1;
        puff.mesh.position.y = 1.05 + cycle * 2.35;
        puff.mesh.position.x = Math.sin(clock * 1.8 + puff.offsetPhase * 5) * 0.18;
        const s = 0.45 + cycle * 1.15;
        puff.mesh.scale.setScalar(s);
        (puff.mesh.material as THREE.MeshBasicMaterial).opacity =
          (1 - cycle) * 0.32;
      }

      // Animate Articulated People & Dynamic Road Interaction
      const hornActive = engine.hornShockwaveAlpha > 0.05;
      const playerWorldX = (engine.player.x - ROAD_CENTER_X) * WORLD_SCALE;

      for (const ped of block.pedestrians) {
        const t = clock * ped.speed + ped.phase;

        if (ped.role === 'JAYWALKER') {
          const safeThresholdZ = isLobbyShowcase ? -16 : -26;
          const bikeApproaching = c.z > safeThresholdZ || hornActive;
          if (!bikeApproaching) {
            const wanderRoadX =
              -block.side * (1.25 + 1.1 * (0.5 + 0.5 * Math.sin(t * 0.65)));
            ped.currentX += (wanderRoadX - ped.currentX) * medLerp;
            ped.mesh.position.x = ped.currentX;
            ped.mesh.position.z = ped.baseZ + Math.cos(t * 0.5) * 0.6;
            const stride = Math.sin(t * 4.8) * 0.65;
            ped.leftLeg.rotation.x = stride;
            ped.rightLeg.rotation.x = -stride;
            ped.leftArm.rotation.x = -stride * 0.8;
            ped.rightArm.rotation.x = stride * 0.8;
            ped.leftArm.rotation.z = 0;
            ped.rightArm.rotation.z = 0;
            ped.mesh.position.y = Math.abs(Math.cos(t * 4.8)) * 0.06;
            ped.mesh.rotation.y = block.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          } else {
            const safeSidewalkX = block.side * 0.95;
            const distToSafe = safeSidewalkX - ped.currentX;
            ped.currentX += distToSafe * fastLerp;
            ped.mesh.position.x = ped.currentX;

            if (Math.abs(distToSafe) > 0.22) {
              const sprint = Math.sin(clock * 18 + ped.phase) * 0.95;
              ped.leftLeg.rotation.x = sprint;
              ped.rightLeg.rotation.x = -sprint;
              ped.leftArm.rotation.x = -2.65 + sprint * 0.25;
              ped.rightArm.rotation.x = -2.65 - sprint * 0.25;
              ped.mesh.position.y = Math.abs(Math.cos(clock * 18)) * 0.11;
              ped.mesh.rotation.y = block.side < 0 ? -Math.PI * 0.5 : Math.PI * 0.5;

              if (
                !isLobbyShowcase &&
                !ped.reactedThisPass &&
                c.z > -22 &&
                c.z < -8 &&
                Math.abs(playerWorldX - (kerbEdgeX + ped.currentX)) < 3.4 &&
                clock - this.lastJaywalkShoutTime > 7.5
              ) {
                ped.reactedThisPass = true;
                this.lastJaywalkShoutTime = clock;
                const shouts = [
                  'AH! OKADA DEY COME!',
                  'OBOY EASY O!',
                  'WAKA JEJE CHAIRMAN!',
                  'SEE SPEED O!',
                ];
                engine.spawnSpeechBubble(
                  shouts[block.slotIndex % shouts.length],
                  ROAD_CENTER_X + block.side * (ROAD_WIDTH * 0.42),
                  PLAYER_LOGIC_Y - 190
                );
              }
            } else {
              ped.leftLeg.rotation.x = 0;
              ped.rightLeg.rotation.x = 0;
              ped.leftArm.rotation.x = 0.2;
              ped.rightArm.rotation.x = -2.35 + Math.sin(clock * 11) * 0.45;
              ped.mesh.position.y = 0;
              ped.mesh.rotation.y = block.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
            }
          }
        } else if (ped.role === 'ROAD_HAWKER') {
          const stepUp = c.z > (isLobbyShowcase ? -12 : -18) || hornActive;
          const targetHawkerX = stepUp ? block.side * 0.72 : -block.side * 0.52;
          ped.currentX += (targetHawkerX - ped.currentX) * fastLerp;
          ped.mesh.position.x = ped.currentX;

          const walkDir = Math.cos(t * 0.55) >= 0 ? 1 : -1;
          ped.mesh.position.z = ped.baseZ + Math.sin(t * 0.55) * ped.walkRangeZ;
          const stride = Math.sin(t * 5.6) * 0.68;
          ped.leftLeg.rotation.x = stride;
          ped.rightLeg.rotation.x = -stride;
          ped.leftArm.rotation.x = -2.55;
          ped.leftArm.rotation.z = 0.35;
          ped.rightArm.rotation.x = -1.1 + Math.sin(t * 6.5) * 0.45;
          ped.mesh.position.y = Math.abs(Math.cos(t * 5.6)) * 0.065;
          ped.mesh.rotation.y = walkDir > 0 ? 0 : Math.PI;
        } else if (ped.role === 'DANFO_HAILER') {
          const leanBack = c.z > -12 && c.z < 4;
          const targetHailX = leanBack ? block.side * 0.55 : block.side * 0.18;
          ped.currentX += (targetHailX - ped.currentX) * fastLerp;
          ped.mesh.position.x = ped.currentX;
          ped.leftLeg.rotation.x = 0;
          ped.rightLeg.rotation.x = 0;
          ped.leftArm.rotation.x = 0.15;
          ped.rightArm.rotation.x = -2.45 + Math.sin(t * 8.5) * 0.55;
          ped.mesh.position.y = Math.abs(Math.sin(t * 4.2)) * 0.04;
          ped.mesh.rotation.y = block.side < 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
        } else if (ped.role === 'LASTMA') {
          ped.leftLeg.rotation.x = 0;
          ped.rightLeg.rotation.x = 0;
          ped.leftArm.rotation.x = -1.55 + Math.sin(t * 5.2) * 0.65;
          ped.rightArm.rotation.x = -1.55 + Math.cos(t * 5.2) * 0.75;
          ped.rightArm.rotation.z = -0.35;
          ped.mesh.rotation.y =
            (block.side < 0 ? Math.PI * 0.45 : -Math.PI * 0.45) +
            Math.sin(t * 1.4) * 0.35;
        } else if (ped.role === 'WHEELBARROW') {
          const wDir = Math.cos(t * 0.5) >= 0 ? 1 : -1;
          ped.mesh.position.z = ped.baseZ + Math.sin(t * 0.5) * ped.walkRangeZ;
          const stride = Math.sin(t * 5.2) * 0.6;
          ped.leftLeg.rotation.x = stride;
          ped.rightLeg.rotation.x = -stride;
          ped.leftArm.rotation.x = -1.15;
          ped.rightArm.rotation.x = -1.15;
          ped.mesh.position.y = Math.abs(Math.cos(t * 5.2)) * 0.05;
          ped.mesh.rotation.y = wDir > 0 ? 0 : Math.PI;
        } else {
          ped.leftLeg.rotation.x = Math.sin(t * 1.8) * 0.12;
          ped.rightLeg.rotation.x = -Math.sin(t * 1.8) * 0.12;
          ped.leftArm.rotation.x = -0.45 + Math.sin(t * 3.8) * 0.35;
          ped.rightArm.rotation.x = -0.65 + Math.cos(t * 4.2) * 0.45;
          ped.mesh.position.y = Math.abs(Math.sin(t * 2.6)) * 0.035;
          ped.mesh.rotation.y =
            Math.sin(t * 1.1) * 0.55 + (block.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        }
      }
    }

    // 2. Animate Circling / Soaring Lagos Sky Birds Overhead
    const bClock = this.animClock;
    for (const bird of this.skyBirds) {
      bird.group.position.z += bird.speedZ * safeDt;
      if (bird.group.position.z > 8) {
        bird.group.position.z = -125 - (bird.swayPhase * 7) % 35;
      }
      bird.group.position.x =
        bird.baseX + Math.sin(bClock * 0.65 + bird.swayPhase) * 9.5;
      bird.group.position.y =
        bird.baseY + Math.cos(bClock * 1.1 + bird.swayPhase) * 1.1;
      const flap = Math.sin(bClock * 11 + bird.swayPhase) * 0.58;
      bird.leftWing.rotation.z = flap;
      bird.rightWing.rotation.z = -flap;
    }

    // 3. Causeway Piers (Visible underneath during Stage 2 Lagoon Causeway)
    const pierPeriod = 360;
    const pierOff = engine.asphaltGrainOffset % pierPeriod;
    for (let i = 0; i < this.bridgePiers.length; i++) {
      this.bridgePiers[i].visible = stageMod === 1;
      if (stageMod === 1) {
        const side = i % 2 === 0 ? -1 : 1;
        const idx = Math.floor(i / 2);
        const logY = -1350 + pierOff + idx * pierPeriod;
        const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);
        this.bridgePiers[i].position.set(c.x + side * (halfRoadM + 8.5), c.y - 2.2, c.z);
      }
    }
  }

  private syncPlayerMotorcycle(
    engine: AgberoGameEngine,
    safeDt: number,
    isBoosting: boolean,
    isLobbyShowcase = false,
    previewSkinId?: BikeSkinId | null
  ) {
    const skinId =
      isLobbyShowcase && previewSkinId ? previewSkinId : engine.saveData.selectedSkin;
    if (this.currentSkinId !== skinId) {
      this.currentSkinId = skinId;
      const spec = BIKE_SKINS[skinId] || BIKE_SKINS.RED_BOXER;
      this.skinPrimaryMat.color.set(spec.primaryColor);
      this.skinSecondaryMat.color.set(spec.secondaryColor);
      this.skinAccentMat.color.set(spec.accentColor);

      const skinTex = this.bikePhotoSkins[skinId] || this.bikePhotoSkins.RED_BOXER;
      if (skinTex && this.bikePhotoCardMesh) {
        this.bikePhotoTex = skinTex;
        const mat = this.bikePhotoCardMesh.material as THREE.MeshStandardMaterial;
        mat.map = skinTex;
        mat.needsUpdate = true;
      }
    }

    const pWorld = this.toWorld3D(engine.player.x, engine.player.y, engine);
    const engineVib = Math.sin(engine.player.bobPhase * 0.5) * (isLobbyShowcase ? 0.004 : 0.008);
    this.playerGroup.position.set(pWorld.x, pWorld.y + engineVib, 0);

    // Smooth Motorcycle Carve Lean & Subtle Yaw (keeps photorealistic bike sharp with zero cardboard skew!)
    this.bikeBodyGroup.rotation.z = isLobbyShowcase ? 0 : -engine.player.tiltAngle * 0.85;
    this.bikeBodyGroup.rotation.y = isLobbyShowcase
      ? Math.sin(this.lobbyOrbitAngle) * 0.12
      : -engine.player.tiltAngle * 0.07;
    if (this.riderUpperBody) {
      this.riderUpperBody.rotation.z = isLobbyShowcase ? 0 : -engine.player.tiltAngle * 0.35;
      this.riderUpperBody.rotation.x = !isLobbyShowcase && engine.player.isBraking ? 0.12 : -0.26;
    }
    const targetPitch = !isLobbyShowcase && engine.player.isWheelie
      ? 0.42
      : !isLobbyShowcase && engine.player.isBraking
        ? -0.05
        : 0;
    const pitchLerp = 1 - Math.exp(-14 * safeDt);
    this.bikeBodyGroup.rotation.x += (targetPitch - this.bikeBodyGroup.rotation.x) * pitchLerp;

    // Brighten LED Brake Tail-Light when Braking or Stopping for NPC Hand-Off
    if (this.bikeTailLightMat && this.bikeBrakeLight) {
      const braking =
        !isLobbyShowcase &&
        (engine.player.isBraking || engine.mission.interactionType !== 'NONE');
      this.bikeTailLightMat.color.set(braking ? '#FF1A1A' : '#B91C1C');
      this.bikeBrakeLight.intensity = braking ? 5.5 : 1.1;
    }

    // Spin 3D rubber tires cleanly in exact sync with road speed (stops cleanly in Lobby showcase)
    const wheelAngle = isLobbyShowcase ? 0 : -(engine.roadScrollOffset * 0.14);
    this.rearWheelMesh.rotation.x = wheelAngle;
    this.frontWheelMesh.rotation.x = wheelAngle;
    if (this.photoRearTireMesh) {
      this.photoRearTireMesh.visible = this.bikePhotoCardMesh.visible && !this.bikeGlbGroup;
      // Rotate around X so treads roll forward along the highway (-Z)
      this.photoRearTireMesh.rotation.x = wheelAngle;
    }

    // Fluttering neck scarf
    this.scarfMesh.rotation.y = Math.sin(this.animClock * 18) * 0.35;
    this.scarfMesh.rotation.x = 0.25 + Math.cos(this.animClock * 15) * 0.15;

    // Twin Nitro Exhaust Hyper-Flames (hidden in Lobby showcase so bike silhouette stays clean)
    this.flameLeftMesh.visible = !isLobbyShowcase && isBoosting;
    this.flameRightMesh.visible = !isLobbyShowcase && isBoosting;
    if (!isLobbyShowcase && isBoosting) {
      const fScale = 0.85 + Math.random() * 0.55;
      this.flameLeftMesh.scale.set(1, fScale, 1);
      this.flameRightMesh.scale.set(1, fScale, 1);
      this.bikeHeadlight.color.set('#00F5D4');
      this.bikeHeadlight.intensity = 8.5;
    } else {
      this.bikeHeadlight.color.set('#FFF3C4');
      this.bikeHeadlight.intensity = 5.5;
    }

    // Active Shield Dome, Magnet Ring & Wheelie 2X Ring (hidden in Lobby showcase!)
    this.shieldSphereMesh.visible = !isLobbyShowcase && engine.hasShield;
    if (!isLobbyShowcase && engine.hasShield) {
      this.shieldSphereMesh.rotation.y = engine.elapsedTime * 1.8;
    }
    this.magnetRingMesh.visible = !isLobbyShowcase && engine.magnetTimeRemaining > 0;
    if (!isLobbyShowcase && engine.magnetTimeRemaining > 0) {
      this.magnetRingMesh.rotation.z = engine.elapsedTime * 3.2;
    }
    this.wheelieRingMesh.visible = !isLobbyShowcase && engine.player.isWheelie;
    if (!isLobbyShowcase && engine.player.isWheelie) {
      this.wheelieRingMesh.rotation.z = -engine.elapsedTime * 4.0;
    }
  }

  private syncObstacles3D(engine: AgberoGameEngine) {
    for (const item of this.obstaclePool) {
      item.inUse = false;
      item.group.visible = false;
    }
    if (this.camera.position.z < 4.5) {
      // In close-up 3D Loadout Lobby showcase mode, keep foreground clear so no vehicle occludes the bike!
      return;
    }

    for (const obs of engine.obstacles) {
      const pooled = this.acquireObstacleMesh(obs.type);
      const pos = this.toWorld3D(obs.x, obs.y, engine);

      // Smooth Horizon Emergence: vehicles far out near -88m (-1480px) crest smoothly up from the distant horizon
      // instead of ever popping onto the screen!
      const emergeFrac = Math.min(1, Math.max(0.01, (94 - pos.distAhead) / 14));
      pooled.group.position.set(pos.x, pos.y - (1 - emergeFrac) * 0.6, pos.z);
      pooled.group.scale.setScalar(emergeFrac);
      pooled.group.visible = pos.distAhead < 95;

      // Subtle yaw alignment with curved 3D highway + lane-switching swerve angle
      let swerveYaw = -Math.atan(pos.curveSlopeX);
      let swerveRoll = 0;
      if (obs.isSwitchingLane) {
        const targetX = LANE_CENTERS[obs.targetLane];
        const norm = (targetX - obs.x) / LANE_WIDTH;
        swerveYaw -= norm * 0.22;
        swerveRoll = -norm * 0.08;
      }
      pooled.group.rotation.set(0, swerveYaw, swerveRoll);

      // Amber turn-signal blinkers on lane-switching Danfo buses
      if (pooled.blinkerLeft && pooled.blinkerRight) {
        const blinkOn =
          (obs.blinkerTimer > 0 || obs.isSwitchingLane) &&
          obs.laneSwitchDirection !== 0 &&
          Math.floor(engine.elapsedTime * 14) % 2 === 0;
        pooled.blinkerLeft.visible = blinkOn && obs.laneSwitchDirection < 0;
        pooled.blinkerRight.visible = blinkOn && obs.laneSwitchDirection > 0;
      }
    }
  }

  private syncCollectiblesAndPowerUps3D(engine: AgberoGameEngine) {
    for (const c of this.collectiblePool) {
      c.inUse = false;
      c.group.visible = false;
    }
    for (const item of engine.collectibles) {
      let entry = this.collectiblePool.find((p) => !p.inUse && p.type === item.type);
      if (!entry) {
        entry = {
          group: this.createCollectibleMesh3D(item.type),
          type: item.type,
          inUse: true,
        };
        this.scene.add(entry.group);
        this.collectiblePool.push(entry);
      }
      entry.inUse = true;
      entry.group.visible = true;
      const pos = this.toWorld3D(item.x, item.y, engine);
      const hover = 0.52 + Math.sin(item.spinPhase) * 0.12;
      entry.group.position.set(pos.x, pos.y + hover, pos.z);
      entry.group.rotation.y = item.spinPhase * 0.85;
    }

    for (const p of this.powerUpPool) {
      p.inUse = false;
      p.group.visible = false;
    }
    for (const pu of engine.powerUps) {
      let entry = this.powerUpPool.find((p) => !p.inUse);
      if (!entry) {
        entry = this.createPowerUpMesh3D();
        this.scene.add(entry.group);
        this.powerUpPool.push(entry);
      }
      entry.inUse = true;
      entry.group.visible = true;
      const pos = this.toWorld3D(LANE_CENTERS[pu.lane], pu.y, engine);
      entry.group.position.set(pos.x, pos.y + 0.78, pos.z);
      entry.group.rotation.y = engine.elapsedTime * 2.6;

      const colorHex =
        pu.type === 'BOOSTER' ? '#00F5D4' : pu.type === 'MAGNET' ? '#A855F7' : '#38BDF8';
      entry.ringMat.color.set(colorHex);
      entry.ringMat.emissive.set(colorHex);
      entry.coreMat.emissive.set(pu.type === 'BOOSTER' ? '#FF2E2E' : '#FFCC00');
    }
  }

  private syncHazardsAndGantries3D(engine: AgberoGameEngine) {
    for (const h of this.hazardPool) {
      h.inUse = false;
      h.group.visible = false;
    }
    for (const haz of engine.hazards) {
      let entry = this.hazardPool.find((p) => !p.inUse && p.type === haz.type);
      if (!entry) {
        entry = {
          group: this.createHazardMesh3D(haz.type),
          type: haz.type,
          inUse: true,
        };
        this.scene.add(entry.group);
        this.hazardPool.push(entry);
      }
      entry.inUse = true;
      entry.group.visible = true;
      const pos = this.toWorld3D(LANE_CENTERS[haz.lane], haz.y, engine);
      entry.group.position.set(pos.x, pos.y + 0.025, pos.z);
    }

    for (const g of this.gantryPool) {
      g.inUse = false;
      g.group.visible = false;
    }
    for (const lm of engine.landmarks) {
      let entry = this.gantryPool.find((p) => !p.inUse);
      if (!entry) {
        entry = this.createHighwayGantry3D();
        this.scene.add(entry.group);
        this.gantryPool.push(entry);
      }
      entry.inUse = true;
      entry.group.visible = true;
      if (entry.lastTitle !== lm.title) {
        entry.lastTitle = lm.title;
        entry.signMat.map = this.createSignboardTexture(lm.title);
        entry.signMat.needsUpdate = true;
      }
      const pos = this.toWorld3D(ROAD_CENTER_X, lm.y, engine);
      entry.group.position.set(pos.x, pos.y, pos.z);
    }
  }

  private syncBossAndVip3D(engine: AgberoGameEngine) {
    // Oga Siren VIP Convoy
    if (engine.vipConvoy.active) {
      const laneX = LANE_CENTERS[engine.vipConvoy.lane];
      const isRed = Math.floor(engine.vipConvoy.sirenPhase) % 2 === 0;
      if (engine.vipConvoy.warningTimer > 0) {
        this.vipWarningStrip.visible = true;
        this.vipSuvGroup.visible = false;
        const pWarn = this.toWorld3D(laneX, 200, engine);
        this.vipWarningStrip.position.set(pWarn.x, pWarn.y + 0.04, -35);
        (this.vipWarningStrip.material as THREE.MeshBasicMaterial).color.set(
          isRed ? '#FF2E2E' : '#2563EB'
        );
      } else {
        this.vipWarningStrip.visible = false;
        this.vipSuvGroup.visible = true;
        const pVip = this.toWorld3D(laneX, engine.vipConvoy.y, engine);
        this.vipSuvGroup.position.set(pVip.x, pVip.y, pVip.z);
        (this.vipSirenRed.material as THREE.MeshBasicMaterial).color.set(
          isRed ? '#FF2E2E' : '#1E293B'
        );
        (this.vipSirenBlue.material as THREE.MeshBasicMaterial).color.set(
          isRed ? '#1E293B' : '#3B82F6'
        );
        this.vipSirenLight.color.set(isRed ? '#FF2E2E' : '#3B82F6');
      }
    } else {
      this.vipSuvGroup.visible = false;
      this.vipWarningStrip.visible = false;
    }

    // Agbero Chairman Boss King Danfo
    if (engine.bossDanfo.active) {
      this.bossDanfoGroup.visible = true;
      const pBoss = this.toWorld3D(engine.bossDanfo.x, engine.bossDanfo.y, engine);
      this.bossDanfoGroup.position.set(pBoss.x, pBoss.y, pBoss.z);
      this.bossDanfoGroup.rotation.y = -Math.atan(pBoss.curveSlopeX);
    } else {
      this.bossDanfoGroup.visible = false;
    }

    // Agbero Horn Shockwave Ring
    if (engine.hornShockwaveAlpha > 0) {
      this.hornWaveMesh.visible = true;
      const pWave = this.toWorld3D(engine.player.x, engine.player.y - 25, engine);
      this.hornWaveMesh.position.set(pWave.x, pWave.y + 0.45, pWave.z);
      const s = Math.max(0.5, engine.hornShockwaveRadius * WORLD_SCALE * 1.4);
      this.hornWaveMesh.scale.set(s, s, s);
      (this.hornWaveMesh.material as THREE.MeshBasicMaterial).opacity =
        engine.hornShockwaveAlpha;
    } else {
      this.hornWaveMesh.visible = false;
    }
  }

  private syncParticlesAndRain3D(engine: AgberoGameEngine) {
    const count = Math.min(180, engine.exhaustParticles.length);
    this.particleMesh.count = count;
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const p = engine.exhaustParticles[i];
      const pos = this.toWorld3D(p.x, p.y, engine);
      const lifeRatio = 1 - p.life / p.maxLife;
      const scale = Math.max(0.15, p.radius * 0.08 * lifeRatio);
      this.dummyMatrix.position.set(pos.x, pos.y + 0.36 + p.life * 0.9, pos.z);
      this.dummyMatrix.scale.set(scale, scale, scale);
      this.dummyMatrix.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummyMatrix.matrix);
      tmpColor.set(p.color);
      this.particleMesh.setColorAt(i, tmpColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Stage 3 Monsoon 3D Rain Streaks
    this.rainLines.visible = engine.stageIndex >= 3;
    if (this.rainLines.visible) {
      this.rainLines.position.x = this.camera.position.x;
      const rainAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rainAttr.count; i += 2) {
        let y = rainAttr.getY(i) - 0.55;
        if (y < 0) y = 16;
        rainAttr.setY(i, y);
        rainAttr.setY(i + 1, y - 0.85);
      }
      rainAttr.needsUpdate = true;
    }
  }

  // ============================================================================
  // 3D PBR VEHICLE & MOTORCYCLE MESH BUILDERS
  // ============================================================================

  private buildPlayerMotorcycle3D(): THREE.Group {
    const root = new THREE.Group();
    this.bikeProceduralSubgroup = new THREE.Group();
    root.add(this.bikeProceduralSubgroup);

    // Photorealistic Alpha-Cutout Okada & Rider 3D Rear-Chase Plane (casts real directional shadows & reacts to PBR lights!)
    const photoMat = new THREE.MeshStandardMaterial({
      map: this.bikePhotoTex,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.42,
      metalness: 0.18,
      side: THREE.DoubleSide,
    });
    this.bikePhotoCardMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.25), photoMat);
    this.bikePhotoCardMesh.position.set(0, 1.02, 0.36);
    this.bikePhotoCardMesh.castShadow = true;
    this.bikePhotoCardMesh.receiveShadow = true;
    this.bikePhotoCardMesh.visible = Boolean(this.bikePhotoTex);
    root.add(this.bikePhotoCardMesh);

    // Real 3D Spinning Rear Motorcycle Tire planted flush on the asphalt (y = 0) with deep chevron treads!
    const tireTreadTex = this.createMotorcycleTireTreadTexture();
    const tireTreadMat = new THREE.MeshStandardMaterial({
      map: tireTreadTex,
      bumpMap: tireTreadTex,
      bumpScale: 0.045,
      roughness: 0.82,
      metalness: 0.08,
    });
    const tireSideMat = new THREE.MeshStandardMaterial({
      color: '#111115',
      roughness: 0.88,
      metalness: 0.06,
    });
    const photoTireGeo = new THREE.CylinderGeometry(0.295, 0.295, 0.26, 22, 1);
    photoTireGeo.rotateZ(Math.PI / 2);
    this.photoRearTireMesh = new THREE.Mesh(photoTireGeo, [
      tireTreadMat,
      tireSideMat,
      tireSideMat,
    ]);
    // Grounded flush at y = 0.295 (bottom touches y = 0.00 asphalt!), aligned directly under the rear fender
    this.photoRearTireMesh.position.set(0, 0.295, 0.41);
    this.photoRearTireMesh.castShadow = true;
    this.photoRearTireMesh.receiveShadow = true;
    this.photoRearTireMesh.visible = Boolean(this.bikePhotoTex);
    root.add(this.photoRearTireMesh);

    // Subtle dark contact ground shadow oval directly under the tire contact patch so it never floats
    const contactGeo = new THREE.CircleGeometry(0.62, 20);
    contactGeo.rotateX(-Math.PI / 2);
    const contactShadow = new THREE.Mesh(
      contactGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    contactShadow.scale.set(0.75, 1, 1.55);
    contactShadow.position.set(0, 0.015, 0.34);
    root.add(contactShadow);

    const rubberMat = new THREE.MeshStandardMaterial({
      color: '#14131A',
      roughness: 0.85,
      metalness: 0.08,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.16,
      metalness: 0.92,
    });
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: '#181820',
      roughness: 0.45,
      metalness: 0.65,
    });

    // 1. Fat Rear & Front 3D Tires with Alloy Rim Hubs (Hidden once photorealistic sprite finishes loading)
    const wheelGeoRotated = this.wheelGeo.clone();
    wheelGeoRotated.rotateZ(Math.PI / 2);

    this.rearWheelMesh = new THREE.Mesh(wheelGeoRotated, rubberMat);
    this.rearWheelMesh.position.set(0, 0.36, 0.72);
    this.rearWheelMesh.castShadow = true;
    const rearHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.26, 12).rotateZ(Math.PI / 2),
      chromeMat
    );
    this.rearWheelMesh.add(rearHub);
    this.bikeProceduralSubgroup.add(this.rearWheelMesh);

    this.frontWheelMesh = new THREE.Mesh(wheelGeoRotated, rubberMat);
    this.frontWheelMesh.position.set(0, 0.36, -0.78);
    this.frontWheelMesh.scale.set(0.82, 1, 1);
    this.frontWheelMesh.castShadow = true;
    this.bikeProceduralSubgroup.add(this.frontWheelMesh);

    // 2. Swingarm, Engine Block & Twin Chrome Exhaust Mufflers
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 1.15), darkFrameMat);
    chassis.position.set(0, 0.52, -0.04);
    chassis.castShadow = true;
    this.bikeProceduralSubgroup.add(chassis);

    const flameGeo = new THREE.ConeGeometry(0.11, 0.85, 10);
    flameGeo.rotateX(Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: '#00F5D4',
      transparent: true,
      opacity: 0.88,
    });

    for (const side of [-1, 1]) {
      const exhaust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.08, 0.72, 12).rotateX(Math.PI / 2),
        chromeMat
      );
      exhaust.position.set(side * 0.24, 0.44, 0.56);
      exhaust.castShadow = true;
      this.bikeProceduralSubgroup.add(exhaust);

      // Coil suspension spring
      const shock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8),
        this.skinAccentMat
      );
      shock.position.set(side * 0.17, 0.58, 0.52);
      shock.rotation.x = -0.28;
      this.bikeProceduralSubgroup.add(shock);

      // Nitro flames stay on `root` so they blast out of the photorealistic twin exhausts too!
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(side * 0.21, 0.43, 0.92);
      flame.visible = false;
      root.add(flame);
      if (side < 0) this.flameLeftMesh = flame;
      else this.flameRightMesh = flame;
    }

    // 3. Sculpted Okada Fuel Tank, Front Forks, Wide Handlebars & Mirrors
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.58), this.skinPrimaryMat);
    tank.position.set(0, 0.86, -0.26);
    tank.castShadow = true;
    this.bikeProceduralSubgroup.add(tank);

    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.96, 10).rotateZ(Math.PI / 2),
      chromeMat
    );
    handlebar.position.set(0, 1.08, -0.58);
    this.bikeProceduralSubgroup.add(handlebar);

    // Digital Speedo Cluster
    const speedo = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.08, 0.06),
      new THREE.MeshBasicMaterial({ color: '#00F5D4' })
    );
    speedo.position.set(0, 1.13, -0.62);
    this.bikeProceduralSubgroup.add(speedo);

    // Side Mirrors
    const mirrorGlassMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.05,
      metalness: 0.95,
    });
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.03), mirrorGlassMat);
      mirror.position.set(side * 0.48, 1.2, -0.58);
      this.bikeProceduralSubgroup.add(mirror);
    }

    // 4. 3D "EXPRESS" Dispatch Courier Box on Rear Rack + Curved Rear Mudguard + Reactive LED Brake Light
    const fender = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.41, 0.28, 12, 1, true, Math.PI * 0.15, Math.PI * 0.7).rotateZ(Math.PI / 2),
      this.skinPrimaryMat
    );
    fender.position.set(0, 0.38, 0.72);
    this.bikeProceduralSubgroup.add(fender);

    const boxGroup = new THREE.Group();
    boxGroup.position.set(0, 0.94, 0.54);
    const cargoBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.44, 0.5),
      this.skinPrimaryMat
    );
    cargoBox.castShadow = true;
    boxGroup.add(cargoBox);

    const boxLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.67, 0.08, 0.53),
      darkFrameMat
    );
    boxLid.position.y = 0.22;
    boxGroup.add(boxLid);

    const expressDecal = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.22, 0.03),
      new THREE.MeshBasicMaterial({ map: this.createExpressBadgeTexture() })
    );
    expressDecal.position.set(0, -0.02, 0.26);
    boxGroup.add(expressDecal);
    this.bikeProceduralSubgroup.add(boxGroup);

    // Reactive Glowing LED Brake Tail-Light Bar + Real Brake PointLight + Lagos License Plate
    this.bikeTailLightMat = new THREE.MeshBasicMaterial({ color: '#B91C1C' });
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.09, 0.06),
      this.bikeTailLightMat
    );
    tailLight.position.set(0, 0.67, 0.78);
    this.bikeProceduralSubgroup.add(tailLight);

    this.bikeBrakeLight = new THREE.PointLight('#FF1A1A', 1.1, 6);
    this.bikeBrakeLight.position.set(0, 0.72, 0.85);
    root.add(this.bikeBrakeLight);

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.12, 0.02),
      new THREE.MeshBasicMaterial({ color: '#F8FAFC' })
    );
    plate.position.set(0, 0.54, 0.81);
    plate.rotation.x = -0.18;
    this.bikeProceduralSubgroup.add(plate);

    // 5. Articulated 3D Agbero Rider (Legs + Independent Leaning Upper Body, Vest, Arms, Glossy Visor Helmet)
    const denimMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85 });
    const bootMat = new THREE.MeshStandardMaterial({ color: '#0F0E14', roughness: 0.7 });
    const vestMat = new THREE.MeshStandardMaterial({
      map: this.createAgberoVestTexture(),
      roughness: 0.55,
      metalness: 0.08,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: '#17171F', roughness: 0.65 });

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.22), denimMat);
      leg.position.set(side * 0.26, 0.78, -0.08);
      leg.rotation.x = 0.32;
      this.bikeProceduralSubgroup.add(leg);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.28), bootMat);
      boot.position.set(side * 0.28, 0.48, -0.04);
      this.bikeProceduralSubgroup.add(boot);
    }

    // Rider Upper Body Pivot (Leans smoothly into turns & shifts weight when braking!)
    this.riderUpperBody = new THREE.Group();
    this.riderUpperBody.position.set(0, 1.0, 0.12);
    this.riderUpperBody.rotation.x = -0.26;
    this.bikeProceduralSubgroup.add(this.riderUpperBody);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.3), vestMat);
    torso.position.set(0, 0.28, -0.04);
    torso.castShadow = true;
    this.riderUpperBody.add(torso);

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), sleeveMat);
      shoulder.position.set(side * 0.28, 0.48, -0.05);
      this.riderUpperBody.add(shoulder);

      const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.055, 0.62, 8),
        sleeveMat
      );
      arm.position.set(side * 0.32, 0.3, -0.32);
      arm.rotation.x = Math.PI / 2.35;
      arm.rotation.z = side * 0.18;
      this.riderUpperBody.add(arm);
    }

    // Glossy Spherical 3D Crash Helmet with Center Racing Stripe & Smoked Visor
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 22, 18),
      this.skinSecondaryMat
    );
    helmet.position.set(0, 0.7, -0.08);
    helmet.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.38, 0.49),
      this.skinAccentMat
    );
    helmet.add(stripe);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.245, 0.245, 0.12, 14, 1, true, Math.PI * 0.65, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: '#090D16', roughness: 0.1, metalness: 0.9 })
    );
    visor.position.set(0, 0.02, 0);
    helmet.add(visor);
    this.riderUpperBody.add(helmet);

    // Fluttering Red Scarf
    this.scarfMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.46),
      new THREE.MeshStandardMaterial({
        color: '#FF2E2E',
        side: THREE.DoubleSide,
        roughness: 0.6,
      })
    );
    this.scarfMesh.position.set(-0.08, 0.52, 0.15);
    this.riderUpperBody.add(this.scarfMesh);

    // 6. Power-Up 3D FX: Sleek Fresnel-Rim Energy Shield (crystal clear center — zero wireframe clutter!)
    const shieldMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color('#38BDF8') },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float fresnel = pow(1.0 - max(0.0, dot(vNormal, vViewDir)), 3.2);
          float alpha = fresnel * 0.62;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.shieldSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 24, 18),
      shieldMat
    );
    // Crisp glowing ground ring around the bike reinforcing active shield cleanly
    const shieldRingGeo = new THREE.RingGeometry(1.06, 1.22, 32);
    shieldRingGeo.rotateX(-Math.PI / 2);
    const shieldRing = new THREE.Mesh(
      shieldRingGeo,
      new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    shieldRing.position.y = -0.89;
    this.shieldSphereMesh.add(shieldRing);
    this.shieldSphereMesh.position.set(0, 0.95, 0.15);
    this.shieldSphereMesh.visible = false;
    root.add(this.shieldSphereMesh);

    const ringGeo = new THREE.RingGeometry(1.15, 1.32, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.magnetRingMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#A855F7',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      })
    );
    this.magnetRingMesh.position.y = 0.06;
    this.magnetRingMesh.visible = false;
    root.add(this.magnetRingMesh);

    const wRingGeo = new THREE.RingGeometry(0.85, 1.02, 28);
    wRingGeo.rotateX(-Math.PI / 2);
    this.wheelieRingMesh = new THREE.Mesh(
      wRingGeo,
      new THREE.MeshBasicMaterial({
        color: '#FFCC00',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.wheelieRingMesh.position.set(0, 0.05, 0.55);
    this.wheelieRingMesh.visible = false;
    root.add(this.wheelieRingMesh);

    return root;
  }

  private acquireObstacleMesh(type: ObstacleType): PooledObstacleMesh {
    const free = this.obstaclePool.find((o) => !o.inUse && o.type === type);
    if (free) {
      free.inUse = true;
      return free;
    }

    let created: PooledObstacleMesh;
    const glbSlotMap: Partial<Record<ObstacleType, ModelSlotId>> = {
      DANFO: 'danfo',
      KEKE: 'keke',
      BRT: 'brt',
      TAXI: 'taxi',
    };
    const glbSlot = glbSlotMap[type];
    if (glbSlot && this.modelLoader.hasModel(glbSlot)) {
      const glbClone = this.modelLoader.cloneModel(glbSlot);
      if (glbClone) {
        const grp = new THREE.Group();
        grp.add(glbClone);
        created = { group: grp, type, inUse: true };
        this.scene.add(created.group);
        this.obstaclePool.push(created);
        return created;
      }
    }

    if (type === 'DANFO') {
      created = this.buildDanfoBus3D();
    } else if (type === 'BRT') {
      created = this.buildBrtBus3D();
    } else if (type === 'TAXI') {
      created = this.buildLagosTaxi3D();
    } else if (type === 'KEKE') {
      created = this.buildKekeNapep3D();
    } else {
      created = this.buildLasgBarricade3D();
    }
    created.inUse = true;
    this.scene.add(created.group);
    this.obstaclePool.push(created);
    return created;
  }

  /**
   * Sculpted Volkswagen T3 Danfo 3D Body Geometry:
   * Subdivided BoxGeometry whose vertices are organically contoured into the real VW T3 silhouette:
   * - Tapered upper greenhouse above the beltline ("tumblehome" inward window slant)
   * - Smoothly arched/crowned roof dome along X and Z
   * - Sloped aerodynamic front windshield nose (-Z) & slight rear upper window rake (+Z)
   * - Tucked lower rocker panels below the bumper line
   */
  private createSculptedDanfoBodyGeometry(w: number, h: number, len: number): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(w, h, len, 8, 10, 12);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const hw = w / 2;
    const hh = h / 2;
    const hLen = len / 2;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const ny = vy / hh; // -1 (bottom) to +1 (roof)
      const nx = vx / hw; // -1 (left) to +1 (right)
      const nz = vz / hLen; // -1 (front nose) to +1 (rear doors)

      // 1. Upper window greenhouse inward taper (above beltline ny > 0.05)
      if (ny > 0.05) {
        const u = (ny - 0.05) / 0.95;
        const sideTaper = 1.0 - 0.14 * Math.pow(u, 1.35);
        vx *= sideTaper;

        // Slight rear window rake & pronounced sloped front VW T3 windshield nose
        if (nz > 0.25) {
          vz -= 0.14 * Math.pow(u, 1.3) * ((nz - 0.25) / 0.75);
        } else if (nz < -0.2) {
          vz += 0.48 * Math.pow(u, 1.15) * ((-nz - 0.2) / 0.8);
        }
      }

      // 2. Lower rocker tuck under bumper
      if (ny < -0.68) {
        const b = (-ny - 0.68) / 0.32;
        vx *= 1.0 - 0.08 * b;
      }

      // 3. Rounded lateral & longitudinal VW roof crown
      if (ny > 0.72) {
        const crownFactor = (ny - 0.72) / 0.28;
        vy += 0.11 * crownFactor * (1.0 - nx * nx) * (1.0 - 0.3 * nz * nz);
      }

      // 4. Soft corner rounding at the 4 vertical bus pillars (prevents harsh 90-degree box edges!)
      const cornerRound = Math.pow(Math.abs(nx), 3) * Math.pow(Math.abs(nz), 3);
      vx *= 1.0 - 0.07 * cornerRound;

      pos.setXYZ(i, vx, vy, vz);
    }

    geo.computeVertexNormals();
    return geo;
  }

  private buildDanfoBus3D(): PooledObstacleMesh {
    const group = new THREE.Group();
    const w = 2.14;
    const h = 2.22;
    const len = 4.24;

    const sideMat = new THREE.MeshStandardMaterial({
      map: this.danfoSideTex,
      roughness: 0.36,
      metalness: 0.24,
    });
    sideMat.name = 'danfoSideMat';

    const roofMat = new THREE.MeshStandardMaterial({
      color: '#DDA329',
      roughness: 0.48,
      metalness: 0.22,
    });
    const rearMat = new THREE.MeshStandardMaterial({
      map: this.danfoRearTex,
      transparent: true,
      alphaTest: 0.25,
      roughness: 0.38,
      metalness: 0.24,
    });
    rearMat.name = 'danfoRearMat';
    const darkUnderMat = new THREE.MeshStandardMaterial({ color: '#0F0E14', roughness: 0.9 });

    // Sculpted, Curved 3D VW T3 Danfo Body (Zero blocky square side walls!)
    const bodyGeo = this.createSculptedDanfoBodyGeometry(w, h, len);
    const bodyMesh = new THREE.Mesh(bodyGeo, [
      sideMat,
      sideMat,
      roofMat,
      darkUnderMat,
      rearMat,
      sideMat,
    ]);
    bodyMesh.position.set(0, h / 2 + 0.3, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Protruding 3D Wrap-Around Steel Bumpers & Side Mirrors for authentic depth silhouette
    const bumperMat = new THREE.MeshStandardMaterial({
      color: '#222129',
      roughness: 0.65,
      metalness: 0.55,
    });
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.17, 0.2), bumperMat);
    rearBumper.position.set(0, 0.45, len / 2 - 0.02);
    group.add(rearBumper);

    // Authentic Lagos Danfo Roof Rack loaded with "Ghana-Must-Go" bags, blue water drum & cartons!
    const danfoIdx = this.danfoPoolCount++;
    if (danfoIdx % 4 !== 3) {
      group.add(this.buildDanfoRoofRack3D(w, h, len, danfoIdx));
    }

    for (const sx of [-1, 1]) {
      // Flared 3D Wheel Arch Lips along the side body
      for (const sz of [-len * 0.31, len * 0.31]) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(0.39, 0.045, 8, 14, Math.PI),
          bumperMat
        );
        arch.rotation.y = Math.PI / 2;
        arch.position.set(sx * (w * 0.48), 0.38, sz);
        group.add(arch);
      }

      // Front Door Side-View Mirrors sticking out on stalks
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.12), bumperMat);
      mirror.position.set(sx * (w * 0.51), 1.56, -len * 0.34);
      group.add(mirror);
    }

    // Soft dark ambient occlusion contact shadow directly underneath the bus chassis
    const aoGeo = new THREE.PlaneGeometry(w * 1.12, len * 1.08);
    aoGeo.rotateX(-Math.PI / 2);
    const aoShadow = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    aoShadow.position.set(0, 0.032, 0);
    group.add(aoShadow);

    // 4 Real 3D Rubber Wheels with Steel Hubs
    const wheelGeo = this.wheelGeo.clone();
    wheelGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#121117', roughness: 0.88 });
    const hubMat = new THREE.MeshStandardMaterial({ color: '#64748B', metalness: 0.7, roughness: 0.4 });
    for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
      for (const sz of [-len * 0.31, len * 0.31]) {
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.position.set(sx, 0.36, sz);
        wheel.castShadow = true;
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17, 0.17, 0.26, 10).rotateZ(Math.PI / 2),
          hubMat
        );
        wheel.add(hub);
        group.add(wheel);
      }
    }

    // Subtle glowing emissive brake light accents positioned cleanly clear of rear panel
    const brakeMat = new THREE.MeshBasicMaterial({
      color: '#FF2A2A',
      transparent: true,
      opacity: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (const sx of [-w * 0.33, w * 0.33]) {
      const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), brakeMat);
      tail.position.set(sx, 0.82, len / 2 + 0.05);
      group.add(tail);
    }

    const blinkGeo = new THREE.SphereGeometry(0.15, 12, 10);
    const blinkMat = new THREE.MeshBasicMaterial({ color: '#FF9500' });
    const blinkerLeft = new THREE.Mesh(blinkGeo, blinkMat);
    blinkerLeft.position.set(-w / 2 - 0.06, 0.9, len / 2 - 0.08);
    blinkerLeft.visible = false;
    const blinkerRight = new THREE.Mesh(blinkGeo, blinkMat);
    blinkerRight.position.set(w / 2 + 0.06, 0.9, len / 2 - 0.08);
    blinkerRight.visible = false;
    group.add(blinkerLeft, blinkerRight);

    return { group, type: 'DANFO', inUse: true, blinkerLeft, blinkerRight };
  }

  /**
   * Lagos Blue BRT Corridor Bus (Sleek LAMATA Sky-Blue & White long-wheelbase transit bus)
   */
  private buildBrtBus3D(): PooledObstacleMesh {
    const group = new THREE.Group();
    const w = 2.26;
    const h = 2.82;
    const len = 5.65;

    const sideMat = new THREE.MeshStandardMaterial({
      map: this.createBrtSideTexture(),
      roughness: 0.3,
      metalness: 0.25,
    });
    const rearMat = new THREE.MeshStandardMaterial({
      map: this.createBrtRearTexture(),
      roughness: 0.32,
      metalness: 0.25,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.45,
      metalness: 0.15,
    });
    const darkUnderMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.9 });

    const bodyGeo = this.createSculptedDanfoBodyGeometry(w, h, len);
    const bodyMesh = new THREE.Mesh(bodyGeo, [
      sideMat,
      sideMat,
      roofMat,
      darkUnderMat,
      rearMat,
      sideMat,
    ]);
    bodyMesh.position.set(0, h / 2 + 0.34, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Rooftop Twin White AC Pods (Signature Lagos BRT silhouette!)
    const acPodMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.4 });
    for (const sz of [-1.1, 0.95]) {
      const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.26, 1.35), acPodMat);
      acPod.position.set(0, h + 0.42, sz);
      group.add(acPod);
    }

    // Contact shadow + 4 heavy transit tires
    const aoGeo = new THREE.PlaneGeometry(w * 1.12, len * 1.06);
    aoGeo.rotateX(-Math.PI / 2);
    const aoShadow = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.64,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    aoShadow.position.set(0, 0.032, 0);
    group.add(aoShadow);

    const wheelGeo = this.wheelGeo.clone();
    wheelGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111116', roughness: 0.88 });
    for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
      for (const sz of [-len * 0.34, len * 0.32]) {
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.scale.set(1.15, 1.15, 1.15);
        wheel.position.set(sx, 0.41, sz);
        group.add(wheel);
      }
    }

    // Vertical Red LED BRT Brake Strips
    const tailMat = new THREE.MeshBasicMaterial({
      color: '#FF2A2A',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (const sx of [-w * 0.38, w * 0.38]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.06), tailMat);
      strip.position.set(sx, 1.05, len / 2 + 0.02);
      group.add(strip);
    }

    return { group, type: 'BRT', inUse: true };
  }

  /**
   * Classic Lagos Yellow-with-Black-Stripe Cab Sedan ("LAGOS CAB")
   */
  private buildLagosTaxi3D(): PooledObstacleMesh {
    const group = new THREE.Group();
    const w = 1.94;
    const len = 3.75;

    const yellowPaint = new THREE.MeshStandardMaterial({
      color: '#F5C400',
      roughness: 0.32,
      metalness: 0.25,
    });
    const blackStripe = new THREE.MeshStandardMaterial({
      color: '#111116',
      roughness: 0.5,
      metalness: 0.2,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.12,
      metalness: 0.85,
    });
    const rearMat = new THREE.MeshStandardMaterial({
      map: this.createLagosTaxiRearTexture(),
      roughness: 0.35,
      metalness: 0.2,
    });

    // Lower Sedan Body (hood + doors + trunk)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, len), [
      yellowPaint,
      yellowPaint,
      yellowPaint,
      blackStripe,
      rearMat,
      yellowPaint,
    ]);
    lower.position.set(0, 0.66, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);

    // Classic Lagos Cab Black Horizontal Waist Stripes on Both Sides
    for (const sx of [-w / 2 - 0.015, w / 2 + 0.015]) {
      const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, len * 0.96), blackStripe);
      stripe1.position.set(sx, 0.76, 0);
      const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, len * 0.96), blackStripe);
      stripe2.position.set(sx, 0.58, 0);
      group.add(stripe1, stripe2);
    }

    // Sloped Sedan Greenhouse Cabin + Rear Windshield
    const cabin = new THREE.Mesh(
      this.createSculptedDanfoBodyGeometry(w * 0.86, 0.64, len * 0.54),
      [glassMat, glassMat, yellowPaint, blackStripe, glassMat, glassMat]
    );
    cabin.position.set(0, 1.3, 0.08);
    cabin.castShadow = true;
    group.add(cabin);

    // Illuminated Yellow "TAXI" Roof Beacon
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.16, 0.22),
      new THREE.MeshBasicMaterial({ color: '#FEF08A' })
    );
    taxiSign.position.set(0, 1.69, -0.05);
    group.add(taxiSign);

    // Contact shadow + 4 wheels
    const aoGeo = new THREE.PlaneGeometry(w * 1.12, len * 1.06);
    aoGeo.rotateX(-Math.PI / 2);
    const aoShadow = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    aoShadow.position.set(0, 0.032, 0);
    group.add(aoShadow);

    const wheelGeo = this.wheelGeo.clone();
    wheelGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111116', roughness: 0.88 });
    for (const sx of [-w / 2 + 0.08, w / 2 - 0.08]) {
      for (const sz of [-len * 0.31, len * 0.31]) {
        const wheel = new THREE.Mesh(wheelGeo, tireMat);
        wheel.scale.set(0.85, 0.85, 0.85);
        wheel.position.set(sx, 0.31, sz);
        group.add(wheel);
      }
    }

    return { group, type: 'TAXI', inUse: true };
  }

  private createBrtSideTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    // Crisp White upper + Iconic LAMATA Sky-Blue lower body
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, 128, 512, 128);
    ctx.fillStyle = '#0369A1';
    ctx.fillRect(0, 210, 512, 46);
    // Panoramic tinted windows
    ctx.fillStyle = '#0F172A';
    for (let x = 22; x < 480; x += 78) {
      ctx.fillRect(x, 26, 64, 84);
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LAGOS BRT • LAMATA', 256, 178);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBrtRearTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 256, 140);
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, 140, 256, 180);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(26, 26, 204, 86);
    ctx.fillStyle = '#FACC15';
    ctx.font = '900 24px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LAGOS BRT', 128, 178);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px sans-serif';
    ctx.fillText('MILE 12 — CMS', 128, 212);
    ctx.fillStyle = '#111116';
    ctx.fillRect(0, 276, 256, 44);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createLagosTaxiRearTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#F5C400';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#111116';
    ctx.fillRect(0, 38, 256, 16);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(14, 18, 48, 26);
    ctx.fillRect(194, 18, 48, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(88, 66, 80, 26);
    ctx.fillStyle = '#0F172A';
    ctx.font = '900 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LAGOS CAB', 128, 84);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, 102, 256, 26);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private initFootbridgeAndDropZone() {
    // 1. Iconic Ojuelegba / Oshodi Concrete Pedestrian Footbridge (with 5 Walking Commuters!)
    this.footbridgeGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.85 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.6 });
    const deckW = ROAD_WIDTH * WORLD_SCALE + 4.4; // Spans all 3 lanes + kerbs

    // Elevated Concrete Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.55, 2.6), concreteMat);
    deck.position.set(0, 5.45, 0);
    this.footbridgeGroup.add(deck);

    // Steel Handrails on Front & Back of Footbridge
    for (const rz of [-1.22, 1.22]) {
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.1, 0.08), railMat);
      topBar.position.set(0, 6.45, rz);
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.08, 0.06), railMat);
      midBar.position.set(0, 6.02, rz);
      this.footbridgeGroup.add(topBar, midBar);
    }

    // Twin Concrete Staircase Towers on Left & Right Sidewalks
    for (const sx of [-deckW / 2 + 0.6, deckW / 2 - 0.6]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.5, 6.5, 2.8), concreteMat);
      tower.position.set(sx, 3.25, 0);
      this.footbridgeGroup.add(tower);
    }

    // Green Nigerian Highway Overhead Signboard Mounted on the Footbridge Face
    const bridgeSign = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.15, 0.16),
      new THREE.MeshStandardMaterial({
        map: this.createSignboardTexture('OJUELEGBA • YABA • CMS'),
        roughness: 0.4,
      })
    );
    bridgeSign.position.set(0, 5.55, 1.38);
    this.footbridgeGroup.add(bridgeSign);

    // 3 Realistic Commuters Walking Across the Top of the Pedestrian Footbridge
    const skinMat = new THREE.MeshStandardMaterial({ color: '#5A3420', roughness: 0.7 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85 });
    const walkerColors = ['#F8FAFC', '#FACC15', '#0D9488'];
    const dummyShared = {
      trayMats: [pantsMat],
      goodsMat: pantsMat,
      beretMat: pantsMat,
      barrowMat: pantsMat,
      sackMat: pantsMat,
    };
    for (let w = 0; w < 3; w++) {
      const rig = this.buildPedestrian3D(
        skinMat,
        new THREE.MeshStandardMaterial({ color: walkerColors[w], roughness: 0.7 }),
        pantsMat,
        'NONE',
        w,
        dummyShared
      );
      rig.mesh.position.set(-4.2 + w * 4.2, 5.72, (w % 2 === 0 ? -0.4 : 0.4));
      this.footbridgeGroup.add(rig.mesh);
      this.footbridgeWalkers.push({
        ...rig,
        dir: w % 2 === 0 ? 1 : -1,
        speed: 1.5 + (w % 3) * 0.45,
        phase: w * 1.4,
      });
    }
    this.scene.add(this.footbridgeGroup);

    // 2. Glowing 3D Pickup / Drop-Off Zone + Sculpted Waiting Sender/Customer NPC holding Parcel!
    this.dropZoneGroup = new THREE.Group();
    const zoneW = LANE_WIDTH * WORLD_SCALE * 0.94;
    this.dropZoneMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(zoneW, 6.6).rotateX(-Math.PI / 2),
      this.dropZoneMat
    );
    pad.position.y = 0.045;
    this.dropZoneGroup.add(pad);

    // Twin Vertical Glowing Beacon Pillars flanking the lane
    this.dropZonePillarMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (const sx of [-zoneW / 2, zoneW / 2]) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.22, 5.2, 8),
        this.dropZonePillarMat
      );
      beam.position.set(sx, 2.6, 0);
      this.dropZoneGroup.add(beam);
    }

    // Floating Rotating Overhead Waypoint Diamond Beacon
    this.dropZoneBeaconMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.58, 0),
      this.dropZonePillarMat
    );
    this.dropZoneBeaconMesh.position.set(0, 4.35, 0);
    this.dropZoneGroup.add(this.dropZoneBeaconMesh);

    // Sculpted 3D Dispatch Sender / Customer NPC standing right at the curb edge
    const npcSkinMat = new THREE.MeshStandardMaterial({ color: '#5A3420', roughness: 0.72 });
    const npcShirtMat = new THREE.MeshStandardMaterial({ color: '#0EA5E9', roughness: 0.65 });
    const npcPantsMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85 });
    const npcDummyShared = {
      trayMats: [npcShirtMat, npcShirtMat],
      goodsMat: npcShirtMat,
      beretMat: npcPantsMat,
      barrowMat: npcPantsMat,
      sackMat: npcPantsMat,
    };
    const npcRig = this.buildPedestrian3D(
      npcSkinMat,
      npcShirtMat,
      npcPantsMat,
      'NONE',
      2,
      npcDummyShared
    );
    this.dispatchNpcGroup = npcRig.mesh;
    this.dispatchNpcLeftArm = npcRig.leftArm;
    this.dispatchNpcRightArm = npcRig.rightArm;
    this.dispatchNpcGroup.scale.setScalar(1.22); // Crisp visibility from chase camera

    // 3D Express Parcel Box held by the Sender NPC during PICKUP phase
    const parcelBoxMat = new THREE.MeshStandardMaterial({ color: '#C68B59', roughness: 0.78 });
    const parcelTapeMat = new THREE.MeshStandardMaterial({ color: '#F5C400', roughness: 0.45 });
    this.dispatchParcelMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.34, 0.38),
      parcelBoxMat
    );
    const tapeBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.08, 0.4),
      parcelTapeMat
    );
    this.dispatchParcelMesh.add(tapeBand);
    this.dispatchParcelMesh.position.set(0, 1.06, 0.42);
    this.dispatchNpcGroup.add(this.dispatchParcelMesh);

    // Animated 3D Flying Parcel Box that arcs between NPC hands and the Rider's Express Box!
    this.flyingParcelMesh = this.dispatchParcelMesh.clone(true);
    this.flyingParcelMesh.visible = false;
    this.dropZoneGroup.add(this.flyingParcelMesh);

    this.dropZoneGroup.add(this.dispatchNpcGroup);
    this.dropZoneGroup.visible = false;
    this.scene.add(this.dropZoneGroup);
  }

  private syncFootbridgeAndDropZone(
    engine: AgberoGameEngine,
    safeDt: number,
    isLobbyShowcase: boolean
  ) {
    // 1. Scroll & Animate Overhead Lagos Pedestrian Footbridge every 1,750 logical units
    const period = 1750;
    const wrapped = (engine.roadScrollOffset + 650) % period;
    const logY = -1420 + wrapped;
    const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);
    this.footbridgeGroup.visible = !isLobbyShowcase && logY < 760;
    if (this.footbridgeGroup.visible) {
      this.footbridgeGroup.position.set(c.x, c.y, c.z);
      this.footbridgeGroup.rotation.y = -Math.atan(c.curveSlopeX);
      const emerge = logY < -1260 ? Math.max(0.01, (logY + 1420) / 160) : 1;
      this.footbridgeGroup.scale.setScalar(emerge);

      for (const w of this.footbridgeWalkers) {
        w.mesh.position.x += w.dir * w.speed * safeDt;
        if (w.mesh.position.x > 6.2) w.dir = -1;
        if (w.mesh.position.x < -6.2) w.dir = 1;
        w.mesh.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        const stride = Math.sin(this.animClock * 6.5 + w.phase) * 0.55;
        w.leftLeg.rotation.x = stride;
        w.rightLeg.rotation.x = -stride;
        w.leftArm.rotation.x = -stride * 0.7;
        w.rightArm.rotation.x = stride * 0.7;
      }
    }

    // 2. Sync Glowing 3D Pickup / Drop-Off Zone & Waiting Sender/Customer NPC!
    const isZonePhase =
      engine.mission.phase === 'PICKUP' || engine.mission.phase === 'DROPOFF';
    if (!isLobbyShowcase && isZonePhase && engine.mission.dropZoneY !== null) {
      const zPos = this.toWorld3D(
        LANE_CENTERS[engine.mission.targetLane],
        engine.mission.dropZoneY,
        engine
      );
      this.dropZoneGroup.visible = zPos.distAhead < 96;
      this.dropZoneGroup.position.set(zPos.x, zPos.y, zPos.z);
      this.dropZoneGroup.rotation.y = -Math.atan(zPos.curveSlopeX);

      const isPickup = engine.mission.phase === 'PICKUP';
      const zoneColor = isPickup ? '#38BDF8' : '#F5C400';
      this.dropZoneMat.color.set(zoneColor);
      this.dropZonePillarMat.color.set(zoneColor);
      this.dropZoneMat.opacity = 0.42 + 0.25 * Math.sin(this.animClock * 9);

      // Spin & bob overhead diamond waypoint beacon
      this.dropZoneBeaconMesh.rotation.y = this.animClock * 2.8;
      this.dropZoneBeaconMesh.position.y = 4.35 + Math.sin(this.animClock * 5) * 0.28;

      // Position Sender/Customer NPC on the outer curb edge facing the rider!
      const curbSide = engine.mission.targetLane === 0 ? -1 : 1;
      const interaction = engine.mission.interactionType;
      const p = engine.mission.interactionProgress;

      // During stop interaction, NPC steps closer toward the bike for the hand-off!
      const stepIn =
        interaction !== 'NONE'
          ? Math.sin(Math.min(1, p * 1.45) * Math.PI * 0.5) * 0.62
          : 0;
      const cheerHop =
        interaction === 'DROPOFF' && p > 0.72
          ? Math.abs(Math.sin((p - 0.72) * 28)) * 0.22
          : 0;

      this.dispatchNpcGroup.position.set(curbSide * (2.25 - stepIn), 0.08 + cheerHop, 0);
      this.dispatchNpcGroup.rotation.y = curbSide < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.flyingParcelMesh.visible = false;

      if (interaction === 'PICKUP') {
        // 0.00-0.22: Sender steps in holding parcel -> 0.22-0.78: Parcel arcs into Bike Box -> 0.78-1.0: Sender waves bye!
        if (p < 0.22) {
          this.dispatchParcelMesh.visible = true;
          this.dispatchNpcLeftArm.rotation.set(-1.35, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-1.35, 0, 0);
        } else if (p < 0.78) {
          this.dispatchParcelMesh.visible = false;
          this.flyingParcelMesh.visible = true;
          const t = (p - 0.22) / 0.56;
          const startX = curbSide * (1.85 - stepIn);
          const endX = 0;
          const arcY = 1.25 + Math.sin(t * Math.PI) * 0.78;
          this.flyingParcelMesh.position.set(
            startX + (endX - startX) * t,
            arcY,
            0.35 * t
          );
          this.flyingParcelMesh.rotation.set(t * 0.6, t * Math.PI * 2, 0);
          this.dispatchNpcLeftArm.rotation.set(-1.55 + t * 0.7, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-1.55 + t * 0.7, 0, 0);
        } else {
          this.dispatchParcelMesh.visible = false;
          this.dispatchNpcLeftArm.rotation.set(-0.2, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-2.55, 0, Math.sin(this.animClock * 16) * 0.42);
        }
      } else if (interaction === 'DROPOFF') {
        // 0.00-0.15: Customer reaches out -> 0.15-0.72: Parcel arcs from Bike Box to Customer -> 0.72-1.0: Customer holds & cheers!
        if (p < 0.15) {
          this.dispatchParcelMesh.visible = false;
          this.dispatchNpcLeftArm.rotation.set(-1.4, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-1.4, 0, 0);
        } else if (p < 0.72) {
          this.dispatchParcelMesh.visible = false;
          this.flyingParcelMesh.visible = true;
          const t = (p - 0.15) / 0.57;
          const startX = 0;
          const endX = curbSide * (1.85 - stepIn);
          const arcY = 1.2 + Math.sin(t * Math.PI) * 0.78;
          this.flyingParcelMesh.position.set(
            startX + (endX - startX) * t,
            arcY,
            0.35 * (1 - t)
          );
          this.flyingParcelMesh.rotation.set(t * 0.5, -t * Math.PI * 2, 0);
          this.dispatchNpcLeftArm.rotation.set(-1.45, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-1.45, 0, 0);
        } else {
          // Customer caught the parcel and celebrates!
          this.dispatchParcelMesh.visible = true;
          this.dispatchNpcLeftArm.rotation.set(-1.25, 0, 0);
          this.dispatchNpcRightArm.rotation.set(-2.4, 0, Math.sin(this.animClock * 16) * 0.35);
        }
      } else if (isPickup) {
        // Waiting Sender holds parcel out with left arm and waves right arm high to flag rider!
        this.dispatchParcelMesh.visible = !engine.mission.handedOff;
        this.dispatchNpcLeftArm.rotation.set(-1.15, 0, 0);
        this.dispatchNpcRightArm.rotation.set(-2.45, 0, Math.sin(this.animClock * 11) * 0.35);
      } else {
        // Waiting Customer waves both hands eagerly for their delivery!
        this.dispatchParcelMesh.visible = false;
        this.dispatchNpcLeftArm.rotation.set(-2.35, 0, -Math.sin(this.animClock * 10) * 0.32);
        this.dispatchNpcRightArm.rotation.set(-2.35, 0, Math.sin(this.animClock * 10) * 0.32);
      }
    } else {
      this.dropZoneGroup.visible = false;
    }
  }

  /**
   * Sculpted Tapered 3D Keke Napep (Bajaj RE Auto-Rickshaw) Model:
   * - True tricycle teardrop silhouette: wide rounded rear passenger cabin tapering smoothly to a narrow
   *   sloped front windshield cowling over the single front wheel (no square boxes!)
   * - Arched 3D black leatherette vault canopy roof + open side passenger doorways with tubular grab rails
   * - Seamless photorealistic rear cutout aligned flush with the sculpted 3D shell
   */
  private createSculptedKekeShellGeometry(
    rearW: number,
    frontW: number,
    h: number,
    len: number,
    archTop: boolean
  ): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(rearW, h, len, 8, 8, 10);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const hh = h / 2;
    const hLen = len / 2;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const ny = vy / hh; // -1..1
      const nz = vz / hLen; // -1 (front nose) .. +1 (rear tailgate)
      const frontT = (1 - nz) * 0.5; // 0 at rear, 1 at front nose

      // Smooth teardrop width taper from wide 2-passenger rear bench to narrow single-wheel front nose!
      const widthScale = 1.0 - (1.0 - frontW / rearW) * Math.pow(frontT, 1.25);
      vx *= widthScale;

      if (archTop) {
        const nx = vx / Math.max(0.1, (rearW * widthScale) / 2);
        // Vaulted rounded black tarpaulin canopy arch!
        if (ny > -0.2) {
          const u = (ny + 0.2) / 1.2;
          vx *= 1.0 - 0.18 * Math.pow(u, 1.4);
          vy += 0.16 * u * (1.0 - nx * nx);
        }
        // Sloped front windshield rake
        if (nz < -0.25 && ny > -0.5) {
          vz += 0.34 * ((ny + 0.5) / 1.5) * ((-nz - 0.25) / 0.75);
        }
      } else {
        // Rounded lower yellow steel body tub & flared rear mudguard curve
        const nx = vx / Math.max(0.1, (rearW * widthScale) / 2);
        vx *= 1.0 - 0.06 * Math.pow(Math.abs(ny), 2);
        if (Math.abs(nx) > 0.85 && nz > 0.1) {
          vx *= 1.04;
        }
      }

      pos.setXYZ(i, vx, vy, vz);
    }

    geo.computeVertexNormals();
    return geo;
  }

  private buildKekeNapep3D(): PooledObstacleMesh {
    const group = new THREE.Group();
    const w = 1.58;
    const h = 1.98;
    const len = 2.42;

    // 1. Photorealistic Alpha-Cutout Rear Keke Elevation flush with the sculpted rear tub/canopy
    const rearPhotoMat = new THREE.MeshStandardMaterial({
      map: this.kekeRearTex,
      transparent: true,
      alphaTest: 0.32,
      roughness: 0.42,
      metalness: 0.18,
      side: THREE.DoubleSide,
    });
    rearPhotoMat.name = 'kekeRearMat';

    const rearCard = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.06, h), rearPhotoMat);
    rearCard.position.set(0, h / 2 + 0.02, len * 0.44);
    rearCard.castShadow = true;
    rearCard.receiveShadow = true;
    group.add(rearCard);

    // 2. Sculpted Teardrop Lower Yellow Steel Tub (Tapers smoothly toward the single front wheel!)
    const yellowBodyMat = new THREE.MeshStandardMaterial({
      color: '#F2B718',
      roughness: 0.38,
      metalness: 0.32,
    });
    const lowerTubGeo = this.createSculptedKekeShellGeometry(w * 0.92, w * 0.38, 0.76, len * 0.86, false);
    const lowerTub = new THREE.Mesh(lowerTubGeo, yellowBodyMat);
    lowerTub.position.set(0, 0.66, 0.02);
    lowerTub.castShadow = true;
    lowerTub.receiveShadow = true;
    group.add(lowerTub);

    // 3. Sculpted Arched Black Leatherette Canopy Roof + Dark Recessed Open Side Passenger Cabin
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#1D1C24',
      roughness: 0.72,
      metalness: 0.1,
    });
    const canopyArchGeo = this.createSculptedKekeShellGeometry(w * 0.9, w * 0.44, 0.44, len * 0.82, true);
    const canopyRoof = new THREE.Mesh(canopyArchGeo, canopyMat);
    canopyRoof.position.set(0, 1.66, 0.04);
    canopyRoof.castShadow = true;
    group.add(canopyRoof);

    // Open-sided dark passenger interior & tubular steel roof support pillars (authentic Keke side profile!)
    const interiorCore = new THREE.Mesh(
      this.createSculptedKekeShellGeometry(w * 0.72, w * 0.34, 0.56, len * 0.68, false),
      new THREE.MeshStandardMaterial({ color: '#0B0D14', roughness: 0.95 })
    );
    interiorCore.position.set(0, 1.24, 0.04);
    group.add(interiorCore);

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#18181F', metalness: 0.6, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      // Front angled windshield A-pillars
      const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), pillarMat);
      aPillar.position.set(sx * 0.36, 1.26, -len * 0.3);
      aPillar.rotation.x = 0.28;
      aPillar.rotation.z = sx * -0.12;
      group.add(aPillar);

      // Rounded yellow rear wheel fenders
      const fender = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 0.22, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
        yellowBodyMat
      );
      fender.position.set(sx * (w * 0.46), 0.32, len * 0.28);
      group.add(fender);
    }

    // 4. 3D Front & Rear Tricycle Rubber Wheels + Ground Contact Shadow
    const tireMat = new THREE.MeshStandardMaterial({ color: '#121117', roughness: 0.88 });
    const kWheel = new THREE.CylinderGeometry(0.26, 0.26, 0.18, 14).rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-w * 0.44, len * 0.28],
      [w * 0.44, len * 0.28],
      [0, -len * 0.4],
    ]) {
      const wheel = new THREE.Mesh(kWheel, tireMat);
      wheel.position.set(wx, 0.26, wz);
      wheel.castShadow = true;
      group.add(wheel);
    }

    const aoGeo = new THREE.CircleGeometry(0.88, 20);
    aoGeo.rotateX(-Math.PI / 2);
    const aoShadow = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      })
    );
    aoShadow.scale.set(0.92, 1, 1.35);
    aoShadow.position.set(0, 0.02, 0.05);
    group.add(aoShadow);

    return { group, type: 'KEKE', inUse: true };
  }

  private buildLasgBarricade3D(): PooledObstacleMesh {
    const group = new THREE.Group();
    const w = 2.35;

    const postMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.45,
      metalness: 0.75,
    });
    for (const sx of [-w * 0.38, w * 0.38]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), postMat);
      leg.position.set(sx, 0.58, 0);
      leg.castShadow = true;
      group.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.75), postMat);
      foot.position.set(sx, 0.05, 0);
      group.add(foot);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 12, 10),
        new THREE.MeshBasicMaterial({ color: '#FFCC00' })
      );
      beacon.position.set(sx, 1.24, 0);
      group.add(beacon);
    }

    const boardMat = new THREE.MeshStandardMaterial({
      map: this.createBarricadeStripeTexture(),
      roughness: 0.35,
      metalness: 0.2,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, 0.56, 0.16), boardMat);
    board.position.set(0, 0.84, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    group.add(board);

    return { group, type: 'BARRICADE', inUse: true };
  }

  private buildVipArmoredSuv3D(): THREE.Group {
    const group = new THREE.Group();
    const blackArmor = new THREE.MeshStandardMaterial({
      color: '#0B0F19',
      roughness: 0.14,
      metalness: 0.88,
    });
    const chrome = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.15,
      metalness: 0.95,
    });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.85, 4.1), blackArmor);
    lower.position.y = 0.72;
    lower.castShadow = true;
    group.add(lower);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.72, 2.55), blackArmor);
    cabin.position.set(0, 1.48, 0.25);
    cabin.castShadow = true;
    group.add(cabin);

    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.42, 0.16), chrome);
    bullBar.position.set(0, 0.65, -2.1);
    group.add(bullBar);

    this.vipSirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.14, 0.24),
      new THREE.MeshBasicMaterial({ color: '#FF2E2E' })
    );
    this.vipSirenRed.position.set(-0.32, 1.92, 0.1);
    this.vipSirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.14, 0.24),
      new THREE.MeshBasicMaterial({ color: '#3B82F6' })
    );
    this.vipSirenBlue.position.set(0.32, 1.92, 0.1);
    group.add(this.vipSirenRed, this.vipSirenBlue);

    this.vipSirenLight = new THREE.PointLight('#FF2E2E', 6, 18);
    this.vipSirenLight.position.set(0, 2.3, 0);
    group.add(this.vipSirenLight);

    return group;
  }

  private buildBossKingDanfo3D(): THREE.Group {
    const base = this.buildDanfoBus3D().group;
    base.scale.set(1.16, 1.16, 1.16);
    const crownBanner = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.36, 0.12),
      new THREE.MeshBasicMaterial({ color: '#FF2E2E' })
    );
    crownBanner.position.set(0, 2.75, 2.1);
    base.add(crownBanner);
    return base;
  }

  private createCollectibleMesh3D(type: 'NAIRA' | 'PARCEL'): THREE.Group {
    const group = new THREE.Group();
    if (type === 'NAIRA') {
      const note = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.36, 0.14),
        new THREE.MeshStandardMaterial({
          color: '#16A34A',
          emissive: '#15803D',
          emissiveIntensity: 0.45,
          roughness: 0.35,
        })
      );
      note.castShadow = true;
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.38, 0.16),
        new THREE.MeshStandardMaterial({
          color: '#FFCC00',
          emissive: '#D97706',
          emissiveIntensity: 0.4,
          metalness: 0.6,
        })
      );
      group.add(note, band);
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.58, 0.65),
        new THREE.MeshStandardMaterial({
          color: '#FFCC00',
          emissive: '#B45309',
          emissiveIntensity: 0.35,
          roughness: 0.3,
          metalness: 0.4,
        })
      );
      box.castShadow = true;
      const ribbon1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.6, 0.12),
        new THREE.MeshBasicMaterial({ color: '#FF2E2E' })
      );
      const ribbon2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.6, 0.68),
        new THREE.MeshBasicMaterial({ color: '#FF2E2E' })
      );
      group.add(box, ribbon1, ribbon2);
    }
    return group;
  }

  private createPowerUpMesh3D() {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#00F5D4',
      emissive: '#00F5D4',
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.8,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#FFCC00',
      emissive: '#FFCC00',
      emissiveIntensity: 0.6,
      roughness: 0.2,
      metalness: 0.7,
    });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.11, 14, 28), ringMat);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), coreMat);
    group.add(torus, core);
    return { group, ringMat, coreMat, inUse: true };
  }

  private createHazardMesh3D(type: 'POTHOLE' | 'PUDDLE'): THREE.Group {
    const group = new THREE.Group();
    const geo = new THREE.CircleGeometry(0.75, 20);
    geo.rotateX(-Math.PI / 2);
    if (type === 'POTHOLE') {
      const hole = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: '#09080D', roughness: 0.98 })
      );
      const rimGeo = new THREE.RingGeometry(0.72, 0.88, 20);
      rimGeo.rotateX(-Math.PI / 2);
      const rim = new THREE.Mesh(
        rimGeo,
        new THREE.MeshStandardMaterial({ color: '#3F3C4A', roughness: 0.9 })
      );
      rim.position.y = 0.005;
      group.add(hole, rim);
    } else {
      const puddle = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: '#38BDF8',
          roughness: 0.04,
          metalness: 0.92,
          transparent: true,
          opacity: 0.68,
        })
      );
      puddle.scale.set(1.25, 1, 0.85);
      group.add(puddle);
    }
    return group;
  }

  private createHighwayGantry3D() {
    const group = new THREE.Group();
    const halfSpan = (ROAD_WIDTH * WORLD_SCALE) / 2 + 0.75;
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.4,
      metalness: 0.8,
    });

    for (const sx of [-halfSpan, halfSpan]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 5.4, 10), steelMat);
      pillar.position.set(sx, 2.7, 0);
      pillar.castShadow = true;
      group.add(pillar);
    }

    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(halfSpan * 2 + 0.5, 0.45, 0.45),
      steelMat
    );
    crossBeam.position.set(0, 5.2, 0);
    group.add(crossBeam);

    const signMat = new THREE.MeshStandardMaterial({
      map: this.createSignboardTexture('EKO BRIDGE TOLL GATE'),
      roughness: 0.35,
      metalness: 0.2,
    });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 1.65, 1.25, 0.14), signMat);
    signBoard.position.set(0, 5.2, 0.24);
    group.add(signBoard);

    return { group, signMat, lastTitle: 'EKO BRIDGE TOLL GATE', inUse: true };
  }

  private build3DLagosSkylineAndBridge(): THREE.Group {
    const group = new THREE.Group();
    const zSkyline = -165;

    // Lekki-Ikoyi A-Frame Cable-Stay Suspension Bridge Pylon
    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#12101C',
      roughness: 0.7,
      metalness: 0.3,
    });
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 38, 1.8), pylonMat);
    leftLeg.position.set(-4.2, 16, -135);
    leftLeg.rotation.z = -0.11;
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 38, 1.8), pylonMat);
    rightLeg.position.set(4.2, 16, -135);
    rightLeg.rotation.z = 0.11;
    const crossTie = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.4, 1.8), pylonMat);
    crossTie.position.set(0, 21, -135);
    group.add(leftLeg, rightLeg, crossTie);

    // Stay Cables fanning out from Pylon Peak
    const cableMat = new THREE.LineBasicMaterial({
      color: '#2A233D',
      transparent: true,
      opacity: 0.75,
    });
    const cablePts: THREE.Vector3[] = [];
    for (let c = 1; c <= 9; c++) {
      cablePts.push(new THREE.Vector3(0, 33, -135), new THREE.Vector3(-6 - c * 4.5, -1, -135));
      cablePts.push(new THREE.Vector3(0, 33, -135), new THREE.Vector3(6 + c * 4.5, -1, -135));
    }
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cablePts), cableMat));

    // 3D Victoria Island / Eko Atlantic Skyscraper Towers with Glowing Window Grids
    const winTex = this.createSkyscraperWindowTexture();
    const bldgMat = new THREE.MeshStandardMaterial({
      color: '#110E1C',
      emissiveMap: winTex,
      emissive: '#FFCC66',
      emissiveIntensity: 0.85,
      roughness: 0.35,
      metalness: 0.65,
    });

    const towers = [
      { x: -68, w: 9, h: 24, d: 9, beacon: true },
      { x: -55, w: 7.5, h: 32, d: 8, beacon: false },
      { x: -44, w: 10, h: 19, d: 9, beacon: false },
      { x: -31, w: 8.5, h: 38, d: 8.5, beacon: true },
      { x: -20, w: 8, h: 25, d: 8, beacon: false },
      { x: 20, w: 8.5, h: 22, d: 8, beacon: false },
      { x: 31, w: 9.5, h: 36, d: 9, beacon: true },
      { x: 43, w: 8, h: 27, d: 8, beacon: false },
      { x: 55, w: 11, h: 31, d: 10, beacon: true },
      { x: 69, w: 9, h: 24, d: 9, beacon: false },
    ];

    for (const t of towers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), bldgMat);
      mesh.position.set(t.x, t.h / 2 - 2.6, zSkyline);
      group.add(mesh);

      if (t.beacon) {
        const bMat = new THREE.MeshBasicMaterial({ color: '#FF2E2E' });
        this.warningBeacons.push(bMat);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), bMat);
        beacon.position.set(t.x, t.h - 1.2, zSkyline);
        group.add(beacon);
      }
    }

    return group;
  }

  private buildDanfoRoofRack3D(
    w: number,
    h: number,
    len: number,
    variantSeed: number
  ): THREE.Group {
    const rack = new THREE.Group();
    const roofY = h + 0.27;
    const rackW = w * 0.76;
    const rackL = len * 0.62;

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#18181F',
      roughness: 0.55,
      metalness: 0.7,
    });

    // Perimeter tubular steel rack rails
    for (const sx of [-rackW / 2, rackW / 2]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, rackL), steelMat);
      sideRail.position.set(sx, roofY + 0.07, 0.08);
      rack.add(sideRail);
    }
    for (const sz of [-rackL / 2 + 0.08, rackL / 2 + 0.08]) {
      const endRail = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.14, 0.05), steelMat);
      endRail.position.set(0, roofY + 0.07, sz);
      rack.add(endRail);
    }

    // Iconic Checkered "Ghana-Must-Go" Woven Bag(s)
    const bagMat = new THREE.MeshStandardMaterial({
      map: this.ghanaBagTex,
      roughness: 0.62,
      metalness: 0.05,
    });
    const bag1 = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.44, 0.54), bagMat);
    bag1.position.set(-0.34, roofY + 0.22, -0.22);
    bag1.rotation.y = 0.08;
    bag1.castShadow = true;
    rack.add(bag1);

    if (variantSeed % 2 === 0) {
      const bag2 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.48), bagMat);
      bag2.position.set(-0.28, roofY + 0.19, 0.42);
      bag2.rotation.y = -0.12;
      bag2.castShadow = true;
      rack.add(bag2);
    }

    // Bright Blue Plastic Lagos Water Drum strapped horizontally
    const drumMat = new THREE.MeshStandardMaterial({
      color: '#1D4ED8',
      roughness: 0.35,
      metalness: 0.12,
    });
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.72, 12),
      drumMat
    );
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0.38, roofY + 0.22, 0.32);
    drum.castShadow = true;
    rack.add(drum);

    // Kraft Cardboard Market Carton
    const cartonMat = new THREE.MeshStandardMaterial({
      color: '#C28E5C',
      roughness: 0.85,
    });
    const carton = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.5), cartonMat);
    carton.position.set(0.32, roofY + 0.17, -0.34);
    carton.castShadow = true;
    rack.add(carton);

    return rack;
  }

  private initLagosRoadsideScene() {
    // Shared Materials & Geometries for 60fps Mobile Performance
    const woodPoleMat = new THREE.MeshStandardMaterial({
      color: '#4A3B32',
      roughness: 0.88,
      metalness: 0.08,
    });
    const metalArmMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.45,
      metalness: 0.75,
    });
    const roofRustMat = new THREE.MeshStandardMaterial({
      color: '#6E3326',
      roughness: 0.78,
      metalness: 0.25,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: '#181820',
      roughness: 0.8,
    });
    const tableWoodMat = new THREE.MeshStandardMaterial({
      color: '#784B2A',
      roughness: 0.86,
    });
    const skinToneMat = new THREE.MeshStandardMaterial({
      color: '#4A2C1D',
      roughness: 0.7,
    });

    const umbrellaMats = [
      new THREE.MeshStandardMaterial({
        map: this.createUmbrellaCanopyTexture('#1E3A8A', '#FACC15'),
        side: THREE.DoubleSide,
        roughness: 0.65,
      }),
      new THREE.MeshStandardMaterial({
        map: this.createUmbrellaCanopyTexture('#15803D', '#F8FAFC'),
        side: THREE.DoubleSide,
        roughness: 0.65,
      }),
      new THREE.MeshStandardMaterial({
        map: this.createUmbrellaCanopyTexture('#DC2626', '#F8FAFC'),
        side: THREE.DoubleSide,
        roughness: 0.65,
      }),
      new THREE.MeshStandardMaterial({
        map: this.createUmbrellaCanopyTexture('#581C87', '#FACC15'),
        side: THREE.DoubleSide,
        roughness: 0.65,
      }),
    ];

    const shirtColors = ['#0D9488', '#EAB308', '#F8FAFC', '#DC2626', '#2563EB', '#9333EA'];
    const shirtMats = shirtColors.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })
    );
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85 });

    const shopSigns = [
      { title: 'OJUELEGBA', sub: 'Phone Village', bg: '#4C1D95', fg: '#FACC15' },
      { title: 'POS • TRANSFER', sub: 'Instant Cash Out', bg: '#FACC15', fg: '#0F172A' },
      { title: 'MAMA PUT', sub: 'Jollof • Amala • Grill', bg: '#991B1B', fg: '#FEF3C7' },
      { title: 'GLOBAL TECH', sub: 'Phones & Spares', bg: '#1E3A8A', fg: '#F8FAFC' },
      { title: 'RECHARGE CARD', sub: 'Data • Cables • POS', bg: '#14532D', fg: '#FACC15' },
      { title: 'SUYA & DRINKS', sub: 'Chilled Minerals', bg: '#7C2D12', fg: '#FDE68A' },
    ];
    const shopSignMats = shopSigns.map(
      (s) =>
        new THREE.MeshStandardMaterial({
          map: this.createShopSignTexture(s.title, s.sub, s.bg, s.fg),
          roughness: 0.45,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
    );

    const aptTints = ['#FFF6EA', '#EED8C2', '#E2ECF2', '#F4DFDA'];
    const sharedAptMats = aptTints.map((tint) => {
      const m = new THREE.MeshStandardMaterial({
        map: this.apartmentTex,
        color: tint,
        roughness: 0.76,
        metalness: 0.08,
      });
      m.name = 'lagosApartmentMat';
      return m;
    });
    const sharedAptSideMats = aptTints.map(
      (tint) =>
        new THREE.MeshStandardMaterial({
          map: this.weatheredPlasterTex,
          color: tint,
          roughness: 0.86,
        })
    );
    const sharedShopMat = new THREE.MeshStandardMaterial({
      map: this.shopfrontTex,
      roughness: 0.7,
      metalness: 0.12,
    });
    sharedShopMat.name = 'lagosShopfrontMat';
    const sharedPlazaMat = new THREE.MeshStandardMaterial({
      map: this.plazaTex,
      roughness: 0.36,
      metalness: 0.34,
      envMapIntensity: 1.45,
    });
    sharedPlazaMat.name = 'lagosPlazaMat';
    const sharedTownhouseMat = new THREE.MeshStandardMaterial({
      map: this.townhouseTex,
      roughness: 0.78,
      metalness: 0.06,
    });
    sharedTownhouseMat.name = 'lagosTownhouseMat';
    const sharedContainerPhotoMat = new THREE.MeshStandardMaterial({
      map: this.containerTex,
      roughness: 0.56,
      metalness: 0.28,
    });
    sharedContainerPhotoMat.name = 'lagosContainerMat';

    const sharedPlasterSide = new THREE.MeshStandardMaterial({
      map: this.weatheredPlasterTex,
      color: '#DEC4A8',
      roughness: 0.86,
    });
    const sharedPlazaSide = new THREE.MeshStandardMaterial({
      map: this.weatheredPlasterTex,
      color: '#C8B8AC',
      roughness: 0.72,
      metalness: 0.16,
    });
    const sharedCorniceMat = new THREE.MeshStandardMaterial({
      color: '#B89E86',
      roughness: 0.84,
      metalness: 0.06,
    });
    const sharedAwningMat = new THREE.MeshStandardMaterial({
      color: '#5B3A29',
      roughness: 0.62,
      metalness: 0.32,
    });
    const sharedTankBlueMat = new THREE.MeshStandardMaterial({
      color: '#1E3A5F',
      roughness: 0.48,
      metalness: 0.15,
    });
    const sharedDishMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.45,
      metalness: 0.35,
    });
    const sharedLampGlowMat = new THREE.MeshBasicMaterial({
      map: this.lampGlowTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sharedCrateMats = ['#EF4444', '#22C55E', '#FACC15'].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 })
    );
    const sharedEmberMat = new THREE.MeshBasicMaterial({ color: '#FF5500' });
    const palmFrondTex = this.createPalmFrondTexture();
    const sharedFrondMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      color: '#2A6B2F',
      alphaTest: 0.35,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const sharedFrondLightMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      color: '#438A3E',
      alphaTest: 0.35,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const sharedLampConeMat = new THREE.MeshBasicMaterial({
      color: '#FFB84D',
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sharedStallShadowMat = new THREE.MeshBasicMaterial({
      color: '#06040D',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const sharedJerrycanYellow = new THREE.MeshStandardMaterial({
      color: '#EAB308',
      roughness: 0.42,
    });
    const sharedJerrycanRed = new THREE.MeshStandardMaterial({
      color: '#B91C1C',
      roughness: 0.45,
    });
    const sharedGenMat = new THREE.MeshStandardMaterial({
      color: '#2563EB',
      roughness: 0.5,
      metalness: 0.38,
    });
    const sharedBulbStringMat = new THREE.MeshBasicMaterial({ color: '#FFE49E' });
    const lampConeGeo = new THREE.ConeGeometry(1.75, 4.95, 10, 1, true);
    const stallShadowGeo = new THREE.PlaneGeometry(1.85, 2.25).rotateX(-Math.PI / 2);
    const stallTopGeo = new THREE.BoxGeometry(1.24, 0.08, 1.66);
    const stallLegGeo = new THREE.BoxGeometry(0.08, 0.78, 0.08);
    const jerrycanGeo = new THREE.BoxGeometry(0.28, 0.42, 0.18);
    const genBodyGeo = new THREE.BoxGeometry(0.46, 0.38, 0.36);
    const stoolTopGeo = new THREE.CylinderGeometry(0.18, 0.16, 0.06, 7);
    const bulbDotGeo = new THREE.SphereGeometry(0.055, 5, 4);
    const sharedCoconutMat = new THREE.MeshStandardMaterial({
      color: '#5C3A21',
      roughness: 0.8,
    });
    const sharedLastmaShirt = new THREE.MeshStandardMaterial({
      color: '#EAB308',
      roughness: 0.65,
    });
    const sharedTrayMats = [
      new THREE.MeshStandardMaterial({ color: '#1D4ED8', roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.5 }),
    ];
    const sharedGoodsMat = new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      roughness: 0.7,
    });
    const sharedBeretMat = new THREE.MeshStandardMaterial({
      color: '#7F1D1D',
      roughness: 0.6,
    });
    const sharedBarrowMat = new THREE.MeshStandardMaterial({
      color: '#15803D',
      roughness: 0.55,
    });
    const sharedSackMat = new THREE.MeshStandardMaterial({
      color: '#D6B88A',
      roughness: 0.85,
    });

    // Shared Low-Poly Geometries
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 6.3, 7);
    const crossBarGeo = new THREE.BoxGeometry(1.05, 0.08, 0.08);
    const lampArmGeo = new THREE.CylinderGeometry(0.035, 0.045, 1.5, 6).rotateZ(Math.PI / 2);
    const lampHeadGeo = new THREE.BoxGeometry(0.34, 0.1, 0.18);
    const uPoleGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.45, 6);
    const canopyGeo = new THREE.ConeGeometry(1.48, 0.56, 8, 1, true);
    const stallCounterGeo = new THREE.BoxGeometry(1.12, 0.8, 1.52);
    const crateClusterGeo = new THREE.BoxGeometry(0.46, 0.28, 0.82);
    const puffGeo = new THREE.SphereGeometry(0.24, 6, 5);
    const frondLeafGeo = new THREE.PlaneGeometry(0.48, 2.15);

    // Create 9 Left + 9 Right Optimized Bustling Lagos Street Blocks (Zero Duplicate Shaders, Zero Z-Fighting!)
    for (const side of [-1, 1] as const) {
      for (let slot = 0; slot < 9; slot++) {
        const seed = slot * 7 + (side > 0 ? 3 : 0);
        const root = new THREE.Group();
        const buildingGroup = new THREE.Group();
        const marketGroup = new THREE.Group();
        root.add(buildingGroup, marketGroup);

        // 1. NEPA Wooden Utility Pole + Double Crossbars + Streetlamp
        const poleX = side * 0.92;
        const pole = new THREE.Mesh(poleGeo, woodPoleMat);
        pole.position.set(poleX, 3.15, -2.2);
        root.add(pole);

        for (const barY of [5.8, 6.18]) {
          const crossBar = new THREE.Mesh(crossBarGeo, woodPoleMat);
          crossBar.position.set(poleX, barY, -2.2);
          root.add(crossBar);
        }

        const lampArm = new THREE.Mesh(lampArmGeo, metalArmMat);
        lampArm.position.set(poleX - side * 0.68, 5.2, -2.2);
        root.add(lampArm);

        const bulbMat = new THREE.MeshBasicMaterial({ color: '#FFD166' });
        const lampHead = new THREE.Mesh(lampHeadGeo, bulbMat);
        lampHead.position.set(poleX - side * 1.35, 5.15, -2.2);
        root.add(lampHead);

        // Warm Golden Streetlamp Halo + Downward Volumetric Light Cone + Sidewalk Light Pool
        const lampX = poleX - side * 1.35;
        const lampHalo = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), sharedLampGlowMat);
        lampHalo.position.set(lampX, 5.02, -2.2);
        root.add(lampHalo);

        const lampCone = new THREE.Mesh(lampConeGeo, sharedLampConeMat);
        lampCone.position.set(lampX, 2.55, -2.2);
        root.add(lampCone);

        const lampPool = new THREE.Mesh(
          new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2),
          sharedLampGlowMat
        );
        lampPool.position.set(lampX, 0.045, -2.2);
        root.add(lampPool);

        // 2. Architectural Lagos Buildings (Photorealistic 5-Archetype Mix + 3D Cornices, Awnings & Rooftop Detail)
        const archetype = (slot + (side > 0 ? 2 : 0)) % 5;

        if (archetype === 0 || archetype === 2) {
          // Multi-Story Lagos Mainland Apartment Block with 3D Cornice, Veranda Awning, Water Tank & DStv Dish
          const bW = 7.8;
          const bH = archetype === 0 ? 9.8 : 12.6;
          const bD = 7.2;
          const tintIdx = seed % aptTints.length;
          const bldgX = side * (4.8 + bD / 2);
          const bldg = new THREE.Mesh(new THREE.BoxGeometry(bD, bH, bW), [
            sharedAptMats[tintIdx],
            sharedAptMats[tintIdx],
            roofRustMat,
            darkTrimMat,
            sharedAptSideMats[tintIdx],
            sharedAptSideMats[tintIdx],
          ]);
          bldg.position.set(bldgX, bH / 2, 0);
          buildingGroup.add(bldg);

          // 3D Concrete Roofline Parapet Cornice Ledge
          const cornice = new THREE.Mesh(
            new THREE.BoxGeometry(bD + 0.52, 0.42, bW + 0.42),
            sharedCorniceMat
          );
          cornice.position.set(bldgX, bH + 0.16, 0);
          buildingGroup.add(cornice);

          // Ground-Floor Sloped Corrugated Metal Shop Awning overhanging sidewalk
          const verandaAwning = new THREE.Mesh(
            new THREE.BoxGeometry(1.45, 0.1, bW * 0.94),
            sharedAwningMat
          );
          verandaAwning.position.set(side * 4.22, 3.25, 0);
          verandaAwning.rotation.z = side * 0.22;
          buildingGroup.add(verandaAwning);

          // Mid-Floor Protruding Balcony Slab
          const midBalcony = new THREE.Mesh(
            new THREE.BoxGeometry(0.55, 0.24, bW * 0.88),
            sharedCorniceMat
          );
          midBalcony.position.set(side * 4.62, 6.25, 0);
          buildingGroup.add(midBalcony);

          // Authentic Lagos Rooftop GP Water Tank on Steel Stand + DStv Satellite Dish
          const tankStand = new THREE.Mesh(
            new THREE.BoxGeometry(1.15, 0.9, 1.15),
            metalArmMat
          );
          tankStand.position.set(side * (5.7 + bD * 0.3), bH + 0.65, -1.4);
          buildingGroup.add(tankStand);

          const waterTank = new THREE.Mesh(
            new THREE.CylinderGeometry(0.62, 0.62, 1.45, 10),
            slot % 2 === 0 ? sharedTankBlueMat : darkTrimMat
          );
          waterTank.position.set(side * (5.7 + bD * 0.3), bH + 1.82, -1.4);
          buildingGroup.add(waterTank);

          const dstvDish = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.08, 0.16, 10),
            sharedDishMat
          );
          dstvDish.position.set(side * 5.2, bH + 0.72, 2.2);
          dstvDish.rotation.set(0.45, 0, side * -0.75);
          buildingGroup.add(dstvDish);

          const signMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 1.05, 3.8),
            shopSignMats[seed % shopSignMats.length]
          );
          signMesh.position.set(side * 4.42, 3.85, 0.4);
          buildingGroup.add(signMesh);
        } else if (archetype === 1) {
          // Bustling Lagos Market Shopfront Row with Sloped Zinc Veranda, Pillars & Highway Billboard
          const sW = 8.2;
          const sH = 4.7;
          const sD = 5.6;
          const shopX = side * (4.5 + sD / 2);
          const shopBox = new THREE.Mesh(new THREE.BoxGeometry(sD, sH, sW), [
            sharedShopMat,
            sharedShopMat,
            roofRustMat,
            darkTrimMat,
            sharedPlasterSide,
            sharedPlasterSide,
          ]);
          shopBox.position.set(shopX, sH / 2, 0);
          buildingGroup.add(shopBox);

          // Overhanging Sloped Corrugated Veranda Canopy + Slim Steel Support Pillars
          const veranda = new THREE.Mesh(
            new THREE.BoxGeometry(1.55, 0.1, sW + 0.2),
            sharedAwningMat
          );
          veranda.position.set(side * 3.85, 2.95, 0);
          veranda.rotation.z = side * 0.24;
          buildingGroup.add(veranda);

          for (const pz of [-3.4, 0, 3.4]) {
            const pillar = new THREE.Mesh(
              new THREE.CylinderGeometry(0.055, 0.06, 2.8, 6),
              metalArmMat
            );
            pillar.position.set(side * 3.22, 1.4, pz);
            buildingGroup.add(pillar);
          }

          const roofPrism = new THREE.Mesh(
            new THREE.ConeGeometry(sD * 0.8, 1.75, 4).rotateY(Math.PI / 4),
            roofRustMat
          );
          roofPrism.scale.set(1, 1, (sW + 0.4) / sD);
          roofPrism.position.set(shopX, sH + 0.85, 0);
          buildingGroup.add(roofPrism);

          // 3D Signboard box cleanly stepped forward of shopfront wall
          const signBoard = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 1.18, 4.6),
            shopSignMats[seed % shopSignMats.length]
          );
          signBoard.position.set(side * 4.28, 3.92, 0);
          buildingGroup.add(signBoard);

          // Giant Towering Nigerian Highway Billboard on Steel Monopole above every 3rd shop!
          if (slot % 3 === 1) {
            const bbPole = new THREE.Mesh(
              new THREE.CylinderGeometry(0.18, 0.24, 9.8, 8),
              metalArmMat
            );
            bbPole.position.set(side * 5.6, 4.9, -2.8);
            buildingGroup.add(bbPole);

            const bbTitles = [
              { t: 'EKO FOR SHOW', s: 'LAGOS NEVER SLEEPS', bg: '#111116', fg: '#F5C400' },
              { t: 'NO TIME', s: 'FASTEST DISPATCH IN LAGOS', bg: '#7C2D12', fg: '#FEF3C7' },
              { t: 'SHARP DELIVERY', s: 'MAINLAND TO ISLAND', bg: '#14532D', fg: '#F8FAFC' },
            ];
            const bbSpec = bbTitles[seed % bbTitles.length];
            const bbBoard = new THREE.Mesh(
              new THREE.BoxGeometry(0.26, 2.6, 6.2),
              new THREE.MeshStandardMaterial({
                map: this.createShopSignTexture(bbSpec.t, bbSpec.s, bbSpec.bg, bbSpec.fg),
                roughness: 0.42,
              })
            );
            bbBoard.position.set(side * 5.2, 9.4, -2.8);
            buildingGroup.add(bbBoard);
          }
        } else if (archetype === 3) {
          // Modern Ikeja / Yaba Glass & Alucobond Commercial Plaza (catches live sunset sky reflections!)
          const pW = 8.0;
          const pH = 11.4;
          const pD = 7.4;
          const plazaX = side * (4.9 + pD / 2);
          const plaza = new THREE.Mesh(new THREE.BoxGeometry(pD, pH, pW), [
            sharedPlazaMat,
            sharedPlazaMat,
            darkTrimMat,
            darkTrimMat,
            sharedPlazaSide,
            sharedPlazaSide,
          ]);
          plaza.position.set(plazaX, pH / 2, 0);
          buildingGroup.add(plaza);

          // Bold Architectural Cantilevered Roof Slab & Mid-Level Trim Band
          const roofSlab = new THREE.Mesh(
            new THREE.BoxGeometry(pD + 0.85, 0.55, pW + 0.5),
            sharedCorniceMat
          );
          roofSlab.position.set(plazaX, pH + 0.25, 0);
          buildingGroup.add(roofSlab);

          const entryCanopy = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.26, pW * 0.92),
            darkTrimMat
          );
          entryCanopy.position.set(side * 4.3, 3.45, 0);
          buildingGroup.add(entryCanopy);

          // Rooftop AC Chiller Unit
          const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.25, 2.8), sharedDishMat);
          hvac.position.set(plazaX, pH + 1.12, -1.2);
          buildingGroup.add(hvac);
        } else {
          // Classic Yaba/Surulere 2-Story Townhouse + Corrugated Steel Container POS Kiosk!
          const container = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 3.9), [
            sharedContainerPhotoMat,
            sharedContainerPhotoMat,
            roofRustMat,
            darkTrimMat,
            sharedContainerPhotoMat,
            sharedContainerPhotoMat,
          ]);
          container.position.set(side * 5.05, 1.3, -1.35);
          buildingGroup.add(container);

          // Protruding Corrugated Hatch Shade Flap on Container Kiosk
          const kioskFlap = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.08, 2.1),
            sharedAwningMat
          );
          kioskFlap.position.set(side * 3.42, 2.28, -1.35);
          kioskFlap.rotation.z = side * 0.35;
          buildingGroup.add(kioskFlap);

          const posSign = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.78, 3.4),
            shopSignMats[1]
          );
          posSign.position.set(side * 3.74, 2.92, -1.35);
          buildingGroup.add(posSign);

          // 2-Story Weathered Yaba Townhouse behind Kiosk
          const hW = 5.4;
          const hH = 7.4;
          const hD = 6.2;
          const houseX = side * 7.5;
          const house = new THREE.Mesh(new THREE.BoxGeometry(hD, hH, hW), [
            sharedTownhouseMat,
            sharedTownhouseMat,
            roofRustMat,
            darkTrimMat,
            sharedPlasterSide,
            sharedPlasterSide,
          ]);
          house.position.set(houseX, hH / 2, 1.8);
          buildingGroup.add(house);

          const houseRoof = new THREE.Mesh(
            new THREE.ConeGeometry(hD * 0.78, 1.9, 4).rotateY(Math.PI / 4),
            roofRustMat
          );
          houseRoof.scale.set(1, 1, (hW + 0.3) / hD);
          houseRoof.position.set(houseX, hH + 0.92, 1.8);
          buildingGroup.add(houseRoof);
        }

        // 3. Asymmetric Grounded Market Stalls, Lagos Clutter (Jerrycans, Generators, Stools, Bulb Strings) & Organic Palms
        const canopies: THREE.Mesh[] = [];
        const palmFronds: THREE.Object3D[] = [];
        const smokePuffs: Array<{ mesh: THREE.Mesh; offsetPhase: number }> = [];

        // Break left/right mirrored symmetry cleanly!
        const asymKey = (slot * 3 + (side > 0 ? 1 : 0)) % 3;
        const stallCount = asymKey === 0 ? 2 : asymKey === 1 ? 1 : 0;
        for (let u = 0; u < stallCount; u++) {
          const uz =
            stallCount === 2
              ? u === 0
                ? -2.55 + (side > 0 ? 0.5 : 0)
                : 2.15 - (side > 0 ? 0.45 : 0)
              : side > 0
                ? 1.05
                : -0.65;
          const ux = side * (2.3 + ((slot + u) % 2) * 0.48);

          const stallGrp = new THREE.Group();
          stallGrp.position.set(ux, 0, uz);

          // Ground contact shadow pinning stall to the sidewalk
          const sShadow = new THREE.Mesh(stallShadowGeo, sharedStallShadowMat);
          sShadow.position.y = 0.02;
          stallGrp.add(sShadow);

          const uPole = new THREE.Mesh(uPoleGeo, metalArmMat);
          uPole.position.y = 1.22;
          stallGrp.add(uPole);

          const canopy = new THREE.Mesh(
            canopyGeo,
            umbrellaMats[(seed * 2 + u + (side > 0 ? 2 : 0)) % umbrellaMats.length]
          );
          canopy.position.y = 2.38;
          canopy.rotation.z = side * -(0.05 + (u % 2) * 0.04);
          stallGrp.add(canopy);
          canopies.push(canopy);

          // Layered wooden stall table (overhanging tabletop + recessed base + corner legs)
          const tableTop = new THREE.Mesh(stallTopGeo, tableWoodMat);
          tableTop.position.y = 0.8;
          stallGrp.add(tableTop);

          const counter = new THREE.Mesh(stallCounterGeo, tableWoodMat);
          counter.scale.set(0.86, 0.82, 0.88);
          counter.position.y = 0.36;
          stallGrp.add(counter);

          for (const lx of [-0.5, 0.5]) {
            for (const lz of [-0.68, 0.68]) {
              const leg = new THREE.Mesh(stallLegGeo, darkTrimMat);
              leg.position.set(lx, 0.39, lz);
              stallGrp.add(leg);
            }
          }

          const crates = new THREE.Mesh(
            crateClusterGeo,
            sharedCrateMats[(seed + u) % sharedCrateMats.length]
          );
          crates.position.set(side * -0.1, 0.98, 0.12);
          stallGrp.add(crates);

          // Authentic Lagos ground clutter beside stalls: Yellow/Red Jerrycans, Stool or Small Generator!
          if ((seed + u) % 2 === 0) {
            const keg1 = new THREE.Mesh(jerrycanGeo, sharedJerrycanYellow);
            keg1.position.set(-side * 0.72, 0.21, 0.55);
            keg1.rotation.y = 0.35;
            const keg2 = new THREE.Mesh(jerrycanGeo, sharedJerrycanRed);
            keg2.position.set(-side * 0.78, 0.21, 0.22);
            keg2.rotation.y = -0.25;
            stallGrp.add(keg1, keg2);
          } else {
            const gen = new THREE.Mesh(genBodyGeo, sharedGenMat);
            gen.position.set(-side * 0.76, 0.19, -0.58);
            gen.rotation.y = 0.18;
            const stool = new THREE.Mesh(stoolTopGeo, tableWoodMat);
            stool.position.set(side * 0.68, 0.42, 0.62);
            stallGrp.add(gen, stool);
          }

          // Glowing warm market bulb dots strung under umbrella edge on alternating stalls
          if ((slot + u) % 2 === 0) {
            for (let b = -1; b <= 1; b++) {
              const bulb = new THREE.Mesh(bulbDotGeo, sharedBulbStringMat);
              bulb.position.set(-side * 0.65, 2.08, b * 0.48);
              stallGrp.add(bulb);
            }
          }

          marketGroup.add(stallGrp);
        }

        if (slot % 2 === 0) {
          const grillGrp = new THREE.Group();
          grillGrp.position.set(side * 1.65, 0, -0.35);
          const drumBody = new THREE.Mesh(
            new THREE.CylinderGeometry(0.34, 0.34, 0.78, 8),
            darkTrimMat
          );
          drumBody.position.y = 0.42;
          grillGrp.add(drumBody);

          const embers = new THREE.Mesh(
            new THREE.CircleGeometry(0.3, 8).rotateX(-Math.PI / 2),
            sharedEmberMat
          );
          embers.position.y = 0.83;
          grillGrp.add(embers);

          for (let sp = 0; sp < 2; sp++) {
            const puffMat = new THREE.MeshBasicMaterial({
              color: '#E2E8F0',
              transparent: true,
              opacity: 0.26,
              depthWrite: false,
            });
            const puff = new THREE.Mesh(puffGeo, puffMat);
            puff.position.set(0, 1.1 + sp * 0.8, 0);
            grillGrp.add(puff);
            smokePuffs.push({ mesh: puff, offsetPhase: sp * 0.5 + slot * 0.17 });
          }
          marketGroup.add(grillGrp);
        } else {
          // Lush 2-Tier Arched Lagos Coconut Palm Tree
          const palmGrp = new THREE.Group();
          palmGrp.position.set(side * 3.85, 0, 2.9);
          const trunkLower = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.21, 3.2, 7),
            woodPoleMat
          );
          trunkLower.position.set(0, 1.6, 0);
          trunkLower.rotation.z = -side * 0.06;
          palmGrp.add(trunkLower);

          const trunkUpper = new THREE.Mesh(
            new THREE.CylinderGeometry(0.1, 0.14, 2.8, 7),
            woodPoleMat
          );
          trunkUpper.position.set(-side * 0.24, 4.5, 0);
          trunkUpper.rotation.z = -side * 0.13;
          palmGrp.add(trunkUpper);

          // Lower drooping fronds (4) + Upper sunlit crown fronds (2) — lush & lightweight!
          for (let f = 0; f < 6; f++) {
            const isUpper = f >= 4;
            const pivot = new THREE.Group();
            pivot.position.set(-side * 0.42, isUpper ? 5.92 : 5.75, 0);
            pivot.rotation.y =
              ((isUpper ? f - 4 : f) / (isUpper ? 2 : 4)) * Math.PI * 2 + (isUpper ? 0.55 : 0);
            const leaf = new THREE.Mesh(
              frondLeafGeo,
              isUpper ? sharedFrondLightMat : sharedFrondMat
            );
            leaf.rotation.x = isUpper ? Math.PI / 2 - 0.34 : Math.PI / 2 + 0.22;
            leaf.scale.set(isUpper ? 0.92 : 1.15, isUpper ? 0.92 : 1.15, 1);
            leaf.position.set(0, isUpper ? 0.18 : -0.26, 1.05);
            pivot.add(leaf);
            palmGrp.add(pivot);
            palmFronds.push(pivot);
          }
          marketGroup.add(palmGrp);
        }

        // 4. Lively, Articulated Lagosians Interacting Directly With the Road & Sidewalk!
        const pedMaterials = {
          trayMats: sharedTrayMats,
          goodsMat: sharedGoodsMat,
          beretMat: sharedBeretMat,
          barrowMat: sharedBarrowMat,
          sackMat: sharedSackMat,
        };
        const peds: Array<{
          mesh: THREE.Group;
          leftLeg: THREE.Object3D;
          rightLeg: THREE.Object3D;
          leftArm: THREE.Object3D;
          rightArm: THREE.Object3D;
          role: 'JAYWALKER' | 'ROAD_HAWKER' | 'DANFO_HAILER' | 'LASTMA' | 'WHEELBARROW' | 'MARKET';
          baseX: number;
          currentX: number;
          baseZ: number;
          walkRangeZ: number;
          speed: number;
          phase: number;
          reactedThisPass: boolean;
        }> = [];

        // Spawn 1 well-spaced realistic Lagosian on alternating blocks (9 total across highway — clean & fast!)
        if ((slot + (side > 0 ? 1 : 0)) % 2 === 0) {
          const roleRoll = (slot + (side > 0 ? 2 : 0)) % 4;
          if (roleRoll === 0) {
            // Road-Shoulder Street Hawker
            const initHawkerX = -side * 0.52;
            const hawkerRig = this.buildPedestrian3D(
              skinToneMat,
              shirtMats[(seed + 2) % shirtMats.length],
              pantsMat,
              'HEAD_TRAY',
              seed,
              pedMaterials
            );
            hawkerRig.mesh.position.set(initHawkerX, 0, 0.5);
            marketGroup.add(hawkerRig.mesh);
            peds.push({
              ...hawkerRig,
              role: 'ROAD_HAWKER',
              baseX: initHawkerX,
              currentX: initHawkerX,
              baseZ: 0.5,
              walkRangeZ: 3.1,
              speed: 1.65,
              phase: slot * 0.9,
              reactedThisPass: false,
            });
          } else if (roleRoll === 1) {
            // Commuter at the Kerb hailing Danfos
            const hailX = side * 0.24;
            const hailZ = -2.0;
            const hailRig = this.buildPedestrian3D(
              skinToneMat,
              shirtMats[(seed + 4) % shirtMats.length],
              pantsMat,
              'NONE',
              seed + 4,
              pedMaterials
            );
            hailRig.mesh.position.set(hailX, 0, hailZ);
            marketGroup.add(hailRig.mesh);
            peds.push({
              ...hailRig,
              role: 'DANFO_HAILER',
              baseX: hailX,
              currentX: hailX,
              baseZ: hailZ,
              walkRangeZ: 0,
              speed: 1.9,
              phase: seed * 0.6,
              reactedThisPass: false,
            });
          } else if (roleRoll === 2) {
            // Interactive Road Jaywalker
            const jayX = -side * 1.65;
            const jayZ = 1.9;
            const jayRig = this.buildPedestrian3D(
              skinToneMat,
              shirtMats[(seed + 3) % shirtMats.length],
              pantsMat,
              'NONE',
              seed + 3,
              pedMaterials
            );
            jayRig.mesh.position.set(jayX, 0, jayZ);
            marketGroup.add(jayRig.mesh);
            peds.push({
              ...jayRig,
              role: 'JAYWALKER',
              baseX: jayX,
              currentX: jayX,
              baseZ: jayZ,
              walkRangeZ: 0,
              speed: 2.1,
              phase: slot * 1.3 + (side > 0 ? 2.1 : 0),
              reactedThisPass: false,
            });
          } else {
            // LASTMA Traffic Officer
            const lastmaRig = this.buildPedestrian3D(
              skinToneMat,
              sharedLastmaShirt,
              darkTrimMat,
              'LASTMA_BERET',
              seed,
              pedMaterials
            );
            const lx = side * 0.36;
            lastmaRig.mesh.position.set(lx, 0, 2.0);
            marketGroup.add(lastmaRig.mesh);
            peds.push({
              ...lastmaRig,
              role: 'LASTMA',
              baseX: lx,
              currentX: lx,
              baseZ: 2.0,
              walkRangeZ: 0,
              speed: 1.8,
              phase: slot,
              reactedThisPass: false,
            });
          }
        }

        const lampRoll = (slot * 5 + (side > 0 ? 2 : 0)) % 7;
        const lampState: 'OK' | 'FLICKER' | 'DEAD' =
          lampRoll === 0 || lampRoll === 4
            ? 'DEAD'
            : lampRoll === 2 || lampRoll === 5
              ? 'FLICKER'
              : 'OK';

        this.scene.add(root);
        this.roadsideBlocks.push({
          slotIndex: slot,
          side,
          root,
          buildingGroup,
          marketGroup,
          poleTipWorld: new THREE.Vector3(),
          bulbMat,
          lampState,
          lampHalo,
          lampCone,
          lampPool,
          lastWrapZ: 0,
          canopies,
          palmFronds,
          smokePuffs,
          pedestrians: peds,
        });
      }
    }

    // 5. Flock of Soaring Lagos Birds Overhead in the Sunset Sky
    const birdMat = new THREE.MeshBasicMaterial({
      color: '#18131E',
      side: THREE.DoubleSide,
    });
    const wingGeo = new THREE.PlaneGeometry(0.42, 0.16);
    for (let b = 0; b < 12; b++) {
      const birdGrp = new THREE.Group();
      const lPivot = new THREE.Group();
      const rPivot = new THREE.Group();
      const lWing = new THREE.Mesh(wingGeo, birdMat);
      lWing.position.x = -0.21;
      lPivot.add(lWing);
      const rWing = new THREE.Mesh(wingGeo, birdMat);
      rWing.position.x = 0.21;
      rPivot.add(rWing);
      birdGrp.add(lPivot, rPivot);

      const bx = (b % 2 === 0 ? -1 : 1) * (4 + (b * 3.7) % 22);
      const by = 11.5 + (b % 5) * 2.1;
      const bz = -15 - b * 8.5;
      birdGrp.position.set(bx, by, bz);
      this.scene.add(birdGrp);
      this.skyBirds.push({
        group: birdGrp,
        leftWing: lPivot,
        rightWing: rPivot,
        baseX: bx,
        baseY: by,
        speedZ: 6.5 + (b % 4) * 1.8,
        swayPhase: b * 1.35,
      });
    }

    // Continuous Glitch-Free Overhead NEPA Power Lines (80 segments * 8 vertices = 640)
    const maxWireVertices = 640;
    const wirePositions = new Float32Array(maxWireVertices * 3);
    this.nepaWiresGeo = new THREE.BufferGeometry();
    this.nepaWiresGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(wirePositions, 3)
    );
    const wireMat = new THREE.LineBasicMaterial({
      color: '#111116',
      transparent: true,
      opacity: 0.85,
    });
    this.nepaWiresLines = new THREE.LineSegments(this.nepaWiresGeo, wireMat);
    this.nepaWiresLines.frustumCulled = false;
    this.scene.add(this.nepaWiresLines);

    // Stage 2 Lagoon Causeway Support Piers
    const pierGeo = new THREE.BoxGeometry(0.95, 4.5, 1.15);
    const pierMat = new THREE.MeshStandardMaterial({ color: '#272533', roughness: 0.9 });
    for (let i = 0; i < 14; i++) {
      const pier = new THREE.Mesh(pierGeo, pierMat);
      this.scene.add(pier);
      this.bridgePiers.push(pier);
    }
  }

  private buildPedestrian3D(
    skinMat: THREE.Material,
    shirtMat: THREE.Material,
    pantsMat: THREE.Material,
    propType: 'NONE' | 'HEAD_TRAY' | 'LASTMA_BERET' | 'WHEELBARROW',
    seed: number,
    shared: {
      trayMats: THREE.Material[];
      goodsMat: THREE.Material;
      beretMat: THREE.Material;
      barrowMat: THREE.Material;
      sackMat: THREE.Material;
    }
  ): {
    mesh: THREE.Group;
    leftLeg: THREE.Object3D;
    rightLeg: THREE.Object3D;
    leftArm: THREE.Object3D;
    rightArm: THREE.Object3D;
  } {
    // Lazy-init shared realistic painted human face & skin materials once
    if (this.pedFaceMats.length === 0) {
      const skinTones = ['#6B3E26', '#4E2A18', '#7D4B2E'];
      for (const hex of skinTones) {
        this.pedSkinMats.push(
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72, metalness: 0.04 })
        );
        this.pedFaceMats.push(
          new THREE.MeshStandardMaterial({
            map: this.createHumanFaceTexture(hex),
            roughness: 0.68,
            metalness: 0.04,
          })
        );
      }
    }

    const toneIdx = Math.abs(seed) % this.pedFaceMats.length;
    const realSkinMat = this.pedSkinMats[toneIdx] || skinMat;
    const faceMat = this.pedFaceMats[toneIdx] || realSkinMat;

    const g = new THREE.Group();

    // Soft ground contact shadow under feet so NPC never floats
    const shadow = new THREE.Mesh(this.pedShadowGeo, this.pedShadowMat);
    shadow.position.y = 0.015;
    g.add(shadow);

    // 1. Human-Proportioned Tapered Legs + Sneakers with White Soles
    const buildLeg = (xSign: -1 | 1) => {
      const legGrp = new THREE.Group();
      legGrp.position.set(xSign * 0.088, 0.76, 0);
      const trouser = new THREE.Mesh(this.pedLegGeo, pantsMat);
      trouser.position.y = -0.34;
      const shoe = new THREE.Mesh(this.pedShoeGeo, this.pedShoeMat);
      shoe.position.set(0, -0.71, 0.032);
      const sole = new THREE.Mesh(this.pedSoleGeo, this.pedSoleMat);
      sole.position.set(0, -0.75, 0.032);
      legGrp.add(trouser, shoe, sole);
      return legGrp;
    };
    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    g.add(leftLeg, rightLeg);

    // 2. Contoured Human Torso, Belt, Rounded Shoulders & Slender Neck
    const belt = new THREE.Mesh(this.pedBeltGeo, this.pedBeltMat);
    belt.scale.set(1.06, 1, 0.74);
    belt.position.y = 0.79;
    g.add(belt);

    const torso = new THREE.Mesh(this.pedTorsoGeo, shirtMat);
    torso.scale.set(1.12, 1, 0.72);
    torso.position.y = 1.06;
    g.add(torso);

    const shoulders = new THREE.Mesh(this.pedShoulderGeo, shirtMat);
    shoulders.scale.set(1.16, 0.36, 0.7);
    shoulders.position.y = 1.29;
    g.add(shoulders);

    const neck = new THREE.Mesh(this.pedNeckGeo, realSkinMat);
    neck.position.y = 1.36;
    g.add(neck);

    // 3. Articulated Human Arms (Short Shirt Sleeve + Skin Forearm + Rounded Hand)
    const buildArm = (xSign: -1 | 1) => {
      const armGrp = new THREE.Group();
      armGrp.position.set(xSign * 0.22, 1.28, 0);
      const sleeve = new THREE.Mesh(this.pedSleeveGeo, shirtMat);
      sleeve.position.y = -0.09;
      const forearm = new THREE.Mesh(this.pedForearmGeo, realSkinMat);
      forearm.position.y = -0.31;
      const hand = new THREE.Mesh(this.pedHandGeo, realSkinMat);
      hand.position.y = -0.46;
      armGrp.add(sleeve, forearm, hand);
      return armGrp;
    };
    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    g.add(leftArm, rightArm);

    // 4. Sculpted Oval Human Head with Painted Face Texture (eyes, eyebrows, smile) + Hair / Gele
    const head = new THREE.Mesh(this.pedHeadGeo, faceMat);
    head.scale.set(0.92, 1.12, 1.0);
    // Rotate sphere UV seam so painted face sits cleanly on +Z (front of character)
    head.rotation.y = -Math.PI / 2;
    head.position.y = 1.5;
    g.add(head);

    if (propType === 'NONE' || propType === 'WHEELBARROW') {
      const capMat =
        seed % 3 === 0 ? this.pedGeleMats[seed % this.pedGeleMats.length] : this.pedHairMat;
      const crown = new THREE.Mesh(this.pedHairGeo, capMat);
      crown.scale.set(0.98, 0.72, 1.02);
      crown.position.set(0, 1.57, -0.02);
      g.add(crown);
    }

    if (propType === 'HEAD_TRAY') {
      const tray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.28, 0.15, 8),
        shared.trayMats[seed % 2]
      );
      tray.position.y = 1.67;
      g.add(tray);

      const goods = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.14, 0.36),
        shared.goodsMat
      );
      goods.position.y = 1.78;
      g.add(goods);
    } else if (propType === 'LASTMA_BERET') {
      const beret = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.15, 0.08, 8),
        shared.beretMat
      );
      beret.position.set(0.02, 1.56, 0);
      beret.rotation.z = -0.18;
      g.add(beret);
    } else if (propType === 'WHEELBARROW') {
      const barrow = new THREE.Group();
      barrow.position.set(0, 0, 0.68);
      const bin = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.34, 0.78),
        shared.barrowMat
      );
      bin.position.y = 0.52;
      barrow.add(bin);

      const sack = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.28, 0.56),
        shared.sackMat
      );
      sack.position.y = 0.78;
      barrow.add(sack);

      const bWheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8).rotateZ(Math.PI / 2),
        pantsMat
      );
      bWheel.position.set(0, 0.18, 0.36);
      barrow.add(bWheel);
      g.add(barrow);
    }

    return { mesh: g, leftLeg, rightLeg, leftArm, rightArm };
  }

  private build3DRainSystem(): THREE.LineSegments {
    const pts: number[] = [];
    for (let i = 0; i < 240; i++) {
      const rx = (Math.random() - 0.5) * 24;
      const ry = Math.random() * 16;
      const rz = -Math.random() * 55 + 5;
      pts.push(rx, ry, rz, rx - 0.15, ry - 0.85, rz);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#BAE6FD',
      transparent: true,
      opacity: 0.35,
    });
    return new THREE.LineSegments(geo, mat);
  }

  // ============================================================================
  // GEOMETRY & PROCEDURAL PBR TEXTURE HELPERS
  // ============================================================================

  private createRibbonGeometry(segments: number): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const normals = new Float32Array((segments + 1) * 2 * 3);
    const uvs = new Float32Array((segments + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const v = i / segments;
      normals[i * 6 + 1] = 1;
      normals[i * 6 + 4] = 1;
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;

      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createExtrudedWallGeometry(segments: number): THREE.BufferGeometry {
    // 4 vertices per slice: [outerBottom, outerTop, innerTop, innerBottom]
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array((segments + 1) * 4 * 3);
    const normals = new Float32Array((segments + 1) * 4 * 3);
    const uvs = new Float32Array((segments + 1) * 4 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = (i / segments) * 18;
      for (let k = 0; k < 4; k++) {
        normals[(i * 4 + k) * 3 + 1] = k === 1 || k === 2 ? 1 : 0.35;
        uvs[(i * 4 + k) * 2] = u;
        uvs[(i * 4 + k) * 2 + 1] = k / 3;
      }
      if (i < segments) {
        const base = i * 4;
        const next = (i + 1) * 4;
        for (let f = 0; f < 3; f++) {
          indices.push(base + f, next + f, base + f + 1);
          indices.push(base + f + 1, next + f, next + f + 1);
        }
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private setExtrudedWallCrossSection(
    geo: THREE.BufferGeometry,
    sliceIdx: number,
    xLeft: number,
    xRight: number,
    yBase: number,
    height: number,
    z: number
  ) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const base = sliceIdx * 4;
    const bevel = (xRight - xLeft) * 0.18;
    pos.setXYZ(base, xLeft, yBase, z);
    pos.setXYZ(base + 1, xLeft + bevel, yBase + height, z);
    pos.setXYZ(base + 2, xRight - bevel, yBase + height, z);
    pos.setXYZ(base + 3, xRight, yBase, z);
  }

  private compositeLaneMarkingsOnAsphalt(img: HTMLImageElement): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Tile the photorealistic AI asphalt 2x2 across the 3-lane highway canvas
    ctx.drawImage(img, 0, 0, 512, 512);
    ctx.drawImage(img, 512, 0, 512, 512);
    ctx.drawImage(img, 0, 512, 512, 512);
    ctx.drawImage(img, 512, 512, 512, 512);

    this.paint3LaneMarkings(ctx, 1024, 1024);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    tex.repeat.set(1, 14);
    return tex;
  }

  private createProceduralRoadAlbedo(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#22202B';
    ctx.fillRect(0, 0, 1024, 1024);

    // Coarse crushed bitumen stone aggregate
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(255,248,235,0.065)' : 'rgba(8,7,12,0.28)';
      ctx.fillRect(x, y, 2.5, 3);
    }

    this.paint3LaneMarkings(ctx, 1024, 1024);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.repeat.set(1, 14);
    return tex;
  }

  private paint3LaneMarkings(ctx: CanvasRenderingContext2D, w: number, h: number) {
    // 1. Gritty Lagos Asphalt Weathering: Tar Repair Patches, Cracks & Dusty Curb Edge Debris!
    // Warm laterite road dust & scattered grit hugging both striped kerb shoulders
    const leftGrit = ctx.createLinearGradient(0, 0, w * 0.11, 0);
    leftGrit.addColorStop(0, 'rgba(128, 78, 48, 0.55)');
    leftGrit.addColorStop(0.55, 'rgba(92, 60, 40, 0.22)');
    leftGrit.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftGrit;
    ctx.fillRect(0, 0, w * 0.11, h);

    const rightGrit = ctx.createLinearGradient(w, 0, w * 0.89, 0);
    rightGrit.addColorStop(0, 'rgba(128, 78, 48, 0.55)');
    rightGrit.addColorStop(0.55, 'rgba(92, 60, 40, 0.22)');
    rightGrit.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rightGrit;
    ctx.fillRect(w * 0.89, 0, w * 0.11, h);

    // Dark repaired bitumen tar patches (gives unmistakable high-speed ground rush!)
    const patches = [
      { x: 140, y: 120, pw: 150, ph: 86 },
      { x: 590, y: 310, pw: 190, ph: 112 },
      { x: 240, y: 640, pw: 165, ph: 92 },
      { x: 740, y: 790, pw: 145, ph: 118 },
      { x: 410, y: 880, pw: 130, ph: 76 },
    ];
    for (const p of patches) {
      ctx.fillStyle = 'rgba(10, 9, 16, 0.42)';
      ctx.fillRect(p.x, p.y, p.pw, p.ph);
      ctx.strokeStyle = 'rgba(6, 5, 10, 0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(p.x, p.y, p.pw, p.ph);
    }

    // Fine irregular asphalt stress cracks across lanes
    ctx.strokeStyle = 'rgba(5, 4, 9, 0.58)';
    ctx.lineWidth = 2.2;
    for (let c = 0; c < 14; c++) {
      let cx = ((c * 197 + 73) % (w - 160)) + 80;
      let cy = (c * 131 + 40) % h;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += ((c + s) % 2 === 0 ? 1 : -1) * (14 + ((c * 17 + s * 23) % 24));
        cy += 18 + ((c * 11 + s * 19) % 26);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Dark oil drip center streaks & polished tire-wear tracks down each of the 3 lanes
    for (const laneFrac of [1 / 6, 3 / 6, 5 / 6]) {
      const lx = w * laneFrac;
      const oilGrad = ctx.createLinearGradient(lx - 52, 0, lx + 52, 0);
      oilGrad.addColorStop(0, 'rgba(0,0,0,0)');
      oilGrad.addColorStop(0.5, 'rgba(7,6,12,0.44)');
      oilGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = oilGrad;
      ctx.fillRect(lx - 52, 0, 104, h);
    }

    // Worn Thermoplastic White Dashed Lane Dividers at 1/3 and 2/3 width + Cat's-Eye Studs
    for (const divFrac of [1 / 3, 2 / 3]) {
      const dx = w * divFrac;
      for (let y = 24; y < h; y += 256) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        ctx.fillRect(dx - 8, y, 16, 138);
        // Amber reflective cat's-eye stud
        ctx.fillStyle = '#FF9500';
        ctx.fillRect(dx - 7, y + 178, 14, 18);
      }
    }

    // Bridge steel expansion joint seam
    ctx.fillStyle = 'rgba(10, 9, 14, 0.7)';
    ctx.fillRect(0, 508, w, 8);
  }

  private createProceduralAsphaltBump(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6500; i++) {
      const v = Math.floor(85 + Math.random() * 85);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 36);
    return tex;
  }

  private createProceduralWaterNormal(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgb(148,136,255)' : 'rgb(110,120,255)';
      ctx.fillRect(0, y, 256, 3);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 24);
    return tex;
  }

  private createProceduralDanfoSideTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(0, 0, 512, 256);
    // Tinted Passenger Windows
    ctx.fillStyle = '#0F172A';
    for (let wx = 32; wx < 460; wx += 92) {
      ctx.fillRect(wx, 34, 74, 72);
    }
    // Iconic Black Lagos Danfo Waist Stripe
    ctx.fillStyle = '#111015';
    ctx.fillRect(0, 132, 512, 34);
    ctx.fillStyle = '#FF2E2E';
    ctx.fillRect(0, 168, 512, 10);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createProceduralDanfoRearTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#FFE052');
    g.addColorStop(0.5, '#FFCC00');
    g.addColorStop(1, '#C98A00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(38, 72, 204, 150);
    ctx.fillRect(270, 72, 204, 150);

    ctx.fillStyle = '#111015';
    ctx.fillRect(0, 260, 512, 68);
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '900 30px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NO PADDY FOR JUNGLE', 256, 304);

    ctx.fillStyle = '#FFCC00';
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 8;
    ctx.strokeRect(186, 368, 140, 54);
    ctx.fillStyle = '#0D0C10';
    ctx.font = '900 26px monospace';
    ctx.fillText('LSR-882X', 256, 404);

    ctx.fillStyle = '#18171F';
    ctx.fillRect(0, 452, 512, 60);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createProceduralKekeRearTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1B1A22';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(36, 26, 184, 74);
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(0, 128, 256, 128);
    ctx.fillStyle = '#111015';
    ctx.fillRect(32, 142, 192, 34);
    ctx.fillStyle = '#FFCC00';
    ctx.font = '900 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GOD DEY', 128, 166);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBarricadeStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#FF2E2E';
    for (let x = -128; x < 640; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.lineTo(x + 64, 0);
      ctx.lineTo(x + 112, 0);
      ctx.lineTo(x + 48, 128);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#0D0C10';
    ctx.fillRect(156, 28, 200, 72);
    ctx.fillStyle = '#FFCC00';
    ctx.font = '900 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LASG STOP', 256, 75);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAgberoVestTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(18, 14);
    ctx.lineTo(110, 108);
    ctx.moveTo(110, 14);
    ctx.lineTo(18, 108);
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 102, 128, 14);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createExpressBadgeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#0D0C10';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#0D0C10';
    ctx.font = '900 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXPRESS', 128, 66);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSignboardTexture(title: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#15803D';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 108);
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 66);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSkyscraperWindowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 12; y < 244; y += 16) {
      for (let x = 10; x < 118; x += 18) {
        if ((x * 7 + y * 13) % 5 !== 0) {
          ctx.fillStyle = (x + y) % 4 === 0 ? '#FFE8A3' : '#FFB703';
          ctx.fillRect(x, y, 10, 8);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private refreshFacadeTextures() {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.name === 'lagosApartmentMat') {
              m.map = this.apartmentTex;
              m.needsUpdate = true;
            } else if (m.name === 'lagosShopfrontMat') {
              m.map = this.shopfrontTex;
              m.needsUpdate = true;
            } else if (m.name === 'lagosPlazaMat') {
              m.map = this.plazaTex;
              m.needsUpdate = true;
            } else if (m.name === 'lagosTownhouseMat') {
              m.map = this.townhouseTex;
              m.needsUpdate = true;
            } else if (m.name === 'lagosContainerMat') {
              m.map = this.containerTex;
              m.needsUpdate = true;
            }
          }
        }
      }
    });
  }

  private createWeatheredPlasterTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    // Sun-baked Lagos concrete stucco base with subtle tropical vertical rain weathering
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#D4C2AE');
    g.addColorStop(0.7, '#E4D4C2');
    g.addColorStop(1, '#AC8E76');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // Horizontal floor-slab concrete bands
    ctx.fillStyle = 'rgba(72, 54, 42, 0.22)';
    for (let y = 42; y < 240; y += 64) {
      ctx.fillRect(0, y, 256, 6);
    }
    // Subtle weathered tropical rain streaks
    for (let i = 0; i < 42; i++) {
      const x = (i * 37) % 256;
      const h = 30 + ((i * 53) % 110);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(68, 50, 38, 0.08)' : 'rgba(255, 244, 230, 0.06)';
      ctx.fillRect(x, 0, 4 + (i % 5), h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createHumanFaceTexture(skinHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    // Base rich skin tone
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, 256, 128);

    // Subtle warm cheek & forehead highlight centered on front UV (x = 128)
    const faceGlow = ctx.createRadialGradient(128, 66, 6, 128, 66, 44);
    faceGlow.addColorStop(0, 'rgba(255, 210, 175, 0.16)');
    faceGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = faceGlow;
    ctx.fillRect(0, 0, 256, 128);

    // Hairline across top & back of head
    ctx.fillStyle = '#140F0E';
    ctx.fillRect(0, 0, 256, 32);
    ctx.fillRect(0, 32, 74, 48);
    ctx.fillRect(182, 32, 74, 48);

    // Natural eyebrows
    ctx.strokeStyle = '#140E0C';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(106, 52);
    ctx.quadraticCurveTo(114, 48, 121, 52);
    ctx.moveTo(135, 52);
    ctx.quadraticCurveTo(142, 48, 150, 52);
    ctx.stroke();

    // Expressive eyes (sclera + dark iris + bright catchlight)
    for (const ex of [114, 142]) {
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(ex, 61, 6.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#18100C';
      ctx.beginPath();
      ctx.arc(ex, 61, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - 1.1, 59.8, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle nose bridge shadow
    ctx.fillStyle = 'rgba(20, 10, 6, 0.25)';
    ctx.beginPath();
    ctx.ellipse(128, 73, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm friendly smile
    ctx.strokeStyle = '#2B1310';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(128, 82, 9.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.arc(128, 83.5, 6.5, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createHeadlightBeamTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    // Soft conical motorcycle headlight pool fading smoothly forward along the asphalt
    const grad = ctx.createLinearGradient(0, 512, 0, 0);
    grad.addColorStop(0, 'rgba(255, 232, 165, 0.85)');
    grad.addColorStop(0.28, 'rgba(255, 214, 130, 0.48)');
    grad.addColorStop(0.68, 'rgba(255, 195, 100, 0.14)');
    grad.addColorStop(1, 'rgba(255, 185, 85, 0)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(106, 512);
    ctx.lineTo(150, 512);
    ctx.lineTo(250, 0);
    ctx.lineTo(6, 0);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);
    ctx.restore();

    // Soft side vignette so cone edges feather naturally
    ctx.globalCompositeOperation = 'destination-in';
    const sideMask = ctx.createRadialGradient(128, 390, 24, 128, 280, 220);
    sideMask.addColorStop(0, 'rgba(255,255,255,1)');
    sideMask.addColorStop(0.65, 'rgba(255,255,255,0.6)');
    sideMask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sideMask;
    ctx.fillRect(0, 0, 256, 512);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPalmFrondTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 256);

    // Central arching palm stem (rachis)
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 252);
    ctx.lineTo(64, 10);
    ctx.stroke();

    // Tapered organic tropical palm leaflets fanning out on both sides
    for (let y = 24; y <= 238; y += 11) {
      const t = (y - 24) / 214;
      const span = Math.sin(t * Math.PI) * 56 + 6;
      ctx.strokeStyle = y % 22 === 0 ? '#2E7D32' : '#1B5E20';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      // Left leaflet
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.quadraticCurveTo(64 - span * 0.55, y - 5, 64 - span, y + 8);
      ctx.stroke();
      // Right leaflet
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.quadraticCurveTo(64 + span * 0.55, y - 5, 64 + span, y + 8);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createLampGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
    g.addColorStop(0.28, 'rgba(255, 185, 78, 0.45)');
    g.addColorStop(0.65, 'rgba(255, 130, 40, 0.12)');
    g.addColorStop(1, 'rgba(255, 120, 30, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createMotorcycleTireTreadTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Deep charcoal vulcanized rubber base with subtle dusty Lagos road sheen in center
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#101014');
    grad.addColorStop(0.32, '#242328');
    grad.addColorStop(0.5, '#2E2B2A');
    grad.addColorStop(0.68, '#242328');
    grad.addColorStop(1, '#101014');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Circumferential center water-channel groove
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 122, 256, 12);

    // High-contrast V-chevron motorcycle tread blocks around the circumference (X axis = around wheel!)
    ctx.strokeStyle = '#060608';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (let x = -32; x < 288; x += 32) {
      // Upper V-groove
      ctx.beginPath();
      ctx.moveTo(x, 122);
      ctx.lineTo(x + 22, 22);
      ctx.stroke();

      // Lower V-groove
      ctx.beginPath();
      ctx.moveTo(x, 134);
      ctx.lineTo(x + 22, 234);
      ctx.stroke();

      // Subtle bright rubber highlight on the raised tread lug edge so spin motion pops clearly!
      ctx.strokeStyle = 'rgba(130, 122, 114, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 10, 114);
      ctx.lineTo(x + 28, 30);
      ctx.moveTo(x + 10, 142);
      ctx.lineTo(x + 28, 226);
      ctx.stroke();

      ctx.strokeStyle = '#060608';
      ctx.lineWidth = 9;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBlackWhiteKerbTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#111116';
    ctx.fillRect(128, 0, 128, 64);
    // Subtle road dust grime along bottom edge
    ctx.fillStyle = 'rgba(120, 82, 55, 0.28)';
    ctx.fillRect(0, 46, 256, 18);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(22, 1);
    return tex;
  }

  private createSidewalkGroundTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    // Warm dusty terracotta/laterite outer Lagos earth + concrete pedestrian walkway slabs near road
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#8A4F38');
    g.addColorStop(0.55, '#9E6248');
    g.addColorStop(0.78, '#8C857B');
    g.addColorStop(1, '#9E978E');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Paving slab joints along inner sidewalk strip
    ctx.strokeStyle = 'rgba(25, 22, 20, 0.28)';
    ctx.lineWidth = 3;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(350, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Natural tropical dust & pebble grain
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(255,235,210,0.06)' : 'rgba(20,14,10,0.12)';
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1, 16);
    return tex;
  }

  private createGhanaMustGoTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.82)';
    for (let x = 0; x < 128; x += 32) {
      ctx.fillRect(x, 0, 14, 128);
    }
    ctx.fillStyle = 'rgba(29, 78, 216, 0.78)';
    for (let y = 0; y < 128; y += 32) {
      ctx.fillRect(0, y, 128, 14);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createUmbrellaCanopyTexture(c1: string, c2: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const stripes = 8;
    const sw = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(i * sw, 0, sw + 1, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createShopSignTexture(
    title: string,
    subtitle: string,
    bg: string,
    fg: string
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = fg;
    ctx.font = '900 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 76);
    ctx.font = '700 24px sans-serif';
    ctx.fillText(subtitle, 256, 122);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createProceduralShopfrontFallback(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#C89D7C';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#334155';
    ctx.fillRect(24, 90, 92, 166);
    ctx.fillStyle = '#78350F';
    ctx.fillRect(140, 90, 92, 166);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createProceduralApartmentFallback(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#D6B588';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#1E293B';
    for (let y = 24; y < 220; y += 76) {
      for (let x = 24; x < 220; x += 76) {
        ctx.fillRect(x, y, 48, 42);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Removes pure `#FF00FF` chroma-key magenta background + desaturates edge spill,
   * and tightly auto-crops to the non-transparent vehicle/rider bounding box so 100% of the
   * 3D mesh UV fits the photorealistic vehicle!
   */
  private keyOutMagentaBackground(
    img: HTMLImageElement,
    preserveInteriorWindowTint: boolean,
    skinVariant?: BikeSkinId
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return null;

    const work = document.createElement('canvas');
    work.width = srcW;
    work.height = srcH;
    const ctx = work.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, srcW, srcH);
    const imgData = ctx.getImageData(0, 0, srcW, srcH);
    const d = imgData.data;

    let minX = srcW;
    let minY = srcH;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < srcH; y++) {
      const ny = y / srcH;
      for (let x = 0; x < srcW; x++) {
        const nx = x / srcW;
        const i = (y * srcW + x) * 4;
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];

        // Magenta dominance metric: high Red + high Blue, very low Green
        const rbMin = Math.min(r, b);
        const magentaScore = rbMin - g;

        // Protect Keke Napep interior rear vinyl window (center-upper region) converting magenta see-through into dark smoked glass!
        const inWindowZone =
          preserveInteriorWindowTint &&
          nx > 0.34 &&
          nx < 0.66 &&
          ny > 0.21 &&
          ny < 0.41;

        if (inWindowZone && magentaScore > 55) {
          // Turn magenta window background into realistic dark tinted windshield glass
          const blend = Math.min(1, (magentaScore - 55) / 110);
          d[i] = Math.round(r * (1 - blend) + 18 * blend);
          d[i + 1] = Math.round(g * (1 - blend) + 27 * blend);
          d[i + 2] = Math.round(b * (1 - blend) + 42 * blend);
          d[i + 3] = 242;
        } else if (magentaScore > 95 && r > 145 && b > 145) {
          // Pure background magenta -> transparent
          d[i + 3] = 0;
        } else if (magentaScore > 42 && r > 110 && b > 105) {
          // Feather anti-aliased silhouette edge & Suppress purple fringe spill!
          const alphaFrac = 1 - (magentaScore - 42) / 53;
          d[i + 3] = Math.max(0, Math.min(255, Math.round(alphaFrac * 255)));
          // Neutralize magenta color spill on edge pixels
          const neutral = Math.round((r * 0.35 + g * 0.5 + b * 0.15));
          d[i] = neutral;
          d[i + 2] = neutral;
        } else if (skinVariant && skinVariant !== 'RED_BOXER' && d[i + 3] > 60) {
          // Photorealistic paint re-tinting for crimson bike chassis, delivery cargo box & helmet!
          // Excludes yellow hi-vis vest (high G), chrome/white lettering (high G & B), dark tires, and glowing center brake lamp.
          const inBrakeLamp = nx > 0.45 && nx < 0.55 && ny > 0.54 && ny < 0.62;
          const redDominance = r - Math.max(g, b);
          if (!inBrakeLamp && r > 85 && redDominance > 36 && r > g * 1.48 && r > b * 1.42) {
            const blend = Math.min(1, (redDominance - 36) / 55);
            const lum = (r * 0.52 + g * 0.33 + b * 0.15) / 255;
            if (skinVariant === 'LAGOS_GREEN') {
              // Metallic Yaba Emerald Forest Green
              const grR = Math.min(255, Math.round(lum * 55));
              const grG = Math.min(255, Math.round(lum * 265 + 16));
              const grB = Math.min(255, Math.round(lum * 115));
              d[i] = Math.round(r * (1 - blend) + grR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + grG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + grB * blend);
            } else if (skinVariant === 'OBALENDE_BLUE') {
              // Deep Metallic Cobalt Blue
              const blR = Math.min(255, Math.round(lum * 42));
              const blG = Math.min(255, Math.round(lum * 135 + 8));
              const blB = Math.min(255, Math.round(lum * 315 + 24));
              d[i] = Math.round(r * (1 - blend) + blR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + blG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + blB * blend);
            } else if (skinVariant === 'GOLD_AGBERO') {
              // Gleaming 24K Gold / Danfo-Yellow metallic finish
              const goldR = Math.min(255, Math.round(lum * 315 + 22));
              const goldG = Math.min(255, Math.round(lum * 238 + 8));
              const goldB = Math.min(255, Math.round(lum * 55));
              d[i] = Math.round(r * (1 - blend) + goldR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + goldG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + goldB * blend);
            } else if (skinVariant === 'STEALTH_BLACK') {
              // Matte Carbon-Black / Gunmetal Stealth
              const st = Math.min(255, Math.round(lum * 118 + 12));
              d[i] = Math.round(r * (1 - blend) + st * blend);
              d[i + 1] = Math.round(g * (1 - blend) + st * blend);
              d[i + 2] = Math.round(b * (1 - blend) + (st + 6) * blend);
            } else if (skinVariant === 'CYBER_LAGOS') {
              // Anodized Eko-Atlantic Electric Cyan & Ultraviolet Pearlescent finish
              const pearlShift = Math.max(0, Math.min(1, (ny - 0.15) * 1.35));
              const cyR = Math.min(255, Math.round(lum * (25 + pearlShift * 95)));
              const cyG = Math.min(255, Math.round(lum * (275 - pearlShift * 55) + 14));
              const cyB = Math.min(255, Math.round(lum * 310 + 28));
              d[i] = Math.round(r * (1 - blend) + cyR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + cyG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + cyB * blend);
            } else if (skinVariant === 'VI_ROYAL') {
              // Bespoke Pearl-White & Subtle Rose-Gold Flagship Finish
              const prR = Math.min(255, Math.round(lum * 320 + 75));
              const prG = Math.min(255, Math.round(lum * 298 + 65));
              const prB = Math.min(255, Math.round(lum * 290 + 62));
              d[i] = Math.round(r * (1 - blend) + prR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + prG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + prB * blend);
            }
          }
        }

        if (d[i + 3] > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    if (maxX <= minX || maxY <= minY) {
      const fallback = new THREE.CanvasTexture(work);
      fallback.colorSpace = THREE.SRGBColorSpace;
      return fallback;
    }

    // Tightly crop around the vehicle/rider silhouette (bottom flush with tires so it sits right on the asphalt!)
    const padX = Math.round((maxX - minX) * 0.03);
    const padTop = Math.round((maxY - minY) * 0.02);
    const cropX = Math.max(0, minX - padX);
    const cropY = Math.max(0, minY - padTop);
    const cropW = Math.min(srcW - cropX, maxX - minX + padX * 2);
    const cropH = Math.min(srcH - cropY, maxY - cropY + 2);

    const cropped = document.createElement('canvas');
    cropped.width = cropW;
    cropped.height = cropH;
    const cctx = cropped.getContext('2d')!;
    cctx.drawImage(work, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const tex = new THREE.CanvasTexture(cropped);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  /**
   * Flood-fills from the 4 corners of `danfo_rear.jpg` to remove only the exterior white studio background
   * around the curved VW T3 bus roof & under-bumper while preserving 100% of the white "NO PADDY FOR JUNGLE" text & reverse lamps!
   */
  private keyOutWhiteBackground(img: HTMLImageElement): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (px: number, py: number) => {
      if (px < 0 || px >= w || py < 0 || py >= h) return;
      const idx = py * w + px;
      if (visited[idx]) return;
      const p = idx * 4;
      if (d[p] > 232 && d[p + 1] > 232 && d[p + 2] > 228) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    // Seed flood-fill along outer border pixels
    for (let x = 0; x < w; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      tryEnqueue(0, y);
      tryEnqueue(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      d[idx * 4 + 3] = 0;
      const px = idx % w;
      const py = (idx - px) / w;
      tryEnqueue(px - 1, py);
      tryEnqueue(px + 1, py);
      tryEnqueue(px, py - 1);
      tryEnqueue(px, py + 1);
    }

    ctx.putImageData(imgData, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  private refreshPoolRearTextures() {
    const updateGroupMats = (grp: THREE.Object3D) => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.name === 'danfoRearMat') {
                m.map = this.danfoRearTex;
                m.needsUpdate = true;
              } else if (m.name === 'danfoSideMat') {
                m.map = this.danfoSideTex;
                m.needsUpdate = true;
              } else if (m.name === 'kekeRearMat') {
                m.map = this.kekeRearTex;
                m.needsUpdate = true;
              }
            }
          }
        }
      });
    };

    for (const item of this.obstaclePool) {
      updateGroupMats(item.group);
    }
    if (this.bossDanfoGroup) {
      updateGroupMats(this.bossDanfoGroup);
    }
  }

  public dispose() {
    this.modelLoader?.dispose();
    this.envRenderTarget?.dispose();
    this.renderer.dispose();
  }
}
