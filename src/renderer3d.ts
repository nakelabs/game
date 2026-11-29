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
  private barrierTex: THREE.Texture;
  private danfoRearTex: THREE.Texture;
  private danfoSideTex: THREE.Texture;
  private kekeRearTex: THREE.Texture;
  private bikePhotoTex: THREE.Texture | null = null;
  private bikePhotoSkins: Partial<Record<BikeSkinId, THREE.CanvasTexture>> = {};
  private bikePhotoCardMesh!: THREE.Mesh;
  private bikeProceduralSubgroup!: THREE.Group;
  private lobbyOrbitAngle = 0;

  // Dynamic Highway Ribbon Geometry (supports live 3D roadCurve + roadCrest!)
  private roadRibbonGeo: THREE.BufferGeometry;
  private leftBarrierGeo: THREE.BufferGeometry;
  private rightBarrierGeo: THREE.BufferGeometry;
  private leftRumbleGeo: THREE.BufferGeometry;
  private rightRumbleGeo: THREE.BufferGeometry;
  private leftRailGeo: THREE.BufferGeometry;
  private rightRailGeo: THREE.BufferGeometry;
  private streetPoles: Array<{
    leftGroup: THREE.Group;
    rightGroup: THREE.Group;
    bulbMatL: THREE.MeshBasicMaterial;
    bulbMatR: THREE.MeshBasicMaterial;
  }> = [];
  private bridgePiers: THREE.Mesh[] = [];
  private horizonGroup: THREE.Group;
  private warningBeacons: THREE.MeshBasicMaterial[] = [];

  // Player 3D Motorcycle & Rider
  private playerGroup: THREE.Group;
  private bikeBodyGroup: THREE.Group;
  private rearWheelMesh!: THREE.Mesh;
  private frontWheelMesh!: THREE.Mesh;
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

  // Shared Geometries & Materials
  private wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18);
  private danfoRearCanvasTex: THREE.CanvasTexture;
  private kekeRearCanvasTex: THREE.CanvasTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#2A1529', 0.0068);

    this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.2, 320);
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

    this.barrierTex = this.createProceduralConcreteTexture();
    loader.load('./assets/concrete_barrier.jpg', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.repeat.set(18, 1);
      this.barrierTex = tex;
      this.updateBarrierMaterialTexture(tex);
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

    loader.load('./assets/bike_rider_rear.jpg', (tex) => {
      const redTex = this.keyOutMagentaBackground(tex.image, false, 'RED_BOXER');
      const goldTex = this.keyOutMagentaBackground(tex.image, false, 'GOLD_AGBERO');
      const cyberTex = this.keyOutMagentaBackground(tex.image, false, 'CYBER_LAGOS');
      if (redTex) {
        this.bikePhotoSkins.RED_BOXER = redTex;
        if (goldTex) this.bikePhotoSkins.GOLD_AGBERO = goldTex;
        if (cyberTex) this.bikePhotoSkins.CYBER_LAGOS = cyberTex;
        this.bikePhotoTex = this.bikePhotoSkins[this.currentSkinId || 'RED_BOXER'] || redTex;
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

    // 2. Physically-Based Lighting Setup
    this.hemiLight = new THREE.HemisphereLight('#FFB36B', '#1B1528', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFAE42', 2.45);
    this.sunLight.position.set(-16, 18, -36);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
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
    const skyGeo = new THREE.SphereGeometry(260, 32, 20);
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

    // 6. Dynamic Curved & Arched 3rd Mainland Bridge Deck, Jersey Barriers & Streetlamps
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

    const rumbleTex = this.createHazardRumbleTexture();
    const rumbleMat = new THREE.MeshStandardMaterial({
      map: rumbleTex,
      roughness: 0.5,
      metalness: 0.1,
    });
    this.leftRumbleGeo = this.createRibbonGeometry(80);
    this.rightRumbleGeo = this.createRibbonGeometry(80);
    const leftRumble = new THREE.Mesh(this.leftRumbleGeo, rumbleMat);
    const rightRumble = new THREE.Mesh(this.rightRumbleGeo, rumbleMat);
    leftRumble.receiveShadow = true;
    rightRumble.receiveShadow = true;
    this.scene.add(leftRumble, rightRumble);

    const barrierMat = new THREE.MeshStandardMaterial({
      map: this.barrierTex,
      bumpMap: this.roadBumpTex,
      bumpScale: 0.025,
      roughness: 0.82,
      metalness: 0.08,
    });
    barrierMat.name = 'jerseyBarrierMat';
    this.leftBarrierGeo = this.createExtrudedWallGeometry(80);
    this.rightBarrierGeo = this.createExtrudedWallGeometry(80);
    const leftBarrier = new THREE.Mesh(this.leftBarrierGeo, barrierMat);
    const rightBarrier = new THREE.Mesh(this.rightBarrierGeo, barrierMat);
    leftBarrier.castShadow = true;
    leftBarrier.receiveShadow = true;
    rightBarrier.castShadow = true;
    rightBarrier.receiveShadow = true;
    this.scene.add(leftBarrier, rightBarrier);

    const railMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.3,
      metalness: 0.85,
    });
    this.leftRailGeo = this.createRibbonGeometry(80);
    this.rightRailGeo = this.createRibbonGeometry(80);
    this.scene.add(
      new THREE.Mesh(this.leftRailGeo, railMat),
      new THREE.Mesh(this.rightRailGeo, railMat)
    );

    this.initStreetlightPolesAndPiers();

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

    // 10. Pre-Warm 3D Obstacle & Pickup Pools + Compile GPU Shaders Upfront (Zero mid-run frame drops!)
    this.prewarmPools();
  }

  private prewarmPools() {
    const prewarmTypes: ObstacleType[] = ['DANFO', 'DANFO', 'DANFO', 'DANFO', 'KEKE', 'KEKE', 'KEKE', 'BARRICADE', 'BARRICADE'];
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
    isLobbyShowcase = false,
    previewSkinId?: BikeSkinId | null
  ) {
    const isBoosting =
      !isLobbyShowcase &&
      (engine.boosterTimeRemaining > 0 || engine.player.slipstreamBoostTimer > 0);
    const stageMod = (engine.stageIndex - 1) % 3;

    // 1. Update Stage Atmosphere, Sky Shader & Wetness Roughness
    this.updateStageLighting(stageMod, engine);

    // 2. Scroll PBR Road, Barrier & Water Textures smoothly
    const scrollMeters = engine.roadScrollOffset * WORLD_SCALE * 2.15;
    if (this.roadMat.map) {
      this.roadMat.map.offset.y = -(scrollMeters * 0.085);
    }
    this.roadBumpTex.offset.y = -(scrollMeters * 0.15);
    this.barrierTex.offset.x = scrollMeters * 0.18;
    this.waterNormalTex.offset.x = engine.elapsedTime * 0.03;
    this.waterNormalTex.offset.y = -(scrollMeters * 0.015);
    this.roadMat.roughness = stageMod === 2 ? 0.24 : stageMod === 1 ? 0.44 : 0.62;
    this.roadMat.metalness = stageMod === 2 ? 0.48 : 0.16;

    // 3. Deform 3D Road Deck, Rumble Strips, Concrete Jersey Barriers & Steel Handrails along live Curve & Crest
    this.updateCurvedHighwayGeometry(engine);
    this.updateStreetlightsAndPiers(engine, stageMod);

    // Shift distant skyline/bridge tower to align with curved vanishing point
    const horizonPos = this.toWorld3D(ROAD_CENTER_X, -980, engine);
    this.horizonGroup.position.x = horizonPos.x * 0.85;
    const pulse = 0.45 + 0.55 * Math.sin(engine.elapsedTime * 7);
    for (const mat of this.warningBeacons) {
      mat.color.setRGB(1.0, 0.12 * pulse, 0.12 * pulse);
    }

    // 4. Update Player 3D Motorcycle, Loadout Skin, Wheel Spin, Lean & Wheelie Pitch
    this.syncPlayerMotorcycle(engine, isBoosting, isLobbyShowcase, previewSkinId);

    // 5. Update Camera: Call of Duty-Style Close 3D Loadout Showcase Camera vs Steady 3D Chase Camera
    const playerWorldX = (engine.player.x - ROAD_CENTER_X) * WORLD_SCALE;
    if (isLobbyShowcase) {
      this.lobbyOrbitAngle += 0.012;
      const swayX = Math.sin(this.lobbyOrbitAngle) * 0.68;
      const targetLobbyY = 1.56 + Math.cos(this.lobbyOrbitAngle * 0.7) * 0.07;
      const targetLobbyZ = 3.45;
      this.camera.position.x += (playerWorldX + swayX - 0.18 - this.camera.position.x) * 0.09;
      this.camera.position.y += (targetLobbyY - this.camera.position.y) * 0.09;
      this.camera.position.z += (targetLobbyZ - this.camera.position.z) * 0.09;
      this.camera.lookAt(playerWorldX - 0.22, 1.02, -3.2);
    } else {
      const camTargetX = playerWorldX * 0.62;
      this.camera.position.x += (camTargetX - this.camera.position.x) * 0.18;
      const targetCamY = engine.player.isWheelie ? 2.65 : 2.92;
      const targetCamZ = isBoosting ? 6.95 : 6.25;
      this.camera.position.y += (targetCamY - this.camera.position.y) * 0.14;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * 0.12;

      if (engine.shakeTimeRemaining > 0) {
        const p = engine.shakeTimeRemaining / 0.42;
        const mag = Math.min(0.14, engine.shakeIntensity * 0.007) * p;
        this.camera.position.x += Math.sin(engine.elapsedTime * 45) * mag;
        this.camera.position.y += Math.cos(engine.elapsedTime * 38) * mag;
      }

      const lookAhead = this.toWorld3D(
        ROAD_CENTER_X + (engine.player.x - ROAD_CENTER_X) * 0.35,
        -80,
        engine
      );
      this.camera.lookAt(lookAhead.x, lookAhead.y + 1.05, -22);
    }

    // Move directional shadow frustum with player X
    this.sunLight.target.position.set(playerWorldX, 0, -14);
    this.sunLight.target.updateMatrixWorld();

    // 6. Sync All 3D Traffic Vehicles (Danfo Buses, Keke Napeps, LASG Barricades)
    this.syncObstacles3D(engine);

    // 7. Sync Collectibles, Power-Ups, Road Hazards, Overhead Toll Gantries, VIP Convoy & Boss Danfo
    this.syncCollectiblesAndPowerUps3D(engine);
    this.syncHazardsAndGantries3D(engine);
    this.syncBossAndVip3D(engine);
    this.syncParticlesAndRain3D(engine);

    this.renderer.render(this.scene, this.camera);
  }

  private updateStageLighting(stageMod: number, _engine: AgberoGameEngine) {
    if (stageMod === 0) {
      // Stage 1: 3rd Mainland Golden Hour Sunset
      this.skyUniforms.uTopColor.value.set('#0B0617');
      this.skyUniforms.uMidColor.value.set('#6E1D35');
      this.skyUniforms.uHorizonColor.value.set('#FF9224');
      this.skyUniforms.uSunColor.value.set('#FFF6D6');
      this.sunLight.color.set('#FFB04A');
      this.hemiLight.color.set('#FFB36B');
      (this.scene.fog as THREE.FogExp2).color.set('#38182C');
      this.waterMat.color.set('#22182E');
    } else if (stageMod === 1) {
      // Stage 2: Eko Bridge Neon Dusk
      this.skyUniforms.uTopColor.value.set('#040410');
      this.skyUniforms.uMidColor.value.set('#261047');
      this.skyUniforms.uHorizonColor.value.set('#00E5C3');
      this.skyUniforms.uSunColor.value.set('#E0F2FE');
      this.sunLight.color.set('#7DD3FC');
      this.hemiLight.color.set('#A855F7');
      (this.scene.fog as THREE.FogExp2).color.set('#140E30');
      this.waterMat.color.set('#0D1330');
    } else {
      // Stage 3: Lekki-Ikoyi Monsoon Storm
      this.skyUniforms.uTopColor.value.set('#030813');
      this.skyUniforms.uMidColor.value.set('#122846');
      this.skyUniforms.uHorizonColor.value.set('#38BDF8');
      this.skyUniforms.uSunColor.value.set('#BAE6FD');
      this.sunLight.color.set('#93C5FD');
      this.hemiLight.color.set('#60A5FA');
      (this.scene.fog as THREE.FogExp2).color.set('#0D1E36');
      this.waterMat.color.set('#0B1D33');
    }
  }

  private updateCurvedHighwayGeometry(engine: AgberoGameEngine) {
    const segments = 80;
    const minLogY = -1450;
    const maxLogY = 920;
    const halfRoadM = (ROAD_WIDTH * WORLD_SCALE) / 2; // 5.6m
    const rumbleW = 0.34;
    const barrierW = 0.62;
    const barrierH = 0.88;

    const roadPos = this.roadRibbonGeo.attributes.position as THREE.BufferAttribute;
    const lRumPos = this.leftRumbleGeo.attributes.position as THREE.BufferAttribute;
    const rRumPos = this.rightRumbleGeo.attributes.position as THREE.BufferAttribute;
    const lRailPos = this.leftRailGeo.attributes.position as THREE.BufferAttribute;
    const rRailPos = this.rightRailGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const logY = minLogY + (maxLogY - minLogY) * t;
      const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);

      // Road Deck Ribbon
      roadPos.setXYZ(i * 2, c.x - halfRoadM, c.y, c.z);
      roadPos.setXYZ(i * 2 + 1, c.x + halfRoadM, c.y, c.z);

      // Hazard Rumble Strips
      lRumPos.setXYZ(i * 2, c.x - halfRoadM, c.y + 0.015, c.z);
      lRumPos.setXYZ(i * 2 + 1, c.x - halfRoadM + rumbleW, c.y + 0.015, c.z);

      rRumPos.setXYZ(i * 2, c.x + halfRoadM - rumbleW, c.y + 0.015, c.z);
      rRumPos.setXYZ(i * 2 + 1, c.x + halfRoadM, c.y + 0.015, c.z);

      // Top Galvanized Steel Bridge Handrails
      lRailPos.setXYZ(i * 2, c.x - halfRoadM - barrierW * 0.65, c.y + barrierH + 0.32, c.z);
      lRailPos.setXYZ(i * 2 + 1, c.x - halfRoadM - barrierW * 0.35, c.y + barrierH + 0.38, c.z);

      rRailPos.setXYZ(i * 2, c.x + halfRoadM + barrierW * 0.35, c.y + barrierH + 0.38, c.z);
      rRailPos.setXYZ(i * 2 + 1, c.x + halfRoadM + barrierW * 0.65, c.y + barrierH + 0.32, c.z);

      // Extruded 3D Concrete Jersey Barriers (Inner Sloped Face + Top Cap)
      this.setExtrudedWallCrossSection(
        this.leftBarrierGeo,
        i,
        c.x - halfRoadM - barrierW,
        c.x - halfRoadM,
        c.y,
        barrierH,
        c.z
      );
      this.setExtrudedWallCrossSection(
        this.rightBarrierGeo,
        i,
        c.x + halfRoadM,
        c.x + halfRoadM + barrierW,
        c.y,
        barrierH,
        c.z
      );
    }

    roadPos.needsUpdate = true;
    lRumPos.needsUpdate = true;
    rRumPos.needsUpdate = true;
    lRailPos.needsUpdate = true;
    rRailPos.needsUpdate = true;
    this.leftBarrierGeo.attributes.position.needsUpdate = true;
    this.rightBarrierGeo.attributes.position.needsUpdate = true;
  }

  private updateStreetlightsAndPiers(engine: AgberoGameEngine, stageMod: number) {
    const polePeriod = 260;
    const offset = engine.asphaltGrainOffset % polePeriod;
    const halfRoadM = (ROAD_WIDTH * WORLD_SCALE) / 2;
    const bulbHex = stageMod === 1 ? '#00F5D4' : '#FFD166';

    for (let i = 0; i < this.streetPoles.length; i++) {
      const logY = -1350 + offset + i * polePeriod;
      const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);
      const item = this.streetPoles[i];
      item.leftGroup.position.set(c.x - halfRoadM - 0.52, c.y, c.z);
      item.rightGroup.position.set(c.x + halfRoadM + 0.52, c.y, c.z);
      item.bulbMatL.color.set(bulbHex);
      item.bulbMatR.color.set(bulbHex);
    }

    const pierPeriod = 360;
    const pierOff = engine.asphaltGrainOffset % pierPeriod;
    for (let i = 0; i < this.bridgePiers.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      const logY = -1350 + pierOff + idx * pierPeriod;
      const c = this.toWorld3D(ROAD_CENTER_X, logY, engine);
      this.bridgePiers[i].position.set(c.x + side * (halfRoadM + 0.3), c.y - 2.2, c.z);
    }
  }

  private syncPlayerMotorcycle(
    engine: AgberoGameEngine,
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
    const engineVib = Math.sin(engine.player.bobPhase * 0.5) * (isLobbyShowcase ? 0.004 : 0.012);
    this.playerGroup.position.set(pWorld.x, pWorld.y + engineVib, 0);

    // Lean into turns & pitch upward during 2X One-Wheelie Stunt!
    this.bikeBodyGroup.rotation.z = isLobbyShowcase ? 0 : -engine.player.tiltAngle * 0.92;
    this.bikeBodyGroup.rotation.y = isLobbyShowcase
      ? Math.sin(this.lobbyOrbitAngle) * 0.14
      : -engine.player.tiltAngle * 0.25;
    const targetPitch = !isLobbyShowcase && engine.player.isWheelie ? 0.42 : 0;
    this.bikeBodyGroup.rotation.x += (targetPitch - this.bikeBodyGroup.rotation.x) * 0.22;

    // Spin 3D rubber tires cleanly
    const wheelAngle = -(engine.roadScrollOffset * 0.08);
    this.rearWheelMesh.rotation.x = wheelAngle;
    this.frontWheelMesh.rotation.x = wheelAngle;

    // Fluttering neck scarf
    this.scarfMesh.rotation.y = Math.sin(engine.elapsedTime * 18) * 0.35;
    this.scarfMesh.rotation.x = 0.25 + Math.cos(engine.elapsedTime * 15) * 0.15;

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
    this.bikePhotoCardMesh.position.set(0, 1.08, 0.36);
    this.bikePhotoCardMesh.castShadow = true;
    this.bikePhotoCardMesh.receiveShadow = true;
    this.bikePhotoCardMesh.visible = Boolean(this.bikePhotoTex);
    root.add(this.bikePhotoCardMesh);

    // Subtle dark contact ground shadow oval directly under the tires so the bike sits planted on the asphalt
    const contactGeo = new THREE.CircleGeometry(0.62, 20);
    contactGeo.rotateX(-Math.PI / 2);
    const contactShadow = new THREE.Mesh(
      contactGeo,
      new THREE.MeshBasicMaterial({
        color: '#050408',
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    contactShadow.scale.set(0.85, 1, 1.65);
    contactShadow.position.set(0, 0.02, 0.15);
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

    // 4. 3D "EXPRESS" Dispatch Courier Box on Rear Rack + Glowing LED Tail Light & Lagos Plate
    const boxGroup = new THREE.Group();
    boxGroup.position.set(0, 0.92, 0.52);
    const cargoBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.44, 0.48),
      this.skinPrimaryMat
    );
    cargoBox.castShadow = true;
    boxGroup.add(cargoBox);

    const expressDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.22),
      new THREE.MeshBasicMaterial({ map: this.createExpressBadgeTexture() })
    );
    expressDecal.position.set(0, 0, 0.245);
    boxGroup.add(expressDecal);
    this.bikeProceduralSubgroup.add(boxGroup);

    // Rear Glowing LED Tail-Light Bar & Nigerian License Plate
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.09, 0.05),
      new THREE.MeshBasicMaterial({ color: '#FF2E2E' })
    );
    tailLight.position.set(0, 0.67, 0.78);
    this.bikeProceduralSubgroup.add(tailLight);

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.12),
      new THREE.MeshBasicMaterial({ color: '#F8FAFC' })
    );
    plate.position.set(0, 0.54, 0.8);
    plate.rotation.x = -0.18;
    this.bikeProceduralSubgroup.add(plate);

    // 5. 3D Agbero Rider (Legs, Yellow High-Vis Reflective Vest with X-Straps, Arms & Glossy Helmet)
    const denimMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.85 });
    const vestMat = new THREE.MeshStandardMaterial({
      map: this.createAgberoVestTexture(),
      roughness: 0.55,
      metalness: 0.08,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: '#17171F', roughness: 0.65 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.3), vestMat);
    torso.position.set(0, 1.28, 0.05);
    torso.rotation.x = -0.28;
    torso.castShadow = true;
    this.bikeProceduralSubgroup.add(torso);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.22), denimMat);
      leg.position.set(side * 0.26, 0.78, -0.08);
      leg.rotation.x = 0.32;
      this.bikeProceduralSubgroup.add(leg);

      const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.055, 0.58, 8),
        sleeveMat
      );
      arm.position.set(side * 0.31, 1.24, -0.26);
      arm.rotation.x = Math.PI / 2.6;
      arm.rotation.z = side * 0.22;
      this.bikeProceduralSubgroup.add(arm);
    }

    // Glossy Spherical 3D Crash Helmet with Center Racing Stripe
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 22, 18),
      this.skinSecondaryMat
    );
    helmet.position.set(0, 1.68, -0.06);
    helmet.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.38, 0.47),
      this.skinAccentMat
    );
    helmet.add(stripe);
    this.bikeProceduralSubgroup.add(helmet);

    // Fluttering Red Scarf
    this.scarfMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.46),
      new THREE.MeshStandardMaterial({
        color: '#FF2E2E',
        side: THREE.DoubleSide,
        roughness: 0.6,
      })
    );
    this.scarfMesh.position.set(-0.08, 1.5, 0.22);
    this.bikeProceduralSubgroup.add(this.scarfMesh);

    // 6. Power-Up 3D FX: Juju Shield Energy Sphere, Magnet Ring & Wheelie 2X Ring
    this.shieldSphereMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.42, 2),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 0.65,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      })
    );
    this.shieldSphereMesh.position.set(0, 0.95, 0);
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
    if (type === 'DANFO') {
      created = this.buildDanfoBus3D();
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
      })
    );
    aoShadow.position.set(0, 0.02, 0);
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

    // Subtle glowing emissive brake light accents positioned over the photo tail-lights
    const brakeMat = new THREE.MeshBasicMaterial({
      color: '#FF2A2A',
      transparent: true,
      opacity: 0.5,
    });
    for (const sx of [-w * 0.33, w * 0.33]) {
      const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), brakeMat);
      tail.position.set(sx, 0.82, len / 2 + 0.015);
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

  private initStreetlightPolesAndPiers() {
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.42,
      metalness: 0.82,
    });

    for (let i = 0; i < 10; i++) {
      const leftGroup = new THREE.Group();
      const rightGroup = new THREE.Group();

      const bulbMatL = new THREE.MeshBasicMaterial({ color: '#FFD166' });
      const bulbMatR = new THREE.MeshBasicMaterial({ color: '#FFD166' });

      for (const [grp, dir, bMat] of [
        [leftGroup, 1, bulbMatL],
        [rightGroup, -1, bulbMatR],
      ] as const) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), poleMat);
        post.position.y = 2.6;
        grp.add(post);

        const arm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8).rotateZ(Math.PI / 2),
          poleMat
        );
        arm.position.set(dir * 1.0, 5.15, 0);
        grp.add(arm);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), bMat);
        head.position.set(dir * 1.95, 5.1, 0);
        grp.add(head);
      }

      this.scene.add(leftGroup, rightGroup);
      this.streetPoles.push({ leftGroup, rightGroup, bulbMatL, bulbMatR });
    }

    const pierGeo = new THREE.BoxGeometry(0.95, 4.5, 1.15);
    const pierMat = new THREE.MeshStandardMaterial({ color: '#272533', roughness: 0.9 });
    for (let i = 0; i < 14; i++) {
      const pier = new THREE.Mesh(pierGeo, pierMat);
      this.scene.add(pier);
      this.bridgePiers.push(pier);
    }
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
    // Dark oil drip center streaks down each of the 3 lanes
    for (const laneFrac of [1 / 6, 3 / 6, 5 / 6]) {
      const lx = w * laneFrac;
      const oilGrad = ctx.createLinearGradient(lx - 45, 0, lx + 45, 0);
      oilGrad.addColorStop(0, 'rgba(0,0,0,0)');
      oilGrad.addColorStop(0.5, 'rgba(8,7,12,0.34)');
      oilGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = oilGrad;
      ctx.fillRect(lx - 45, 0, 90, h);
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

  private createHazardRumbleTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFCC00';
    ctx.fillRect(0, 0, 64, 128);
    ctx.fillStyle = '#111015';
    ctx.fillRect(0, 128, 64, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1, 22);
    return tex;
  }

  private createProceduralConcreteTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#9E99AD');
    g.addColorStop(0.65, '#6D687D');
    g.addColorStop(1, '#3B3846');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    // Tire scuff streak along bottom
    ctx.fillStyle = 'rgba(15,14,20,0.45)';
    ctx.fillRect(0, 96, 256, 18);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(18, 1);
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

  private updateBarrierMaterialTexture(tex: THREE.Texture) {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.material.name === 'jerseyBarrierMat') {
          obj.material.map = tex;
          obj.material.needsUpdate = true;
        }
      }
    });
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
            if (skinVariant === 'GOLD_AGBERO') {
              // Gleaming 24K Gold / Danfo-Yellow metallic finish
              const goldR = Math.min(255, Math.round(lum * 315 + 22));
              const goldG = Math.min(255, Math.round(lum * 238 + 8));
              const goldB = Math.min(255, Math.round(lum * 55));
              d[i] = Math.round(r * (1 - blend) + goldR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + goldG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + goldB * blend);
            } else if (skinVariant === 'CYBER_LAGOS') {
              // Anodized Eko-Atlantic Electric Cyan & Ultraviolet Pearlescent finish
              const pearlShift = Math.max(0, Math.min(1, (ny - 0.15) * 1.35));
              const cyR = Math.min(255, Math.round(lum * (25 + pearlShift * 95)));
              const cyG = Math.min(255, Math.round(lum * (275 - pearlShift * 55) + 14));
              const cyB = Math.min(255, Math.round(lum * 310 + 28));
              d[i] = Math.round(r * (1 - blend) + cyR * blend);
              d[i + 1] = Math.round(g * (1 - blend) + cyG * blend);
              d[i + 2] = Math.round(b * (1 - blend) + cyB * blend);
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
    this.renderer.dispose();
  }
}
