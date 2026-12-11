import * as THREE from 'three';
import type { OutpostRuntimeState } from './levelTypes';
import { BATTLEFIELD_LEVEL_CONFIGS, MAP_CONFIGS, type MapConfig } from './maps';
import {
  createOutpostVisualManager,
  type BarrierSpec,
  type OutpostVisualManager,
} from './outpostVisuals';
import type { SwordHitbox } from './player';
import { createSkyRuinsWorld } from './skyRuinsWorld';
import { soundManager } from './sound';
import { STAGE2_CRIMSON_MIRE_EXPANSION } from './stageOutpostConfigs';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
  y?: number;
  height?: number;
  halfWidth?: number;
  halfDepth?: number;
  yaw?: number;
}

export interface WorldOutpost {
  id: string;
  name: string;
  position: THREE.Vector3;
  radius: number;
  captured: boolean;
  progress?: number;
  playerInside?: boolean;
}

export interface WorldOptions {
  /** 是否啟用月光平行光即時陰影（預設為 true） */
  enableShadows?: boolean;
  /** 地面與石柱紋理各向異性過濾等級（預設為 4） */
  maxAnisotropy?: number;
}

export interface WorldLightBridge {
  id: string;
  name: string;
  activated: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldResonancePylon {
  id: string;
  x: number;
  y: number;
  z: number;
  activated: boolean;
}

export interface WorldCombatResult {
  /** 本幀拾取的水晶碎片數量 */
  collectedShards: number;
  /** 主角當前是否站在「地面月光共鳴陣」內 */
  inMoonlightResonance: boolean;
  /** 水晶柱碎裂瞬間產生的連鎖範圍傷害判定框（供主程式同步傳遞給怪物與 Boss） */
  crystalExplosionHitboxes: readonly SwordHitbox[];
  /** 本幀被擊碎的黑蝕水晶柱數量（用於同步刷新障礙物與觸發微震） */
  pillarsDestroyedCount: number;
  /** 本幀週期噴火陷阱對玩家造成的傷害 */
  trapDamaged: number;
  /** 觸發傷害的噴火陷阱中心座標（用於擊退方向） */
  trapSourcePos: THREE.Vector3 | null;
  /** 噴火陷阱造成的擊退初速度 */
  trapKnockbackSpeed: number;
  /** 本幀被共鳴光波點亮並召喚出的光之橋數量 */
  activatedBridgeCount?: number;
  /** 本幀開啟的光之橋名稱清單 */
  activatedBridgeNames?: string[];
  /** 本幀點亮共鳴水晶柱是否賦予暴擊與無雙加速回能增益 */
  grantedSkyResonanceBuff?: boolean;
  /** 玩家以未帶共鳴光波的普通攻擊敲擊休眠水晶柱時的引導提示標記 */
  hitDormantPylonWithoutResonance?: boolean;
}

export interface WorldController {
  /** 平行月光（供主程式或測試微調） */
  readonly moonLight: THREE.DirectionalLight;
  /** 逆光輪廓補光（強化角色、使魔與巨獸剪影立體感） */
  readonly rimLight?: THREE.DirectionalLight;
  readonly hemiLight?: THREE.HemisphereLight;
  readonly ambientLight?: THREE.AmbientLight;
  /** 依畫質檔位調整微塵透明度 */
  setDustOpacity?: (scale: number) => void;
  /** 每幀更新神環旋轉、水面微光、飄浮微塵、燈籠／據點方尖碑發光與陰影跟隨目標 */
  update: (delta: number, elapsed: number, followTarget?: THREE.Vector3) => void;
  /** 每幀更新戰場互動地形（可破壞黑蝕水晶柱、地面月光共鳴陣與週期噴火陷阱） */
  updateCombatInteractions: (
    delta: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    hitboxes: readonly SwordHitbox[],
    playerInvulnerable?: boolean,
    shardMagnetRadius?: number,
    crystalDamageMult?: number
  ) => WorldCombatResult;
  /** 依據地形平台與斜坡計算精確地形高度 Y（懸空裂隙區域回傳深淵高度） */
  getGroundHeight: (x: number, z: number) => number;
  /** 限制角色／怪物在合法平台與已開啟光之橋範圍內移動（allowAirChasm=true 時允許高空滑翔跨越斷橋裂隙） */
  resolveCollisions: (
    position: THREE.Vector3,
    radius: number,
    allowAirChasm?: boolean
  ) => void;
  /** 檢查指定座標是否位於當前可行走地面（含已啟用光之橋） */
  isWalkablePoint?: (x: number, z: number, margin?: number) => boolean;
  /** 取得場景內所有障礙物圓柱碰撞資訊 */
  getObstacles: () => readonly WorldObstacle[];
  /** 取得戰場據點資訊 */
  getOutposts: () => readonly WorldOutpost[];
  /** 同步據點壓制進度與屏障解鎖狀態至 3D 視覺系統 */
  syncOutpostVisuals?: (
    outposts: readonly OutpostRuntimeState[],
    isZoneUnlocked: (zoneId: string) => boolean
  ) => void;
  /** 取得月光光之橋狀態（第 3 關浮空遺蹟專用） */
  getLightBridges?: () => readonly WorldLightBridge[];
  /** 取得月光共鳴水晶柱狀態（第 3 關浮空遺蹟專用） */
  getResonancePylons?: () => readonly WorldResonancePylon[];
  /** 設定指定據點的佔領狀態，並即時切換據點方尖碑發光色（暗紅 ↔ 亮青藍） */
  setOutpostCaptured: (id: string, captured: boolean) => void;
  /** 釋放所有場景幾何體、材質、貼圖與光源資源 */
  dispose: () => void;
}

// =========================================================================
// 三層立體高低差神話融合戰場幾何常數（總長約 180 單位）
// =========================================================================
const TIER1_CENTER_X = 0;
const TIER1_CENTER_Z = 70;
const TIER1_RADIUS = 18;
const TIER1_Y = 0;

const RAMP1_HALF_W = 7;
const RAMP1_Z_START = 52; // Y = 0
const RAMP1_Z_END = 32; // Y = 4

const TIER2_Y = 4;
const WEST_OUTPOST_X = -30;
const WEST_OUTPOST_Z = 12;
const EAST_OUTPOST_X = 30;
const EAST_OUTPOST_Z = 12;
const OUTPOST_RADIUS = 17;

const RAMP2_HALF_W = 7;
const RAMP2_Z_START = -5; // Y = 4
const RAMP2_Z_END = -30; // Y = 9

const TIER3_CENTER_X = 0;
const TIER3_CENTER_Z = -56;
const TIER3_RADIUS = 25;
const TIER3_Y = 9;

interface WalkableCircle {
  kind: 'circle';
  cx: number;
  cz: number;
  r: number;
}

interface WalkableRect {
  kind: 'rect';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

type WalkableRegion = WalkableCircle | WalkableRect;

const WALKABLE_REGIONS: readonly WalkableRegion[] = [
  // 第一層：水鏡前庭 (0, 0, +70), R=18
  { kind: 'circle', cx: TIER1_CENTER_X, cz: TIER1_CENTER_Z, r: TIER1_RADIUS },
  // 第一段斜坡大道（略向兩端延伸 2 單位確保與圓形平台無接縫死角）
  { kind: 'rect', minX: -RAMP1_HALF_W, maxX: RAMP1_HALF_W, minZ: 31.2, maxZ: 54.5 },
  // 第二層：中央交匯十字廣場（串接兩段斜坡與橫向石橋）
  { kind: 'rect', minX: -11, maxX: 11, minZ: -6.2, maxZ: 33.2 },
  // 第二層：東西向寬闊石橋（寬度 16，深入兩側圓形據點內部）
  { kind: 'rect', minX: -24, maxX: 24, minZ: 4, maxZ: 20 },
  // 第二層：西側朱紅鳥居神社據點 (-30, 4, +12), R=17
  { kind: 'circle', cx: WEST_OUTPOST_X, cz: WEST_OUTPOST_Z, r: OUTPOST_RADIUS },
  // 第二層：東側白玉星象台據點 (+30, 4, +12), R=17
  { kind: 'circle', cx: EAST_OUTPOST_X, cz: EAST_OUTPOST_Z, r: OUTPOST_RADIUS },
  // 第二段發光神橋斜坡（向北略微延伸至第三層圓環內）
  { kind: 'rect', minX: -RAMP2_HALF_W, maxX: RAMP2_HALF_W, minZ: -33.2, maxZ: -4.2 },
  // 第三層：奧林帕斯月蝕神殿本陣 (0, 9, -56), R=25
  { kind: 'circle', cx: TIER3_CENTER_X, cz: TIER3_CENTER_Z, r: TIER3_RADIUS },
];

const STAGE1_WALKABLE_REGIONS: readonly WalkableRegion[] = [
  // 第一層：擴展水鏡前庭 (0, 0, +70), R=20
  { kind: 'circle', cx: TIER1_CENTER_X, cz: TIER1_CENTER_Z, r: 20 },
  // 第一段斜坡大道
  { kind: 'rect', minX: -RAMP1_HALF_W, maxX: RAMP1_HALF_W, minZ: 31.2, maxZ: 54.5 },
  // 第二層：擴展中央前哨廣場（Outpost 1 所在區域）
  { kind: 'rect', minX: -16, maxX: 16, minZ: -6.2, maxZ: 33.5 },
  // 第二層：西側石橋與神社側翼（可選探索補給區）
  { kind: 'rect', minX: -24, maxX: -14, minZ: 4, maxZ: 20 },
  { kind: 'circle', cx: WEST_OUTPOST_X, cz: WEST_OUTPOST_Z, r: OUTPOST_RADIUS },
  // 第二層：東側加寬石橋與擴展中繼補給陣地（Outpost 2 所在區域）
  { kind: 'rect', minX: 14, maxX: 35, minZ: 4, maxZ: 20 },
  { kind: 'circle', cx: 35, cz: EAST_OUTPOST_Z, r: 19.5 },
  // 新增：東北星象捷徑石橋（連接東翼北端與第二段神橋，免除折返空跑）
  { kind: 'rect', minX: -6.5, maxX: 38, minZ: -11.0, maxZ: 2.0 },
  // 第二段發光神橋斜坡
  { kind: 'rect', minX: -RAMP2_HALF_W, maxX: RAMP2_HALF_W, minZ: -33.2, maxZ: -4.2 },
  // 新增：第三層南緣月蝕祭壇前哨廣場（Outpost 3 所在區域）
  { kind: 'circle', cx: 0, cz: -41, r: 11.5 },
  // 第三層：擴展北移奧林帕斯月蝕神殿本陣 (0, 9, -71), R=22.5
  { kind: 'circle', cx: 0, cz: -71, r: 22.5 },
];

const STAGE2_WALKABLE_REGIONS: readonly WalkableRegion[] = [
  // 第一層：擴展猩紅水鏡前庭 (0, 0, +70), R=20
  { kind: 'circle', cx: TIER1_CENTER_X, cz: TIER1_CENTER_Z, r: 20 },
  // 繞背動線 2-A：第一層東側平台 → 東南側翼斜坡 → 東翼星象側廊（可從東側繞入據點 1）
  { kind: 'rect', minX: 12, maxX: 30, minZ: 51, maxZ: 66 },
  { kind: 'rect', minX: 22, maxX: 31, minZ: 31, maxZ: 54 },
  { kind: 'rect', minX: 22, maxX: 33, minZ: 12, maxZ: 33 },
  // 第一段斜坡大道
  { kind: 'rect', minX: -RAMP1_HALF_W, maxX: RAMP1_HALF_W, minZ: 31.2, maxZ: 54.5 },
  // 第二層：擴展中央血門前哨廣場（據點 1 所在區域）
  { kind: 'rect', minX: -16, maxX: 16, minZ: -6.2, maxZ: 33.5 },
  // 第二層：東側星象台探索側翼
  { kind: 'rect', minX: 14, maxX: 24, minZ: 4, maxZ: 20 },
  { kind: 'circle', cx: EAST_OUTPOST_X, cz: EAST_OUTPOST_Z, r: OUTPOST_RADIUS },
  // 第二層：西側加寬石橋與擴展朱紅血祠據點（據點 2 所在區域）
  { kind: 'rect', minX: -35, maxX: -14, minZ: 4, maxZ: 20 },
  { kind: 'circle', cx: -35, cz: WEST_OUTPOST_Z, r: 19.5 },
  // 繞背動線 2-B：西南繞背石橋（由中央廣場西南角繞至朱紅血祠西後方包抄據點 2）
  { kind: 'rect', minX: -40, maxX: -14, minZ: 23.5, maxZ: 32.5 },
  { kind: 'rect', minX: -43, maxX: -31, minZ: 12, maxZ: 31.5 },
  // 新增：西北腐沼捷徑石橋（連接西翼血祠北端與第二段神橋，免除折返空跑）
  { kind: 'rect', minX: -38, maxX: 6.5, minZ: -11.0, maxZ: 2.0 },
  // 繞背動線 2-C：西北側翼斜坡 → 第三層西北平台（繞至血蝕斷罪祭壇西側切入據點 3）
  { kind: 'rect', minX: -32, maxX: -22, minZ: -31, maxZ: -4.2 },
  { kind: 'rect', minX: -32, maxX: -19, minZ: -48.5, maxZ: -29 },
  { kind: 'rect', minX: -30, maxX: -7, minZ: -48.5, maxZ: -38.5 },
  // 第二段發光神橋斜坡
  { kind: 'rect', minX: -RAMP2_HALF_W, maxX: RAMP2_HALF_W, minZ: -33.2, maxZ: -4.2 },
  // 新增：第三層南緣血蝕斷罪祭壇前哨（據點 3 所在區域）
  { kind: 'circle', cx: 0, cz: -41, r: 11.5 },
  // 第三層：擴展北移猩紅刑場本陣 (0, 9, -71), R=24.0
  { kind: 'circle', cx: 0, cz: -71, r: 24.0 },
];

function isPointInWalkableRegions(
  regions: readonly WalkableRegion[],
  x: number,
  z: number,
  margin = 0
): boolean {
  for (let i = 0; i < regions.length; i++) {
    const reg = regions[i];
    if (reg.kind === 'circle') {
      const effR = Math.max(0.25, reg.r - margin);
      const dx = x - reg.cx;
      const dz = z - reg.cz;
      if (dx * dx + dz * dz <= effR * effR) {
        return true;
      }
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

/**
 * 檢查指定世界座標 (x, z) 是否位於三層平台、據點或斜坡通道的可行走範圍內。
 */
export function isMythicWalkablePoint(x: number, z: number, margin = 0): boolean {
  return isPointInWalkableRegions(WALKABLE_REGIONS, x, z, margin);
}

/**
 * 依據世界座標 (x, z) 計算三層平台與兩段斜坡的精確地表高度 Y。
 * 斜坡表面幾何頂點亦嚴格採用同一線性公式，確保角色與怪物上下坡完全貼地。
 */
function sampleMythicGroundHeight(x: number, z: number, hasNwFlankRamp = false): number {
  if (z >= RAMP1_Z_START) {
    return TIER1_Y;
  }
  if (z > RAMP1_Z_END) {
    const t = THREE.MathUtils.clamp((RAMP1_Z_START - z) / (RAMP1_Z_START - RAMP1_Z_END), 0, 1);
    return THREE.MathUtils.lerp(TIER1_Y, TIER2_Y, t);
  }
  if (z >= RAMP2_Z_START) {
    // 第二層區域（涵蓋中央廣場、東西向石橋與兩側雙據點）
    return TIER2_Y;
  }
  if (z > RAMP2_Z_END) {
    // 位於中央神橋斜坡或第二關西北側翼斜坡廊道範圍內隨 Z 爬升
    const onMainRamp2 = Math.abs(x) <= RAMP2_HALF_W + 0.35;
    const onNwFlankRamp = hasNwFlankRamp && x >= -33.5 && x <= -18.5;
    if (hasNwFlankRamp && x >= -32.2 && x <= -18.8 && z <= -28.9) {
      return TIER3_Y;
    }
    if (onMainRamp2 || onNwFlankRamp) {
      const t = THREE.MathUtils.clamp(
        (RAMP2_Z_START - z) / (RAMP2_Z_START - RAMP2_Z_END),
        0,
        1
      );
      return THREE.MathUtils.lerp(TIER2_Y, TIER3_Y, t);
    }
    return TIER2_Y;
  }
  return TIER3_Y;
}

/**
 * 建立《月蝕之刃：絨毛騎士》3D《無雙OROCHI 蛇魔3》風格「三層立體高低差神話融合戰場」：
 * - 第一層低地 (Y = 0)：南側「水鏡前庭」（微反光青藍神聖水鏡）
 * - 第一段斜坡大道 (z = +52 → +32, Y = 0 → 4)：兩側矗立發光和風石燈籠
 * - 第二層中台 (Y = 4)：西側「朱紅鳥居神社據點」× 東側「白玉星象台據點」，由寬闊橫向石橋相連
 * - 第二段發光神橋斜坡 (z = -5 → -30, Y = 4 → 9)：兩側發光青白能量欄杆
 * - 第三層最高台 (Y = 9)：北側「奧林帕斯月蝕神殿本陣」，半圓形希臘柱廊與空中旋轉暗金神環
 */
export function createWorld(
  scene: THREE.Scene,
  mapConfig: MapConfig = MAP_CONFIGS.moonlight_ruins,
  options: WorldOptions = {}
): WorldController {
  if (mapConfig.id === 'abyssal_throne') {
    return createSkyRuinsWorld(scene, mapConfig, options);
  }

  const isStage1 = mapConfig.id === 'moonlight_ruins';
  const isStage2 = mapConfig.id === 'crimson_mire';
  const isExpandedTierStage = isStage1 || isStage2;
  const activeWalkableRegions = isStage1
    ? STAGE1_WALKABLE_REGIONS
    : isStage2
      ? STAGE2_WALKABLE_REGIONS
      : WALKABLE_REGIONS;
  const activeTier1Radius = isExpandedTierStage ? 20 : TIER1_RADIUS;
  const activeWestX = isStage2 ? -35 : WEST_OUTPOST_X;
  const activeWestRadius = isStage2 ? 19.5 : OUTPOST_RADIUS;
  const activeEastX = isStage1 ? 35 : EAST_OUTPOST_X;
  const activeEastRadius = isStage1 ? 19.5 : OUTPOST_RADIUS;
  const activeTier3CenterZ = isExpandedTierStage ? -71 : TIER3_CENTER_Z;
  const activeTier3Radius = isStage1 ? 22.5 : isStage2 ? 24.0 : TIER3_RADIUS;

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
  // 1. 背景色、指數遠景霧與神話照明配置
  // =========================================================================
  const mythicFogDensity = Math.min(mapConfig.fogDensity, 0.0115);
  scene.background = new THREE.Color(mapConfig.fogColor);
  scene.fog = new THREE.FogExp2(mapConfig.fogColor, mythicFogDensity);

  const floorTintColor = new THREE.Color(mapConfig.floorColor);
  const ambientTintColor = new THREE.Color(mapConfig.ambientColor);
  const fogTintColor = new THREE.Color(mapConfig.fogColor);
  const crystalBaseColor = new THREE.Color(mapConfig.crystalColor);
  const moonlightBaseColor = new THREE.Color(mapConfig.moonlightColor);

  const moonLight = new THREE.DirectionalLight(mapConfig.moonlightColor, 2.68);
  moonLight.position.set(-18, 36, 52);
  moonLight.target.position.set(0, 0, 70);
  moonLight.castShadow = enableShadows;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 96;
  const dShadow = 28;
  moonLight.shadow.camera.left = -dShadow;
  moonLight.shadow.camera.right = dShadow;
  moonLight.shadow.camera.top = dShadow;
  moonLight.shadow.camera.bottom = -dShadow;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.025;
  addToScene(moonLight);
  addToScene(moonLight.target);

  // 側背輪廓補光（不投影陰影，零額外 shadow pass 成本，勾勒絨毛騎士與巨獸立體輪廓）
  const rimLight = new THREE.DirectionalLight(
    crystalBaseColor.clone().lerp(new THREE.Color(0xe0f2fe), 0.35),
    1.28
  );
  rimLight.position.set(20, 18, 90);
  rimLight.target.position.set(0, 0, 70);
  addToScene(rimLight);
  addToScene(rimLight.target);

  const hemiSkyColor = moonlightBaseColor.clone().lerp(ambientTintColor, 0.32);
  const hemiLight = addToScene(
    new THREE.HemisphereLight(hemiSkyColor, mapConfig.fogColor, 0.98)
  );
  const ambientLight = addToScene(new THREE.AmbientLight(mapConfig.ambientColor, 0.4));

  // =========================================================================
  // 2. 程序化石磚、大理石、水鏡波紋與古代符文貼圖
  // =========================================================================
  function createMasonryTextures(
    baseHex: string,
    mortarHex: string,
    repeatX = 2.5,
    repeatY = 2.5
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
    bCtx.fillStyle = '#404040';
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
        const hash = Math.abs(r * 37 + c * 53);
        const shade = 0.86 + (hash % 28) * 0.01;
        const cr = Math.min(255, Math.floor(baseCol.r * 255 * shade));
        const cg = Math.min(255, Math.floor(baseCol.g * 255 * shade));
        const cb = Math.min(255, Math.floor(baseCol.b * 255 * shade));

        aCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        aCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
        aCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        aCtx.lineWidth = 1.5;
        aCtx.strokeRect(x + 3.5, y + 3.5, cellW - 7, cellH - 7);

        const bv = 148 + (hash % 55);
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

  function createWaterRippleNormalMap(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.getImageData(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const nx = Math.sin(u * 6 + Math.cos(v * 4)) * 22 + Math.cos(u * 12 - v * 8) * 10;
        const ny = Math.cos(v * 6 + Math.sin(u * 5)) * 22 + Math.sin(v * 11 + u * 7) * 10;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.max(0, Math.min(255, 128 + nx));
        img.data[idx + 1] = Math.max(0, Math.min(255, 128 + ny));
        img.data[idx + 2] = 248;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  function createRuneTrimTexture(): THREE.CanvasTexture {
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
    ctx.moveTo(w * 0.16, 12);
    ctx.lineTo(w * 0.16, h - 12);
    ctx.moveTo(w * 0.84, 12);
    ctx.lineTo(w * 0.84, h - 12);
    ctx.stroke();

    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      const cy = 36 + i * 62;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, cy - 16);
      ctx.lineTo(w * 0.64, cy);
      ctx.lineTo(w * 0.5, cy + 16);
      ctx.lineTo(w * 0.36, cy);
      ctx.closePath();
      ctx.stroke();
    }

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  const darkSlateTex = createMasonryTextures('#2c3648', '#0e131c', 3.5, 3.5);
  const shrineStoneTex = createMasonryTextures('#382b33', '#150d12', 3.2, 3.2);
  const marbleTex = createMasonryTextures('#bfc9da', '#6e7b91', 3.6, 3.6);
  const rampStoneTex = createMasonryTextures('#3b465c', '#121824', 1.8, 3.8);
  const waterNormalTex = createWaterRippleNormalMap();
  const runeTex = createRuneTrimTexture();

  // 共用 PBR 材質庫（強化岩石粗糙啞光 vs 古金／水面光澤反差，地面主體強制 FrontSide）
  const slateFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorTintColor.clone().lerp(new THREE.Color(0x94a3b8), 0.35),
      map: darkSlateTex.map,
      bumpMap: darkSlateTex.bumpMap,
      bumpScale: 0.11,
      roughness: 0.82,
      metalness: 0.09,
      envMapIntensity: 0.62,
      side: THREE.FrontSide,
    })
  );

  const bridgeFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorTintColor.clone().lerp(new THREE.Color(0x94a3b8), 0.35),
      map: darkSlateTex.map,
      bumpMap: darkSlateTex.bumpMap,
      bumpScale: 0.11,
      roughness: 0.82,
      metalness: 0.09,
      envMapIntensity: 0.62,
      side: THREE.FrontSide,
    })
  );

