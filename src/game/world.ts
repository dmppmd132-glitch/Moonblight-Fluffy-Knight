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
  /** 每幀更新飄浮微塵粒子、月光水晶微光閃爍與（可選）陰影跟隨目標 */
  update: (delta: number, elapsed: number, followTarget?: THREE.Vector3) => void;
  /** 內建圓柱障礙物與場地邊界碰撞推擠，防止角色或怪物穿入石柱 */
  resolveCollisions: (position: THREE.Vector3, radius: number) => void;
  /** 取得場景內所有障礙物圓柱碰撞資訊 */
  getObstacles: () => readonly WorldObstacle[];
  /** 釋放所有場景幾何體、材質、貼圖與光源資源 */
  dispose: () => void;
}

/**
 * 建立《月蝕之刃：絨毛騎士》3D 黑暗奇幻遺跡場景：
 * - 指數霧（FogExp2）、冷冽月光平行光與陰影、半球光與環境光
 * - 程序化石板地面（albedo + bumpMap）、中央祭壇與符文光環
 * - 8 座古老遺跡石柱、4 簇發光月光水晶、22 座外圍巨石柱陣與 160 顆飄浮微塵
 * - 內建石柱圓柱碰撞推擠與完整資源釋放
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

  const moonLight = new THREE.DirectionalLight(mapConfig.moonlightColor, 2.25);
  moonLight.position.set(-16, 26, -14);
  moonLight.castShadow = enableShadows;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 70;
  const dShadow = 24;
  moonLight.shadow.camera.left = -dShadow;
  moonLight.shadow.camera.right = dShadow;
  moonLight.shadow.camera.top = dShadow;
  moonLight.shadow.camera.bottom = -dShadow;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.025;
  addToScene(moonLight);
  addToScene(moonLight.target);

  const hemiSkyColor = new THREE.Color(mapConfig.moonlightColor).lerp(
    new THREE.Color(mapConfig.ambientColor),
    0.45
  );
  const hemiLight = addToScene(
    new THREE.HemisphereLight(hemiSkyColor, mapConfig.fogColor, 0.78)
  );
  const ambientLight = addToScene(new THREE.AmbientLight(mapConfig.ambientColor, 0.48));

  // =========================================================================
  // 2. 程序化石板紋理（Albedo + BumpMap）
  // =========================================================================
  function createStoneTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    aCtx.fillStyle = '#26282d';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, size, size);

    const rows = 4;
    const cols = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cellW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cellW + offset;
        const y = r * cellH;
        const shade = 38 + ((r * 7 + c * 13) & 15);
        aCtx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 3})`;
        aCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

        const bVal = 135 + ((r * 11 + c * 5) % 45);
        bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
        bCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

        aCtx.strokeStyle = '#0b0e14';
        aCtx.lineWidth = 4;
        aCtx.strokeRect(x, y, cellW, cellH);

        bCtx.strokeStyle = '#222222';
        bCtx.lineWidth = 5;
        bCtx.strokeRect(x, y, cellW, cellH);
      }
    }

    const aImg = aCtx.getImageData(0, 0, size, size);
    const bImg = bCtx.getImageData(0, 0, size, size);
    for (let i = 0; i < aImg.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 20;
      aImg.data[i] = Math.max(0, Math.min(255, aImg.data[i] + n));
      aImg.data[i + 1] = Math.max(0, Math.min(255, aImg.data[i + 1] + n));
      aImg.data[i + 2] = Math.max(0, Math.min(255, aImg.data[i + 2] + n + 2));

      const bn = (Math.random() - 0.5) * 42;
      bImg.data[i] = Math.max(0, Math.min(255, bImg.data[i] + bn));
      bImg.data[i + 1] = bImg.data[i];
      bImg.data[i + 2] = bImg.data[i];
    }
    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const map = trackTex(new THREE.CanvasTexture(albedoCanvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(16, 16);
    map.anisotropy = maxAnisotropy;

    const bumpMap = trackTex(new THREE.CanvasTexture(bumpCanvas));
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(16, 16);
    bumpMap.anisotropy = maxAnisotropy;

    return { map, bumpMap };
  }

  const stoneTextures = createStoneTextures();

  // =========================================================================
  // 3. 粗糙石板地面、祭壇石環與符文光圈
  // =========================================================================
  const floorTintColor = new THREE.Color(mapConfig.floorColor);
  const ambientTintColor = new THREE.Color(mapConfig.ambientColor);
  const fogTintColor = new THREE.Color(mapConfig.fogColor);
  const crystalBaseColor = new THREE.Color(mapConfig.crystalColor);

  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorTintColor,
      map: stoneTextures.map,
      bumpMap: stoneTextures.bumpMap,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  const ground = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(55, 64)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  addToScene(ground);

  const altarOuterColor = floorTintColor
    .clone()
    .multiplyScalar(0.24)
    .lerp(ambientTintColor, 0.3);
  const altarOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: altarOuterColor,
      roughness: 0.72,
      metalness: 0.22,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const altarOuter = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 5.2, 48)), altarOuterMat);
  altarOuter.rotation.x = -Math.PI / 2;
  altarOuter.position.y = 0.02;
  altarOuter.receiveShadow = true;
  addToScene(altarOuter);

  const runeRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: crystalBaseColor.clone().multiplyScalar(0.42),
      emissive: mapConfig.crystalColor,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const runeRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.62, 4.74, 48)), runeRingMat);
  runeRing.rotation.x = -Math.PI / 2;
  runeRing.position.y = 0.025;
  addToScene(runeRing);

  // =========================================================================
  // 4. 古老遺跡石柱、發光主題水晶簇與碰撞資料
  // =========================================================================
  const obstacles: WorldObstacle[] = [];
  const crystalLights: THREE.PointLight[] = [];

  const pillarStoneColor = floorTintColor
    .clone()
    .multiplyScalar(0.28)
    .lerp(ambientTintColor, 0.25);
  const pillarTrimColor = floorTintColor
    .clone()
    .multiplyScalar(0.18)
    .lerp(fogTintColor, 0.35);

  const pillarStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: pillarStoneColor,
      bumpMap: stoneTextures.bumpMap,
      bumpScale: 0.05,
      roughness: 0.86,
      metalness: 0.1,
    })
  );
  const pillarTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: pillarTrimColor,
      roughness: 0.55,
      metalness: 0.38,
    })
  );
  const crystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: crystalBaseColor.clone().lerp(new THREE.Color(0xffffff), 0.35),
      emissive: mapConfig.crystalColor,
      emissiveIntensity: 1.85,
      roughness: 0.18,
      metalness: 0.25,
    })
  );

  // 共用幾何體（減少 draw geometry 記憶體）
  const plinthGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.45, 1.75));
  const subBaseGeo = trackGeo(new THREE.CylinderGeometry(0.66, 0.78, 0.35, 8));
  const capGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.42, 1.5));
  const shardGeo = trackGeo(new THREE.ConeGeometry(0.5, 0.9, 6));
  const pillarCrystalLargeGeo = trackGeo(new THREE.CylinderGeometry(0, 0.16, 0.85, 6));
  const pillarCrystalSmallGeo = trackGeo(new THREE.CylinderGeometry(0, 0.11, 0.55, 6));

  function createAncientPillar(
    x: number,
    z: number,
    height = 4.6,
    broken = false,
    withCrystal = false
  ): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const plinth = new THREE.Mesh(plinthGeo, pillarTrimMat);
    plinth.position.y = 0.225;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const subBase = new THREE.Mesh(subBaseGeo, pillarStoneMat);
    subBase.position.y = 0.62;
    subBase.castShadow = true;
    subBase.receiveShadow = true;
    group.add(subBase);

    const shaftH = broken ? height * 0.65 : height;
    const shaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.52, 0.58, shaftH, 8)),
      pillarStoneMat
    );
    shaft.position.y = 0.78 + shaftH * 0.5;
    if (broken) shaft.rotation.z = 0.06;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    if (!broken) {
      const cap = new THREE.Mesh(capGeo, pillarTrimMat);
      cap.position.y = 0.78 + shaftH + 0.21;
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
    } else {
      const shard = new THREE.Mesh(shardGeo, pillarStoneMat);
      shard.position.set(-0.08, 0.78 + shaftH + 0.32, 0);
      shard.rotation.z = 0.22;
      shard.castShadow = true;
      group.add(shard);
    }

    if (withCrystal) {
      const c1 = new THREE.Mesh(pillarCrystalLargeGeo, crystalMat);
      c1.position.set(0.65, 0.68, 0.55);
      c1.rotation.set(0.25, 0.4, -0.3);
      group.add(c1);

      const c2 = new THREE.Mesh(pillarCrystalSmallGeo, crystalMat);
      c2.position.set(0.45, 0.55, 0.72);
      c2.rotation.set(0.45, 0.1, -0.15);
      group.add(c2);
    }

    addToScene(group);
    obstacles.push({ x, z, radius: 1.05 });
  }

  [
    { x: -9.5, z: -8.5, h: 5.2, broken: false, crystal: true },
    { x: 9.5, z: -8.5, h: 4.4, broken: true, crystal: false },
    { x: -11.0, z: 4.5, h: 4.9, broken: true, crystal: false },
    { x: 10.5, z: 5.5, h: 5.3, broken: false, crystal: true },
    { x: -4.2, z: -13.0, h: 5.0, broken: false, crystal: false },
    { x: 4.8, z: 12.8, h: 4.2, broken: true, crystal: true },
    { x: -14.5, z: -3.2, h: 5.6, broken: false, crystal: false },
    { x: 14.8, z: -2.0, h: 4.7, broken: true, crystal: false },
  ].forEach((p) => createAncientPillar(p.x, p.z, p.h, p.broken, p.crystal));

  function createCrystalCluster(x: number, z: number, scale = 1, addLight = false): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const rockBase = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.65 * scale, 0)),
      pillarTrimMat
    );
    rockBase.scale.set(1.2, 0.55, 1.1);
    rockBase.position.y = 0.2 * scale;
    rockBase.castShadow = true;
    rockBase.receiveShadow = true;
    grp.add(rockBase);

    const spikes = [
      { rx: 0.12, rz: -0.18, h: 1.55, r: 0.22, ox: 0, oz: 0 },
      { rx: -0.35, rz: 0.22, h: 1.05, r: 0.16, ox: -0.22, oz: 0.18 },
      { rx: 0.3, rz: 0.35, h: 0.9, r: 0.14, ox: 0.24, oz: 0.15 },
    ];
    for (let i = 0; i < spikes.length; i++) {
      const s = spikes[i];
      const cry = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0, s.r * scale, s.h * scale, 6)),
        crystalMat
      );
      cry.position.set(s.ox * scale, (0.35 + s.h * 0.45) * scale, s.oz * scale);
      cry.rotation.set(s.rx, 0, s.rz);
      grp.add(cry);
    }

    if (addLight) {
      const pLight = new THREE.PointLight(mapConfig.crystalColor, 1.8, 11, 2);
      pLight.position.set(0, 1.4 * scale, 0);
      grp.add(pLight);
      crystalLights.push(pLight);
    }

    addToScene(grp);
    obstacles.push({ x, z, radius: 0.72 * scale });
  }

  createCrystalCluster(-6.8, 8.6, 1.15, true);
  createCrystalCluster(7.4, -4.5, 1.05, true);
  createCrystalCluster(-1.8, -10.5, 0.9, false);
  createCrystalCluster(12.2, 9.5, 1.25, false);

  // =========================================================================
  // 5. 外圍巨石界碑陣列（InstancedMesh）與飄浮月光微塵
  // =========================================================================
  const monolithInst = new THREE.InstancedMesh(
    trackGeo(new THREE.BoxGeometry(2.2, 9.5, 1.8)),
    pillarStoneMat,
    22
  );
  const dummyObj = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + (i % 3) * 0.08;
    const rad = 24 + (i % 4) * 3.5;
    const hScale = 0.75 + (i % 5) * 0.22;
    dummyObj.position.set(Math.cos(ang) * rad, 9.5 * hScale * 0.42, Math.sin(ang) * rad);
    dummyObj.rotation.set(((i % 3) - 1) * 0.08, ang + 0.4, ((i % 2) - 0.5) * 0.09);
    dummyObj.scale.set(0.8 + (i % 3) * 0.25, hScale, 0.8 + (i % 2) * 0.3);
    dummyObj.updateMatrix();
    monolithInst.setMatrixAt(i, dummyObj.matrix);
  }
  monolithInst.computeBoundingSphere();
  addToScene(monolithInst);

  const moteCount = 160;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 42;
    motePos[i * 3 + 1] = 0.3 + Math.random() * 6.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 42;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      color: crystalBaseColor.clone().lerp(new THREE.Color(mapConfig.moonlightColor), 0.45),
      size: 0.09,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  addToScene(dustMotes);

  // =========================================================================
  // 6. 場景動態更新、物理碰撞推擠與資源釋放
  // =========================================================================
  function update(_delta: number, elapsed: number, followTarget?: THREE.Vector3): void {
    dustMotes.rotation.y = elapsed * 0.025;
    dustMotes.position.y = Math.sin(elapsed * 0.5) * 0.2;

    // 月光水晶與中央符文微光呼吸
    const pulse = Math.sin(elapsed * 2.1);
    crystalMat.emissiveIntensity = 1.85 + pulse * 0.28;
    runeRingMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 1.4) * 0.18;
    for (let i = 0; i < crystalLights.length; i++) {
      crystalLights[i].intensity = 1.8 + Math.sin(elapsed * 2.1 + i * 1.3) * 0.25;
    }

    if (followTarget) {
      moonLight.position.set(followTarget.x - 16, 26, followTarget.z - 14);
      moonLight.target.position.set(followTarget.x, 0, followTarget.z);
    }
  }

  function resolveCollisions(position: THREE.Vector3, radius: number): void {
    const maxArenaRadius = 21.5;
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
    obstacles.length = 0;

    for (let i = 0; i < disposableGeometries.length; i++) {
      disposableGeometries[i].dispose();
    }
    for (let i = 0; i < disposableMaterials.length; i++) {
      disposableMaterials[i].dispose();
    }
    for (let i = 0; i < disposableTextures.length; i++) {
      disposableTextures[i].dispose();
    }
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
