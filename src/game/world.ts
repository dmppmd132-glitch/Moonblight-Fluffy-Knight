import * as THREE from 'three';
import { MAP_CONFIGS, type MapConfig } from './maps';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface WorldOptions {
  /** 是否啟用月光平行光即時陰影（預設為 true） */
  enableShadows?: boolean;
  /** 地面與石柱紋理各向異性過濾等級（預設為 4） */
  maxAnisotropy?: number;
}

export interface WorldController {
  /** 平行月光（供主程式或測試微調） */
  readonly moonLight: THREE.DirectionalLight;
  /** 每幀更新飄浮微塵粒子、發光水晶與地面符文呼吸閃爍、月光光束微動與陰影跟隨目標 */
  update: (delta: number, elapsed: number, followTarget?: THREE.Vector3) => void;
  /** 內建圓柱障礙物與場地邊界碰撞推擠，防止角色或怪物穿入石柱與水晶簇 */
  resolveCollisions: (position: THREE.Vector3, radius: number) => void;
  /** 取得場景內所有障礙物圓柱碰撞資訊 */
  getObstacles: () => readonly WorldObstacle[];
  /** 釋放所有場景幾何體、材質、貼圖與光源資源 */
  dispose: () => void;
}

/**
 * 建立《月蝕之刃：絨毛騎士》3D「迷霧月光遺跡」主題戰鬥競技場：
 * 1. 圓形石砌競技場地板（青苔縫隙與同心圓石磚紋理）＋ 四方位發光符文石板通道
 * 2. 外圍環形「殘破哥德式尖拱門牆」＋ 濃霧中的暗色枯樹剪影
 * 3. 8 根帶直條凹槽與不規則斜切斷面的古希臘風斷裂石柱（自動登錄碰撞）
 * 4. 6 組多面體六角尖晶發光水晶簇（搭配點光源與呼吸閃爍）
 * 5. 4 道斜向穿過哥德式尖拱門的體積月光光束（AdditiveBlending）
 */