  const shrineFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xb89ca4).lerp(floorTintColor, 0.25),
      map: shrineStoneTex.map,
      bumpMap: shrineStoneTex.bumpMap,
      bumpScale: 0.11,
      roughness: 0.86,
      metalness: 0.06,
      envMapIntensity: 0.56,
      side: THREE.FrontSide,
    })
  );

  const marbleFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: marbleTex.map,
      bumpMap: marbleTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.5,
      metalness: 0.15,
      envMapIntensity: 0.95,
      side: THREE.FrontSide,
    })
  );

  const rampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorTintColor.clone().lerp(new THREE.Color(0x9fb0c9), 0.35),
      map: rampStoneTex.map,
      bumpMap: rampStoneTex.bumpMap,
      bumpScale: 0.095,
      roughness: 0.8,
      metalness: 0.11,
      envMapIntensity: 0.64,
      side: THREE.FrontSide,
    })
  );

  const cliffBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: fogTintColor.clone().lerp(new THREE.Color(0x1b2232), 0.75),
      roughness: 0.95,
      metalness: 0.03,
      envMapIntensity: 0.38,
      side: THREE.FrontSide,
    })
  );

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262d3d,
      roughness: 0.52,
      metalness: 0.42,
      envMapIntensity: 0.85,
      side: THREE.FrontSide,
    })
  );

  const antiqueGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a74a,
      emissive: 0x5c3c08,
      emissiveIntensity: 0.38,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.35,
      side: THREE.FrontSide,
    })
  );

  const groundGoldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a74a,
      emissive: 0x5c3c08,
      emissiveIntensity: 0.42,
      roughness: 0.23,
      metalness: 0.92,
      envMapIntensity: 1.35,
      side: THREE.FrontSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const toriiVermilionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.56,
      metalness: 0.1,
      envMapIntensity: 0.65,
      side: THREE.FrontSide,
    })
  );

  const marbleColumnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe5eaf2,
      roughness: 0.46,
      metalness: 0.1,
      envMapIntensity: 0.85,
      side: THREE.FrontSide,
    })
  );

  const sacredWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x164e63,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.42,
      normalMap: waterNormalTex,
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughness: 0.07,
      metalness: 0.68,
      envMapIntensity: 1.4,
      transparent: true,
      opacity: 0.8,
      side: THREE.FrontSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const energyRailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.16,
      metalness: 0.25,
      side: THREE.FrontSide,
    })
  );

  const rampStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.16,
      metalness: 0.25,
      side: THREE.FrontSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );

  const lanternGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.1,
      roughness: 0.25,
      metalness: 0.05,
      side: THREE.FrontSide,
    })
  );

  const runeDeckGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: mapConfig.crystalColor,
      emissive: mapConfig.crystalColor,
      emissiveMap: runeTex,
      alphaMap: runeTex,
      emissiveIntensity: 1.85,
      roughness: 0.32,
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
  // 輔助幾何建構函式：完全對齊 sampleMythicGroundHeight 的斜坡通道
  // =========================================================================
  function createExactSlopeGeometry(
    width: number,
    thickness: number,
    zMin: number,
    yAtZMin: number,
    zMax: number,
    yAtZMax: number,
    zSegments = 18
  ): THREE.BufferGeometry {
    const length = zMax - zMin;
    const geo = new THREE.BoxGeometry(width, thickness, length, 1, 1, zSegments);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const t = (vz + length * 0.5) / length;
      const worldZ = THREE.MathUtils.lerp(zMin, zMax, t);
      const surfaceY = THREE.MathUtils.lerp(yAtZMin, yAtZMax, t);
      const worldY = surfaceY + (vy - thickness * 0.5);
      pos.setXYZ(i, vx, worldY, worldZ);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  /**
   * 建構上下兩端「稍微斜插入平台內部」的斜坡幾何體，消除與 Y=0/4/9 平台頂面的共面與穿刺破圖。
   */
  function createTuckedSlopeGeometry(
    width: number,
    thickness: number,
    zTop: number,
    yTop: number,
    zBottom: number,
    yBottom: number,
    topTuckLen: number,
    topTuckDrop: number,
    bottomTuckLen: number,
    bottomTuckDrop: number,
    zSegments = 24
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
        worldZ = THREE.MathUtils.lerp(zTop - topTuckLen, zTop, localT);
        surfaceY = THREE.MathUtils.lerp(yTop - topTuckDrop, yTop, localT);
      } else if (u >= 1 - tuckFrac - 1e-5) {
        const localT = (u - (1 - tuckFrac)) / tuckFrac;
        worldZ = THREE.MathUtils.lerp(zBottom, zBottom + bottomTuckLen, localT);
        surfaceY = THREE.MathUtils.lerp(yBottom, yBottom - bottomTuckDrop, localT);
      } else {
        const localT = (u - tuckFrac) / (1 - 2 * tuckFrac);
        worldZ = THREE.MathUtils.lerp(zTop, zBottom, localT);
        surfaceY = THREE.MathUtils.lerp(yTop, yBottom, localT);
      }

      const worldY = surfaceY + (vy - thickness * 0.5);
      pos.setXYZ(i, vx, worldY, worldZ);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  function buildPlatformWithCliff(
    cx: number,
    topY: number,
    cz: number,
    radius: number,
    topMat: THREE.Material,
    cliffHeight = 16
  ): void {
    const discThickness = 1.1;
    const disc = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius * 1.01, discThickness, 64)),
      topMat
    );
    disc.position.set(cx, topY - discThickness * 0.5, cz);
    disc.receiveShadow = true;
    disc.castShadow = true;
    addToScene(disc);

    // 外圍石砌滾邊環
    const curb = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius + 0.1, 0.34, 8, 64)),
      darkTrimMat
    );
    curb.rotation.x = Math.PI / 2;
    curb.position.set(cx, topY - 0.18, cz);
    curb.receiveShadow = true;
    addToScene(curb);

    // 向下延伸入濃霧的懸崖基岩
    const cliff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.96, radius * 0.72, cliffHeight, 32)),
      cliffBaseMat
    );
    cliff.position.set(cx, topY - discThickness - cliffHeight * 0.5, cz);
    addToScene(cliff);
  }

  const internalObstacles: Array<{
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
    halfWidth?: number;
    halfDepth?: number;
    yaw?: number;
  }> = [];
  const publicObstacles: WorldObstacle[] = [];
  function registerObstacle(
    x: number,
    y: number,
    z: number,
    radius: number,
    opts?: { height?: number; halfWidth?: number; halfDepth?: number; yaw?: number }
  ): {
    internal: {
      x: number;
      y: number;
      z: number;
      radius: number;
      height: number;
      halfWidth?: number;
      halfDepth?: number;
      yaw?: number;
    };
    pub: WorldObstacle;
  } {
    const height = opts?.height ?? 4.0;
    const internal = {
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

  // 遠方雲海深淵霧面底層（位於 Y = -14 避免任何角度看到虛空破面）
  const abyssMistFloor = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(180, 48)),
    cliffBaseMat
  );
  abyssMistFloor.rotation.x = -Math.PI / 2;
  abyssMistFloor.position.set(0, -14, 0);
  addToScene(abyssMistFloor);

  // =========================================================================
  // 3. 第一層低地 (Y = 0)：南側「水鏡前庭」
  // =========================================================================
  buildPlatformWithCliff(
    TIER1_CENTER_X,
    TIER1_Y,
    TIER1_CENTER_Z,
    activeTier1Radius + 0.6,
    slateFloorMat,
    14
  );

  // 微反光青藍色神聖淺水鏡面（高出地面 +0.085，半徑退讓斜坡起點）
  const waterMirror = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(activeTier1Radius - 2.3, 64)),
    sacredWaterMat
  );
  waterMirror.rotation.x = -Math.PI / 2;
  waterMirror.position.set(TIER1_CENTER_X, TIER1_Y + 0.085, TIER1_CENTER_Z);
  waterMirror.receiveShadow = true;
  addToScene(waterMirror);

  // 水面同心圓月神法陣微光環（高出地面 +0.115，錯開水鏡高度）
  const mirrorRuneRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(8.2, 8.65, 64)),
    runeDeckGlowMat
  );
  mirrorRuneRing.rotation.x = -Math.PI / 2;
  mirrorRuneRing.position.set(TIER1_CENTER_X, TIER1_Y + 0.115, TIER1_CENTER_Z);
  addToScene(mirrorRuneRing);

  // 水鏡前庭四周點綴 4 座神聖石燈火盆（保持中央戰場開闊）
  const tier1BrazierAngles = [
    Math.PI * 0.24,
    Math.PI * 0.76,
    Math.PI * 1.18,
    Math.PI * 1.82,
  ];
  for (let i = 0; i < tier1BrazierAngles.length; i++) {
    const ang = tier1BrazierAngles[i];
    const bx = TIER1_CENTER_X + Math.cos(ang) * 15.2;
    const bz = TIER1_CENTER_Z + Math.sin(ang) * 15.2;
    const brazierGrp = new THREE.Group();
    brazierGrp.position.set(bx, TIER1_Y, bz);

    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.84, 0.55, 8)), darkTrimMat);
    base.position.y = 0.275;
    base.castShadow = true;
    base.receiveShadow = true;
    brazierGrp.add(base);

    const bowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.75, 0.42, 0.45, 8)), antiqueGoldMat);
    bowl.position.y = 0.78;
    bowl.castShadow = true;
    brazierGrp.add(bowl);

    const flameCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.32, 0)), energyRailMat);
    flameCore.position.y = 1.16;
    brazierGrp.add(flameCore);

    addToScene(brazierGrp);
    registerObstacle(bx, TIER1_Y, bz, 0.88);
  }

  // =========================================================================
  // 4. 第一段斜坡大道：z = +52 (Y=0) → z = +32 (Y=4)，寬度 14 + 發光石燈籠
  // =========================================================================
  const ramp1Deck = new THREE.Mesh(
    createTuckedSlopeGeometry(14.4, 1.35, 32.0, 3.97, 51.85, 0.0, 1.6, 0.35, 2.0, 0.42, 24),
    rampMat
  );
  ramp1Deck.receiveShadow = true;
  ramp1Deck.castShadow = true;
  addToScene(ramp1Deck);

  // 斜坡兩側石護邊（隨斜坡同步爬升）
  for (let side = -1; side <= 1; side += 2) {
    const curb = new THREE.Mesh(
      createExactSlopeGeometry(0.72, 1.85, 31.6, 4.46, 53.0, 0.18, 16),
      darkTrimMat
    );
    curb.position.x = side * 7.35;
    curb.castShadow = true;
    curb.receiveShadow = true;
    addToScene(curb);
  }

  // 和風發光石燈籠（共 10 座，左右對稱沿斜坡排列）
  const lanternPlinthGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.3, 0.95));
  const lanternShaftGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 1.45, 8));
  const lanternBoxGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.58, 0.56));
  const lanternRoofGeo = trackGeo(new THREE.ConeGeometry(0.78, 0.46, 4));
  const lanternFinialGeo = trackGeo(new THREE.OctahedronGeometry(0.14, 0));

  function createStoneLantern(x: number, y: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const plinth = new THREE.Mesh(lanternPlinthGeo, darkTrimMat);
    plinth.position.y = 0.15;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    const shaft = new THREE.Mesh(lanternShaftGeo, rampMat);
    shaft.position.y = 0.3 + 0.725;
    shaft.castShadow = true;
    grp.add(shaft);

    const fireCore = new THREE.Mesh(lanternBoxGeo, lanternGlowMat);
    fireCore.position.y = 2.04;
    grp.add(fireCore);

    const roof = new THREE.Mesh(lanternRoofGeo, darkTrimMat);
    roof.position.y = 2.55;
    roof.rotation.y = Math.PI * 0.25;
    roof.castShadow = true;
    grp.add(roof);

    const finial = new THREE.Mesh(lanternFinialGeo, antiqueGoldMat);
    finial.position.y = 2.86;
    grp.add(finial);

    addToScene(grp);
  }

  const lanternZs = [50, 45, 40, 35, 31.5];
  for (let i = 0; i < lanternZs.length; i++) {
    const lz = lanternZs[i];
    const ly = sampleMythicGroundHeight(0, lz);
    createStoneLantern(-7.4, ly, lz);
    createStoneLantern(7.4, ly, lz);
  }

  // =========================================================================
  // 5. 第二層中台 (Y = 4)：中央交匯廣場 + 東西向寬闊石橋 + 雙據點
  // =========================================================================
  // 5A. 中央交匯十字廣場（第 1、2 關擴寬為 X∈[-16,16]，頂面維持 Y = 4.0）
  const centerPlazaW = isExpandedTierStage ? 32.4 : 22.4;
  const centerPlazaMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(centerPlazaW, 1.4, 37.2)),
    slateFloorMat
  );
  centerPlazaMesh.position.set(0, TIER2_Y - 0.7, 13.5);
  centerPlazaMesh.receiveShadow = true;
  centerPlazaMesh.castShadow = true;
  addToScene(centerPlazaMesh);

  // 中央交匯廣場下方深淵支撐柱基
  const centerSubFoundation = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(centerPlazaW - 1.8, 16, 36.2)),
    cliffBaseMat
  );
  centerSubFoundation.position.set(0, TIER2_Y - 9.4, 13.5);
  addToScene(centerSubFoundation);

  // 中央平台四方位發光符文軸線（高出地面 +0.095）
  const midRuneStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.2, 34)),
    runeDeckGlowMat
  );
  midRuneStrip.rotation.x = -Math.PI / 2;
  midRuneStrip.position.set(0, TIER2_Y + 0.095, 13.4);
  addToScene(midRuneStrip);

  // 5B. 東西向寬闊石橋（橋頂降至 Y = 3.95 與中央廣場明確錯層）
  const ewBridgeSpan = isExpandedTierStage ? 58 : 48;
  const ewBridgeCenterX = isStage1 ? 4 : isStage2 ? -4 : 0;
  const ewBridgeDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(ewBridgeSpan, 1.4, 16.4)),
    bridgeFloorMat
  );
  ewBridgeDeck.position.set(ewBridgeCenterX, TIER2_Y - 0.75, 12);
  ewBridgeDeck.receiveShadow = true;
  ewBridgeDeck.castShadow = true;
  addToScene(ewBridgeDeck);

  // 東西橋面發光符文帶（高出標準地面 +0.125，與中央符文條錯開高度）
  const ewBridgeRune = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.8, 36)),
    runeDeckGlowMat
  );
  ewBridgeRune.rotation.x = -Math.PI / 2;
  ewBridgeRune.rotation.z = Math.PI / 2;
  ewBridgeRune.position.set(0, TIER2_Y + 0.125, 12);
  addToScene(ewBridgeRune);

  // 石橋南北兩側矮石欄與橋墩
  for (let side = -1; side <= 1; side += 2) {
    const bridgeRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.5, 0.75, 0.65)),
      darkTrimMat
    );
    bridgeRail.position.set(-15.5, TIER2_Y + 0.375, 12 + side * 8.1);
    bridgeRail.castShadow = true;
    addToScene(bridgeRail);

    const bridgeRailEast = bridgeRail.clone();
    bridgeRailEast.position.x = 15.5;
    addToScene(bridgeRailEast);
  }
  for (const pierX of [-16, 16]) {
    const pier = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.2, 16, 14.8)),
      cliffBaseMat
    );
    pier.position.set(pierX, TIER2_Y - 9.4, 12);
    addToScene(pier);
  }

  // 5C. 西側「朱紅鳥居神社據點」
  buildPlatformWithCliff(
    activeWestX,
    TIER2_Y - 0.02,
    WEST_OUTPOST_Z,
    activeWestRadius + 0.6,
    shrineFloorMat,
    16
  );

  // 入口矗立大型「暗紅色東方鳥居」（位於西據點東側入口 x = -17.2, z = 12）
  const toriiGroup = new THREE.Group();
  toriiGroup.position.set(-17.4, TIER2_Y, 12);
  toriiGroup.rotation.y = Math.PI / 2; // 正面朝向中央石橋 (+X)

  const toriiBaseGeo = trackGeo(new THREE.CylinderGeometry(0.75, 0.92, 0.7, 12));
  const toriiPillarGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.56, 7.6, 16));

  for (const side of [-1, 1]) {
    const px = side * 4.2;
    const base = new THREE.Mesh(toriiBaseGeo, darkTrimMat);
    base.position.set(px, 0.35, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    toriiGroup.add(base);

    const pillar = new THREE.Mesh(toriiPillarGeo, toriiVermilionMat);
    pillar.position.set(px, 4.1, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    toriiGroup.add(pillar);

    // 柱腳世界座標登錄碰撞
    registerObstacle(-17.4, TIER2_Y, 12 + side * 4.2, 0.78);
  }

  // 鳥居下橫樑 (Nuki) 與楔木
  const nukiBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.4, 0.56, 0.52)),
    toriiVermilionMat
  );
  nukiBeam.position.set(0, 6.2, 0);
  nukiBeam.castShadow = true;
  toriiGroup.add(nukiBeam);

  // 鳥居頂部上樑 (Shim木 + 翹曲笠木 Kasagi)
  const shimakiBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(12.6, 0.62, 0.78)),
    toriiVermilionMat
  );
  shimakiBeam.position.set(0, 7.75, 0);
  shimakiBeam.castShadow = true;
  toriiGroup.add(shimakiBeam);

  const kasagiCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(13.8, 0.44, 0.98)),
    darkTrimMat
  );
  kasagiCap.position.set(0, 8.2, 0);
  kasagiCap.castShadow = true;
  toriiGroup.add(kasagiCap);

  // 左右反翹飛簷端翼
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.45, 0.42, 0.96)),
      darkTrimMat
    );
    wing.position.set(side * 7.25, 8.42, 0);
    wing.rotation.z = side * 0.24;
    toriiGroup.add(wing);
  }

  // 中央額束匾額 (Gakuzuka) 與金紋
  const plaque = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.1, 1.35, 0.62)),
    darkTrimMat
  );
  plaque.position.set(0, 6.95, 0);
  toriiGroup.add(plaque);

  const plaqueEmblem = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.28, 0.06, 8, 24)),
    antiqueGoldMat
  );
  plaqueEmblem.position.set(0, 6.95, 0.34);
  toriiGroup.add(plaqueEmblem);
  addToScene(toriiGroup);

  // 西側鳥居神社周圍和風石燈籠（4 座；第 2 關避開西北捷徑入口）
  const westLanternAngles = isStage2
    ? [Math.PI * 0.45, Math.PI * 0.82, Math.PI * 1.15, Math.PI * 1.36]
    : [Math.PI * 0.48, Math.PI * 0.85, Math.PI * 1.15, Math.PI * 1.52];
  const westLanternRadius = isStage2 ? 17.0 : 14.8;
  for (const ang of westLanternAngles) {
    createStoneLantern(
      activeWestX + Math.cos(ang) * westLanternRadius,
      TIER2_Y,
      WEST_OUTPOST_Z + Math.sin(ang) * westLanternRadius
    );
  }

  if (isStage2) {
    // 第二關專屬：西北腐沼捷徑石橋（X∈[-38, 6.5], Z∈[-11, 2], 頂面 Y=3.92）
    const nwCausewayDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(44.5, 1.4, 13.0)),
      bridgeFloorMat
    );
    nwCausewayDeck.position.set(-15.75, TIER2_Y - 0.78, -4.5);
    nwCausewayDeck.receiveShadow = true;
    nwCausewayDeck.castShadow = true;
    addToScene(nwCausewayDeck);

    const nwCausewayRune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(32.0, 1.6)),
      runeDeckGlowMat
    );
    nwCausewayRune.rotation.x = -Math.PI / 2;
    nwCausewayRune.position.set(-17.0, TIER2_Y + 0.115, -4.5);
    addToScene(nwCausewayRune);

    for (const pierX of [-14, -28]) {
      const nwPier = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 16, 11.4)),
        cliffBaseMat
      );
      nwPier.position.set(pierX, TIER2_Y - 9.4, -4.5);
      addToScene(nwPier);
    }

    // 繞背動線 2-A：第一層東側平台 → 東南側翼斜坡 → 東翼側廊（繞入據點 1 東側）
    const seTier1Terrace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(18.2, 1.2, 15.2)),
      slateFloorMat
    );
    seTier1Terrace.position.set(21.0, TIER1_Y - 0.62, 58.5);
    seTier1Terrace.receiveShadow = true;
    seTier1Terrace.castShadow = true;
    addToScene(seTier1Terrace);

    const seFlankSlope = new THREE.Mesh(
      createTuckedSlopeGeometry(9.2, 1.35, 32.0, 3.97, 51.85, 0.0, 1.6, 0.35, 2.0, 0.42, 20),
      rampMat
    );
    seFlankSlope.position.x = 26.5;
    seFlankSlope.receiveShadow = true;
    seFlankSlope.castShadow = true;
    addToScene(seFlankSlope);

    for (const lz of [46, 36]) {
      createStoneLantern(30.6, sampleMythicGroundHeight(26.5, lz), lz);
    }

    const eastFlankCorridor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.2, 1.4, 21.4)),
      bridgeFloorMat
    );
    eastFlankCorridor.position.set(27.5, TIER2_Y - 0.79, 22.5);
    eastFlankCorridor.receiveShadow = true;
    eastFlankCorridor.castShadow = true;
    addToScene(eastFlankCorridor);

    const eastFlankRune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.4, 18.0)),
      runeDeckGlowMat
    );
    eastFlankRune.rotation.x = -Math.PI / 2;
    eastFlankRune.position.set(27.5, TIER2_Y + 0.105, 22.5);
    addToScene(eastFlankRune);

    const eastFlankPier = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(6.8, 16, 4.4)),
      cliffBaseMat
    );
    eastFlankPier.position.set(27.5, TIER2_Y - 9.4, 23.0);
    addToScene(eastFlankPier);

    // 繞背動線 2-B：西南繞背石橋 → 朱紅血祠西後方包抄廊道
    const swFlankBridge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(26.4, 1.4, 9.2)),
      bridgeFloorMat
    );
    swFlankBridge.position.set(-27.0, TIER2_Y - 0.77, 28.0);
    swFlankBridge.receiveShadow = true;
    swFlankBridge.castShadow = true;
    addToScene(swFlankBridge);

    const westRearConnector = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(12.2, 1.4, 19.6)),
      bridgeFloorMat
    );
    westRearConnector.position.set(-37.0, TIER2_Y - 0.80, 21.8);
    westRearConnector.receiveShadow = true;
    westRearConnector.castShadow = true;
    addToScene(westRearConnector);

    const swFlankRune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(20.0, 1.4)),
      runeDeckGlowMat
    );
    swFlankRune.rotation.x = -Math.PI / 2;
    swFlankRune.position.set(-27.0, TIER2_Y + 0.105, 28.0);
    addToScene(swFlankRune);

    for (const [px, pz] of [[-27.0, 28.0], [-37.0, 24.5]] as const) {
      const swPier = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(4.2, 16, 5.2)),
        cliffBaseMat
      );
      swPier.position.set(px, TIER2_Y - 9.4, pz);
      addToScene(swPier);
    }

    // 繞背動線 2-C：西北側翼斜坡 → 第三層西北平台（繞入血蝕斷罪祭壇西側）
    const nwFlankRamp = new THREE.Mesh(
      createTuckedSlopeGeometry(10.2, 1.4, -30.0, 8.97, -5.0, 3.97, 1.8, 0.4, 1.8, 0.4, 24),
      marbleFloorMat
    );
    nwFlankRamp.position.x = -27.0;
    nwFlankRamp.receiveShadow = true;
    nwFlankRamp.castShadow = true;
    addToScene(nwFlankRamp);

    const nwFlankStrip = new THREE.Mesh(
      createTuckedSlopeGeometry(1.2, 0.04, -30.0, 9.11, -5.0, 4.11, 0.6, 0.24, 0.6, 0.24, 24),
      rampStripMat
    );
    nwFlankStrip.position.x = -27.0;
    addToScene(nwFlankStrip);

    const nwRampPier = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8.8, 18, 2.4)),
      cliffBaseMat
    );
    nwRampPier.position.set(-27.0, sampleMythicGroundHeight(-27.0, -17.0, true) - 9.8, -17.0);
    addToScene(nwRampPier);

    const nwTier3Terrace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(13.4, 1.4, 19.6)),
      slateFloorMat
    );
    nwTier3Terrace.position.set(-25.5, TIER3_Y - 0.76, -38.75);
    nwTier3Terrace.receiveShadow = true;
    nwTier3Terrace.castShadow = true;
    addToScene(nwTier3Terrace);

    const westAltarTurnIn = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(23.2, 1.4, 10.2)),
      bridgeFloorMat
    );
    westAltarTurnIn.position.set(-18.5, TIER3_Y - 0.79, -43.5);
    westAltarTurnIn.receiveShadow = true;
    westAltarTurnIn.castShadow = true;
    addToScene(westAltarTurnIn);

    const nwTier3Rune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(16.0, 1.4)),
      runeDeckGlowMat
    );
    nwTier3Rune.rotation.x = -Math.PI / 2;
    nwTier3Rune.position.set(-19.0, TIER3_Y + 0.105, -43.5);
    addToScene(nwTier3Rune);

    const nwTier3Pier = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.8, 20, 13.6)),
      cliffBaseMat
    );
    nwTier3Pier.position.set(-25.5, TIER3_Y - 10.4, -40.0);
    addToScene(nwTier3Pier);
  }

  // 5D. 東側「白玉星象台據點／中繼補給陣地」
  buildPlatformWithCliff(
    activeEastX,
    TIER2_Y - 0.02,
    EAST_OUTPOST_Z,
    activeEastRadius + 0.6,
    marbleFloorMat,
    16
  );

  if (isStage1) {
    // 第一關專屬：東北星象捷徑石橋（X∈[-6.5, 38], Z∈[-11, 2], 頂面 Y=3.92），免除打完中繼點後走回頭路
    const neCausewayDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(44.5, 1.4, 13.0)),
      bridgeFloorMat
    );
    neCausewayDeck.position.set(15.75, TIER2_Y - 0.78, -4.5);
    neCausewayDeck.receiveShadow = true;
    neCausewayDeck.castShadow = true;
    addToScene(neCausewayDeck);

    const neCausewayRune = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(32.0, 1.6)),
      runeDeckGlowMat
    );
    neCausewayRune.rotation.x = -Math.PI / 2;
    neCausewayRune.position.set(17.0, TIER2_Y + 0.115, -4.5);
    addToScene(neCausewayRune);

    for (const pierX of [14, 28]) {
      const nePier = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 16, 11.4)),
        cliffBaseMat
      );
      nePier.position.set(pierX, TIER2_Y - 9.4, -4.5);
      addToScene(nePier);
    }
  }

  // 星象台地面暗金色天文星盤環（高出地面 +0.085 與 +0.115，啟用 depthWrite:false 與 polygonOffset）
  const astroRingOuter = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(10.8, 11.4, 64)),
    groundGoldTrimMat
  );
  astroRingOuter.rotation.x = -Math.PI / 2;
  astroRingOuter.position.set(activeEastX, TIER2_Y + 0.085, EAST_OUTPOST_Z);
  addToScene(astroRingOuter);

  const astroRingInner = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(5.6, 6.0, 48)),
    groundGoldTrimMat
  );
  astroRingInner.rotation.x = -Math.PI / 2;
  astroRingInner.position.set(activeEastX, TIER2_Y + 0.115, EAST_OUTPOST_Z);
  addToScene(astroRingInner);

  // 建立希臘凹槽白石柱幾何（可重複用於東側星象台與北側奧林帕斯神殿）
  function createFlutedMarbleShaftGeo(radius: number, height: number): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(radius * 0.9, radius, height, 32, 4);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vz);
      if (r > 0.05) {
        const ang = Math.atan2(vz, vx);
        const flute = 1 - Math.max(0, Math.cos(ang * 14)) * 0.085;
        pos.setXYZ(i, vx * flute, vy, vz * flute);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return trackGeo(geo);
  }

  const obsPlinthGeo = trackGeo(new THREE.BoxGeometry(1.45, 0.36, 1.45));
  const obsShaftGeo = createFlutedMarbleShaftGeo(0.46, 4.8);
  const obsCapitalGeo = trackGeo(new THREE.BoxGeometry(1.38, 0.34, 1.38));

  function createGreekColumn(x: number, y: number, z: number, tallScale = 1): void {
    const colGrp = new THREE.Group();
    colGrp.position.set(x, y, z);

    const plinth = new THREE.Mesh(obsPlinthGeo, marbleColumnMat);
    plinth.position.y = 0.18;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    colGrp.add(plinth);

    const shaft = new THREE.Mesh(obsShaftGeo, marbleColumnMat);
    shaft.scale.set(1, tallScale, 1);
    shaft.position.y = 0.36 + 2.4 * tallScale;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    colGrp.add(shaft);

    const capital = new THREE.Mesh(obsCapitalGeo, antiqueGoldMat);
    capital.position.y = 0.36 + 4.8 * tallScale + 0.17;
    capital.castShadow = true;
    colGrp.add(capital);

    addToScene(colGrp);
    registerObstacle(x, y, z, 0.85);
  }

  // 環繞東側星象台的希臘凹槽白石柱（避開西側 -X 石橋入口與第 1 關北側捷徑出口）
  const obsAnglesDeg = isStage1 ? [-52, -12, 28, 68, 108, 142] : [-130, -88, -46, -6, 36, 78, 120];
  const obsColRadius = isStage1 ? 16.8 : 14.6;
  for (let i = 0; i < obsAnglesDeg.length; i++) {
    const rad = THREE.MathUtils.degToRad(obsAnglesDeg[i]);
    createGreekColumn(
      activeEastX + Math.cos(rad) * obsColRadius,
      TIER2_Y,
      EAST_OUTPOST_Z + Math.sin(rad) * obsColRadius,
      1.0
    );
  }

  // 星象台上方旋轉的雙層渾天儀金環（裝飾於高空不擋走位）
  const astrolabeRingA = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.4, 0.12, 10, 48)),
    antiqueGoldMat
  );
  astrolabeRingA.position.set(activeEastX, TIER2_Y + 7.2, EAST_OUTPOST_Z);
  astrolabeRingA.rotation.set(0.45, 0.2, 0);
  addToScene(astrolabeRingA);

  const astrolabeRingB = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(3.4, 0.1, 10, 48)),
    energyRailMat
  );
  astrolabeRingB.position.set(activeEastX, TIER2_Y + 7.2, EAST_OUTPOST_Z);
  astrolabeRingB.rotation.set(-0.5, 0.4, 0.3);
  addToScene(astrolabeRingB);

  // =========================================================================
  // 5E. 第二層雙據點方尖碑系統（支援佔領狀態與暗紅 ↔ 亮青藍變色）
  // =========================================================================
  interface OutpostVisual {
    data: WorldOutpost;
    crystalMat: THREE.MeshStandardMaterial;
    runeRingMat: THREE.MeshStandardMaterial;
    pointLight: THREE.PointLight;
    floatingCrown: THREE.Mesh;
  }

  const outpostVisuals: OutpostVisual[] = [];
  const obeliskBaseGeo = trackGeo(new THREE.CylinderGeometry(1.15, 1.42, 0.65, 6));
  const obeliskShaftGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.85, 3.8, 4));
  const obeliskCrownGeo = trackGeo(new THREE.OctahedronGeometry(0.58, 0));

  function createOutpostObelisk(
    id: 'west_torii' | 'east_observatory',
    name: string,
    x: number,
    y: number,
    z: number
  ): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const base = new THREE.Mesh(obeliskBaseGeo, darkTrimMat);
    base.position.y = 0.325;
    base.castShadow = true;
    base.receiveShadow = true;
    grp.add(base);

    // 暗紅（未佔領）→ 亮青藍（已佔領）動態材質
    const crystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xdc2626,
        emissiveIntensity: 1.75,
        roughness: 0.22,
        metalness: 0.35,
        flatShading: true,
      })
    );

    const runeRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xef4444,
        emissiveIntensity: 1.4,
        roughness: 0.3,
        metalness: 0.3,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );

    const shaft = new THREE.Mesh(obeliskShaftGeo, crystalMat);
    shaft.position.y = 0.65 + 1.9;
    shaft.rotation.y = Math.PI * 0.25;
    shaft.castShadow = true;
    grp.add(shaft);

    const collarRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.92, 0.08, 8, 24)),
      runeRingMat
    );
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 2.6;
    grp.add(collarRing);

    const groundZoneRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(4.4, 4.75, 48)),
      runeRingMat
    );
    groundZoneRing.rotation.x = -Math.PI / 2;
    groundZoneRing.position.y = 0.105;
    grp.add(groundZoneRing);

    const floatingCrown = new THREE.Mesh(obeliskCrownGeo, crystalMat);
    floatingCrown.position.y = 5.35;
    grp.add(floatingCrown);

    const pointLight = new THREE.PointLight(0xef4444, 2.8, 16, 1.6);
    pointLight.position.y = 4.4;
    grp.add(pointLight);

    addToScene(grp);
    registerObstacle(x, y, z, 1.05);

    outpostVisuals.push({
      data: {
        id,
        name,
        position: new THREE.Vector3(x, y, z),
        radius: OUTPOST_RADIUS,
        captured: false,
      },
      crystalMat,
      runeRingMat,
      pointLight,
      floatingCrown,
    });
  }

  let outpostVisualManager: OutpostVisualManager | null = null;
  if (isStage1 || isStage2) {
    const stageOutpostCfgs = isStage1
      ? BATTLEFIELD_LEVEL_CONFIGS.moonlight_ruins.outposts
      : BATTLEFIELD_LEVEL_CONFIGS.crimson_mire.outposts;
    const stageBarriers: readonly BarrierSpec[] = isStage1
      ? [
          { zoneId: 'mid_relay_gate', x: 16.5, y: TIER2_Y, z: 12, width: 16.2, height: 3.6, yaw: Math.PI / 2 },
          { zoneId: 'altar_outpost_gate', x: 28.0, y: TIER2_Y, z: 1.8, width: 23.0, height: 3.6, yaw: 0 },
          { zoneId: 'altar_outpost_gate', x: 16.2, y: TIER2_Y, z: -3.5, width: 16.5, height: 3.6, yaw: Math.PI / 2 },
          { zoneId: 'altar_outpost_gate', x: 0, y: TIER2_Y, z: -4.5, width: 32.5, height: 3.6, yaw: 0 },
          { zoneId: 'sanctum_boss_gate', x: 0, y: TIER3_Y, z: -50.8, width: 21.0, height: 3.8, yaw: 0 },
        ]
      : STAGE2_CRIMSON_MIRE_EXPANSION.barriers;
    outpostVisualManager = createOutpostVisualManager(scene, stageOutpostCfgs, stageBarriers, {
      enableShadows,
    });
    for (let i = 0; i < stageOutpostCfgs.length; i++) {
      const cfg = stageOutpostCfgs[i];
      registerObstacle(cfg.position.x, cfg.position.y, cfg.position.z, 1.05);
    }
  } else {
    createOutpostObelisk('west_torii', '朱紅鳥居神社據點', WEST_OUTPOST_X, TIER2_Y, WEST_OUTPOST_Z);
    createOutpostObelisk(
      'east_observatory',
      '白玉星象台據點',
      EAST_OUTPOST_X,
      TIER2_Y,
      EAST_OUTPOST_Z
    );
  }

  function setOutpostCaptured(id: string, captured: boolean): void {
    for (let i = 0; i < outpostVisuals.length; i++) {
      const ov = outpostVisuals[i];
      if (ov.data.id !== id) continue;
      ov.data.captured = captured;
      if (captured) {
        ov.crystalMat.color.setHex(0xbae6fd);
        ov.crystalMat.emissive.setHex(0x38bdf8);
        ov.crystalMat.emissiveIntensity = 2.15;
        ov.runeRingMat.color.setHex(0x0284c7);
        ov.runeRingMat.emissive.setHex(0x38bdf8);
        ov.pointLight.color.setHex(0x38bdf8);
      } else {
        ov.crystalMat.color.setHex(0x991b1b);
        ov.crystalMat.emissive.setHex(0xdc2626);
        ov.crystalMat.emissiveIntensity = 1.75;
        ov.runeRingMat.color.setHex(0x7f1d1d);
        ov.runeRingMat.emissive.setHex(0xef4444);
        ov.pointLight.color.setHex(0xef4444);
      }
    }
  }

  // =========================================================================
  // 6. 第二段發光神橋斜坡：z = -5 (Y=4) → z = -30 (Y=9)，兩側發光青白能量欄杆
  // =========================================================================
  const ramp2Deck = new THREE.Mesh(
    createTuckedSlopeGeometry(14.4, 1.4, -30.0, 8.97, -5.0, 3.97, 1.8, 0.4, 1.8, 0.4, 24),
    marbleFloorMat
  );
  ramp2Deck.receiveShadow = true;
  ramp2Deck.castShadow = true;
  addToScene(ramp2Deck);

  // 神橋中央聖光符文導引帶（高出橋面 +0.11 並斜收進接縫內部）
  const ramp2CenterStrip = new THREE.Mesh(
    createTuckedSlopeGeometry(1.5, 0.04, -30.0, 9.11, -5.0, 4.11, 0.6, 0.24, 0.6, 0.24, 24),
    rampStripMat
  );
  addToScene(ramp2CenterStrip);

  // 橋面兩側發光青白色能量欄杆（上下兩道連續斜向光束 + 金銅立柱）
  const postBaseGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.28, 0.42));
  const postShaftGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 1.35, 8));
  const postOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.18, 0));

  for (let side = -1; side <= 1; side += 2) {
    const railX = side * 7.22;

    // 上、下兩層發光青白色能量橫杆（精準對齊斜坡斜率）
    for (const railHeight of [0.68, 1.18]) {
      const railBeam = new THREE.Mesh(
        createExactSlopeGeometry(0.14, 0.14, -30.2, 9.04 + railHeight, -5.0, 4.0 + railHeight, 12),
        energyRailMat
      );
      railBeam.position.x = railX;
      addToScene(railBeam);
    }

    // 沿橋面兩側設立 6 對金銅立柱
    for (let s = 0; s <= 5; s++) {
      const pz = THREE.MathUtils.lerp(-5.0, -30.0, s / 5);
      const py = sampleMythicGroundHeight(0, pz);
      const stanchion = new THREE.Group();
      stanchion.position.set(railX, py, pz);

      const pb = new THREE.Mesh(postBaseGeo, darkTrimMat);
      pb.position.y = 0.14;
      stanchion.add(pb);

      const ps = new THREE.Mesh(postShaftGeo, antiqueGoldMat);
      ps.position.y = 0.28 + 0.675;
      stanchion.add(ps);

      const orb = new THREE.Mesh(postOrbGeo, energyRailMat);
      orb.position.y = 1.72;
      stanchion.add(orb);

      addToScene(stanchion);
    }
  }

  // 神橋下方深淵光翼橋墩
  for (const pierZ of [-12, -23]) {
    const py = sampleMythicGroundHeight(0, pierZ);
    const bridgePier = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(11.8, 18, 2.4)),
      cliffBaseMat
    );
    bridgePier.position.set(0, py - 9.8, pierZ);
    addToScene(bridgePier);
  }

  // =========================================================================
  // 7. 第三層最高台 (Y = 9)：第 1、2 關前置祭壇前哨 + 北側神殿本陣
  // =========================================================================
  if (isExpandedTierStage) {
    buildPlatformWithCliff(0, TIER3_Y - 0.02, -41, 12.1, slateFloorMat, 20);
  }
  buildPlatformWithCliff(
    TIER3_CENTER_X,
    TIER3_Y,
    activeTier3CenterZ,
    activeTier3Radius + 0.8,
    marbleFloorMat,
    22
  );

  // 神殿中央暗金與青藍雙環月蝕法陣（分別高出地面 +0.095 與 +0.125）
  const templeOuterRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(15.6, 16.4, 72)),
    groundGoldTrimMat
  );
  templeOuterRing.rotation.x = -Math.PI / 2;
  templeOuterRing.position.set(TIER3_CENTER_X, TIER3_Y + 0.095, activeTier3CenterZ);
  addToScene(templeOuterRing);

  const templeInnerRune = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(9.2, 9.7, 64)),
    runeDeckGlowMat
  );
  templeInnerRune.rotation.x = -Math.PI / 2;
  templeInnerRune.position.set(TIER3_CENTER_X, TIER3_Y + 0.125, activeTier3CenterZ);
  addToScene(templeInnerRune);

  // 後方半圓形希臘神殿柱廊（9 根高大凹槽白玉柱 + 弧形神殿橫樑頂冠）
  const colonnadeRadius = isStage1 ? 19.6 : isStage2 ? 20.8 : 21.8;
  const colonnadeCount = 9;
  const colonnadeStartAng = -Math.PI * 0.94; // 偏北半圓弧 (sin < 0 -> Z < center)
  const colonnadeEndAng = -Math.PI * 0.06;
  const colonnadeScale = 1.55; // 柱高約 7.8 單位

  for (let i = 0; i < colonnadeCount; i++) {
    const t = i / (colonnadeCount - 1);
    const ang = THREE.MathUtils.lerp(colonnadeStartAng, colonnadeEndAng, t);
    const cx = TIER3_CENTER_X + Math.cos(ang) * colonnadeRadius;
    const cz = activeTier3CenterZ + Math.sin(ang) * colonnadeRadius;
    createGreekColumn(cx, TIER3_Y, cz, colonnadeScale);
  }

  // 半圓形柱廊頂部橫樑環帶（Entablature Architrave）
  const architraveHeight = TIER3_Y + 0.36 + 4.8 * colonnadeScale + 0.56;
  const architraveGeo = trackGeo(
    new THREE.CylinderGeometry(
      colonnadeRadius + 0.9,
      colonnadeRadius + 0.9,
      0.92,
      40,
      1,
      false,
      Math.PI * 0.54,
      Math.PI * 0.92
    )
  );
  // 補上內側封閉環弧門楣（使用 Torus 矩形截面或 Ring/Cylinder 組合呈現厚實石樑）
  const entablatureArc = new THREE.Mesh(
    trackGeo(
      new THREE.TorusGeometry(colonnadeRadius, 0.72, 6, 48, Math.PI * 0.92)
    ),
    marbleColumnMat
  );
  entablatureArc.rotation.x = Math.PI / 2;
  entablatureArc.rotation.z = Math.PI * 1.04;
  entablatureArc.scale.set(1, 1, 0.78);
  entablatureArc.position.set(TIER3_CENTER_X, architraveHeight, activeTier3CenterZ);
  entablatureArc.castShadow = true;
  addToScene(entablatureArc);

  const entablatureTrim = new THREE.Mesh(
    trackGeo(
      new THREE.TorusGeometry(colonnadeRadius, 0.82, 4, 48, Math.PI * 0.92)
    ),
    antiqueGoldMat
  );
  entablatureTrim.rotation.x = Math.PI / 2;
  entablatureTrim.rotation.z = Math.PI * 1.04;
  entablatureTrim.scale.set(1, 1, 0.25);
  entablatureTrim.position.set(TIER3_CENTER_X, architraveHeight + 0.58, activeTier3CenterZ);
  addToScene(entablatureTrim);
  void architraveGeo;

  // 神殿前側左右迎賓柱（使本陣入口視覺宏偉且不擋路）
  const gateColZ = isExpandedTierStage ? -50.8 : -34.5;
  createGreekColumn(-12.5, TIER3_Y, gateColZ, 1.3);
  createGreekColumn(12.5, TIER3_Y, gateColZ, 1.3);

  // 空中懸浮巨大暗金色神環（TorusGeometry + 內層符文衛星環，於 update 中緩慢旋轉）
  const sacredRingGroup = new THREE.Group();
  sacredRingGroup.position.set(TIER3_CENTER_X, TIER3_Y + 13.5, activeTier3CenterZ - 7);
  sacredRingGroup.rotation.x = 0.28;

  const giantGoldRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(10.2, 0.48, 18, 72)),
    antiqueGoldMat
  );
  sacredRingGroup.add(giantGoldRing);

  const innerHaloRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(7.6, 0.16, 12, 64)),
    energyRailMat
  );
  sacredRingGroup.add(innerHaloRing);

  const nodeGeo = trackGeo(new THREE.OctahedronGeometry(0.68, 0));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const node = new THREE.Mesh(nodeGeo, antiqueGoldMat);
    node.position.set(Math.cos(ang) * 10.2, Math.sin(ang) * 10.2, 0);
    node.rotation.z = ang;
    sacredRingGroup.add(node);
  }
  addToScene(sacredRingGroup);

  // =========================================================================
  // 7.5 戰場互動地形機制：可破壞「黑蝕水晶柱」＆ 地面「月光共鳴陣」
  // =========================================================================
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
    if (lenSq <= 0.000001) {
      return Math.hypot(px - ax, pz - az);
    }
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  }

  interface DestructibleCrystalPillar {
    group: THREE.Group;
    clusterGroup: THREE.Group;
    crystalMat: THREE.MeshStandardMaterial;
    haloRing: THREE.Mesh;
    haloMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    radius: number;
    hitsTaken: number;
    maxHits: number;
    destroyed: boolean;
    flashTimer: number;
    shakeTimer: number;
    hitAttackIds: Set<number>;
    obstacleInternal: {
      x: number;
      y: number;
      z: number;
      radius: number;
      height: number;
      halfWidth?: number;
      halfDepth?: number;
      yaw?: number;
    };
    obstaclePublic: WorldObstacle;
  }

  interface CrystalShockwaveVfx {
    outerMesh: THREE.Mesh;
    outerMat: THREE.MeshBasicMaterial;
    innerMesh: THREE.Mesh;
    innerMat: THREE.MeshBasicMaterial;
    life: number;
    maxLife: number;
  }

  interface CrystalDebrisBurst {
    shards: Array<{
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
      rotX: number;
      rotY: number;
      baseScale: number;
    }>;
    mat: THREE.MeshStandardMaterial;
    life: number;
    maxLife: number;
  }

  interface CrystalDroppedShard {
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    phase: number;
    grounded: boolean;
    magnetized: boolean;
    pullSpeed: number;
  }

  interface MoonlightResonanceCircle {
    group: THREE.Group;
    outerRing: THREE.Mesh;
    innerRing: THREE.Mesh;
    coreDisc: THREE.Mesh;
    outerMat: THREE.MeshBasicMaterial;
    innerMat: THREE.MeshBasicMaterial;
    coreMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    radius: number;
    activeBlend: number;
  }

  const crystalPillars: DestructibleCrystalPillar[] = [];
  const crystalShockwaves: CrystalShockwaveVfx[] = [];
  const crystalDebrisBursts: CrystalDebrisBurst[] = [];
  const crystalShards: CrystalDroppedShard[] = [];
  const resonanceCircles: MoonlightResonanceCircle[] = [];
  let nextCrystalAttackId = 910000;

  // 共用水晶基座與碎片拾取物幾何/材質（靜態幾何隨世界釋放）
  const pillarPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.92, 1.15, 0.36, 6));
  const pillarMainSpireGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.56, 3.05, 6));
  const pillarSideSpireGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.32, 1.85, 5));
  const pillarHaloGeo = trackGeo(new THREE.RingGeometry(0.95, 1.24, 24));
  const pillarPlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1528,
      roughness: 0.78,
      metalness: 0.28,
    })
  );
  const collectibleShardGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.62, 4));
  const sharedShockOuterGeo = trackGeo(new THREE.RingGeometry(0.65, 1.0, 36));
  const sharedShockInnerGeo = trackGeo(new THREE.RingGeometry(0.35, 0.72, 32));
  const sharedCrystalDebrisGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));
  const sharedStoneRubbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.24, 0));
  const collectibleShardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      emissive: 0xa855f7,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.4,
    })
  );

  // 4 座戰場「可破壞黑蝕水晶柱」（配置於中層廣場側翼、兩側據點旁與高台入口側邊，保持中央動線開闊）
  const crystalPillarPlacements: ReadonlyArray<{ x: number; y: number; z: number }> = isStage1
    ? [
        { x: -10.4, y: TIER2_Y, z: 24.5 },
        { x: -22.8, y: TIER2_Y, z: 17.5 },
        { x: 25.5, y: TIER2_Y, z: 16.8 },
        { x: 11.5, y: TIER3_Y, z: -57.5 },
      ]
    : isStage2
      ? [
          { x: -10.5, y: TIER2_Y, z: 24.5 },
          { x: -23.5, y: TIER2_Y, z: 17.5 },
          { x: 25.0, y: TIER2_Y, z: 12.0 },
          { x: 11.5, y: TIER3_Y, z: -57.5 },
        ]
      : [
          { x: -7.4, y: TIER2_Y, z: 21.5 },
          { x: -22.8, y: TIER2_Y, z: 17.5 },
          { x: 22.8, y: TIER2_Y, z: 6.5 },
          { x: 11.5, y: TIER3_Y, z: -43.5 },
        ];

  for (let i = 0; i < crystalPillarPlacements.length; i++) {
    const pos = crystalPillarPlacements[i];
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const clusterGroup = new THREE.Group();
    group.add(clusterGroup);

    const plinth = new THREE.Mesh(pillarPlinthGeo, pillarPlinthMat);
    plinth.position.y = 0.18;
    plinth.castShadow = enableShadows;
    plinth.receiveShadow = true;
    group.add(plinth);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x4c1d95,
      emissive: 0x9333ea,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.35,
      flatShading: true,
    });

    const mainSpire = new THREE.Mesh(pillarMainSpireGeo, crystalMat);
    mainSpire.position.set(0, 1.72, 0);
    mainSpire.rotation.set(0.06, i * 0.7, -0.05);
    mainSpire.castShadow = enableShadows;
    clusterGroup.add(mainSpire);

    const sideAngles = [0.2, 2.25, 4.35];
    for (let s = 0; s < sideAngles.length; s++) {
      const ang = sideAngles[s] + i * 0.45;
      const sideSpire = new THREE.Mesh(pillarSideSpireGeo, crystalMat);
      sideSpire.position.set(Math.cos(ang) * 0.48, 1.02, Math.sin(ang) * 0.48);
      sideSpire.rotation.set(Math.sin(ang) * 0.36, ang, -Math.cos(ang) * 0.36);
      sideSpire.castShadow = enableShadows;
      clusterGroup.add(sideSpire);
    }

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const haloRing = new THREE.Mesh(pillarHaloGeo, haloMat);
    haloRing.rotation.x = -Math.PI / 2;
    haloRing.position.y = 0.1;
    group.add(haloRing);

    scene.add(group);
    const obRefs = registerObstacle(pos.x, pos.y, pos.z, 1.05, { height: 3.3 });

    crystalPillars.push({
      group,
      clusterGroup,
      crystalMat,
      haloRing,
      haloMat,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      radius: 1.05,
      hitsTaken: 0,
      maxHits: 3,
      destroyed: false,
      flashTimer: 0,
      shakeTimer: 0,
      hitAttackIds: new Set<number>(),
      obstacleInternal: obRefs.internal,
      obstaclePublic: obRefs.pub,
    });
  }

  // 3 座戰場「可破壞神殿石柱與低矮殘牆」（掩護玩家擋下遠程彈幕，約 3 次普攻或 1 次重擊／無雙即可擊碎釋放空間）
  interface DestructibleCoverStructure {
    kind: 'wall' | 'pillar';
    group: THREE.Group;
    visualPivot: THREE.Group;
    crackGroup: THREE.Group;
    stoneMat: THREE.MeshStandardMaterial;
    trimMat: THREE.MeshStandardMaterial;
    crackMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
    halfWidth?: number;
    halfDepth?: number;
    yaw: number;
    hitsTaken: number;
    maxHits: number;
    destroyed: boolean;
    flashTimer: number;
    shakeTimer: number;
    hitAttackIds: Set<number>;
    obstacleInternal: {
      x: number;
      y: number;
      z: number;
      radius: number;
      height: number;
      halfWidth?: number;
      halfDepth?: number;
      yaw?: number;
    };
    obstaclePublic: WorldObstacle;
  }

  const destructibleCovers: DestructibleCoverStructure[] = [];
  const coverPlacements: ReadonlyArray<{
    kind: 'wall' | 'pillar';
    x: number;
    y: number;
    z: number;
    yaw: number;
  }> = isStage1
    ? [
        { kind: 'wall', x: 8.6, y: TIER2_Y, z: 8.2, yaw: 0.22 },
        { kind: 'wall', x: -12.6, y: TIER2_Y, z: 13.8, yaw: 1.42 },
        { kind: 'pillar', x: -10.5, y: TIER3_Y, z: -57.5, yaw: -0.25 },
      ]
    : isStage2
      ? [
          { kind: 'wall', x: 8.6, y: TIER2_Y, z: 8.2, yaw: 0.22 },
          { kind: 'wall', x: 27.5, y: TIER2_Y, z: 22.5, yaw: 0.15 },
          { kind: 'wall', x: -23.0, y: TIER2_Y, z: 8.5, yaw: 1.42 },
          { kind: 'wall', x: -26.5, y: TIER2_Y, z: 28.0, yaw: 1.48 },
          { kind: 'pillar', x: -21.0, y: TIER3_Y, z: -43.5, yaw: -0.25 },
          { kind: 'pillar', x: -10.5, y: TIER3_Y, z: -57.5, yaw: -0.25 },
        ]
      : [
          // 1. 中層中央十字廣場北翼低矮殘牆（擋住橋口與神橋高台遠程火力）
          { kind: 'wall', x: 5.4, y: TIER2_Y, z: 3.8, yaw: 0.18 },
          // 2. 中層西側石橋掩體殘牆（面向西側朱紅鳥居遠程怪掩護）
          { kind: 'wall', x: -12.6, y: TIER2_Y, z: 13.8, yaw: 1.42 },
          // 3. 第三層奧林帕斯神殿前庭斷裂石柱（不遮視角且可擋彈幕）
          { kind: 'pillar', x: -9.8, y: TIER3_Y, z: -43.5, yaw: -0.25 },
        ];

  const coverWallPlinthGeo = trackGeo(new THREE.BoxGeometry(3.05, 0.28, 0.92));
  const coverWallBodyGeo = trackGeo(new THREE.BoxGeometry(2.74, 1.06, 0.68));
  const coverWallCapLGeo = trackGeo(new THREE.BoxGeometry(0.98, 0.36, 0.66));
  const coverWallCapRGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.28, 0.64));
  const coverWallTrimGeo = trackGeo(new THREE.BoxGeometry(2.8, 0.09, 0.74));
  const coverWallCrackGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.085));

  const coverPillarBaseGeo = trackGeo(new THREE.CylinderGeometry(0.94, 1.1, 0.34, 8));
  const coverPillarShaftGeo = trackGeo(new THREE.CylinderGeometry(0.64, 0.74, 1.64, 10));
  const coverPillarCapGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.63, 0.38, 8));
  const coverPillarCollarGeo = trackGeo(new THREE.TorusGeometry(0.71, 0.065, 6, 16));
  const coverPillarCrackGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.02, 0.08));

  for (let i = 0; i < coverPlacements.length; i++) {
    const cp = coverPlacements[i];
    const group = new THREE.Group();
    group.position.set(cp.x, cp.y, cp.z);
    group.rotation.y = cp.yaw;

    const visualPivot = new THREE.Group();
    group.add(visualPivot);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: cp.kind === 'wall' ? 0x475569 : 0x64748b,
      roughness: 0.84,
      metalness: 0.14,
      flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xa16207,
      emissive: 0x451a03,
      emissiveIntensity: 0.32,
      roughness: 0.36,
      metalness: 0.76,
    });
    const crackMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const crackGroup = new THREE.Group();
    crackGroup.visible = false;

    if (cp.kind === 'wall') {
      const plinth = new THREE.Mesh(coverWallPlinthGeo, stoneMat);
      plinth.position.y = 0.14;
      plinth.castShadow = enableShadows;
      plinth.receiveShadow = true;
      visualPivot.add(plinth);

      const mainBlock = new THREE.Mesh(coverWallBodyGeo, stoneMat);
      mainBlock.position.y = 0.28 + 0.53;
      mainBlock.castShadow = enableShadows;
      mainBlock.receiveShadow = true;
      visualPivot.add(mainBlock);

      const trimBand = new THREE.Mesh(coverWallTrimGeo, trimMat);
      trimBand.position.y = 0.33;
      visualPivot.add(trimBand);

      const capL = new THREE.Mesh(coverWallCapLGeo, stoneMat);
      capL.position.set(-0.78, 1.48, 0);
      capL.rotation.z = -0.06;
      capL.castShadow = enableShadows;
      visualPivot.add(capL);

      const capR = new THREE.Mesh(coverWallCapRGeo, stoneMat);
      capR.position.set(0.84, 1.42, 0.01);
      capR.rotation.z = 0.08;
      capR.castShadow = enableShadows;
      visualPivot.add(capR);

      const crackTransforms: Array<[number, number, number, number, number]> = [
        [-0.45, 0.92, 0.352, 0, 0.52],
        [0.38, 0.86, 0.352, 0, -0.64],
        [-0.42, 0.9, -0.352, Math.PI, -0.5],
        [0.4, 0.88, -0.352, Math.PI, 0.62],
      ];
      for (let c = 0; c < crackTransforms.length; c++) {
        const [cx, cy, cz, ry, rz] = crackTransforms[c];
        const crack = new THREE.Mesh(coverWallCrackGeo, crackMat);
        crack.position.set(cx, cy, cz);
        crack.rotation.set(0, ry, rz);
        crackGroup.add(crack);
      }
      visualPivot.add(crackGroup);

      scene.add(group);
      const obRefs = registerObstacle(cp.x, cp.y, cp.z, 1.52, {
        height: 1.75,
        halfWidth: 1.5,
        halfDepth: 0.45,
        yaw: cp.yaw,
      });

      destructibleCovers.push({
        kind: 'wall',
        group,
        visualPivot,
        crackGroup,
        stoneMat,
        trimMat,
        crackMat,
        x: cp.x,
        y: cp.y,
        z: cp.z,
        radius: 1.52,
        height: 1.75,
        halfWidth: 1.5,
        halfDepth: 0.45,
        yaw: cp.yaw,
        hitsTaken: 0,
        maxHits: 3,
        destroyed: false,
        flashTimer: 0,
        shakeTimer: 0,
        hitAttackIds: new Set<number>(),
        obstacleInternal: obRefs.internal,
        obstaclePublic: obRefs.pub,
      });
    } else {
      const pedestal = new THREE.Mesh(coverPillarBaseGeo, stoneMat);
      pedestal.position.y = 0.17;
      pedestal.castShadow = enableShadows;
      pedestal.receiveShadow = true;
      visualPivot.add(pedestal);

      const shaft = new THREE.Mesh(coverPillarShaftGeo, stoneMat);
      shaft.position.y = 0.34 + 0.82;
      shaft.castShadow = enableShadows;
      shaft.receiveShadow = true;
      visualPivot.add(shaft);

      const collar = new THREE.Mesh(coverPillarCollarGeo, trimMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.42;
      visualPivot.add(collar);

      const brokenCap = new THREE.Mesh(coverPillarCapGeo, stoneMat);
      brokenCap.position.set(0.06, 2.08, 0);
      brokenCap.rotation.z = 0.24;
      brokenCap.castShadow = enableShadows;
      visualPivot.add(brokenCap);

      for (let c = 0; c < 3; c++) {
        const ang = (c / 3) * Math.PI * 2 + 0.4;
        const crack = new THREE.Mesh(coverPillarCrackGeo, crackMat);
        crack.position.set(Math.cos(ang) * 0.69, 1.22, Math.sin(ang) * 0.69);
        crack.rotation.set(0.26 * Math.sin(ang), -ang, -0.26 * Math.cos(ang));
        crackGroup.add(crack);
      }
      visualPivot.add(crackGroup);

      scene.add(group);
      const obRefs = registerObstacle(cp.x, cp.y, cp.z, 0.95, {
        height: 2.35,
      });

      destructibleCovers.push({
        kind: 'pillar',
        group,
        visualPivot,
        crackGroup,
        stoneMat,
        trimMat,
        crackMat,
        x: cp.x,
        y: cp.y,
        z: cp.z,
        radius: 0.95,
        height: 2.35,
        yaw: cp.yaw,
        hitsTaken: 0,
        maxHits: 3,
        destroyed: false,
        flashTimer: 0,
        shakeTimer: 0,
        hitAttackIds: new Set<number>(),
        obstacleInternal: obRefs.internal,
        obstaclePublic: obRefs.pub,
      });
    }
  }

  // 2 座「地面月光共鳴陣」（位於中層南側廣場迎賓點 & 第三層神殿入口開闊區，半徑 4.5）
  const resonancePlacements: ReadonlyArray<{ x: number; y: number; z: number }> =
    isExpandedTierStage
      ? [
          { x: 0, y: TIER2_Y, z: 30.2 },
          { x: 0, y: TIER3_Y, z: -57.5 },
        ]
      : [
          { x: 0, y: TIER2_Y, z: 27.5 },
          { x: 0, y: TIER3_Y, z: -42.0 },
        ];

  const resOuterRingGeo = trackGeo(new THREE.RingGeometry(3.88, 4.5, 48));
  const resInnerRingGeo = trackGeo(new THREE.RingGeometry(2.1, 2.52, 6));
  const resCoreDiscGeo = trackGeo(new THREE.CircleGeometry(3.88, 40));

  for (let i = 0; i < resonancePlacements.length; i++) {
    const rp = resonancePlacements[i];
    const rGroup = new THREE.Group();
    rGroup.position.set(rp.x, rp.y, rp.z);

    const coreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const coreDisc = new THREE.Mesh(resCoreDiscGeo, coreMat);
    coreDisc.rotation.x = -Math.PI / 2;
    coreDisc.position.y = 0.09;
    rGroup.add(coreDisc);

    const outerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const outerRing = new THREE.Mesh(resOuterRingGeo, outerMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.115;
    rGroup.add(outerRing);

    const innerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const innerRing = new THREE.Mesh(resInnerRingGeo, innerMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.14;
    rGroup.add(innerRing);

    addToScene(rGroup);
    resonanceCircles.push({
      group: rGroup,
      outerRing,
      innerRing,
      coreDisc,
      outerMat,
      innerMat,
      coreMat,
      x: rp.x,
      y: rp.y,
      z: rp.z,
      radius: 4.5,
      activeBlend: 0,
    });
  }

  // 3 座戰場「週期噴火陷阱」（貼地低矮炙炎火孔，不阻擋移動動線；冷卻 → 地面紅圈蓄力預警 → 噴發火柱）
  const FIRE_TRAP_COOLDOWN = 2.5;
  const FIRE_TRAP_WARNING = 1.1;
  const FIRE_TRAP_ERUPT = 0.9;
  const FIRE_TRAP_CYCLE = FIRE_TRAP_COOLDOWN + FIRE_TRAP_WARNING + FIRE_TRAP_ERUPT;
  type FireTrapState = 'cooldown' | 'warning' | 'erupting';

  interface PeriodicFireTrap {
    group: THREE.Group;
    grateMat: THREE.MeshStandardMaterial;
    warnOuterRing: THREE.Mesh;
    warnOuterMat: THREE.MeshBasicMaterial;
    warnBaseDisc: THREE.Mesh;
    warnBaseMat: THREE.MeshBasicMaterial;
    warnFillDisc: THREE.Mesh;
    warnFillMat: THREE.MeshBasicMaterial;
    flameGroup: THREE.Group;
    flamePillar: THREE.Mesh;
    flamePillarMat: THREE.MeshBasicMaterial;
    flameCore: THREE.Mesh;
    flameCoreMat: THREE.MeshBasicMaterial;
    tonguesGroup: THREE.Group;
    tongueMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    radius: number;
    cycleTime: number;
    state: FireTrapState;
  }

  const fireTraps: PeriodicFireTrap[] = [];
  const trapPlacements: ReadonlyArray<{
    x: number;
    y: number;
    z: number;
    radius: number;
    phaseOffset: number;
  }> = isStage1
    ? [
        { x: 0, y: TIER1_Y, z: 54.8, radius: 2.65, phaseOffset: 0.2 },
        { x: 20.5, y: TIER2_Y, z: -4.5, radius: 2.65, phaseOffset: 1.6 },
        { x: -20.5, y: TIER2_Y, z: 12.0, radius: 2.65, phaseOffset: 3.1 },
      ]
    : isStage2
      ? [
          { x: 0, y: TIER1_Y, z: 54.8, radius: 2.65, phaseOffset: 0.2 },
          { x: -20.5, y: TIER2_Y, z: -4.5, radius: 2.65, phaseOffset: 1.6 },
          { x: 20.5, y: TIER2_Y, z: 12.0, radius: 2.65, phaseOffset: 3.1 },
        ]
      : [
          { x: 0, y: TIER1_Y, z: 54.8, radius: 2.65, phaseOffset: 0.2 },
          { x: 0, y: TIER2_Y, z: 12.0, radius: 2.75, phaseOffset: 1.6 },
          { x: 0, y: TIER2_Y, z: -2.4, radius: 2.65, phaseOffset: 3.1 },
        ];

  const trapRimGeo = trackGeo(new THREE.RingGeometry(0.88, 1.24, 24));
  const trapGrateGeo = trackGeo(new THREE.CircleGeometry(0.88, 24));
  const trapRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e1922,
      roughness: 0.72,
      metalness: 0.68,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const trapWarnOuterGeo = trackGeo(new THREE.RingGeometry(0.92, 1.0, 40));
  const trapWarnDiscGeo = trackGeo(new THREE.CircleGeometry(1.0, 40));
  const trapPillarGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.92, 4.4, 14, 1, true));
  trapPillarGeo.translate(0, 2.2, 0);
  const trapCoreGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.48, 3.9, 10, 1, true));
  trapCoreGeo.translate(0, 1.95, 0);
  const trapTongueGeo = trackGeo(new THREE.ConeGeometry(0.28, 1.65, 5));
  trapTongueGeo.translate(0, 0.82, 0);

  for (let i = 0; i < trapPlacements.length; i++) {
    const tp = trapPlacements[i];
    const tGroup = new THREE.Group();
    tGroup.position.set(tp.x, tp.y, tp.z);

    const rimMesh = new THREE.Mesh(trapRimGeo, trapRimMat);
    rimMesh.rotation.x = -Math.PI / 2;
    rimMesh.position.y = 0.095;
    tGroup.add(rimMesh);

    const grateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2b110c,
        emissive: 0xea580c,
        emissiveIntensity: 0.45,
        roughness: 0.45,
        metalness: 0.35,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const grateMesh = new THREE.Mesh(trapGrateGeo, grateMat);
    grateMesh.rotation.x = -Math.PI / 2;
    grateMesh.position.y = 0.085;
    tGroup.add(grateMesh);

    const warnOuterMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b1f,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const warnOuterRing = new THREE.Mesh(trapWarnOuterGeo, warnOuterMat);
    warnOuterRing.rotation.x = -Math.PI / 2;
    warnOuterRing.position.y = 0.125;
    warnOuterRing.scale.setScalar(tp.radius);
    warnOuterRing.visible = false;
    tGroup.add(warnOuterRing);

    const warnBaseMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xb91c1c,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const warnBaseDisc = new THREE.Mesh(trapWarnDiscGeo, warnBaseMat);
    warnBaseDisc.rotation.x = -Math.PI / 2;
    warnBaseDisc.position.y = 0.105;
    warnBaseDisc.scale.setScalar(tp.radius);
    warnBaseDisc.visible = false;
    tGroup.add(warnBaseDisc);

    const warnFillMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const warnFillDisc = new THREE.Mesh(trapWarnDiscGeo, warnFillMat);
    warnFillDisc.rotation.x = -Math.PI / 2;
    warnFillDisc.position.y = 0.145;
    warnFillDisc.scale.setScalar(0.05);
    warnFillDisc.visible = false;
    tGroup.add(warnFillDisc);

    const flameGroup = new THREE.Group();
    flameGroup.visible = false;

    const flamePillarMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const flamePillar = new THREE.Mesh(trapPillarGeo, flamePillarMat);
    flamePillar.scale.set(tp.radius * 0.62, 1, tp.radius * 0.62);
    flameGroup.add(flamePillar);

    const flameCoreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const flameCore = new THREE.Mesh(trapCoreGeo, flameCoreMat);
    flameCore.scale.set(tp.radius * 0.56, 1, tp.radius * 0.56);
    flameGroup.add(flameCore);

    const tonguesGroup = new THREE.Group();
    const tongueMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.76,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    for (let t = 0; t < 4; t++) {
      const ang = (t / 4) * Math.PI * 2;
      const tongue = new THREE.Mesh(trapTongueGeo, tongueMat);
      tongue.position.set(Math.cos(ang) * (tp.radius * 0.45), 0.04, Math.sin(ang) * (tp.radius * 0.45));
      tongue.rotation.z = -Math.cos(ang) * 0.22;
      tongue.rotation.x = Math.sin(ang) * 0.22;
      tonguesGroup.add(tongue);
    }
    flameGroup.add(tonguesGroup);
    tGroup.add(flameGroup);

    addToScene(tGroup);
    fireTraps.push({
      group: tGroup,
      grateMat,
      warnOuterRing,
      warnOuterMat,
      warnBaseDisc,
      warnBaseMat,
      warnFillDisc,
      warnFillMat,
      flameGroup,
      flamePillar,
      flamePillarMat,
      flameCore,
      flameCoreMat,
      tonguesGroup,
      tongueMat,
      x: tp.x,
      y: tp.y,
      z: tp.z,
      radius: tp.radius,
      cycleTime: tp.phaseOffset % FIRE_TRAP_CYCLE,
      state: 'cooldown',
    });
  }

  function spawnCrystalShatterEffects(px: number, py: number, pz: number): void {
    // 1. 貼地紫金能量衝擊波（y + 0.10 / y + 0.13 與 polygonOffset 防止 Z-fighting）
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const outerMesh = new THREE.Mesh(sharedShockOuterGeo, outerMat);
    outerMesh.rotation.x = -Math.PI / 2;
    outerMesh.position.set(px, py + 0.1, pz);
    scene.add(outerMesh);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const innerMesh = new THREE.Mesh(sharedShockInnerGeo, innerMat);
    innerMesh.rotation.x = -Math.PI / 2;
    innerMesh.position.set(px, py + 0.13, pz);
    scene.add(innerMesh);

    crystalShockwaves.push({
      outerMesh,
      outerMat,
      innerMesh,
      innerMat,
      life: 0.44,
      maxLife: 0.44,
    });

    // 2. 飛散水晶碎片粒子光效（共用幾何體，動畫結束後移除並釋放材質）
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.4,
      roughness: 0.22,
      metalness: 0.35,
      transparent: true,
      opacity: 0.95,
    });
    const shards: CrystalDebrisBurst['shards'] = [];
    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(sharedCrystalDebrisGeo, debrisMat);
      const ang = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 4.2 + Math.random() * 4.4;
      const baseScale = 0.65 + Math.random() * 0.75;
      mesh.position.set(
        px + Math.cos(ang) * 0.35,
        py + 0.6 + Math.random() * 1.4,
        pz + Math.sin(ang) * 0.35
      );
      mesh.scale.setScalar(baseScale);
      scene.add(mesh);
      shards.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 3.8 + Math.random() * 4.2,
        vz: Math.sin(ang) * spd,
        rotX: (Math.random() - 0.5) * 12,
        rotY: (Math.random() - 0.5) * 12,
        baseScale,
      });
    }
    crystalDebrisBursts.push({
      shards,
      mat: debrisMat,
      life: 0.68,
      maxLife: 0.68,
    });

    // 3. 爆裂後噴出 4 顆可拾取微光碎片
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.6;
      const outSpeed = 2.6 + Math.random() * 1.8;
      const sMesh = new THREE.Mesh(collectibleShardGeo, collectibleShardMat);
      sMesh.position.set(px, py + 0.9, pz);
      sMesh.scale.set(0.9, 1.35, 0.9);
      scene.add(sMesh);
      crystalShards.push({
        mesh: sMesh,
        vx: Math.cos(ang) * outSpeed,
        vy: 4.0 + Math.random() * 1.6,
        vz: Math.sin(ang) * outSpeed,
        phase: Math.random() * Math.PI * 2,
        grounded: false,
        magnetized: false,
        pullSpeed: 6.2,
      });
    }
  }

  function spawnStoneCoverEffects(
    px: number,
    py: number,
    pz: number,
    fullShatter: boolean
  ): void {
    if (fullShatter) {
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const outerMesh = new THREE.Mesh(sharedShockOuterGeo, outerMat);
      outerMesh.rotation.x = -Math.PI / 2;
      outerMesh.position.set(px, py + 0.1, pz);
      scene.add(outerMesh);

      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const innerMesh = new THREE.Mesh(sharedShockInnerGeo, innerMat);
      innerMesh.rotation.x = -Math.PI / 2;
      innerMesh.position.set(px, py + 0.13, pz);
      scene.add(innerMesh);

      crystalShockwaves.push({
        outerMesh,
        outerMat,
        innerMesh,
        innerMat,
        life: 0.38,
        maxLife: 0.38,
      });
    }

    const chunkCount = fullShatter ? 14 : 6;
    const rubbleMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0xf59e0b,
      emissiveIntensity: fullShatter ? 0.65 : 0.45,
      roughness: 0.78,
      metalness: 0.18,
      transparent: true,
      opacity: 0.96,
    });
    const shards: CrystalDebrisBurst['shards'] = [];
    const sizeScale = fullShatter ? 1.0 : 0.58;
    for (let i = 0; i < chunkCount; i++) {
      const mesh = new THREE.Mesh(sharedStoneRubbleGeo, rubbleMat);
      const ang = (i / chunkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = (fullShatter ? 3.8 : 2.4) + Math.random() * (fullShatter ? 4.2 : 2.2);
      const baseScale = ((fullShatter ? 0.72 : 0.55) + Math.random() * 0.65) * sizeScale;
      mesh.position.set(
        px + Math.cos(ang) * 0.42,
        py + 0.45 + Math.random() * 1.15,
        pz + Math.sin(ang) * 0.42
      );
      mesh.scale.setScalar(baseScale);
      scene.add(mesh);
      shards.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: (fullShatter ? 3.6 : 2.4) + Math.random() * 3.4,
        vz: Math.sin(ang) * spd,
        rotX: (Math.random() - 0.5) * 14,
        rotY: (Math.random() - 0.5) * 14,
        baseScale,
      });
    }
    crystalDebrisBursts.push({
      shards,
      mat: rubbleMat,
      life: fullShatter ? 0.62 : 0.36,
      maxLife: fullShatter ? 0.62 : 0.36,
    });

    if (fullShatter) {
      for (let i = 0; i < 2; i++) {
        const ang = (i / 2) * Math.PI * 2 + Math.random() * 0.8;
        const outSpeed = 2.2 + Math.random() * 1.4;
        const sMesh = new THREE.Mesh(collectibleShardGeo, collectibleShardMat);
        sMesh.position.set(px, py + 0.85, pz);
        sMesh.scale.set(0.85, 1.25, 0.85);
        scene.add(sMesh);
        crystalShards.push({
          mesh: sMesh,
          vx: Math.cos(ang) * outSpeed,
          vy: 3.6 + Math.random() * 1.4,
          vz: Math.sin(ang) * outSpeed,
          phase: Math.random() * Math.PI * 2,
          grounded: false,
          magnetized: false,
          pullSpeed: 6.2,
        });
      }
    }
  }

  // =========================================================================
  // 8. 貫穿三層戰場的飄浮月光微塵粒子
  // =========================================================================
  const moteCount = 320;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 96;
    motePos[i * 3 + 1] = 0.6 + Math.random() * 19.0;
    motePos[i * 3 + 2] = THREE.MathUtils.lerp(-84, 90, Math.random());
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: crystalBaseColor.clone().lerp(moonlightBaseColor, 0.45),
      size: 0.14,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  addToScene(dustMotes);

  // =========================================================================
  // 9. 更新、地形高度查詢、多平台斜坡碰撞限制與資源釋放
  // =========================================================================
  function update(delta: number, elapsed: number, followTarget?: THREE.Vector3): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);

    // 奧林帕斯空中巨大暗金色神環緩慢旋轉與浮動
    giantGoldRing.rotation.z += dt * 0.22;
    innerHaloRing.rotation.z -= dt * 0.42;
    sacredRingGroup.position.y = TIER3_Y + 13.5 + Math.sin(elapsed * 0.85) * 0.45;

    // 東側星象台渾天儀緩慢旋轉
    astrolabeRingA.rotation.y += dt * 0.35;
    astrolabeRingB.rotation.x += dt * 0.28;
    astrolabeRingB.rotation.y -= dt * 0.48;

    // 據點方尖碑頂部晶體懸浮旋轉（含第 1 關 3 據點視覺管理器）
    for (let i = 0; i < outpostVisuals.length; i++) {
      const ov = outpostVisuals[i];
      ov.floatingCrown.rotation.y = elapsed * 1.4 + i;
      ov.floatingCrown.position.y = 5.35 + Math.sin(elapsed * 2.4 + i * 1.5) * 0.16;
    }
    outpostVisualManager?.update(dt, elapsed);

    // 第一層水鏡與能量欄杆微光脈動
    waterNormalTex.offset.x = (elapsed * 0.018) % 1;
    waterNormalTex.offset.y = (elapsed * 0.012) % 1;
    runeDeckGlowMat.emissiveIntensity = 1.55 + Math.sin(elapsed * 1.8) * 0.35;
    energyRailMat.emissiveIntensity = 1.85 + Math.sin(elapsed * 2.2) * 0.3;

    // 微塵漂浮
    dustMotes.position.y = Math.sin(elapsed * 0.45) * 0.35;

    // 平行月光與側背輪廓光跟隨玩家（含海拔 Y 跟隨，三層地形皆享高清即時陰影與立體輪廓）
    if (followTarget) {
      moonLight.position.set(followTarget.x - 18, followTarget.y + 30, followTarget.z - 18);
      moonLight.target.position.set(followTarget.x, followTarget.y, followTarget.z);
      rimLight.position.set(followTarget.x + 20, followTarget.y + 18, followTarget.z + 20);
      rimLight.target.position.set(followTarget.x, followTarget.y, followTarget.z);
    }
  }

  function getGroundHeight(x: number, z: number): number {
    return sampleMythicGroundHeight(x, z, isStage2);
  }

  function resolveCollisions(position: THREE.Vector3, radius: number): void {
    // 1. 限制座標於三座平台與斜坡通道之聯集區域內（防止掉出懸崖）
    let insideAny = false;
    let bestDistSq = Infinity;
    let bestX = position.x;
    let bestZ = position.z;

    for (let i = 0; i < activeWalkableRegions.length; i++) {
      const reg = activeWalkableRegions[i];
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
    outpostVisualManager?.resolveBarrierCollisions(position, radius);

    // 2. 障礙物圓柱與殘牆碰撞推擠（石柱、殘牆、鳥居柱腳、據點方尖碑、火盆）
    for (let i = 0; i < internalObstacles.length; i++) {
      const ob = internalObstacles[i];
      if (Math.abs(position.y - ob.y) > 3.8) continue;

      if (ob.halfWidth !== undefined && ob.halfDepth !== undefined) {
        const yaw = ob.yaw ?? 0;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const dx = position.x - ob.x;
        const dz = position.z - ob.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;

        const cx = Math.max(-ob.halfWidth, Math.min(ob.halfWidth, lx));
        const cz = Math.max(-ob.halfDepth, Math.min(ob.halfDepth, lz));
        const ex = lx - cx;
        const ez = lz - cz;
        const dist = Math.hypot(ex, ez);

        if (dist < radius) {
          let pushedX = lx;
          let pushedZ = lz;
          if (dist > 0.0001) {
            pushedX = cx + (ex / dist) * radius;
            pushedZ = cz + (ez / dist) * radius;
          } else {
            const overlapX = ob.halfWidth + radius - Math.abs(lx);
            const overlapZ = ob.halfDepth + radius - Math.abs(lz);
            if (overlapX < overlapZ) {
              pushedX = (lx >= 0 ? 1 : -1) * (ob.halfWidth + radius);
            } else {
              pushedZ = (lz >= 0 ? 1 : -1) * (ob.halfDepth + radius);
            }
          }
          position.x = ob.x + pushedX * cos + pushedZ * sin;
          position.z = ob.z - pushedX * sin + pushedZ * cos;
        }
      } else {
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
  }

  function updateCombatInteractions(
    delta: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    hitboxes: readonly SwordHitbox[],
    playerInvulnerable = false,
    shardMagnetRadius = 3.6,
    crystalDamageMult = 1.0
  ): WorldCombatResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    const crystalExplosionHitboxes: SwordHitbox[] = [];
    let pillarsDestroyedCount = 0;
    let trapDamaged = 0;
    let trapSourcePos: THREE.Vector3 | null = null;
    let trapKnockbackSpeed = 0;

    // 1. 更新可破壞黑蝕水晶柱受擊判定、白閃震動與碎裂爆發
    for (let i = 0; i < crystalPillars.length; i++) {
      const cp = crystalPillars[i];
      if (cp.destroyed) continue;

      for (let h = 0; h < hitboxes.length; h++) {
        const hb = hitboxes[h];
        if (!hb.active || cp.hitAttackIds.has(hb.attackId)) continue;

        const sameTier =
          Math.abs(hb.origin.y - cp.y) < 3.6 || Math.abs(hb.bladeTip.y - cp.y) < 3.6;
        if (!sameTier) continue;

        const dx = cp.x - hb.origin.x;
        const dz = cp.z - hb.origin.z;
        const dist = Math.hypot(dx, dz);
        const bladeDist = distanceToSegmentXZ(
          cp.x,
          cp.z,
          hb.bladeBase.x,
          hb.bladeBase.z,
          hb.bladeTip.x,
          hb.bladeTip.z
        );
        const dot = dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
        const hitByArc =
          hb.reach > 0 && dist < hb.reach + cp.radius * 0.72 && (hb.isRadial ? true : dot > -0.25);
        const hitByBlade = bladeDist < hb.radius + cp.radius + 0.35;

        if (hitByArc || hitByBlade) {
          cp.hitAttackIds.add(hb.attackId);
          if (cp.hitAttackIds.size > 48) {
            const oldest = cp.hitAttackIds.values().next().value;
            if (oldest !== undefined) cp.hitAttackIds.delete(oldest);
          }

          hb.onHit?.(cp.x, cp.z);
          const baseHitPoints = hb.damage >= 110 ? 2 : 1;
          const hitPoints = hb.isResonanceWave
            ? Math.max(baseHitPoints, Math.round(baseHitPoints * Math.max(1, crystalDamageMult)))
            : baseHitPoints;
          cp.hitsTaken += hitPoints;
          cp.flashTimer = 0.12;
          cp.shakeTimer = 0.22;

          if (cp.hitsTaken >= cp.maxHits) {
            cp.destroyed = true;
            pillarsDestroyedCount += 1;

            // 移除水晶柱實體與障礙物碰撞，讓出開闊作戰空間
            scene.remove(cp.group);
            cp.crystalMat.dispose();
            cp.haloMat.dispose();
            const intIdx = internalObstacles.indexOf(cp.obstacleInternal);
            if (intIdx >= 0) internalObstacles.splice(intIdx, 1);
            const pubIdx = publicObstacles.indexOf(cp.obstaclePublic);
            if (pubIdx >= 0) publicObstacles.splice(pubIdx, 1);

            soundManager.playCrystalShatter();
            spawnCrystalShatterEffects(cp.x, cp.y, cp.z);

            nextCrystalAttackId += 1;
            const origin = new THREE.Vector3(cp.x, cp.y + 0.85, cp.z);
            crystalExplosionHitboxes.push({
              active: true,
              comboStep: 3,
              attackId: nextCrystalAttackId,
              damage: 90,
              origin,
              forward: new THREE.Vector3(0, 0, -1),
              bladeBase: origin.clone(),
              bladeTip: origin.clone(),
              reach: 5.2,
              radius: 1.0,
              isRadial: true,
              knockbackScale: 1.85,
            });
            break;
          } else {
            soundManager.playHit();
          }
        }
      }

      if (cp.destroyed) continue;

      // 未碎裂水晶柱閃白、震動與呼吸光暈
      if (cp.flashTimer > 0) {
        cp.flashTimer = Math.max(0, cp.flashTimer - dt);
        cp.crystalMat.color.setHex(0xffffff);
        cp.crystalMat.emissive.setHex(0xffffff);
        cp.crystalMat.emissiveIntensity = 2.6;
      } else {
        const damageRatio = cp.hitsTaken / cp.maxHits;
        cp.crystalMat.color.setHex(0x4c1d95);
        cp.crystalMat.emissive.setHex(damageRatio > 0 ? 0xd946ef : 0x9333ea);
        cp.crystalMat.emissiveIntensity = 1.2 + damageRatio * 0.7 + Math.sin(elapsed * 2.8 + i) * 0.22;
      }

      if (cp.shakeTimer > 0) {
        cp.shakeTimer = Math.max(0, cp.shakeTimer - dt);
        const amp = (cp.shakeTimer / 0.22) * 0.085;
        cp.clusterGroup.position.set(
          (Math.random() - 0.5) * 2 * amp,
          0,
          (Math.random() - 0.5) * 2 * amp
        );
      } else {
        cp.clusterGroup.position.set(0, 0, 0);
      }

      cp.haloRing.rotation.z = elapsed * 0.55 + i;
      cp.haloMat.opacity = 0.44 + Math.sin(elapsed * 2.6 + i) * 0.12;
    }

    // 1.5 更新可破壞「神殿石柱與低矮殘牆」受擊判定、閃白／微晃／裂痕提示與碎裂釋放空間
    for (let i = 0; i < destructibleCovers.length; i++) {
      const cov = destructibleCovers[i];
      if (cov.destroyed) continue;

      const cos = Math.cos(cov.yaw);
      const sin = Math.sin(cov.yaw);

      for (let h = 0; h < hitboxes.length; h++) {
        const hb = hitboxes[h];
        if (!hb.active || cov.hitAttackIds.has(hb.attackId)) continue;

        const sameTier =
          Math.abs(hb.origin.y - cov.y) < 3.6 || Math.abs(hb.bladeTip.y - cov.y) < 3.6;
        if (!sameTier) continue;

        let isHit = false;
        if (cov.halfWidth !== undefined && cov.halfDepth !== undefined) {
          const hw = cov.halfWidth;
          const hd = cov.halfDepth;
          const ox = hb.origin.x - cov.x;
          const oz = hb.origin.z - cov.z;
          const lox = ox * cos - oz * sin;
          const loz = ox * sin + oz * cos;
          const originBoxDist = Math.hypot(
            Math.max(0, Math.abs(lox) - hw),
            Math.max(0, Math.abs(loz) - hd)
          );
          const dx = cov.x - hb.origin.x;
          const dz = cov.z - hb.origin.z;
          const cDist = Math.hypot(dx, dz);
          const dot = cDist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / cDist : 1;
          const hitByArc =
            hb.reach > 0 && originBoxDist < hb.reach + 0.35 && (hb.isRadial ? true : dot > -0.3);

          const ax = hb.bladeBase.x - cov.x;
          const az = hb.bladeBase.z - cov.z;
          const bx = hb.bladeTip.x - cov.x;
          const bz = hb.bladeTip.z - cov.z;
          const lax = ax * cos - az * sin;
          const laz = ax * sin + az * cos;
          const lbx = bx * cos - bz * sin;
          const lbz = bx * sin + bz * cos;
          let minBladeBoxDist = Infinity;
          for (let s = 0; s <= 2; s++) {
            const t = s * 0.5;
            const sx = lax + (lbx - lax) * t;
            const sz = laz + (lbz - laz) * t;
            const dBox = Math.hypot(
              Math.max(0, Math.abs(sx) - hw),
              Math.max(0, Math.abs(sz) - hd)
            );
            if (dBox < minBladeBoxDist) minBladeBoxDist = dBox;
          }
          const hitByBlade = minBladeBoxDist < hb.radius + 0.38;
          isHit = hitByArc || hitByBlade;
        } else {
          const dx = cov.x - hb.origin.x;
          const dz = cov.z - hb.origin.z;
          const dist = Math.hypot(dx, dz);
          const bladeDist = distanceToSegmentXZ(
            cov.x,
            cov.z,
            hb.bladeBase.x,
            hb.bladeBase.z,
            hb.bladeTip.x,
            hb.bladeTip.z
          );
          const dot = dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
          const hitByArc =
            hb.reach > 0 &&
            dist < hb.reach + cov.radius * 0.72 &&
            (hb.isRadial ? true : dot > -0.25);
          const hitByBlade = bladeDist < hb.radius + cov.radius + 0.35;
          isHit = hitByArc || hitByBlade;
        }

        if (isHit) {
          cov.hitAttackIds.add(hb.attackId);
          if (cov.hitAttackIds.size > 48) {
            const oldest = cov.hitAttackIds.values().next().value;
            if (oldest !== undefined) cov.hitAttackIds.delete(oldest);
          }

          hb.onHit?.(cov.x, cov.z);
          const hitPoints = hb.isHeavyOrUlt || hb.comboStep >= 3 || hb.damage >= 110 ? 3 : 1;
          cov.hitsTaken += hitPoints;
          cov.flashTimer = 0.12;
          cov.shakeTimer = 0.22;

          if (cov.hitsTaken >= cov.maxHits) {
            cov.destroyed = true;
            pillarsDestroyedCount += 1;

            scene.remove(cov.group);
            cov.stoneMat.dispose();
            cov.trimMat.dispose();
            cov.crackMat.dispose();
            const intIdx = internalObstacles.indexOf(cov.obstacleInternal);
            if (intIdx >= 0) internalObstacles.splice(intIdx, 1);
            const pubIdx = publicObstacles.indexOf(cov.obstaclePublic);
            if (pubIdx >= 0) publicObstacles.splice(pubIdx, 1);

            soundManager.playCrystalShatter();
            spawnStoneCoverEffects(cov.x, cov.y, cov.z, true);
            break;
          } else {
            cov.crackGroup.visible = true;
            soundManager.playHit();
            spawnStoneCoverEffects(cov.x, cov.y + 0.4, cov.z, false);
          }
        }
      }

      if (cov.destroyed) continue;

      if (cov.flashTimer > 0) {
        cov.flashTimer = Math.max(0, cov.flashTimer - dt);
        cov.stoneMat.emissive.setHex(0xffffff);
        cov.stoneMat.emissiveIntensity = 1.85;
        cov.trimMat.emissive.setHex(0xffffff);
        cov.trimMat.emissiveIntensity = 1.65;
      } else {
        cov.stoneMat.emissive.setHex(0x000000);
        cov.stoneMat.emissiveIntensity = 0;
        cov.trimMat.emissive.setHex(0x451a03);
        cov.trimMat.emissiveIntensity = 0.32;
      }

      if (cov.hitsTaken > 0) {
        const dmgRatio = Math.min(1, cov.hitsTaken / cov.maxHits);
        cov.crackMat.opacity = 0.45 + dmgRatio * 0.45 + Math.sin(elapsed * 7.5 + i) * 0.08;
      }

      if (cov.shakeTimer > 0) {
        cov.shakeTimer = Math.max(0, cov.shakeTimer - dt);
        const amp = (cov.shakeTimer / 0.22) * 0.075;
        cov.visualPivot.position.set(
          (Math.random() - 0.5) * 2 * amp,
          0,
          (Math.random() - 0.5) * 2 * amp
        );
      } else {
        cov.visualPivot.position.set(0, 0, 0);
      }
    }

    // 2. 更新紫金衝擊波並於結束時移除與釋放資源
    for (let i = crystalShockwaves.length - 1; i >= 0; i--) {
      const sw = crystalShockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.outerMesh);
        scene.remove(sw.innerMesh);
        sw.outerMat.dispose();
        sw.innerMat.dispose();
        crystalShockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const easeOut = 1 - Math.pow(1 - p, 2);
      sw.outerMesh.scale.setScalar(THREE.MathUtils.lerp(0.8, 5.2, easeOut));
      sw.outerMat.opacity = (1 - p) * 0.88;
      sw.innerMesh.scale.setScalar(THREE.MathUtils.lerp(0.6, 4.1, easeOut));
      sw.innerMat.opacity = (1 - p) * 0.84;
    }

    // 3. 更新飛散水晶碎片光效，動畫結束時移除並釋放材質（幾何體共用）
    for (let i = crystalDebrisBursts.length - 1; i >= 0; i--) {
      const burst = crystalDebrisBursts[i];
      burst.life -= dt;
      if (burst.life <= 0) {
        for (let j = 0; j < burst.shards.length; j++) {
          scene.remove(burst.shards[j].mesh);
        }
        burst.mat.dispose();
        crystalDebrisBursts.splice(i, 1);
        continue;
      }
      const ratio = burst.life / burst.maxLife;
      burst.mat.opacity = Math.min(1, ratio * 1.45);
      for (let j = 0; j < burst.shards.length; j++) {
        const s = burst.shards[j];
        s.vy -= 14.5 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.mesh.rotation.x += s.rotX * dt;
        s.mesh.rotation.y += s.rotY * dt;
        s.mesh.scale.setScalar(s.baseScale * Math.max(0.05, ratio));
      }
    }

    // 4. 更新水晶掉落微光碎片物理與磁吸拾取
    let collectedShards = 0;
    const chestX = playerPos.x;
    const chestY = playerPos.y + 0.55;
    const chestZ = playerPos.z;
    for (let i = crystalShards.length - 1; i >= 0; i--) {
      const s = crystalShards[i];
      const pos = s.mesh.position;
      const distToPlayer = pos.distanceTo(playerPos);
      const dx = chestX - pos.x;
      const dy = chestY - pos.y;
      const dz = chestZ - pos.z;
      const distToChest = Math.hypot(dx, dy, dz);

      const magnetRange = Math.max(2.5, shardMagnetRadius);
      if (!s.magnetized && (distToPlayer < magnetRange || distToChest < magnetRange)) {
        s.magnetized = true;
      }

      if (s.magnetized) {
        if (distToChest < 0.65 || distToPlayer < 0.65) {
          scene.remove(s.mesh);
          crystalShards.splice(i, 1);
          soundManager.playPickupShard();
          collectedShards += 1;
          continue;
        }
        s.pullSpeed = Math.min(24, s.pullSpeed + 38 * dt);
        const step = Math.min(distToChest, s.pullSpeed * dt);
        const invDist = distToChest > 0.0001 ? 1 / distToChest : 0;
        pos.x += dx * invDist * step;
        pos.y += dy * invDist * step;
        pos.z += dz * invDist * step;
        s.mesh.rotation.y += 7.5 * dt;
      } else if (!s.grounded) {
        s.vy -= 13.5 * dt;
        pos.x += s.vx * dt;
        pos.y += s.vy * dt;
        pos.z += s.vz * dt;
        s.mesh.rotation.y += 4.2 * dt;
        const floorY = sampleMythicGroundHeight(pos.x, pos.z, isStage2) + 0.28;
        if (pos.y <= floorY) {
          pos.y = floorY;
          if (Math.abs(s.vy) > 1.8) {
            s.vy = -s.vy * 0.36;
            s.vx *= 0.55;
            s.vz *= 0.55;
          } else {
            s.vy = 0;
            s.vx = 0;
            s.vz = 0;
            s.grounded = true;
          }
        }
      } else {
        const floorY = sampleMythicGroundHeight(pos.x, pos.z, isStage2) + 0.28;
        pos.y = floorY + Math.sin(elapsed * 3.8 + s.phase) * 0.08;
        s.mesh.rotation.y += 2.8 * dt;
      }
    }

    // 5. 更新「地面月光共鳴陣」旋轉與玩家踩踏發光反應
    let inMoonlightResonance = false;
    for (let i = 0; i < resonanceCircles.length; i++) {
      const rc = resonanceCircles[i];
      const distXZ = Math.hypot(playerPos.x - rc.x, playerPos.z - rc.z);
      const isInside = distXZ <= rc.radius && Math.abs(playerPos.y - rc.y) < 1.8;
      if (isInside) {
        inMoonlightResonance = true;
      }

      const targetBlend = isInside ? 1 : 0;
      rc.activeBlend = THREE.MathUtils.lerp(rc.activeBlend, targetBlend, Math.min(1, dt * 8));

      const rotMul = 1 + rc.activeBlend * 1.45;
      rc.outerRing.rotation.z += dt * 0.42 * rotMul;
      rc.innerRing.rotation.z -= dt * 0.72 * rotMul;

      const pulse = Math.sin(elapsed * (2.4 + rc.activeBlend * 2.2) + i);
      rc.outerMat.opacity = 0.48 + rc.activeBlend * 0.4 + pulse * 0.06;
      rc.innerMat.opacity = 0.52 + rc.activeBlend * 0.42 + pulse * 0.08;
      rc.coreMat.opacity = 0.1 + rc.activeBlend * 0.18 + pulse * 0.03;
      const scalePulse = 1 + rc.activeBlend * 0.04 + pulse * 0.012;
      rc.group.scale.set(scalePulse, 1, scalePulse);
    }

    // 6. 更新「週期噴火陷阱」冷卻、地面紅圈蓄力預警、烈焰噴發與傷害判定
    for (let i = 0; i < fireTraps.length; i++) {
      const ft = fireTraps[i];
      ft.cycleTime = (ft.cycleTime + dt) % FIRE_TRAP_CYCLE;
      const prevState = ft.state;

      if (ft.cycleTime < FIRE_TRAP_COOLDOWN) {
        ft.state = 'cooldown';
        ft.warnOuterRing.visible = false;
        ft.warnBaseDisc.visible = false;
        ft.warnFillDisc.visible = false;
        ft.flameGroup.visible = false;
        ft.grateMat.emissive.setHex(0x9a3412);
        ft.grateMat.emissiveIntensity = 0.35 + Math.sin(elapsed * 2.5 + i) * 0.14;
      } else if (ft.cycleTime < FIRE_TRAP_COOLDOWN + FIRE_TRAP_WARNING) {
        ft.state = 'warning';
        const p = (ft.cycleTime - FIRE_TRAP_COOLDOWN) / FIRE_TRAP_WARNING;
        ft.warnOuterRing.visible = true;
        ft.warnBaseDisc.visible = true;
        ft.warnFillDisc.visible = true;
        ft.flameGroup.visible = false;

        ft.warnOuterMat.opacity = 0.72 + Math.sin(p * Math.PI * 8) * 0.2;
        ft.warnBaseMat.opacity = 0.18 + p * 0.12;
        ft.warnFillDisc.scale.setScalar(Math.max(0.05, p * ft.radius));
        ft.warnFillMat.opacity = 0.32 + p * 0.34;
        ft.grateMat.emissive.setHex(0xf97316);
        ft.grateMat.emissiveIntensity = 1.6 + p * 3.4;
      } else {
        ft.state = 'erupting';
        const ep = (ft.cycleTime - FIRE_TRAP_COOLDOWN - FIRE_TRAP_WARNING) / FIRE_TRAP_ERUPT;
        if (prevState !== 'erupting') {
          if (Math.hypot(playerPos.x - ft.x, playerPos.z - ft.z) < 24) {
            soundManager.playFireCrack();
          }
        }

        const riseScale = ep < 0.14 ? ep / 0.14 : ep > 0.82 ? Math.max(0.05, (1 - ep) / 0.18) : 1;
        const flicker = 1 + Math.sin(elapsed * 26 + i * 2) * 0.12;
        ft.warnOuterRing.visible = true;
        ft.warnBaseDisc.visible = true;
        ft.warnFillDisc.visible = true;
        ft.warnFillDisc.scale.setScalar(ft.radius);
        ft.warnFillMat.opacity = 0.56 * riseScale;
        ft.warnOuterMat.opacity = 0.9 * riseScale;
        ft.warnBaseMat.opacity = 0.28 * riseScale;

        ft.flameGroup.visible = true;
        ft.flamePillar.scale.set(ft.radius * 0.62, riseScale * flicker, ft.radius * 0.62);
        ft.flameCore.scale.set(ft.radius * 0.56, riseScale * (flicker + 0.08), ft.radius * 0.56);
        ft.flamePillar.rotation.y += dt * 4.8;
        ft.flameCore.rotation.y -= dt * 6.5;
        ft.tonguesGroup.rotation.y += dt * 5.6;
        ft.tonguesGroup.scale.set(1, riseScale * flicker, 1);

        ft.flamePillarMat.opacity = 0.72 * riseScale;
        ft.flameCoreMat.opacity = 0.9 * riseScale;
        ft.tongueMat.opacity = 0.78 * riseScale;
        ft.grateMat.emissive.setHex(0xfef08a);
        ft.grateMat.emissiveIntensity = 4.6 * riseScale;

        if (
          ep < 0.88 &&
          !playerInvulnerable &&
          Math.hypot(playerPos.x - ft.x, playerPos.z - ft.z) <= ft.radius &&
          Math.abs(playerPos.y - ft.y) < 2.2
        ) {
          trapDamaged = Math.max(trapDamaged, Math.round(16 * Math.sqrt(mapConfig.enemyHpMultiplier)));
          trapSourcePos = new THREE.Vector3(ft.x, ft.y, ft.z);
          trapKnockbackSpeed = 12.5;
        }
      }
    }

    return {
      collectedShards,
      inMoonlightResonance,
      crystalExplosionHitboxes,
      pillarsDestroyedCount,
      trapDamaged,
      trapSourcePos,
      trapKnockbackSpeed,
    };
  }

  function dispose(): void {
    for (let i = 0; i < crystalPillars.length; i++) {
      const cp = crystalPillars[i];
      if (!cp.destroyed) {
        scene.remove(cp.group);
        cp.crystalMat.dispose();
        cp.haloMat.dispose();
      }
    }
    crystalPillars.length = 0;

    for (let i = 0; i < destructibleCovers.length; i++) {
      const cov = destructibleCovers[i];
      if (!cov.destroyed) {
        scene.remove(cov.group);
        cov.stoneMat.dispose();
        cov.trimMat.dispose();
        cov.crackMat.dispose();
      }
    }
    destructibleCovers.length = 0;

    for (let i = 0; i < crystalShockwaves.length; i++) {
      const sw = crystalShockwaves[i];
      scene.remove(sw.outerMesh);
      scene.remove(sw.innerMesh);
      sw.outerMat.dispose();
      sw.innerMat.dispose();
    }
    crystalShockwaves.length = 0;

    for (let i = 0; i < crystalDebrisBursts.length; i++) {
      const burst = crystalDebrisBursts[i];
      for (let j = 0; j < burst.shards.length; j++) {
        scene.remove(burst.shards[j].mesh);
      }
      burst.mat.dispose();
    }
    crystalDebrisBursts.length = 0;

    for (let i = 0; i < crystalShards.length; i++) {
      scene.remove(crystalShards[i].mesh);
    }
    crystalShards.length = 0;
    resonanceCircles.length = 0;
    fireTraps.length = 0;

    outpostVisualManager?.dispose();
    outpostVisualManager = null;

    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;
    outpostVisuals.length = 0;
    internalObstacles.length = 0;
    publicObstacles.length = 0;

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

  function syncOutpostVisuals(
    outposts: readonly OutpostRuntimeState[],
    isZoneUnlocked: (zoneId: string) => boolean
  ): void {
    outpostVisualManager?.syncState(outposts, isZoneUnlocked);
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
    isWalkablePoint: (x: number, z: number, margin = 0) =>
      isPointInWalkableRegions(activeWalkableRegions, x, z, margin),
    getObstacles: () => publicObstacles,
    getOutposts: () =>
      outpostVisualManager
        ? outpostVisualManager.getOutposts()
        : outpostVisuals.map((ov) => ov.data),
    syncOutpostVisuals,
    setOutpostCaptured,
    dispose,
  };
}
