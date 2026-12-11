import * as THREE from 'three';
import type { OutpostRuntimeState } from './levelTypes';
import type { MapConfig } from './maps';
import {
  createOutpostVisualManager,
  type OutpostVisualManager,
} from './outpostVisuals';
import type { SwordHitbox } from './player';
import { soundManager } from './sound';
import { STAGE3_ABYSSAL_THRONE_EXPANSION } from './stageOutpostConfigs';
import type {
  WorldCombatResult,
  WorldController,
  WorldLightBridge,
  WorldObstacle,
  WorldOptions,
  WorldOutpost,
  WorldResonancePylon,
} from './world';

interface WalkableCircle {
  kind: 'circle';
  cx: number;
  cz: number;
  r: number;
  y: number;
}

interface WalkableRect {
  kind: 'rect';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

type SolidRegion = WalkableCircle | WalkableRect;

interface InternalObstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  halfWidth?: number;
  halfDepth?: number;
  yaw?: number;
}

export function createSkyRuinsWorld(
  scene: THREE.Scene,
  mapConfig: MapConfig,
  options: WorldOptions = {}
): WorldController {
  const enableShadows = options.enableShadows ?? true;
  const maxAnisotropy = Math.max(1, options.maxAnisotropy ?? 4);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const sceneObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };
  const addToScene = <T extends THREE.Object3D>(obj: T): T => {
    scene.add(obj);
    sceneObjects.push(obj);
    return obj;
  };

  // =========================================================================
  // 1. 日蝕星海背景、深藍夜空霧效與冷冽月蝕光源
  // =========================================================================
  scene.background = new THREE.Color(mapConfig.fogColor);
  scene.fog = new THREE.FogExp2(mapConfig.fogColor, Math.min(mapConfig.fogDensity, 0.0085));

  const moonLight = new THREE.DirectionalLight(mapConfig.moonlightColor, 2.75);
  moonLight.position.set(-20, 38, 48);
  moonLight.target.position.set(0, 0, 66);
  moonLight.castShadow = enableShadows;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 104;
  const dShadow = 30;
  moonLight.shadow.camera.left = -dShadow;
  moonLight.shadow.camera.right = dShadow;
  moonLight.shadow.camera.top = dShadow;
  moonLight.shadow.camera.bottom = -dShadow;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.025;
  addToScene(moonLight);
  addToScene(moonLight.target);

  // 蒼穹側背冷青輪廓光（強化浮空白石遺跡與角色銀甲剪影邊緣）
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.38);
  rimLight.position.set(22, 20, 86);
  rimLight.target.position.set(0, 0, 66);
  addToScene(rimLight);
  addToScene(rimLight.target);

  const hemiLight = addToScene(
    new THREE.HemisphereLight(0xc7d2fe, 0x0b1124, 1.02)
  );
  const ambientLight = addToScene(new THREE.AmbientLight(mapConfig.ambientColor, 0.42));

  // 遠方「月蝕星海」天體與星空（關閉霧效使星光與日蝕金環清晰映照浮空遺蹟）
  const starCount = 420;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const starPalette = [
    new THREE.Color(0xe0f2fe),
    new THREE.Color(0xfef3c7),
    new THREE.Color(0x93c5fd),
    new THREE.Color(0xf8fafc),
  ];
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.lerp(-0.25, 0.96, Math.random()));
    const r = 115 + Math.random() * 35;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r * 0.72 + 12;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r - 10;
    const col = starPalette[i % starPalette.length];
    starColors[i * 3] = col.r;
    starColors[i * 3 + 1] = col.g;
    starColors[i * 3 + 2] = col.b;
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.78,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    })
  );
  addToScene(new THREE.Points(starGeo, starMat));

  const eclipseGroup = new THREE.Group();
  eclipseGroup.position.set(0, 42, -124);
  const eclipseCoreMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x050712, fog: false })
  );
  const eclipseCore = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(14.8, 48)),
    eclipseCoreMat
  );
  eclipseGroup.add(eclipseCore);

  const eclipseCoronaMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const eclipseCorona = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(14.7, 16.4, 56)),
    eclipseCoronaMat
  );
  eclipseCorona.position.z = -0.1;
  eclipseGroup.add(eclipseCorona);

  const eclipseOuterHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const eclipseOuterHalo = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(16.2, 22.0, 56)),
    eclipseOuterHaloMat
  );
  eclipseOuterHalo.position.z = -0.2;
  eclipseGroup.add(eclipseOuterHalo);
  addToScene(eclipseGroup);

  // =========================================================================
  // 2. 破碎白石神殿紋理與抗深度衝突 (polygonOffset) 材質庫
  // =========================================================================
  function createWhiteStoneTextures(
    baseHex: string,
    mortarHex: string,
    repeatX = 3.2,
    repeatY = 3.2
  ): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;

    const bump = document.createElement('canvas');
    bump.width = size;
    bump.height = size;
    const bCtx = bump.getContext('2d')!;

    aCtx.fillStyle = mortarHex;
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#484848';
    bCtx.fillRect(0, 0, size, size);

    const baseCol = new THREE.Color(baseHex);
    const rows = 8;
    const cols = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cellW + offset;
        const y = r * cellH;
        const hash = Math.abs(r * 41 + c * 67);
        const shade = 0.88 + (hash % 22) * 0.008;
        const cr = Math.min(255, Math.floor(baseCol.r * 255 * shade));
        const cg = Math.min(255, Math.floor(baseCol.g * 255 * shade));
        const cb = Math.min(255, Math.floor(baseCol.b * 255 * shade));

        aCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        aCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
        aCtx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        aCtx.lineWidth = 1.5;
        aCtx.strokeRect(x + 3.5, y + 3.5, cellW - 7, cellH - 7);

        // 細微風化裂紋筆觸
        if (hash % 3 === 0) {
          aCtx.strokeStyle = 'rgba(30, 41, 59, 0.22)';
          aCtx.lineWidth = 1.2;
          aCtx.beginPath();
          aCtx.moveTo(x + cellW * 0.25, y + cellH * 0.3);
          aCtx.lineTo(x + cellW * 0.52, y + cellH * 0.62);
          aCtx.lineTo(x + cellW * 0.72, y + cellH * 0.54);
          aCtx.stroke();
        }

        const bv = 154 + (hash % 52);
        bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bCtx.fillRect(x + 2.5, y + 2.5, cellW - 5, cellH - 5);
      }
    }

    const map = trackTex(new THREE.CanvasTexture(albedo));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    map.anisotropy = maxAnisotropy;

    const bumpMap = trackTex(new THREE.CanvasTexture(bump));
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeatX, repeatY);
    bumpMap.anisotropy = maxAnisotropy;

    return { map, bumpMap };
  }

  function createRuneStripTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, 10);
    ctx.lineTo(w * 0.14, h - 10);
    ctx.moveTo(w * 0.86, 10);
    ctx.lineTo(w * 0.86, h - 10);
    ctx.stroke();

    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      const cy = 36 + i * 62;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 17);
      ctx.lineTo(w * 0.66, cy);
      ctx.lineTo(w * 0.5, cy + 17);
      ctx.lineTo(w * 0.34, cy);
      ctx.closePath();
      ctx.stroke();
    }

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  const whiteStoneTex = createWhiteStoneTextures('#d9e2ef', '#526178', 3.2, 3.2);
  const altarMarbleTex = createWhiteStoneTextures('#e7edf7', '#6c7c94', 4.0, 4.0);
  const runeTex = createRuneStripTexture();

  const whiteStoneFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3ef,
      map: whiteStoneTex.map,
      bumpMap: whiteStoneTex.bumpMap,
      bumpScale: 0.1,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.72,
      side: THREE.FrontSide,
    })
  );

  const altarFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaf0fa,
      map: altarMarbleTex.map,
      bumpMap: altarMarbleTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.48,
      metalness: 0.15,
      envMapIntensity: 0.96,
      side: THREE.FrontSide,
    })
  );

  const stubFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: whiteStoneTex.map,
      bumpMap: whiteStoneTex.bumpMap,
      bumpScale: 0.1,
      roughness: 0.74,
      metalness: 0.1,
      envMapIntensity: 0.7,
      side: THREE.FrontSide,
    })
  );

  const islandUnderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.94,
      metalness: 0.05,
      envMapIntensity: 0.4,
      flatShading: true,
      side: THREE.FrontSide,
    })
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.48,
      metalness: 0.48,
      envMapIntensity: 0.92,
      side: THREE.FrontSide,
    })
  );

  const eclipseGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9ab48,
      emissive: 0x6b4506,
      emissiveIntensity: 0.46,
      roughness: 0.21,
      metalness: 0.92,
      envMapIntensity: 1.38,
      side: THREE.FrontSide,
    })
  );

  const groundGoldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9ab48,
      emissive: 0x6b4506,
      emissiveIntensity: 0.46,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.38,
      side: THREE.FrontSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const whiteColumnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ecf5,
      roughness: 0.46,
      metalness: 0.08,
      envMapIntensity: 0.85,
      side: THREE.FrontSide,
    })
  );

  const skyEnergyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.3,
      roughness: 0.16,
      metalness: 0.24,
      side: THREE.FrontSide,
    })
  );

  const groundRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveMap: runeTex,
      alphaMap: runeTex,
      emissiveIntensity: 1.85,
      roughness: 0.3,
      metalness: 0.15,
      transparent: true,
      opacity: 0.94,
      side: THREE.FrontSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );

  // =========================================================================
  // 3. 浮空島嶼幾何配置常數與動態可行走區域（支援 4 據點、光之橋與高空滑翔）
  // =========================================================================
  const ISLAND1_X = 0;
  const ISLAND1_Z = 66;
  const ISLAND1_R = 17.5;
  const ISLAND1_Y = 0;

  const STUB1_SOUTH_Z_TOP = 44.5; // Y = 1.4 斷橋斜坡起跳點
  const STUB1_SOUTH_Z_BASE = 51.5; // Y = 0
  const STUB1_SOUTH_TOP_Y = 1.4;

  const STUB1_NORTH_Z_EDGE = 36.5; // Y = 1.0 接回中島
  const ISLAND2_Y = 1.0;

  const WING_Y = 2.8;
  const WEST_WING_X = -32.5;
  const EAST_WING_X = 32.5;
  const WING_Z = 12.0;
  const WING_R = 14.0;

  const STUB2_SOUTH_Z_BASE = -3.5; // Y = 1.0
  const STUB2_SOUTH_Z_TOP = -10.0; // Y = 2.5 第二斷橋起跳點
  const STUB2_SOUTH_TOP_Y = 2.5;

  const STUB2_NORTH_Z_EDGE = -19.5; // Y = 2.0 接上終焉前哨島 3A
  const ISLAND3_Y = 2.0;
  const ISLAND3A_Z = -34.0;
  const ISLAND3A_R = 12.5;
  const ISLAND3_Z = -64.0;
  const ISLAND3_R = 25.0;

  const BASE_SOLID_REGIONS: readonly SolidRegion[] = [
    // 第一座浮空石台：南側碎月前庭
    { kind: 'circle', cx: ISLAND1_X, cz: ISLAND1_Z, r: ISLAND1_R, y: ISLAND1_Y },
    // 繞背動線 3-A：雙側浮空踏石跳板 → 中樞南翼陽台（可自左右側翼跳躍／滑翔切入據點 1）
    { kind: 'rect', minX: -18.0, maxX: -11.5, minZ: 49.5, maxZ: 57.5, y: 0.55 },
    { kind: 'rect', minX: 11.5, maxX: 18.0, minZ: 49.5, maxZ: 57.5, y: 0.55 },
    { kind: 'circle', cx: -15.5, cz: 42.0, r: 4.8, y: 0.6 },
    { kind: 'circle', cx: 15.5, cz: 42.0, r: 4.8, y: 0.6 },
    { kind: 'rect', minX: -17.5, maxX: -11.2, minZ: 30.0, maxZ: 34.0, y: ISLAND2_Y },
    { kind: 'rect', minX: 11.2, maxX: 17.5, minZ: 30.0, maxZ: 34.0, y: ISLAND2_Y },
    // 斷橋 1 南端起跳殘橋面
    { kind: 'rect', minX: -4.5, maxX: 4.5, minZ: STUB1_SOUTH_Z_TOP, maxZ: 52.8, y: STUB1_SOUTH_TOP_Y },
    // 斷橋 1 北端接橋殘面
    { kind: 'rect', minX: -4.5, maxX: 4.5, minZ: 28.5, maxZ: STUB1_NORTH_Z_EDGE, y: ISLAND2_Y },
    // 第二座浮空石台：擴展中央雙翼神殿廣場（據點 1：星海樞紐）
    { kind: 'rect', minX: -17.5, maxX: 17.5, minZ: -4.5, maxZ: 30.5, y: ISLAND2_Y },
    // 西翼碎月高台斜坡與擴展平台（據點 2）
    { kind: 'rect', minX: -23.8, maxX: -16.2, minZ: 7.5, maxZ: 16.5, y: WING_Y },
    { kind: 'circle', cx: WEST_WING_X, cz: WING_Z, r: WING_R, y: WING_Y },
    // 東翼星環高台斜坡與擴展平台（據點 3）
    { kind: 'rect', minX: 16.2, maxX: 23.8, minZ: 7.5, maxZ: 16.5, y: WING_Y },
    { kind: 'circle', cx: EAST_WING_X, cz: WING_Z, r: WING_R, y: WING_Y },
    // 繞背動線 3-B：中島北翼雙側繞背坡橋 → 東西翼北後方高台（繞入據點 2、3 北側後方）
    { kind: 'rect', minX: -18.5, maxX: -14.0, minZ: -9.5, maxZ: -1.5, y: ISLAND2_Y },
    { kind: 'rect', minX: -27.5, maxX: -18.5, minZ: -9.5, maxZ: -1.5, y: WING_Y },
    { kind: 'rect', minX: -36.5, maxX: -27.0, minZ: -10.2, maxZ: 2.0, y: WING_Y },
    { kind: 'rect', minX: 14.0, maxX: 18.5, minZ: -9.5, maxZ: -1.5, y: ISLAND2_Y },
    { kind: 'rect', minX: 18.5, maxX: 27.5, minZ: -9.5, maxZ: -1.5, y: WING_Y },
    { kind: 'rect', minX: 27.0, maxX: 36.5, minZ: -10.2, maxZ: 2.0, y: WING_Y },
    // 繞背動線 3-C：雙翼北側懸空側翼光橋 → 月蝕終焉前哨左右包抄臂（繞入據點 4 兩側）
    { kind: 'rect', minX: -35.5, maxX: -28.5, minZ: -39.5, maxZ: -10.0, y: ISLAND3_Y },
    { kind: 'rect', minX: -35.5, maxX: -9.5, minZ: -39.5, maxZ: -31.5, y: ISLAND3_Y },
    { kind: 'rect', minX: 28.5, maxX: 35.5, minZ: -39.5, maxZ: -10.0, y: ISLAND3_Y },
    { kind: 'rect', minX: 9.5, maxX: 35.5, minZ: -39.5, maxZ: -31.5, y: ISLAND3_Y },
    // 斷橋 2 南端起跳殘橋面
    { kind: 'rect', minX: -4.5, maxX: 4.5, minZ: STUB2_SOUTH_Z_TOP, maxZ: -2.8, y: STUB2_SOUTH_TOP_Y },
    // 第三座前哨石台：斷橋 2 北端落地石板 + 月蝕終焉前哨島 3A（據點 4）
    { kind: 'rect', minX: -5.2, maxX: 5.2, minZ: -26.5, maxZ: STUB2_NORTH_Z_EDGE, y: ISLAND3_Y },
    { kind: 'circle', cx: 0, cz: ISLAND3A_Z, r: ISLAND3A_R, y: ISLAND3_Y },
    // 連接終焉前哨島 3A 與 Boss 聖壇島 3B 的寬闊神道
    { kind: 'rect', minX: -7.5, maxX: 7.5, minZ: -47.0, maxZ: -38.0, y: ISLAND3_Y },
    // 北側 Boss 決戰浮島：月蝕終焉聖壇
    { kind: 'circle', cx: 0, cz: ISLAND3_Z, r: ISLAND3_R, y: ISLAND3_Y },
  ];

  // 高空滑翔走廊（允許玩家跳躍＋披風滑翔飛越斷橋或側翼高台空域）
  const GLIDE_AIRSPACE_BOUNDS: WalkableRect = {
    kind: 'rect',
    minX: -50,
    maxX: 50,
    minZ: -94,
    maxZ: 86,
    y: 0,
  };

  interface LightBridgeInternal {
    data: WorldLightBridge;
    group: THREE.Group;
    deckMesh: THREE.Mesh;
    deckMat: THREE.MeshBasicMaterial;
    runeStripMesh: THREE.Mesh;
    runeMat: THREE.MeshBasicMaterial;
    railLMat: THREE.MeshBasicMaterial;
    railRMat: THREE.MeshBasicMaterial;
    revealProgress: number;
    zSouth: number;
    ySouth: number;
    zNorth: number;
    yNorth: number;
  }

  const lightBridges: LightBridgeInternal[] = [];

  function sampleSolidSurfaceHeight(x: number, z: number): number | null {
    // 1. 先檢查第一座斷橋殘面與光之橋
    if (Math.abs(x) <= 4.7) {
      if (z >= STUB1_SOUTH_Z_TOP && z <= STUB1_SOUTH_Z_BASE) {
        const t = THREE.MathUtils.clamp(
          (STUB1_SOUTH_Z_BASE - z) / (STUB1_SOUTH_Z_BASE - STUB1_SOUTH_Z_TOP),
          0,
          1
        );
        return THREE.MathUtils.lerp(ISLAND1_Y, STUB1_SOUTH_TOP_Y, t);
      }
      if (z > STUB1_NORTH_Z_EDGE && z < STUB1_SOUTH_Z_TOP) {
        const b1 = lightBridges[0];
        if (b1 && b1.data.activated && Math.abs(x) <= 3.9) {
          const t = THREE.MathUtils.clamp(
            (STUB1_SOUTH_Z_TOP - z) / (STUB1_SOUTH_Z_TOP - STUB1_NORTH_Z_EDGE),
            0,
            1
          );
          return THREE.MathUtils.lerp(STUB1_SOUTH_TOP_Y, ISLAND2_Y, t);
        }
        return null;
      }
      if (z >= STUB2_SOUTH_Z_TOP && z <= STUB2_SOUTH_Z_BASE) {
        const t = THREE.MathUtils.clamp(
          (STUB2_SOUTH_Z_BASE - z) / (STUB2_SOUTH_Z_BASE - STUB2_SOUTH_Z_TOP),
          0,
          1
        );
        return THREE.MathUtils.lerp(ISLAND2_Y, STUB2_SOUTH_TOP_Y, t);
      }
      if (z > STUB2_NORTH_Z_EDGE && z < STUB2_SOUTH_Z_TOP) {
        const b2 = lightBridges[1];
        if (b2 && b2.data.activated && Math.abs(x) <= 3.9) {
          const t = THREE.MathUtils.clamp(
            (STUB2_SOUTH_Z_TOP - z) / (STUB2_SOUTH_Z_TOP - STUB2_NORTH_Z_EDGE),
            0,
            1
          );
          return THREE.MathUtils.lerp(STUB2_SOUTH_TOP_Y, ISLAND3_Y, t);
        }
        return null;
      }
    }

    // 2. 檢查東西翼斜坡與繞背動線 3-A / 3-B / 3-C 斜坡段
    if (z >= 7.3 && z <= 16.7) {
      if (x <= -16.5 && x >= -23.5) {
        const t = THREE.MathUtils.clamp((-x - 16.5) / 7.0, 0, 1);
        return THREE.MathUtils.lerp(ISLAND2_Y, WING_Y, t);
      }
      if (x >= 16.5 && x <= 23.5) {
        const t = THREE.MathUtils.clamp((x - 16.5) / 7.0, 0, 1);
        return THREE.MathUtils.lerp(ISLAND2_Y, WING_Y, t);
      }
    }

    // 3-A：南側起跳斜坡跳台
    if (z >= 49.5 && z <= 57.5 && Math.abs(x) >= 11.5 && Math.abs(x) <= 18.0) {
      const t = THREE.MathUtils.clamp((57.0 - z) / 7.5, 0, 1);
      return THREE.MathUtils.lerp(ISLAND1_Y, 0.55, t);
    }

    // 3-B：中島北翼東西側繞背斜坡橋
    if (z >= -9.6 && z <= -1.4) {
      if (x <= -18.5 && x >= -27.5) {
        const t = THREE.MathUtils.clamp((-x - 18.5) / 9.0, 0, 1);
        return THREE.MathUtils.lerp(ISLAND2_Y, WING_Y, t);
      }
      if (x >= 18.5 && x <= 27.5) {
        const t = THREE.MathUtils.clamp((x - 18.5) / 9.0, 0, 1);
        return THREE.MathUtils.lerp(ISLAND2_Y, WING_Y, t);
      }
    }

    // 3-C：雙翼北側懸空側翼長橋（自 WING_Y 緩降銜接 ISLAND3_Y）
    if (z >= -28.0 && z <= -10.0 && Math.abs(x) >= 28.4 && Math.abs(x) <= 35.6) {
      const t = THREE.MathUtils.clamp((-10.0 - z) / 18.0, 0, 1);
      return THREE.MathUtils.lerp(WING_Y, ISLAND3_Y, t);
    }

    // 3. 檢查各浮空島嶼實體平面（由高到低回傳最高命中面）
    let bestY: number | null = null;
    for (let i = 0; i < BASE_SOLID_REGIONS.length; i++) {
      const reg = BASE_SOLID_REGIONS[i];
      if (reg.kind === 'circle') {
        const dx = x - reg.cx;
        const dz = z - reg.cz;
        if (dx * dx + dz * dz <= reg.r * reg.r) {
          if (bestY === null || reg.y > bestY) bestY = reg.y;
        }
      } else if (x >= reg.minX && x <= reg.maxX && z >= reg.minZ && z <= reg.maxZ) {
        if (bestY === null || reg.y > bestY) bestY = reg.y;
      }
    }
    return bestY;
  }

  function getGroundHeight(x: number, z: number): number {
    const h = sampleSolidSurfaceHeight(x, z);
    return h !== null ? h : -14;
  }

  function getActiveSolidRegions(): SolidRegion[] {
    const list: SolidRegion[] = [...BASE_SOLID_REGIONS];
    for (let i = 0; i < lightBridges.length; i++) {
      const lb = lightBridges[i];
      if (lb.data.activated) {
        list.push({
          kind: 'rect',
          minX: lb.data.minX,
          maxX: lb.data.maxX,
          minZ: lb.data.minZ,
          maxZ: lb.data.maxZ,
          y: lb.yNorth,
        });
      }
    }
    return list;
  }

  function isWalkablePoint(x: number, z: number, margin = 0): boolean {
    const regions = getActiveSolidRegions();
    for (let i = 0; i < regions.length; i++) {
      const reg = regions[i];
      if (reg.kind === 'circle') {
        const effR = Math.max(0.25, reg.r - margin);
        const dx = x - reg.cx;
        const dz = z - reg.cz;
        if (dx * dx + dz * dz <= effR * effR) return true;
      } else if (
        x >= reg.minX + margin &&
        x <= reg.maxX - margin &&
        z >= reg.minZ + margin &&
        z <= reg.maxZ - margin
      ) {
        return true;
      }
    }
    return false;
  }

  // =========================================================================
  // 4. 障礙物登錄與平台斜坡幾何工具
  // =========================================================================
  const internalObstacles: InternalObstacle[] = [];
  const publicObstacles: WorldObstacle[] = [];

  function registerObstacle(
    x: number,
    y: number,
    z: number,
    radius: number,
    opts?: { height?: number; halfWidth?: number; halfDepth?: number; yaw?: number }
  ): { internal: InternalObstacle; pub: WorldObstacle } {
    const height = opts?.height ?? 4.0;
    const internal: InternalObstacle = {
      x,
      y,
      z,
      radius,
      height,
      halfWidth: opts?.halfWidth,
      halfDepth: opts?.halfDepth,
      yaw: opts?.yaw,
    };
    const pub: WorldObstacle = {
      x,
      z,
      radius,
      y,
      height,
      halfWidth: opts?.halfWidth,
      halfDepth: opts?.halfDepth,
      yaw: opts?.yaw,
    };
    internalObstacles.push(internal);
    publicObstacles.push(pub);
    return { internal, pub };
  }

  function createTuckedSlopeZ(
    width: number,
    thickness: number,
    zTop: number,
    yTop: number,
    zBottom: number,
    yBottom: number,
    tuckLen = 1.0,
    tuckDrop = 0.28,
    zSegments = 16
  ): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(width, thickness, 1, 1, 1, zSegments);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const tuckFrac = 2 / zSegments;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const u = THREE.MathUtils.clamp(pos.getZ(i) + 0.5, 0, 1);
      let worldZ: number;
      let surfaceY: number;
      if (u <= tuckFrac + 1e-5) {
        const localT = u / tuckFrac;
        worldZ = THREE.MathUtils.lerp(zTop - tuckLen, zTop, localT);
        surfaceY = THREE.MathUtils.lerp(yTop - tuckDrop, yTop, localT);
      } else if (u >= 1 - tuckFrac - 1e-5) {
        const localT = (u - (1 - tuckFrac)) / tuckFrac;
        worldZ = THREE.MathUtils.lerp(zBottom, zBottom + tuckLen, localT);
        surfaceY = THREE.MathUtils.lerp(yBottom, yBottom - tuckDrop, localT);
      } else {
        const localT = (u - tuckFrac) / (1 - 2 * tuckFrac);
        worldZ = THREE.MathUtils.lerp(zTop, zBottom, localT);
        surfaceY = THREE.MathUtils.lerp(yTop, yBottom, localT);
      }
      pos.setXYZ(i, vx, surfaceY + (vy - thickness * 0.5), worldZ);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  function createTuckedSlopeX(
    depth: number,
    thickness: number,
    xLeft: number,
    yLeft: number,
    xRight: number,
    yRight: number,
    tuckLen = 1.0,
    tuckDrop = 0.25,
    xSegments = 14
  ): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(1, thickness, depth, xSegments, 1, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const tuckFrac = 2 / xSegments;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const u = THREE.MathUtils.clamp(vx + 0.5, 0, 1);
      let worldX: number;
      let surfaceY: number;
      if (u <= tuckFrac + 1e-5) {
        const localT = u / tuckFrac;
        worldX = THREE.MathUtils.lerp(xLeft - tuckLen, xLeft, localT);
        surfaceY = THREE.MathUtils.lerp(yLeft - tuckDrop, yLeft, localT);
      } else if (u >= 1 - tuckFrac - 1e-5) {
        const localT = (u - (1 - tuckFrac)) / tuckFrac;
        worldX = THREE.MathUtils.lerp(xRight, xRight + tuckLen, localT);
        surfaceY = THREE.MathUtils.lerp(yRight, yRight - tuckDrop, localT);
      } else {
        const localT = (u - tuckFrac) / (1 - 2 * tuckFrac);
        worldX = THREE.MathUtils.lerp(xLeft, xRight, localT);
        surfaceY = THREE.MathUtils.lerp(yLeft, yRight, localT);
      }
      pos.setXYZ(i, worldX, surfaceY + (vy - thickness * 0.5), vz);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  function buildFloatingRoundIsland(
    cx: number,
    topY: number,
    cz: number,
    radius: number,
    topMat: THREE.Material,
    underDepth = 11
  ): void {
    const thickness = 1.1;
    const deck = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius * 0.98, thickness, 56)),
      topMat
    );
    deck.position.set(cx, topY - thickness * 0.5, cz);
    deck.receiveShadow = true;
    deck.castShadow = enableShadows;
    addToScene(deck);

    const rim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius + 0.08, 0.3, 8, 56)),
      darkTrimMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(cx, topY - 0.16, cz);
    rim.receiveShadow = true;
    addToScene(rim);

    // 浮空岩錐底部
    const spire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(radius * 0.94, underDepth, 12)),
      islandUnderMat
    );
    spire.rotation.x = Math.PI;
    spire.position.set(cx, topY - thickness - underDepth * 0.5, cz);
    addToScene(spire);
  }

  const colBaseGeo = trackGeo(new THREE.BoxGeometry(1.4, 0.36, 1.4));
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 4.4, 12));
  const colBrokenShaftGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 2.1, 12));
  const colCapGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.4, 1.36));

  function buildTempleColumn(
    x: number,
    y: number,
    z: number,
    scale = 1,
    broken = false,
    addObstacle = true
  ): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.scale.setScalar(scale);

    const plinth = new THREE.Mesh(colBaseGeo, darkTrimMat);
    plinth.position.y = 0.18;
    plinth.castShadow = enableShadows;
    plinth.receiveShadow = true;
    grp.add(plinth);

    if (broken) {
      const shaft = new THREE.Mesh(colBrokenShaftGeo, whiteColumnMat);
      shaft.position.y = 0.36 + 1.05;
      shaft.rotation.z = 0.08;
      shaft.castShadow = enableShadows;
      shaft.receiveShadow = true;
      grp.add(shaft);
    } else {
      const shaft = new THREE.Mesh(colShaftGeo, whiteColumnMat);
      shaft.position.y = 0.36 + 2.2;
      shaft.castShadow = enableShadows;
      shaft.receiveShadow = true;
      grp.add(shaft);

      const cap = new THREE.Mesh(colCapGeo, eclipseGoldMat);
      cap.position.y = 0.36 + 4.4 + 0.2;
      cap.castShadow = enableShadows;
      grp.add(cap);
    }

    addToScene(grp);
    if (addObstacle) {
      registerObstacle(x, y, z, 0.78 * scale, { height: broken ? 2.6 * scale : 5.2 * scale });
    }
  }

  // =========================================================================
  // 5. 建構三座浮空石台、兩座斷橋與月光光之橋
  // =========================================================================
  // 5A. 南側「碎月前庭」
  buildFloatingRoundIsland(ISLAND1_X, ISLAND1_Y, ISLAND1_Z, ISLAND1_R + 0.4, whiteStoneFloorMat, 12);
  const forecourtRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(8.0, 8.5, 56)),
    groundGoldTrimMat
  );
  forecourtRing.rotation.x = -Math.PI / 2;
  forecourtRing.position.set(ISLAND1_X, ISLAND1_Y + 0.095, ISLAND1_Z);
  addToScene(forecourtRing);

  buildTempleColumn(-11.2, ISLAND1_Y, 58.2, 1.0, false);
  buildTempleColumn(11.2, ISLAND1_Y, 58.2, 1.0, true);
  buildTempleColumn(-12.5, ISLAND1_Y, 72.5, 0.95, true);
  buildTempleColumn(12.5, ISLAND1_Y, 72.5, 0.95, false);

  // 斷橋 1 南端起跳殘橋面 (z = 51.5 -> 44.5, y = 0 -> 1.4)
  const stub1South = new THREE.Mesh(
    createTuckedSlopeZ(9.2, 1.15, STUB1_SOUTH_Z_TOP, STUB1_SOUTH_TOP_Y, STUB1_SOUTH_Z_BASE, ISLAND1_Y, 1.4, 0.32, 12),
    stubFloorMat
  );
  stub1South.receiveShadow = true;
  stub1South.castShadow = enableShadows;
  addToScene(stub1South);

  // 斷橋 1 邊緣滑翔引導光帶（錯開高度 + polygonOffset）
  const glideGuideMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const stub1LipGlow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.6, 0.65)),
    glideGuideMat
  );
  stub1LipGlow.rotation.x = -Math.PI / 2;
  stub1LipGlow.position.set(0, STUB1_SOUTH_TOP_Y + 0.1, STUB1_SOUTH_Z_TOP + 0.45);
  addToScene(stub1LipGlow);

  // 斷橋 1 北端接橋殘面 (z = 36.5 -> 29.0, 頂面略低於中島 Y=0.97 防共面)
  const stub1North = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(9.2, 1.15, 8.2)),
    stubFloorMat
  );
  stub1North.position.set(0, ISLAND2_Y - 0.605, 32.8);
  stub1North.receiveShadow = true;
  stub1North.castShadow = enableShadows;
  addToScene(stub1North);

  // 5B. 中央浮空雙翼神殿廣場 & 東西高台
  const centralDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(35.2, 1.3, 35.4)),
    whiteStoneFloorMat
  );
  centralDeck.position.set(0, ISLAND2_Y - 0.65, 13.0);
  centralDeck.receiveShadow = true;
  centralDeck.castShadow = enableShadows;
  addToScene(centralDeck);

  const centralUnderCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(18.5, 14, 10)),
    islandUnderMat
  );
  centralUnderCone.rotation.x = Math.PI;
  centralUnderCone.position.set(0, ISLAND2_Y - 8.3, 13.0);
  addToScene(centralUnderCone);

  const centralRuneStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.2, 32.5)),
    groundRuneMat
  );
  centralRuneStrip.rotation.x = -Math.PI / 2;
  centralRuneStrip.position.set(0, ISLAND2_Y + 0.095, 13.0);
  addToScene(centralRuneStrip);

  const centralCrossStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(30.0, 2.0)),
    groundRuneMat
  );
  centralCrossStrip.rotation.x = -Math.PI / 2;
  centralCrossStrip.position.set(0, ISLAND2_Y + 0.125, WING_Z);
  addToScene(centralCrossStrip);

  // 中央神殿四角與側翼掩護殘破石柱（提供遠程火力掩護並構成繞背切入視覺軸線）
  buildTempleColumn(-15.0, ISLAND2_Y, 27.2, 0.95, true);
  buildTempleColumn(15.0, ISLAND2_Y, 27.2, 0.95, false);
  buildTempleColumn(-15.0, ISLAND2_Y, -2.0, 0.95, false);
  buildTempleColumn(15.0, ISLAND2_Y, -2.0, 0.95, true);
  buildTempleColumn(-11.8, ISLAND2_Y, 14.0, 0.9, true);
  buildTempleColumn(11.8, ISLAND2_Y, 14.0, 0.9, true);
  buildTempleColumn(-11.5, ISLAND2_Y, 3.5, 0.88, true);
  buildTempleColumn(11.5, ISLAND2_Y, 3.5, 0.88, true);

  // 繞背動線 3-A：南側雙翼浮空跳板與中島南緣側翼陽台
  for (const side of [-1, 1] as const) {
    const launchRamp = new THREE.Mesh(
      createTuckedSlopeZ(6.6, 1.05, 49.5, 0.55, 57.0, ISLAND1_Y, 1.0, 0.22, 10),
      stubFloorMat
    );
    launchRamp.position.x = side * 14.75;
    launchRamp.receiveShadow = true;
    launchRamp.castShadow = enableShadows;
    addToScene(launchRamp);

    const launchLipGlow = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(5.2, 0.55)),
      glideGuideMat
    );
    launchLipGlow.rotation.x = -Math.PI / 2;
    launchLipGlow.position.set(side * 14.75, 0.65, 49.95);
    addToScene(launchLipGlow);

    buildFloatingRoundIsland(side * 15.5, 0.6, 42.0, 4.9, stubFloorMat, 6.5);

    const stepPadGlow = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(3.3, 3.7, 36)),
      glideGuideMat
    );
    stepPadGlow.rotation.x = -Math.PI / 2;
    stepPadGlow.position.set(side * 15.5, 0.7, 42.0);
    addToScene(stepPadGlow);

    const southBalcony = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(6.5, 1.15, 4.6)),
      stubFloorMat
    );
    southBalcony.position.set(side * 14.35, ISLAND2_Y - 0.615, 32.0);
    southBalcony.receiveShadow = true;
    southBalcony.castShadow = enableShadows;
    addToScene(southBalcony);
  }

  // 西翼與東翼高台斜坡 + 浮空圓台
  const westRamp = new THREE.Mesh(
    createTuckedSlopeX(9.0, 1.15, -23.5, WING_Y, -16.5, ISLAND2_Y, 1.2, 0.28, 12),
    stubFloorMat
  );
  westRamp.position.z = WING_Z;
  westRamp.receiveShadow = true;
  westRamp.castShadow = enableShadows;
  addToScene(westRamp);

  const eastRamp = new THREE.Mesh(
    createTuckedSlopeX(9.0, 1.15, 16.5, ISLAND2_Y, 23.5, WING_Y, 1.2, 0.28, 12),
    stubFloorMat
  );
  eastRamp.position.z = WING_Z;
  eastRamp.receiveShadow = true;
  eastRamp.castShadow = enableShadows;
  addToScene(eastRamp);

  buildFloatingRoundIsland(WEST_WING_X, WING_Y, WING_Z, WING_R + 0.35, whiteStoneFloorMat, 11);
  buildFloatingRoundIsland(EAST_WING_X, WING_Y, WING_Z, WING_R + 0.35, whiteStoneFloorMat, 11);

  // 繞背動線 3-B & 3-C：東西翼北後方繞背橋 × 雙翼北側懸空包抄長橋（銜接終焉前哨島 3A）
  for (const side of [-1, 1] as const) {
    const northLandingPad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.2, 1.15, 8.0)),
      stubFloorMat
    );
    northLandingPad.position.set(side * 16.25, ISLAND2_Y - 0.615, -5.5);
    northLandingPad.receiveShadow = true;
    northLandingPad.castShadow = enableShadows;
    addToScene(northLandingPad);

    const rearWingSlope = new THREE.Mesh(
      side < 0
        ? createTuckedSlopeX(8.0, 1.15, -27.5, WING_Y, -18.5, ISLAND2_Y, 1.1, 0.25, 14)
        : createTuckedSlopeX(8.0, 1.15, 18.5, ISLAND2_Y, 27.5, WING_Y, 1.1, 0.25, 14),
      stubFloorMat
    );
    rearWingSlope.position.z = -5.5;
    rearWingSlope.receiveShadow = true;
    rearWingSlope.castShadow = enableShadows;
    addToScene(rearWingSlope);

    const wingNorthDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(9.6, 1.15, 12.0)),
      stubFloorMat
    );
    wingNorthDeck.position.set(side * 31.75, WING_Y - 0.615, -3.5);
    wingNorthDeck.receiveShadow = true;
    wingNorthDeck.castShadow = enableShadows;
    addToScene(wingNorthDeck);

    const wingNorthBridgeSlope = new THREE.Mesh(
      createTuckedSlopeZ(7.2, 1.1, -28.0, ISLAND3_Y, -10.0, WING_Y, 1.0, 0.24, 16),
      stubFloorMat
    );
    wingNorthBridgeSlope.position.x = side * 32.0;
    wingNorthBridgeSlope.receiveShadow = true;
    wingNorthBridgeSlope.castShadow = enableShadows;
    addToScene(wingNorthBridgeSlope);

    const wingNorthRune = new THREE.Mesh(
      createTuckedSlopeZ(1.4, 0.04, -28.0, ISLAND3_Y + 0.11, -10.0, WING_Y + 0.11, 0.5, 0.22, 16),
      groundRuneMat
    );
    wingNorthRune.position.x = side * 32.0;
    addToScene(wingNorthRune);

    const northCornerLanding = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(7.2, 1.15, 11.8)),
      stubFloorMat
    );
    northCornerLanding.position.set(side * 32.0, ISLAND3_Y - 0.605, -33.75);
    northCornerLanding.receiveShadow = true;
    northCornerLanding.castShadow = enableShadows;
    addToScene(northCornerLanding);

    const altarFlankArm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(26.2, 1.15, 8.0)),
      stubFloorMat
    );
    altarFlankArm.position.set(side * 22.5, ISLAND3_Y - 0.635, -35.5);
    altarFlankArm.receiveShadow = true;
    altarFlankArm.castShadow = enableShadows;
    addToScene(altarFlankArm);

    const altarArmRune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(18.0, 1.3)),
      groundRuneMat
    );
    altarArmRune.rotation.x = -Math.PI / 2;
    altarArmRune.position.set(side * 21.5, ISLAND3_Y + 0.095, -35.5);
    addToScene(altarArmRune);

    buildTempleColumn(side * 32.0, WING_Y, 1.2, 0.92, true);
    buildTempleColumn(side * 11.0, ISLAND3_Y, -35.5, 0.9, true);
  }

  // 斷橋 2 南端起跳殘橋面 (z = -3.5 -> -10.0, y = 1.0 -> 2.5)
  const stub2South = new THREE.Mesh(
    createTuckedSlopeZ(9.2, 1.2, STUB2_SOUTH_Z_TOP, STUB2_SOUTH_TOP_Y, STUB2_SOUTH_Z_BASE, ISLAND2_Y, 1.4, 0.32, 12),
    stubFloorMat
  );
  stub2South.receiveShadow = true;
  stub2South.castShadow = enableShadows;
  addToScene(stub2South);

  const stub2LipGlow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.6, 0.65)),
    glideGuideMat
  );
  stub2LipGlow.rotation.x = -Math.PI / 2;
  stub2LipGlow.position.set(0, STUB2_SOUTH_TOP_Y + 0.1, STUB2_SOUTH_Z_TOP + 0.45);
  addToScene(stub2LipGlow);

  // 斷橋 2 北端接橋台面 (z = -19.5 -> -26.5, 頂面 Y=1.95 錯開前哨島)
  const stub2North = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.4, 1.25, 7.6)),
    stubFloorMat
  );
  stub2North.position.set(0, ISLAND3_Y - 0.675, -22.8);
  stub2North.receiveShadow = true;
  stub2North.castShadow = enableShadows;
  addToScene(stub2North);

  // 5C. 北側前哨平台「月蝕終焉前哨 3A」與連接聖壇的寬闊神道
  buildFloatingRoundIsland(0, ISLAND3_Y - 0.025, ISLAND3A_Z, ISLAND3A_R + 0.4, stubFloorMat, 12);

  const causeway3 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(15.0, 1.25, 9.2)),
    stubFloorMat
  );
  causeway3.position.set(0, ISLAND3_Y - 0.665, -42.5);
  causeway3.receiveShadow = true;
  causeway3.castShadow = enableShadows;
  addToScene(causeway3);

  const causewayRuneStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.2, 11.5)),
    groundRuneMat
  );
  causewayRuneStrip.rotation.x = -Math.PI / 2;
  causewayRuneStrip.position.set(0, ISLAND3_Y + 0.095, -42.5);
  addToScene(causewayRuneStrip);

  // 5D. 北側決戰島「月蝕終焉聖壇 3B」(Boss Altar)
  buildFloatingRoundIsland(0, ISLAND3_Y, ISLAND3_Z, ISLAND3_R + 0.6, altarFloorMat, 17);

  const altarOuterRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(15.4, 16.2, 72)),
    groundGoldTrimMat
  );
  altarOuterRing.rotation.x = -Math.PI / 2;
  altarOuterRing.position.set(0, ISLAND3_Y + 0.095, ISLAND3_Z);
  addToScene(altarOuterRing);

  const altarInnerRune = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(8.8, 9.4, 64)),
    groundRuneMat
  );
  altarInnerRune.rotation.x = -Math.PI / 2;
  altarInnerRune.position.set(0, ISLAND3_Y + 0.125, ISLAND3_Z);
  addToScene(altarInnerRune);

  // 聖壇後方碎裂希臘白玉神殿柱廊
  const colonnadeR = 21.8;
  const colAngles = [-Math.PI * 0.9, -Math.PI * 0.77, -Math.PI * 0.63, -Math.PI * 0.5, -Math.PI * 0.37, -Math.PI * 0.23, -Math.PI * 0.1];
  for (let i = 0; i < colAngles.length; i++) {
    const ang = colAngles[i];
    const cx = Math.cos(ang) * colonnadeR;
    const cz = ISLAND3_Z + Math.sin(ang) * colonnadeR;
    buildTempleColumn(cx, ISLAND3_Y, cz, 1.4, i === 1 || i === 5);
  }

  // 神殿上空懸浮旋轉日蝕神環
  const sacredRingGroup = new THREE.Group();
  sacredRingGroup.position.set(0, ISLAND3_Y + 13.5, ISLAND3_Z - 6);
  sacredRingGroup.rotation.x = 0.26;
  const giantGoldRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(9.8, 0.45, 16, 64)),
    eclipseGoldMat
  );
  sacredRingGroup.add(giantGoldRing);
  const innerHaloRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(7.2, 0.15, 10, 56)),
    skyEnergyMat
  );
  sacredRingGroup.add(innerHaloRing);
  addToScene(sacredRingGroup);

  // =========================================================================
  // 6. 兩座動態「光之橋」與對應的「月光共鳴水晶柱」
  // =========================================================================
  function createLightBridgeVisual(
    id: string,
    name: string,
    zSouth: number,
    ySouth: number,
    zNorth: number,
    yNorth: number
  ): LightBridgeInternal {
    const group = new THREE.Group();
    const width = 7.4;
    const deckGeo = createTuckedSlopeZ(width, 0.24, zNorth, yNorth, zSouth, ySouth, 0.45, 0.12, 12);
    const deckMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    group.add(deckMesh);

    const runeGeo = createTuckedSlopeZ(2.2, 0.06, zNorth, yNorth + 0.105, zSouth, ySouth + 0.105, 0.3, 0.08, 12);
    const runeMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const runeStripMesh = new THREE.Mesh(runeGeo, runeMat);
    group.add(runeStripMesh);

    const railGeoL = createTuckedSlopeZ(0.24, 0.18, zNorth, yNorth + 0.115, zSouth, ySouth + 0.115, 0.3, 0.08, 10);
    const railLMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const railL = new THREE.Mesh(railGeoL, railLMat);
    railL.position.x = -width * 0.48;
    group.add(railL);

    const railRMat = railLMat.clone();
    trackMat(railRMat);
    const railR = new THREE.Mesh(railGeoL, railRMat);
    railR.position.x = width * 0.48;
    group.add(railR);

    group.visible = false;
    addToScene(group);

    const lb: LightBridgeInternal = {
      data: {
        id,
        name,
        activated: false,
        minX: -3.7,
        maxX: 3.7,
        minZ: zNorth - 0.5,
        maxZ: zSouth + 0.5,
      },
      group,
      deckMesh,
      deckMat,
      runeStripMesh,
      runeMat,
      railLMat,
      railRMat,
      revealProgress: 0,
      zSouth,
      ySouth,
      zNorth,
      yNorth,
    };
    lightBridges.push(lb);
    return lb;
  }

  const bridge1 = createLightBridgeVisual(
    'bridge_south',
    '初月光之橋',
    STUB1_SOUTH_Z_TOP,
    STUB1_SOUTH_TOP_Y,
    STUB1_NORTH_Z_EDGE,
    ISLAND2_Y
  );
  const bridge2 = createLightBridgeVisual(
    'bridge_boss',
    '月蝕聖壇光之橋',
    STUB2_SOUTH_Z_TOP,
    STUB2_SOUTH_TOP_Y,
    STUB2_NORTH_Z_EDGE,
    ISLAND3_Y
  );

  interface ResonancePylonInternal {
    data: WorldResonancePylon;
    bridge: LightBridgeInternal;
    group: THREE.Group;
    crystalMat: THREE.MeshStandardMaterial;
    haloMat: THREE.MeshBasicMaterial;
    haloRing: THREE.Mesh;
    crownRing: THREE.Mesh;
    flashTimer: number;
    hitAttackIds: Set<number>;
    promptedIds: Set<number>;
  }

  const resonancePylons: ResonancePylonInternal[] = [];
  const pylonPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.85, 1.05, 0.36, 6));
  const pylonCrystalGeo = trackGeo(new THREE.OctahedronGeometry(0.66, 0));
  const pylonCrownGeo = trackGeo(new THREE.TorusGeometry(0.95, 0.06, 8, 24));
  const pylonHaloGeo = trackGeo(new THREE.RingGeometry(1.1, 1.38, 28));

  function createResonancePylon(
    id: string,
    x: number,
    y: number,
    z: number,
    bridge: LightBridgeInternal
  ): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const plinth = new THREE.Mesh(pylonPlinthGeo, darkTrimMat);
    plinth.position.y = 0.18;
    plinth.castShadow = enableShadows;
    plinth.receiveShadow = true;
    group.add(plinth);

    const crystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x0284c7,
        emissiveIntensity: 0.72,
        roughness: 0.18,
        metalness: 0.3,
        flatShading: true,
      })
    );
    const crystalMesh = new THREE.Mesh(pylonCrystalGeo, crystalMat);
    crystalMesh.position.y = 1.65;
    crystalMesh.scale.set(0.82, 1.75, 0.82);
    crystalMesh.castShadow = enableShadows;
    group.add(crystalMesh);

    const crownRing = new THREE.Mesh(pylonCrownGeo, eclipseGoldMat);
    crownRing.rotation.x = Math.PI * 0.42;
    crownRing.position.y = 1.65;
    group.add(crownRing);

    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const haloRing = new THREE.Mesh(pylonHaloGeo, haloMat);
    haloRing.rotation.x = -Math.PI / 2;
    haloRing.position.y = 0.1;
    group.add(haloRing);

    addToScene(group);
    registerObstacle(x, y, z, 0.92, { height: 2.8 });

    resonancePylons.push({
      data: { id, x, y, z, activated: false },
      bridge,
      group,
      crystalMat,
      haloMat,
      haloRing,
      crownRing,
      flashTimer: 0,
      hitAttackIds: new Set<number>(),
      promptedIds: new Set<number>(),
    });
  }

  createResonancePylon('pylon_south', -6.0, ISLAND1_Y, 51.8, bridge1);
  createResonancePylon('pylon_north', 6.0, ISLAND2_Y, -1.2, bridge2);

  // =========================================================================
  // 7. 浮空遺蹟裝飾石柱（純視覺漂浮遺跡，零 Z-fighting、共用幾何與材質）
  // =========================================================================
  interface FloatingDecorPillar {
    group: THREE.Group;
    baseY: number;
    phase: number;
    speed: number;
  }
  const floatingPillars: FloatingDecorPillar[] = [];
  const floatShaftGeo = trackGeo(new THREE.CylinderGeometry(0.75, 0.55, 5.2, 8));
  const floatCapGeo = trackGeo(new THREE.BoxGeometry(2.0, 0.42, 2.0));
  const floatingSpecs: ReadonlyArray<[number, number, number, number]> = [
    [-12.5, 1.5, 40.5, 1.15],
    [13.0, 2.4, 39.5, 1.05],
    [-21.0, 3.6, 28.5, 1.2],
    [21.5, 4.0, 28.0, 1.1],
    [-13.5, 2.8, -14.5, 1.2],
    [14.0, 3.4, -15.5, 1.15],
    [-28.0, 6.2, -32.0, 1.35],
    [28.5, 6.6, -34.0, 1.3],
  ];
  for (let i = 0; i < floatingSpecs.length; i++) {
    const [fx, fy, fz, fscale] = floatingSpecs[i];
    const grp = new THREE.Group();
    grp.position.set(fx, fy, fz);
    grp.scale.setScalar(fscale);
    const shaft = new THREE.Mesh(floatShaftGeo, whiteColumnMat);
    shaft.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.09;
    grp.add(shaft);
    const cap = new THREE.Mesh(floatCapGeo, eclipseGoldMat);
    cap.position.y = 2.7;
    grp.add(cap);
    addToScene(grp);
    floatingPillars.push({
      group: grp,
      baseY: fy,
      phase: i * 1.15,
      speed: 0.8 + (i % 3) * 0.22,
    });
  }

  // =========================================================================
  // 8. 四據點壓制方尖碑、地面進度光環與戰線結界屏障系統
  // =========================================================================
  const outpostVisualManager: OutpostVisualManager = createOutpostVisualManager(
    scene,
    STAGE3_ABYSSAL_THRONE_EXPANSION.outposts,
    STAGE3_ABYSSAL_THRONE_EXPANSION.barriers,
    { enableShadows }
  );
  for (let i = 0; i < STAGE3_ABYSSAL_THRONE_EXPANSION.outposts.length; i++) {
    const cfg = STAGE3_ABYSSAL_THRONE_EXPANSION.outposts[i];
    registerObstacle(cfg.position.x, cfg.position.y, cfg.position.z, 1.0);
  }

  let wingsUnlocked = false;
  let northApproachUnlocked = false;
  let sanctumBossGateUnlocked = false;

  function syncOutpostVisuals(
    outposts: readonly OutpostRuntimeState[],
    isZoneUnlocked: (zoneId: string) => boolean
  ): void {
    wingsUnlocked = isZoneUnlocked('sky_wings_gate');
    northApproachUnlocked = isZoneUnlocked('sky_north_approach_gate');
    sanctumBossGateUnlocked = isZoneUnlocked('sanctum_boss_gate');
    outpostVisualManager.syncState(outposts, isZoneUnlocked);
  }

  function setOutpostCaptured(_id: string, _captured: boolean): void {
    // 第 3 關由 syncOutpostVisuals 與 OutpostSystem 統一同步據點視覺狀態
  }

  // =========================================================================
  // 9. 地面「月光共鳴陣」與星塵微粒
  // =========================================================================
  interface ResonanceCircle {
    group: THREE.Group;
    outerRing: THREE.Mesh;
    innerRing: THREE.Mesh;
    outerMat: THREE.MeshBasicMaterial;
    innerMat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    radius: number;
    activeBlend: number;
  }

  const resonanceCircles: ResonanceCircle[] = [];
  const resOuterGeo = trackGeo(new THREE.RingGeometry(4.05, 4.65, 48));
  const resInnerGeo = trackGeo(new THREE.RingGeometry(2.15, 2.58, 6));
  const resCoreGeo = trackGeo(new THREE.CircleGeometry(4.05, 36));
  const resPlacements: ReadonlyArray<{ x: number; y: number; z: number }> = [
    { x: -4.6, y: ISLAND1_Y, z: 54.0 }, // 斷橋 1 共鳴水晶柱旁
    { x: 4.5, y: ISLAND2_Y, z: 2.2 }, // 斷橋 2 共鳴水晶柱旁
    { x: 0, y: ISLAND3_Y, z: -50.5 }, // Boss 聖壇南側決戰入口
  ];

  for (let i = 0; i < resPlacements.length; i++) {
    const rp = resPlacements[i];
    const rGroup = new THREE.Group();
    rGroup.position.set(rp.x, rp.y, rp.z);

    const coreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const coreDisc = new THREE.Mesh(resCoreGeo, coreMat);
    coreDisc.rotation.x = -Math.PI / 2;
    coreDisc.position.y = 0.09;
    rGroup.add(coreDisc);

    const outerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const outerRing = new THREE.Mesh(resOuterGeo, outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.115;
    rGroup.add(outerRing);

    const innerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const innerRing = new THREE.Mesh(resInnerGeo, innerMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.14;
    rGroup.add(innerRing);

    addToScene(rGroup);
    resonanceCircles.push({
      group: rGroup,
      outerRing,
      innerRing,
      outerMat,
      innerMat,
      coreMat,
      x: rp.x,
      y: rp.y,
      z: rp.z,
      radius: 4.7,
      activeBlend: 0,
    });
  }

  // 共鳴開啟衝擊波粒子池
  interface PylonShockwaveVfx {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    life: number;
    maxLife: number;
  }
  const pylonShockwaves: PylonShockwaveVfx[] = [];
  const sharedRingGeo = trackGeo(new THREE.RingGeometry(0.65, 1.0, 36));

  function spawnPylonWaveVfx(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    offsetLayer = 0
  ): void {
    const offset = -2 - offsetLayer;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: offset,
      polygonOffsetUnits: offset,
    });
    const mesh = new THREE.Mesh(sharedRingGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.1 + offsetLayer * 0.025, z);
    scene.add(mesh);
    pylonShockwaves.push({ mesh, mat, life: 0.52, maxLife: 0.52 });
  }

  // 飄浮星塵微粒
  const moteCount = 260;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 98;
    motePos[i * 3 + 1] = -2 + Math.random() * 20;
    motePos[i * 3 + 2] = THREE.MathUtils.lerp(-92, 86, Math.random());
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.16,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustMotes = addToScene(new THREE.Points(moteGeo, moteMat));

  // =========================================================================
  // 10. 每幀更新、碰撞約束（支援高空滑翔）與共鳴光之橋觸發
  // =========================================================================
  function update(delta: number, elapsed: number, followTarget?: THREE.Vector3): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);

    giantGoldRing.rotation.z += dt * 0.24;
    innerHaloRing.rotation.z -= dt * 0.44;
    sacredRingGroup.position.y = ISLAND3_Y + 13.5 + Math.sin(elapsed * 0.85) * 0.45;
    eclipseOuterHalo.rotation.z += dt * 0.08;

    for (let i = 0; i < floatingPillars.length; i++) {
      const fp = floatingPillars[i];
      fp.group.position.y = fp.baseY + Math.sin(elapsed * fp.speed + fp.phase) * 0.42;
    }

    outpostVisualManager.update(dt, elapsed);

    for (let i = 0; i < resonancePylons.length; i++) {
      const rp = resonancePylons[i];
      rp.crownRing.rotation.z += dt * (rp.data.activated ? 2.2 : 0.7);
      rp.haloRing.rotation.z -= dt * 0.85;
      if (rp.flashTimer > 0) {
        rp.flashTimer = Math.max(0, rp.flashTimer - dt);
        rp.crystalMat.emissive.setHex(0xfde047);
        rp.crystalMat.emissiveIntensity = 2.8;
      } else if (rp.data.activated) {
        rp.crystalMat.emissive.setHex(0x38bdf8);
        rp.crystalMat.emissiveIntensity = 2.3 + Math.sin(elapsed * 3.5 + i) * 0.35;
        rp.haloMat.opacity = 0.78 + Math.sin(elapsed * 3.2 + i) * 0.14;
      } else {
        rp.crystalMat.emissive.setHex(0x0284c7);
        rp.crystalMat.emissiveIntensity = 0.7 + Math.sin(elapsed * 2.2 + i) * 0.18;
        rp.haloMat.opacity = 0.42 + Math.sin(elapsed * 2.4 + i) * 0.1;
      }
    }

    for (let i = 0; i < lightBridges.length; i++) {
      const lb = lightBridges[i];
      if (!lb.data.activated) continue;
      lb.group.visible = true;
      lb.revealProgress = Math.min(1, lb.revealProgress + dt * 2.2);
      const pulse = Math.sin(elapsed * 2.6 + i) * 0.06;
      lb.deckMat.opacity = (0.48 + pulse) * lb.revealProgress;
      lb.runeMat.opacity = (0.82 + pulse) * lb.revealProgress;
      lb.railLMat.opacity = 0.78 * lb.revealProgress;
      lb.railRMat.opacity = 0.78 * lb.revealProgress;
    }

    glideGuideMat.opacity = 0.52 + Math.sin(elapsed * 3.2) * 0.22;
    groundRuneMat.emissiveIntensity = 1.55 + Math.sin(elapsed * 1.9) * 0.35;
    dustMotes.position.y = Math.sin(elapsed * 0.45) * 0.35;

    if (followTarget) {
      moonLight.position.set(followTarget.x - 18, followTarget.y + 32, followTarget.z - 16);
      moonLight.target.position.set(followTarget.x, followTarget.y, followTarget.z);
      rimLight.position.set(followTarget.x + 22, followTarget.y + 20, followTarget.z + 20);
      rimLight.target.position.set(followTarget.x, followTarget.y, followTarget.z);
    }
  }

  function resolveCollisions(
    position: THREE.Vector3,
    radius: number,
    allowAirChasm = false
  ): void {
    // 當玩家處於空中跳躍／披風滑翔狀態且未跌入深淵時，允許飛越斷橋裂隙與高台空域，同時嚴守未解鎖結界屏障
    if (allowAirChasm && position.y > -2.5) {
      position.x = THREE.MathUtils.clamp(
        position.x,
        GLIDE_AIRSPACE_BOUNDS.minX + radius,
        GLIDE_AIRSPACE_BOUNDS.maxX - radius
      );
      position.z = THREE.MathUtils.clamp(
        position.z,
        GLIDE_AIRSPACE_BOUNDS.minZ + radius,
        GLIDE_AIRSPACE_BOUNDS.maxZ - radius
      );

      if (!wingsUnlocked && position.z < 27.5) {
        position.x = THREE.MathUtils.clamp(position.x, -17.6, 17.6);
      }
      if (!northApproachUnlocked) {
        position.z = Math.max(position.z, -10.5);
      } else if (!sanctumBossGateUnlocked) {
        position.z = Math.max(position.z, -42.2);
      }
      outpostVisualManager.resolveBarrierCollisions(position, radius);

      // 若飛行高度低於目標島嶼岩盤上緣，避免從側壁穿入島體內部
      const activeRegions = getActiveSolidRegions();
      for (let i = 0; i < activeRegions.length; i++) {
        const reg = activeRegions[i];
        if (position.y >= reg.y - 0.5) continue;
        if (reg.kind === 'circle') {
          const minR = reg.r + radius;
          const dx = position.x - reg.cx;
          const dz = position.z - reg.cz;
          const dist = Math.hypot(dx, dz);
          if (dist < minR && dist > 0.0001) {
            position.x = reg.cx + (dx / dist) * minR;
            position.z = reg.cz + (dz / dist) * minR;
          }
        }
      }
      return;
    }

    // 地面行走時，嚴格鎖定於實體石台與已開啟的光之橋聯集區域內
    const regions = getActiveSolidRegions();
    let insideAny = false;
    let bestDistSq = Infinity;
    let bestX = position.x;
    let bestZ = position.z;

    for (let i = 0; i < regions.length; i++) {
      const reg = regions[i];
      if (reg.kind === 'circle') {
        const effR = Math.max(0.5, reg.r - radius);
        const dx = position.x - reg.cx;
        const dz = position.z - reg.cz;
        const distSq = dx * dx + dz * dz;
        if (distSq <= effR * effR) {
          insideAny = true;
          break;
        }
        const dist = Math.sqrt(distSq);
        const clampedX = dist > 0.0001 ? reg.cx + (dx / dist) * effR : reg.cx;
        const clampedZ = dist > 0.0001 ? reg.cz + (dz / dist) * effR : reg.cz;
        const errSq =
          (position.x - clampedX) * (position.x - clampedX) +
          (position.z - clampedZ) * (position.z - clampedZ);
        if (errSq < bestDistSq) {
          bestDistSq = errSq;
          bestX = clampedX;
          bestZ = clampedZ;
        }
      } else {
        const minX = reg.minX + radius;
        const maxX = reg.maxX - radius;
        const minZ = reg.minZ + radius;
        const maxZ = reg.maxZ - radius;
        const clampedX = Math.max(minX, Math.min(maxX, position.x));
        const clampedZ = Math.max(minZ, Math.min(maxZ, position.z));
        const ex = position.x - clampedX;
        const ez = position.z - clampedZ;
        const errSq = ex * ex + ez * ez;
        if (errSq <= 0.000001) {
          insideAny = true;
          break;
        }
        if (errSq < bestDistSq) {
          bestDistSq = errSq;
          bestX = clampedX;
          bestZ = clampedZ;
        }
      }
    }

    if (!insideAny) {
      position.x = bestX;
      position.z = bestZ;
    }

    // 1.5 尚未解鎖的戰線能量屏障碰撞阻擋
    outpostVisualManager.resolveBarrierCollisions(position, radius);

    // 2. 障礙物圓柱碰撞推擠
    for (let i = 0; i < internalObstacles.length; i++) {
      const ob = internalObstacles[i];
      if (Math.abs(position.y - ob.y) > 3.8) continue;
      const dx = position.x - ob.x;
      const dz = position.z - ob.z;
      const dist = Math.hypot(dx, dz);
      const minDist = ob.radius + radius;
      if (dist < minDist && dist > 0.0001) {
        const push = (minDist - dist) / dist;
        position.x += dx * push;
        position.z += dz * push;
      }
    }
  }

  function distanceToSegmentXZ(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): number {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq <= 0.000001) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  }

  function updateCombatInteractions(
    delta: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    hitboxes: readonly SwordHitbox[],
    _playerInvulnerable = false,
    _shardMagnetRadius = 3.6,
    _crystalDamageMult = 1.0
  ): WorldCombatResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);

    // 1. 先更新「地面月光共鳴陣」狀態
    let inMoonlightResonance = false;
    for (let i = 0; i < resonanceCircles.length; i++) {
      const rc = resonanceCircles[i];
      const distXZ = Math.hypot(playerPos.x - rc.x, playerPos.z - rc.z);
      const isInside = distXZ <= rc.radius && Math.abs(playerPos.y - rc.y) < 1.9;
      if (isInside) {
        inMoonlightResonance = true;
      }
      rc.activeBlend = THREE.MathUtils.lerp(rc.activeBlend, isInside ? 1 : 0, Math.min(1, dt * 8));
      const rotMul = 1 + rc.activeBlend * 1.45;
      rc.outerRing.rotation.z += dt * 0.42 * rotMul;
      rc.innerRing.rotation.z -= dt * 0.72 * rotMul;
      const pulse = Math.sin(elapsed * (2.4 + rc.activeBlend * 2.2) + i);
      rc.outerMat.opacity = 0.5 + rc.activeBlend * 0.38 + pulse * 0.06;
      rc.innerMat.opacity = 0.56 + rc.activeBlend * 0.38 + pulse * 0.08;
      rc.coreMat.opacity = 0.12 + rc.activeBlend * 0.18 + pulse * 0.03;
    }

    // 2. 更新「月光共鳴水晶柱」受共鳴光波擊中判定 → 開啟光之橋 ＋ 賦予暴擊/無雙回能增益
    let activatedBridgeCount = 0;
    const activatedBridgeNames: string[] = [];
    let grantedSkyResonanceBuff = false;
    let hitDormantPylonWithoutResonance = false;

    for (let i = 0; i < resonancePylons.length; i++) {
      const rp = resonancePylons[i];
      if (rp.data.activated) continue;

      for (let h = 0; h < hitboxes.length; h++) {
        const hb = hitboxes[h];
        if (!hb.active) continue;
        if (Math.abs(hb.origin.y - rp.data.y) > 4.2 && Math.abs(hb.bladeTip.y - rp.data.y) > 4.2) {
          continue;
        }

        const dx = rp.data.x - hb.origin.x;
        const dz = rp.data.z - hb.origin.z;
        const dist = Math.hypot(dx, dz);
        const bladeDist = distanceToSegmentXZ(
          rp.data.x,
          rp.data.z,
          hb.bladeBase.x,
          hb.bladeBase.z,
          hb.bladeTip.x,
          hb.bladeTip.z
        );
        const dot = dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
        const hitByArc =
          hb.reach > 0 && dist < hb.reach + 1.55 && (hb.isRadial ? true : dot > -0.35);
        const hitByBlade = bladeDist < hb.radius + 1.55;

        if (!hitByArc && !hitByBlade) continue;

        const isResonanceStrike = Boolean(hb.isResonanceWave) || inMoonlightResonance;
        if (isResonanceStrike) {
          if (rp.hitAttackIds.has(hb.attackId)) continue;
          rp.hitAttackIds.add(hb.attackId);
          rp.data.activated = true;
          rp.bridge.data.activated = true;
          rp.bridge.group.visible = true;
          activatedBridgeCount += 1;
          activatedBridgeNames.push(rp.bridge.data.name);
          grantedSkyResonanceBuff = true;

          hb.onHit?.(rp.data.x, rp.data.z);
          spawnPylonWaveVfx(rp.data.x, rp.data.y, rp.data.z, 0x38bdf8, 0);
          spawnPylonWaveVfx(rp.data.x, rp.data.y, rp.data.z, 0xfde047, 1);
          soundManager.playMagicCast();
          soundManager.playPickupShard();
          break;
        } else if (!rp.promptedIds.has(hb.attackId)) {
          rp.promptedIds.add(hb.attackId);
          if (rp.promptedIds.size > 24) {
            const oldest = rp.promptedIds.values().next().value;
            if (oldest !== undefined) rp.promptedIds.delete(oldest);
          }
          rp.flashTimer = 0.25;
          hitDormantPylonWithoutResonance = true;
          soundManager.playHit();
        }
      }
    }

    // 3. 更新水柱激活擴散環與回收材質
    for (let i = pylonShockwaves.length - 1; i >= 0; i--) {
      const sw = pylonShockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.mesh);
        sw.mat.dispose();
        pylonShockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const easeOut = 1 - Math.pow(1 - p, 2);
      sw.mesh.scale.setScalar(THREE.MathUtils.lerp(0.8, 6.0, easeOut));
      sw.mat.opacity = (1 - p) * 0.9;
    }

    return {
      collectedShards: 0,
      inMoonlightResonance,
      crystalExplosionHitboxes: [],
      pillarsDestroyedCount: 0,
      trapDamaged: 0,
      trapSourcePos: null,
      trapKnockbackSpeed: 0,
      activatedBridgeCount,
      activatedBridgeNames,
      grantedSkyResonanceBuff,
      hitDormantPylonWithoutResonance,
    };
  }

  function dispose(): void {
    for (let i = 0; i < pylonShockwaves.length; i++) {
      const sw = pylonShockwaves[i];
      scene.remove(sw.mesh);
      sw.mat.dispose();
    }
    pylonShockwaves.length = 0;
    lightBridges.length = 0;
    resonancePylons.length = 0;
    resonanceCircles.length = 0;
    floatingPillars.length = 0;
    internalObstacles.length = 0;
    publicObstacles.length = 0;
    outpostVisualManager.dispose();

    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;

    for (let i = 0; i < disposableGeometries.length; i++) {
      disposableGeometries[i].dispose();
    }
    disposableGeometries.length = 0;

    for (let i = 0; i < disposableMaterials.length; i++) {
      disposableMaterials[i].dispose();
    }
    disposableMaterials.length = 0;

    for (let i = 0; i < disposableTextures.length; i++) {
      disposableTextures[i].dispose();
    }
    disposableTextures.length = 0;

    hemiLight.dispose();
    ambientLight.dispose();
    moonLight.dispose();
    rimLight.dispose();
  }

  return {
    moonLight,
    rimLight,
    hemiLight,
    ambientLight,
    setDustOpacity: (scale: number) => {
      moteMat.opacity = 0.72 * Math.max(0.2, Math.min(1, scale));
    },
    update,
    updateCombatInteractions,
    getGroundHeight,
    resolveCollisions,
    isWalkablePoint,
    getObstacles: () => publicObstacles,
    getOutposts: () => outpostVisualManager.getOutposts(),
    getLightBridges: () => lightBridges.map((lb) => lb.data),
    getResonancePylons: () => resonancePylons.map((rp) => rp.data),
    syncOutpostVisuals,
    setOutpostCaptured,
    dispose,
  };
}