export function createWorld(
  scene: THREE.Scene,
  mapConfig: MapConfig = MAP_CONFIGS.moonlight_ruins,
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
  // 1. 背景色、指數霧與三點式主題照明（依 mapConfig 動態切換）
  // =========================================================================
  scene.background = new THREE.Color(mapConfig.fogColor);
  scene.fog = new THREE.FogExp2(mapConfig.fogColor, mapConfig.fogDensity);

  const floorTintColor = new THREE.Color(mapConfig.floorColor);
  const ambientTintColor = new THREE.Color(mapConfig.ambientColor);
  const fogTintColor = new THREE.Color(mapConfig.fogColor);
  const crystalBaseColor = new THREE.Color(mapConfig.crystalColor);
  const moonlightBaseColor = new THREE.Color(mapConfig.moonlightColor);

  const moonLight = new THREE.DirectionalLight(mapConfig.moonlightColor, 2.35);
  moonLight.position.set(-14, 28, -16);
  moonLight.castShadow = enableShadows;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 75;
  const dShadow = 24;
  moonLight.shadow.camera.left = -dShadow;
  moonLight.shadow.camera.right = dShadow;
  moonLight.shadow.camera.top = dShadow;
  moonLight.shadow.camera.bottom = -dShadow;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.025;
  addToScene(moonLight);
  addToScene(moonLight.target);

  const hemiSkyColor = moonlightBaseColor.clone().lerp(ambientTintColor, 0.45);
  const hemiLight = addToScene(
    new THREE.HemisphereLight(hemiSkyColor, mapConfig.fogColor, 0.82)
  );
  const ambientLight = addToScene(new THREE.AmbientLight(mapConfig.ambientColor, 0.5));

  // =========================================================================
  // 2. 圓形石砌競技場地板紋理（同心圓石環 + 斜向石磚 + 青苔縫隙）與四方位符文貼圖
  // =========================================================================
  function createArenaFloorTextures(): {
    map: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 1024;
    const cx = size * 0.5;
    const cy = size * 0.5;

    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;

    const bump = document.createElement('canvas');
    bump.width = size;
    bump.height = size;
    const bCtx = bump.getContext('2d')!;

    // 深邃石縫底色
    aCtx.fillStyle = '#19202a';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#363636';
    bCtx.fillRect(0, 0, size, size);

    // 1) 外圈放射狀巨石板（半徑 0.22*size ~ 0.48*size）
    const outerRings = [
      { rIn: size * 0.215, rOut: size * 0.305, count: 24 },
      { rIn: size * 0.305, rOut: size * 0.395, count: 32 },
      { rIn: size * 0.395, rOut: size * 0.485, count: 40 },
    ];

    for (let ringIdx = 0; ringIdx < outerRings.length; ringIdx++) {
      const ring = outerRings[ringIdx];
      const step = (Math.PI * 2) / ring.count;
      const angleShift = (ringIdx % 2) * step * 0.5;

      for (let i = 0; i < ring.count; i++) {
        const a0 = i * step + angleShift + 0.008;
        const a1 = (i + 1) * step + angleShift - 0.008;
        const shade = 44 + ((ringIdx * 17 + i * 29) % 24);
        const bVal = 136 + ((ringIdx * 13 + i * 19) % 44);

        const drawSector = (ctx: CanvasRenderingContext2D, fill: string, stroke: string) => {
          ctx.beginPath();
          ctx.arc(cx, cy, ring.rOut - 3, a0, a1);
          ctx.arc(cx, cy, ring.rIn + 3, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 4;
          ctx.stroke();
        };

        drawSector(aCtx, `rgb(${shade}, ${shade + 4}, ${shade + 9})`, '#0c1016');
        drawSector(bCtx, `rgb(${bVal}, ${bVal}, ${bVal})`, '#1c1c1c');
      }
    }

    // 2) 中央圓形競技場斜向古石磚（半徑 <= 0.205 * size，對應世界半徑 ~9.2 單位）
    const innerRadius = size * 0.205;
    aCtx.save();
    aCtx.beginPath();
    aCtx.arc(cx, cy, innerRadius, 0, Math.PI * 2);
    aCtx.clip();

    bCtx.save();
    bCtx.beginPath();
    bCtx.arc(cx, cy, innerRadius, 0, Math.PI * 2);
    bCtx.clip();

    aCtx.fillStyle = '#1b222c';
    aCtx.fillRect(cx - innerRadius, cy - innerRadius, innerRadius * 2, innerRadius * 2);
    bCtx.fillStyle = '#323232';
    bCtx.fillRect(cx - innerRadius, cy - innerRadius, innerRadius * 2, innerRadius * 2);

    const tileSize = 36;
    const gridSpan = Math.ceil((innerRadius * 1.6) / tileSize);

    const drawRotatedTiles = (ctx: CanvasRenderingContext2D, isBump: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * 0.25);
      for (let gx = -gridSpan; gx <= gridSpan; gx++) {
        for (let gy = -gridSpan; gy <= gridSpan; gy++) {
          const x = gx * tileSize;
          const y = gy * tileSize;
          const hash = Math.abs(gx * 73 + gy * 137);
          if (isBump) {
            const bv = 148 + (hash % 46);
            ctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
            ctx.fillRect(x + 2.2, y + 2.2, tileSize - 4.4, tileSize - 4.4);
            ctx.strokeStyle = '#1d1d1d';
            ctx.lineWidth = 3.5;
            ctx.strokeRect(x, y, tileSize, tileSize);
          } else {
            const v = 54 + (hash % 24);
            ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 10})`;
            ctx.fillRect(x + 2.2, y + 2.2, tileSize - 4.4, tileSize - 4.4);

            // 微細高光倒角
            ctx.strokeStyle = 'rgba(220, 232, 248, 0.1)';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(x + 3.5, y + 3.5, tileSize - 7, tileSize - 7);

            ctx.strokeStyle = '#0d1218';
            ctx.lineWidth = 3;
            ctx.strokeRect(x, y, tileSize, tileSize);
          }
        }
      }
      ctx.restore();
    };

    drawRotatedTiles(aCtx, false);
    drawRotatedTiles(bCtx, true);

    aCtx.restore();
    bCtx.restore();

    // 3) 中央圓石框邊界環（r ≈ 0.205 ~ 0.222）
    const curbBlocks = 32;
    const curbStep = (Math.PI * 2) / curbBlocks;
    for (let i = 0; i < curbBlocks; i++) {
      const a0 = i * curbStep + 0.008;
      const a1 = (i + 1) * curbStep - 0.008;
      const v = 64 + ((i * 19) % 20);
      aCtx.beginPath();
      aCtx.arc(cx, cy, size * 0.222, a0, a1);
      aCtx.arc(cx, cy, size * 0.2, a1, a0, true);
      aCtx.closePath();
      aCtx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 9})`;
      aCtx.fill();
      aCtx.strokeStyle = '#0b0e14';
      aCtx.lineWidth = 3;
      aCtx.stroke();

      bCtx.beginPath();
      bCtx.arc(cx, cy, size * 0.222, a0, a1);
      bCtx.arc(cx, cy, size * 0.2, a1, a0, true);
      bCtx.closePath();
      bCtx.fillStyle = '#cfcfcf';
      bCtx.fill();
    }

    // 4) 石縫青苔斑塊（受 mapConfig.floorColor 柔和著色，呈現古老遺跡感）
    for (let i = 0; i < 165; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = (0.04 + Math.pow(Math.random(), 0.72) * 0.42) * size;
      const mx = cx + Math.cos(ang) * dist;
      const my = cy + Math.sin(ang) * dist;
      const mr = 8 + Math.random() * 26;
      const grad = aCtx.createRadialGradient(mx, my, 1, mx, my, mr);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(66, 98, 62, 0.56)' : 'rgba(46, 78, 52, 0.48)');
      grad.addColorStop(0.65, 'rgba(38, 60, 44, 0.22)');
      grad.addColorStop(1, 'rgba(20, 30, 26, 0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(mx, my, mr, 0, Math.PI * 2);
      aCtx.fill();
    }

    // 5) 石材微粒雜訊
    const aImg = aCtx.getImageData(0, 0, size, size);
    const bImg = bCtx.getImageData(0, 0, size, size);
    for (let i = 0; i < aImg.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 18;
      aImg.data[i] = Math.max(0, Math.min(255, aImg.data[i] + n));
      aImg.data[i + 1] = Math.max(0, Math.min(255, aImg.data[i + 1] + n));
      aImg.data[i + 2] = Math.max(0, Math.min(255, aImg.data[i + 2] + n + 2));

      const bn = (Math.random() - 0.5) * 32;
      const bv = Math.max(0, Math.min(255, bImg.data[i] + bn));
      bImg.data[i] = bv;
      bImg.data[i + 1] = bv;
      bImg.data[i + 2] = bv;
    }
    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const map = trackTex(new THREE.CanvasTexture(albedo));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = maxAnisotropy;

    const bumpMap = trackTex(new THREE.CanvasTexture(bump));
    bumpMap.anisotropy = maxAnisotropy;

    return { map, bumpMap };
  }

  /**
   * 動態繪製石牆與柱體通用石磚凹凸貼圖
   */
  function createMasonryTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const albedo = document.createElement('canvas');
    albedo.width = size;
    albedo.height = size;
    const aCtx = albedo.getContext('2d')!;

    const bump = document.createElement('canvas');
    bump.width = size;
    bump.height = size;
    const bCtx = bump.getContext('2d')!;

    aCtx.fillStyle = '#2b323d';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, size, size);

    const rows = 6;
    const cols = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cellW + offset;
        const y = r * cellH;
        const v = 56 + ((r * 13 + c * 7) % 24);
        aCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 9})`;
        aCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
        aCtx.strokeStyle = '#11151d';
        aCtx.lineWidth = 3;
        aCtx.strokeRect(x, y, cellW, cellH);

        const bv = 138 + ((r * 11 + c * 17) % 44);
        bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
        bCtx.strokeStyle = '#262626';
        bCtx.lineWidth = 4;
        bCtx.strokeRect(x, y, cellW, cellH);
      }
    }

    const map = trackTex(new THREE.CanvasTexture(albedo));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(0.35, 0.35);
    map.anisotropy = maxAnisotropy;

    const bumpMap = trackTex(new THREE.CanvasTexture(bump));
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(0.35, 0.35);
    bumpMap.anisotropy = maxAnisotropy;

    return { map, bumpMap };
  }

  /**
   * 動態繪製發光古代符文石板通道遮罩貼圖（發光線條 + 神秘符文符號）
   */
  function createRuneChannelTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // 兩側與中央發光能量細線
    ctx.strokeStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, 26);
    ctx.lineTo(w * 0.16, h - 26);
    ctx.moveTo(w * 0.84, 26);
    ctx.lineTo(w * 0.84, h - 26);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 42);
    ctx.lineTo(w * 0.5, h - 42);
    ctx.stroke();

    // 繪製一排發光古代幾何符文
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const glyphCount = 9;
    const stepY = (h - 140) / glyphCount;

    for (let i = 0; i < glyphCount; i++) {
      const cy = 88 + i * stepY;
      const sideX = i % 2 === 0 ? w * 0.33 : w * 0.67;
      ctx.save();
      ctx.translate(sideX, cy);

      const kind = i % 5;
      ctx.beginPath();
      if (kind === 0) {
        ctx.moveTo(0, -24);
        ctx.lineTo(0, 24);
        ctx.moveTo(-14, -10);
        ctx.lineTo(0, -24);
        ctx.lineTo(14, -4);
        ctx.moveTo(-12, 10);
        ctx.lineTo(12, 0);
      } else if (kind === 1) {
        ctx.moveTo(-12, -22);
        ctx.lineTo(12, -6);
        ctx.lineTo(-10, 8);
        ctx.lineTo(14, 22);
        ctx.moveTo(0, -24);
        ctx.lineTo(0, 24);
      } else if (kind === 2) {
        ctx.moveTo(0, -24);
        ctx.lineTo(14, 0);
        ctx.lineTo(0, 24);
        ctx.lineTo(-14, 0);
        ctx.closePath();
      } else if (kind === 3) {
        ctx.moveTo(-14, -22);
        ctx.lineTo(-14, 22);
        ctx.moveTo(-14, -6);
        ctx.lineTo(14, -18);
        ctx.moveTo(-14, 8);
        ctx.lineTo(14, 18);
      } else {
        ctx.moveTo(-12, -22);
        ctx.lineTo(12, -22);
        ctx.moveTo(0, -22);
        ctx.lineTo(0, 24);
        ctx.moveTo(-14, 8);
        ctx.lineTo(0, -4);
        ctx.lineTo(14, 8);
      }
      ctx.stroke();
      ctx.restore();
    }

    const tex = trackTex(new THREE.CanvasTexture(canvas));
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  const arenaTextures = createArenaFloorTextures();
  const masonryTextures = createMasonryTextures();
  const runeChannelTex = createRuneChannelTexture();

  // =========================================================================
  // 3. 競技場地板、外圍延伸地面與四方位發光符文石板條
  // =========================================================================
  const arenaGroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorTintColor,
      map: arenaTextures.map,
      bumpMap: arenaTextures.bumpMap,
      bumpScale: 0.085,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  const arenaGround = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(22.4, 72)), arenaGroundMat);
  arenaGround.rotation.x = -Math.PI / 2;
  arenaGround.position.y = 0;
  arenaGround.receiveShadow = true;
  addToScene(arenaGround);

  // 延伸至濃霧邊界的深暗石土外地，避免邊緣懸空感
  const outerEarthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: fogTintColor.clone().lerp(floorTintColor, 0.28),
      roughness: 0.96,
      metalness: 0.04,
    })
  );
  const outerEarth = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(70, 48)), outerEarthMat);
  outerEarth.rotation.x = -Math.PI / 2;
  outerEarth.position.y = -0.03;
  outerEarth.receiveShadow = true;
  addToScene(outerEarth);

  const archStoneColor = floorTintColor
    .clone()
    .multiplyScalar(0.36)
    .lerp(ambientTintColor, 0.35);
  const darkTrimColor = floorTintColor
    .clone()
    .multiplyScalar(0.2)
    .lerp(fogTintColor, 0.4);

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: archStoneColor,
      map: masonryTextures.map,
      bumpMap: masonryTextures.bumpMap,
      bumpScale: 0.06,
      roughness: 0.87,
      metalness: 0.08,
    })
  );
  const trimStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: darkTrimColor,
      bumpMap: masonryTextures.bumpMap,
      bumpScale: 0.04,
      roughness: 0.72,
      metalness: 0.22,
    })
  );

  // 中央競技場圓形邊界凸起石環（半徑 ~9.5）
  const innerCurbRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(9.2, 9.85, 64)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: archStoneColor,
        roughness: 0.8,
        metalness: 0.14,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    )
  );
  innerCurbRing.rotation.x = -Math.PI / 2;
  innerCurbRing.position.y = 0.015;
  innerCurbRing.receiveShadow = true;
  addToScene(innerCurbRing);

  // 四方位發光符文石板條（前 +Z、後 -Z、左 -X、右 +X）
  const runeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: crystalBaseColor.clone().multiplyScalar(0.28),
      emissive: mapConfig.crystalColor,
      emissiveMap: runeChannelTex,
      emissiveIntensity: 1.75,
      roughness: 0.38,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const runeSlabGeo = trackGeo(new THREE.BoxGeometry(0.74, 0.045, 7.1));
  const runeGlowPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.62, 6.85));
  const cardinalAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

  for (let i = 0; i < cardinalAngles.length; i++) {
    const dirGroup = new THREE.Group();
    dirGroup.rotation.y = cardinalAngles[i];

    for (let side = -1; side <= 1; side += 2) {
      const lateralX = side * 1.18;
      const radialZ = 13.7;

      const slab = new THREE.Mesh(runeSlabGeo, trimStoneMat);
      slab.position.set(lateralX, 0.012, radialZ);
      slab.receiveShadow = true;
      dirGroup.add(slab);

      const glowStrip = new THREE.Mesh(runeGlowPlaneGeo, runeGlowMat);
      glowStrip.rotation.x = -Math.PI / 2;
      glowStrip.position.set(lateralX, 0.038, radialZ);
      dirGroup.add(glowStrip);
    }

    addToScene(dirGroup);
  }

  // =========================================================================
  // 4. 外圍環形「殘破哥德式尖拱門牆」與濃霧中的暗色枯樹剪影
  // =========================================================================
  const ARCH_RADIUS = 19.2;
  const ARCH_WIDTH = 5.45;
  const ARCH_BASE_HEIGHT = 5.65;
  const ARCH_OPEN_HALF_W = 1.58;
  const ARCH_SPRING_Y = 3.05;
  const ARCH_APEX_Y = 5.12;

  const archWallShape = new THREE.Shape();
  archWallShape.moveTo(-ARCH_WIDTH * 0.5, 0);
  archWallShape.lineTo(ARCH_WIDTH * 0.5, 0);
  archWallShape.lineTo(ARCH_WIDTH * 0.5, ARCH_BASE_HEIGHT);
  archWallShape.lineTo(-ARCH_WIDTH * 0.5, ARCH_BASE_HEIGHT);
  archWallShape.closePath();

  const pointedOpening = new THREE.Path();
  pointedOpening.moveTo(-ARCH_OPEN_HALF_W, 0);
  pointedOpening.lineTo(-ARCH_OPEN_HALF_W, ARCH_SPRING_Y);
  pointedOpening.quadraticCurveTo(
    -ARCH_OPEN_HALF_W * 0.9,
    4.38,
    0,
    ARCH_APEX_Y
  );
  pointedOpening.quadraticCurveTo(
    ARCH_OPEN_HALF_W * 0.9,
    4.38,
    ARCH_OPEN_HALF_W,
    ARCH_SPRING_Y
  );
  pointedOpening.lineTo(ARCH_OPEN_HALF_W, 0);
  pointedOpening.closePath();
  archWallShape.holes.push(pointedOpening);

  const archWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(archWallShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 2,
      curveSegments: 14,
    })
  );
  archWallGeo.translate(0, 0, -0.36);

  // 拱門內緣突出石肋線條
  const archRimShape = new THREE.Shape();
  const rimOuterHalf = ARCH_OPEN_HALF_W + 0.22;
  archRimShape.moveTo(-rimOuterHalf, 0);
  archRimShape.lineTo(-rimOuterHalf, ARCH_SPRING_Y);
  archRimShape.quadraticCurveTo(-rimOuterHalf * 0.9, 4.55, 0, ARCH_APEX_Y + 0.24);
  archRimShape.quadraticCurveTo(rimOuterHalf * 0.9, 4.55, rimOuterHalf, ARCH_SPRING_Y);
  archRimShape.lineTo(rimOuterHalf, 0);
  archRimShape.lineTo(ARCH_OPEN_HALF_W, 0);
  archRimShape.lineTo(ARCH_OPEN_HALF_W, ARCH_SPRING_Y);
  archRimShape.quadraticCurveTo(ARCH_OPEN_HALF_W * 0.9, 4.38, 0, ARCH_APEX_Y);
  archRimShape.quadraticCurveTo(-ARCH_OPEN_HALF_W * 0.9, 4.38, -ARCH_OPEN_HALF_W, ARCH_SPRING_Y);
  archRimShape.lineTo(-ARCH_OPEN_HALF_W, 0);
  archRimShape.closePath();

  const archRimGeo = trackGeo(
    new THREE.ExtrudeGeometry(archRimShape, {
      depth: 0.88,
      bevelEnabled: false,
      curveSegments: 14,
    })
  );
  archRimGeo.translate(0, 0, -0.44);

  const pierShaftGeo = trackGeo(new THREE.BoxGeometry(0.86, ARCH_BASE_HEIGHT + 0.3, 1.06));
  const pierBaseGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.45, 1.32));
  const pierCapGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.28, 1.24));
  const ruinBlockGeo = trackGeo(new THREE.BoxGeometry(1, 0.42, 0.74));

  // 在後方與左右兩側圓周（約 250° 弧段）建造 14 座連續哥德式尖拱門牆
  const archCount = 14;
  const startAngle = -Math.PI * 1.19;
  const endAngle = Math.PI * 0.19;

  for (let i = 0; i < archCount; i++) {
    const t = i / (archCount - 1);
    const theta = THREE.MathUtils.lerp(startAngle, endAngle, t);
    const ax = Math.cos(theta) * ARCH_RADIUS;
    const az = Math.sin(theta) * ARCH_RADIUS;

    const bayGroup = new THREE.Group();
    bayGroup.position.set(ax, 0, az);
    // 讓拱門正面朝向競技場圓心 (0, 0)
    bayGroup.lookAt(0, 0, 0);

    const wallMesh = new THREE.Mesh(archWallGeo, stoneMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    bayGroup.add(wallMesh);

    const rimMesh = new THREE.Mesh(archRimGeo, trimStoneMat);
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    bayGroup.add(rimMesh);

    // 兩側扶壁石柱
    for (let side = -1; side <= 1; side += 2) {
      if (side === -1 && i > 0) continue; // 共用相鄰柱位避免閃爍重疊
      const px = side * (ARCH_WIDTH * 0.5);
      const pier = new THREE.Mesh(pierShaftGeo, trimStoneMat);
      pier.position.set(px, (ARCH_BASE_HEIGHT + 0.3) * 0.5, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      bayGroup.add(pier);

      const pBase = new THREE.Mesh(pierBaseGeo, trimStoneMat);
      pBase.position.set(px, 0.225, 0);
      pBase.castShadow = true;
      pBase.receiveShadow = true;
      bayGroup.add(pBase);

      const pCap = new THREE.Mesh(pierCapGeo, trimStoneMat);
      pCap.position.set(px, ARCH_SPRING_Y, 0);
      pCap.castShadow = true;
      bayGroup.add(pCap);
    }

    // 拱門頂部不規則坍塌參差磚塊缺口（重現哥德式廢墟天際線）
    const crownProfile = (i * 5 + 3) % 4;
    if (crownProfile !== 0) {
      const blocks: Array<[number, number, number]> =
        crownProfile === 1
          ? [
              [-1.95, 0.21, 1.35],
              [-1.4, 0.63, 1.1],
              [1.85, 0.21, 1.45],
              [1.35, 0.63, 1.05],
              [0.0, 0.21, 1.2],
            ]
          : crownProfile === 2
            ? [
                [-1.75, 0.21, 1.6],
                [-1.25, 0.63, 1.25],
                [-0.75, 1.05, 0.95],
                [1.9, 0.21, 1.2],
              ]
            : [
                [1.75, 0.21, 1.55],
                [1.25, 0.63, 1.2],
                [0.75, 1.05, 0.9],
                [-1.9, 0.21, 1.15],
              ];

      for (let b = 0; b < blocks.length; b++) {
        const [bx, byOffset, bw] = blocks[b];
        const brick = new THREE.Mesh(ruinBlockGeo, stoneMat);
        brick.scale.x = bw;
        brick.position.set(bx, ARCH_BASE_HEIGHT + byOffset, 0);
        brick.castShadow = true;
        brick.receiveShadow = true;
        bayGroup.add(brick);
      }
    }

    addToScene(bayGroup);
  }

  // 前方入口兩側（+Z 方向）配置低矮殘破石牆與散落石塊，保持攝影機視野開闊
  const lowWallGeo = trackGeo(new THREE.BoxGeometry(2.6, 1.15, 0.72));
  const lowRuinsAngles = [Math.PI * 0.29, Math.PI * 0.39, Math.PI * 0.61, Math.PI * 0.71];
  for (let i = 0; i < lowRuinsAngles.length; i++) {
    const theta = lowRuinsAngles[i];
    const lw = new THREE.Group();
    lw.position.set(Math.cos(theta) * ARCH_RADIUS, 0, Math.sin(theta) * ARCH_RADIUS);
    lw.lookAt(0, 0, 0);

    const wall = new THREE.Mesh(lowWallGeo, stoneMat);
    wall.position.y = 0.575;
    wall.scale.y = 0.75 + (i % 2) * 0.35;
    wall.castShadow = true;
    wall.receiveShadow = true;
    lw.add(wall);

    addToScene(lw);
  }

  // 濃霧外圍暗色剪影枯樹枝幹（半徑 24 ~ 33）
  const deadTreeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: fogTintColor.clone().lerp(new THREE.Color(0x0b111c), 0.75),
      roughness: 0.96,
      metalness: 0.02,
    })
  );

  function createDeadSilhouetteTree(x: number, z: number, scale: number, rotY: number): void {
    const treeGrp = new THREE.Group();
    treeGrp.position.set(x, 0, z);
    treeGrp.rotation.y = rotY;
    treeGrp.scale.setScalar(scale);

    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.42, 7.6, 7)),
      deadTreeMat
    );
    trunk.position.y = 3.8;
    trunk.rotation.z = 0.04;
    treeGrp.add(trunk);

    const branches: Array<[number, number, number, number, number, number]> = [
      [0.12, 4.6, 0.0, 0.0, -0.78, 3.1],
      [-0.1, 5.2, 0.1, 0.22, 0.85, 2.8],
      [0.05, 6.2, -0.1, -0.35, -0.48, 2.3],
      [-0.08, 6.6, 0.12, 0.28, 0.52, 2.1],
    ];
    for (let i = 0; i < branches.length; i++) {
      const [bx, by, bz, rx, rz, len] = branches[i];
      const br = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.035, 0.12, len, 6)),
        deadTreeMat
      );
      br.position.set(bx, by, bz);
      br.rotation.set(rx, 0, rz);
      br.translateY(len * 0.45);
      treeGrp.add(br);
    }

    addToScene(treeGrp);
  }

  const deadTreeCount = 12;
  for (let i = 0; i < deadTreeCount; i++) {
    const ang = -Math.PI * 1.22 + (i / (deadTreeCount - 1)) * (Math.PI * 1.44);
    const rad = 24.5 + (i % 3) * 3.4;
    createDeadSilhouetteTree(
      Math.cos(ang) * rad,
      Math.sin(ang) * rad,
      0.95 + (i % 4) * 0.22,
      i * 1.17
    );
  }

  // =========================================================================
  // 5. 斜斷古希臘式凹槽石柱（半徑 11 ~ 14，確保中央半徑 10 內完全空曠 + 全數登錄碰撞）
  // =========================================================================
  const obstacles: WorldObstacle[] = [];

  const flutedPlinthGeo = trackGeo(new THREE.BoxGeometry(1.58, 0.34, 1.58));
  const flutedCollarGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.72, 0.24, 16));
  const rubbleChunkGeo = trackGeo(new THREE.DodecahedronGeometry(0.36, 0));

  function createFlutedBrokenShaftGeometry(
    height: number,
    slantX: number,
    slantZ: number,
    seed: number
  ): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(0.47, 0.53, height, 36, 8, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      const radial = Math.hypot(vx, vz);
      const ang = Math.atan2(vz, vx);
      if (radial > 0.1) {
        // 12 道古希臘多立克式直條凹槽
        const flute = 1 - Math.max(0, Math.cos(ang * 12)) * 0.095;
        vx *= flute;
        vz *= flute;
      }

      // 頂部不規則斜切斷裂面
      if (vy > height * 0.5 - 0.08) {
        const jagged =
          Math.sin(ang * 5 + seed) * 0.14 + Math.cos(ang * 9 - seed * 1.7) * 0.07;
        vy += vx * slantX + vz * slantZ + jagged;
      }

      pos.setXYZ(i, vx, vy, vz);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return trackGeo(geo);
  }

  function createBrokenFlutedPillar(
    x: number,
    z: number,
    height: number,
    slantX: number,
    slantZ: number,
    seed: number
  ): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const plinth = new THREE.Mesh(flutedPlinthGeo, trimStoneMat);
    plinth.position.y = 0.17;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    const collar = new THREE.Mesh(flutedCollarGeo, trimStoneMat);
    collar.position.y = 0.46;
    collar.castShadow = true;
    collar.receiveShadow = true;
    grp.add(collar);

    const shaftGeo = createFlutedBrokenShaftGeometry(height, slantX, slantZ, seed);
    const shaft = new THREE.Mesh(shaftGeo, stoneMat);
    shaft.position.y = 0.58 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    grp.add(shaft);

    // 基座旁散落斷裂碎石塊
    const chunk = new THREE.Mesh(rubbleChunkGeo, stoneMat);
    chunk.position.set(Math.cos(seed) * 0.85, 0.16, Math.sin(seed) * 0.85);
    chunk.scale.set(1.1, 0.55, 0.85);
    chunk.rotation.set(seed, seed * 0.7, 0.2);
    chunk.castShadow = true;
    chunk.receiveShadow = true;
    grp.add(chunk);

    addToScene(grp);
    obstacles.push({ x, z, radius: 0.96 });
  }

  const brokenPillarConfigs: Array<{
    angleDeg: number;
    radius: number;
    height: number;
    slantX: number;
    slantZ: number;
    seed: number;
  }> = [
    { angleDeg: -154, radius: 12.2, height: 3.6, slantX: 0.62, slantZ: 0.35, seed: 1.1 },
    { angleDeg: -116, radius: 13.1, height: 4.3, slantX: -0.55, slantZ: 0.48, seed: 2.3 },
    { angleDeg: -64, radius: 12.6, height: 2.8, slantX: 0.45, slantZ: -0.62, seed: 3.7 },
    { angleDeg: -26, radius: 11.9, height: 3.8, slantX: -0.68, slantZ: -0.25, seed: 4.5 },
    { angleDeg: 24, radius: 12.8, height: 3.2, slantX: 0.52, slantZ: 0.55, seed: 5.2 },
    { angleDeg: 66, radius: 11.7, height: 3.9, slantX: -0.42, slantZ: 0.65, seed: 6.4 },
    { angleDeg: 114, radius: 12.4, height: 3.4, slantX: 0.58, slantZ: -0.38, seed: 7.1 },
    { angleDeg: 154, radius: 11.8, height: 4.1, slantX: -0.5, slantZ: -0.52, seed: 8.3 },
  ];

  for (let i = 0; i < brokenPillarConfigs.length; i++) {
    const p = brokenPillarConfigs[i];
    const rad = THREE.MathUtils.degToRad(p.angleDeg);
    createBrokenFlutedPillar(
      Math.cos(rad) * p.radius,
      Math.sin(rad) * p.radius,
      p.height,
      p.slantX,
      p.slantZ,
      p.seed
    );
  }

  // =========================================================================
  // 6. 多面體發光水晶簇（6 組、3~5 根高低錯落六角稜柱尖晶 + 點光源）
  // =========================================================================
  const crystalLights: THREE.PointLight[] = [];

  const crystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: crystalBaseColor.clone().lerp(new THREE.Color(0xffffff), 0.36),
      emissive: mapConfig.crystalColor,
      emissiveIntensity: 2.05,
      roughness: 0.16,
      metalness: 0.22,
      flatShading: true,
    })
  );

  function createHexCrystalPrismGeo(radius: number, height: number): THREE.BufferGeometry {
    const profile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(radius * 0.92, 0),
      new THREE.Vector2(radius, height * 0.66),
      new THREE.Vector2(0, height),
    ];
    return trackGeo(new THREE.LatheGeometry(profile, 6));
  }

  const crystalSpireGeos = [
    createHexCrystalPrismGeo(0.28, 1.95),
    createHexCrystalPrismGeo(0.22, 1.45),
    createHexCrystalPrismGeo(0.18, 1.12),
    createHexCrystalPrismGeo(0.14, 0.85),
    createHexCrystalPrismGeo(0.12, 0.66),
  ];

  function createCrystalCluster(
    x: number,
    z: number,
    scale = 1,
    spikeCount = 4,
    withLight = true
  ): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const rockBase = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.68 * scale, 0)),
      trimStoneMat
    );
    rockBase.scale.set(1.25, 0.45, 1.15);
    rockBase.position.y = 0.16 * scale;
    rockBase.castShadow = true;
    rockBase.receiveShadow = true;
    grp.add(rockBase);

    const layouts: Array<{ ox: number; oz: number; rx: number; rz: number; ry: number }> = [
      { ox: 0.0, oz: 0.0, rx: 0.08, rz: -0.14, ry: 0.2 },
      { ox: -0.26, oz: 0.18, rx: -0.34, rz: 0.28, ry: 1.1 },
      { ox: 0.28, oz: 0.14, rx: 0.26, rz: 0.36, ry: 2.2 },
      { ox: 0.08, oz: -0.24, rx: -0.38, rz: -0.22, ry: 0.7 },
      { ox: -0.18, oz: -0.2, rx: 0.3, rz: -0.38, ry: 1.8 },
    ];

    const clampedCount = Math.max(3, Math.min(5, spikeCount));
    for (let i = 0; i < clampedCount; i++) {
      const sp = layouts[i];
      const cry = new THREE.Mesh(crystalSpireGeos[i], crystalMat);
      cry.scale.setScalar(scale);
      cry.position.set(sp.ox * scale, 0.16 * scale, sp.oz * scale);
      cry.rotation.set(sp.rx, sp.ry, sp.rz);
      grp.add(cry);
    }

    if (withLight) {
      const pLight = new THREE.PointLight(mapConfig.crystalColor, 2.1, 10.5, 1.85);
      pLight.position.set(0, 1.25 * scale, 0);
      grp.add(pLight);
      crystalLights.push(pLight);
    }

    addToScene(grp);
    obstacles.push({ x, z, radius: 0.78 * scale });
  }

  const crystalClusterConfigs: Array<[number, number, number, number, boolean]> = [
    [-11.8, -8.2, 1.15, 5, true],
    [-4.8, -14.6, 1.05, 4, true],
    [5.4, -14.2, 1.1, 5, true],
    [13.4, -4.6, 1.12, 4, true],
    [11.6, 8.8, 1.22, 5, true],
    [-10.4, 9.6, 1.18, 4, true],
  ];
  for (let i = 0; i < crystalClusterConfigs.length; i++) {
    const [cx, cz, sc, cnt, hasLight] = crystalClusterConfigs[i];
    createCrystalCluster(cx, cz, sc, cnt, hasLight);
  }

  // =========================================================================
  // 7. 體積月光穿透光束（3~4 道穿過哥德式尖拱門的 AdditiveBlending 漸層光柱）
  // =========================================================================
  const shaftUniformsList: Array<{ uTime: { value: number }; uOpacity: { value: number } }> = [];

  const shaftVertexShader = `
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;
    void main() {
      vUv = uv;
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vViewPos = -mvPos.xyz;
      vNormalView = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  const shaftFragmentShader = `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vNormalView;
    varying vec3 vViewPos;
    void main() {
      vec3 viewDir = normalize(vViewPos);
      // 柔和邊緣衰減，消除圓錐硬邊界
      float edgeFade = pow(abs(dot(normalize(vNormalView), viewDir)), 1.65);
      // 頂端柔和導入與接近地面的漸層淡出
      float verticalFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
      float streak = 0.85 + 0.15 * sin(vUv.x * 18.8495 + uTime * 0.45);
      float alpha = edgeFade * verticalFade * streak * uOpacity;
      gl_FragColor = vec4(uColor, alpha);
    }
  `;

  const shaftConfigs = [
    { startX: -12.6, startZ: -15.0, targetX: -4.2, targetZ: -3.2, topR: 1.15, botR: 3.1, op: 0.22 },
    { startX: -4.8, startZ: -19.2, targetX: -0.6, targetZ: -1.8, topR: 1.3, botR: 3.5, op: 0.26 },
    { startX: 5.8, startZ: -18.8, targetX: 2.4, targetZ: -1.6, topR: 1.25, botR: 3.3, op: 0.24 },
    { startX: 13.8, startZ: -13.6, targetX: 5.4, targetZ: -2.5, topR: 1.05, botR: 2.85, op: 0.19 },
  ];

  const _shaftTop = new THREE.Vector3();
  const _shaftBot = new THREE.Vector3();
  const _shaftDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < shaftConfigs.length; i++) {
    const cfg = shaftConfigs[i];
    _shaftTop.set(cfg.startX, 13.5, cfg.startZ);
    _shaftBot.set(cfg.targetX, 0.05, cfg.targetZ);
    _shaftDir.subVectors(_shaftTop, _shaftBot);
    const len = _shaftDir.length();

    const shaftGeo = trackGeo(new THREE.CylinderGeometry(cfg.topR, cfg.botR, len, 28, 1, true));
    const uniforms = {
      uColor: { value: moonlightBaseColor.clone() },
      uOpacity: { value: cfg.op },
      uTime: { value: i * 1.7 },
    };
    shaftUniformsList.push(uniforms);

    const shaftMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: shaftVertexShader,
        fragmentShader: shaftFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );

    const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
    shaftMesh.position.copy(_shaftBot).addScaledVector(_shaftDir, 0.5);
    shaftMesh.quaternion.setFromUnitVectors(_upAxis, _shaftDir.normalize());
    shaftMesh.renderOrder = 3;
    addToScene(shaftMesh);
  }

  // =========================================================================
  // 8. 飄浮月光微塵粒子
  // =========================================================================
  const moteCount = 180;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 40;
    motePos[i * 3 + 1] = 0.35 + Math.random() * 7.2;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 40;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: crystalBaseColor.clone().lerp(moonlightBaseColor, 0.48),
      size: 0.095,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  addToScene(dustMotes);

  // =========================================================================
  // 9. 場景動態更新、物理碰撞推擠與資源釋放
  // =========================================================================
  function update(_delta: number, elapsed: number, followTarget?: THREE.Vector3): void {
    dustMotes.rotation.y = elapsed * 0.025;
    dustMotes.position.y = Math.sin(elapsed * 0.5) * 0.2;

    // 水晶簇與四方位古代符文產生緩慢呼吸閃爍
    const crystalPulse = Math.sin(elapsed * 2.0);
    const runePulse = Math.sin(elapsed * 1.45);
    crystalMat.emissiveIntensity = 2.05 + crystalPulse * 0.38;
    runeGlowMat.emissiveIntensity = 1.65 + runePulse * 0.42;

    for (let i = 0; i < crystalLights.length; i++) {
      crystalLights[i].intensity = 2.0 + Math.sin(elapsed * 2.0 + i * 1.15) * 0.35;
    }

    for (let i = 0; i < shaftUniformsList.length; i++) {
      shaftUniformsList[i].uTime.value = elapsed + i * 1.7;
    }

    if (followTarget) {
      moonLight.position.set(followTarget.x - 14, 28, followTarget.z - 16);
      moonLight.target.position.set(followTarget.x, 0, followTarget.z);
    }
  }

  function resolveCollisions(position: THREE.Vector3, radius: number): void {
    const maxArenaRadius = 17.8;
    const r = Math.hypot(position.x, position.z);
    if (r > maxArenaRadius && r > 0.0001) {
      const s = maxArenaRadius / r;
      position.x *= s;
      position.z *= s;
    }

    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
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

  function dispose(): void {
    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;
    crystalLights.length = 0;
    shaftUniformsList.length = 0;
    obstacles.length = 0;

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
  }

  return {
    moonLight,
    update,
    resolveCollisions,
    getObstacles: () => obstacles,
    dispose,
  };
}
