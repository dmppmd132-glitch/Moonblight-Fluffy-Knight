import * as THREE from 'three';

export interface BoneColossusParts {
  obsidianMat: THREE.MeshStandardMaterial;
  goldTrimMat: THREE.MeshStandardMaterial;
  chestArmorMat?: THREE.MeshStandardMaterial;
  eclipseCoreMat: THREE.MeshStandardMaterial;
  axeEdgeCrystalMat?: THREE.MeshStandardMaterial;
  coreLight: THREE.PointLight;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  legPivots: THREE.Group[];
  floatingPauldrons: THREE.Group[];
  eclipseCoreMesh?: THREE.Mesh;
  coreOrbitRingA?: THREE.Mesh;
  coreOrbitRingB?: THREE.Mesh;
  armPivotR: THREE.Group;
  armPivotL: THREE.Group;
  weaponGroup: THREE.Group;
  tailBasePivot: THREE.Group;
  tailMidPivot: THREE.Group;
  tailSeverGroup: THREE.Group;
  tailStumpCap: THREE.Mesh;
  ghostfireArmorPieces: THREE.Object3D[];
  exposedCoreMesh: THREE.Mesh;
  baseArmorEmissiveHex: number;
  baseArmorEmissiveIntensity: number;
  baseAccentEmissiveHex: number;
  baseAccentEmissiveIntensity: number;
  coreBaseIntensity: number;
  getTailWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getChestWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  setPartBreakVisual: (kind: 'sever' | 'shatter', broken: boolean) => void;
  resetPartBreakVisuals: () => void;
}

export interface BoneColossusBuilderContext {
  bodyRig: THREE.Group;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  createHexCrystalGeometry: (radius: number, height: number) => THREE.BufferGeometry;
}

export function buildBoneColossusModel(ctx: BoneColossusBuilderContext): BoneColossusParts {
  const { bodyRig, trackGeo, trackMat, createHexCrystalGeometry } = ctx;

  // 深紫風化岩骨材質（啞光骨質對比玄鐵盔甲）
  const weatheredBoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x372d49,
      metalness: 0.12,
      roughness: 0.85,
      emissive: 0x090612,
      emissiveIntensity: 0.12,
      envMapIntensity: 0.55,
      flatShading: true,
    })
  );
  // 冥界玄鐵與古銅紫石鎧甲
  const darkStoneArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b3d63,
      metalness: 0.74,
      roughness: 0.32,
      emissive: 0x110a24,
      emissiveIntensity: 0.22,
      envMapIntensity: 1.28,
      flatShading: true,
    })
  );
  // 幽冥青焰魂火材質（胸腔核心與眼眸）
  const ghostfireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x14b8a6,
      emissiveIntensity: 3.0,
      roughness: 0.14,
      metalness: 0.22,
      flatShading: true,
    })
  );
  // 冥青胸骨靈能脈絡材質
  const ribGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 2.15,
      roughness: 0.2,
      metalness: 0.3,
      flatShading: true,
    })
  );
  // 紫焰符文結晶材質（武器刃鋒與肩甲刺）
  const violetFireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 2.55,
      roughness: 0.15,
      metalness: 0.28,
      flatShading: true,
    })
  );

  // =========================================================================
  // 1) 下半身骨盆與雙腿（厚重石骨騎士戰靴）
  // =========================================================================
  const pelvis = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.35, 0.36, 7)),
    darkStoneArmorMat
  );
  pelvis.position.set(0, 1.06, 0);
  pelvis.castShadow = true;
  bodyRig.add(pelvis);

  const beltPlate = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.14, 0)),
    ghostfireMat
  );
  beltPlate.position.set(0, 1.1, 0.38);
  beltPlate.scale.set(1.15, 0.9, 0.55);
  bodyRig.add(beltPlate);

  const legPivots: THREE.Group[] = [];
  const upperLegGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.52, 6));
  const kneeGuardGeo = trackGeo(new THREE.OctahedronGeometry(0.15, 0));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.22, 0.52, 6));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.46));

  for (let side = -1; side <= 1; side += 2) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.28, 1.0, 0);

    const thigh = new THREE.Mesh(upperLegGeo, weatheredBoneMat);
    thigh.position.set(0, -0.25, 0);
    thigh.castShadow = true;
    legPivot.add(thigh);

    const kneeGuard = new THREE.Mesh(kneeGuardGeo, darkStoneArmorMat);
    kneeGuard.position.set(0, -0.46, 0.14);
    kneeGuard.scale.set(0.95, 1.15, 0.72);
    legPivot.add(kneeGuard);

    const shin = new THREE.Mesh(shinGeo, darkStoneArmorMat);
    shin.position.set(0, -0.7, 0.02);
    shin.castShadow = true;
    legPivot.add(shin);

    const foot = new THREE.Mesh(footGeo, weatheredBoneMat);
    foot.position.set(0, -0.92, 0.08);
    foot.castShadow = true;
    legPivot.add(foot);

    bodyRig.add(legPivot);
    legPivots.push(legPivot);
  }

  // =========================================================================
  // 2) 巨像上半身軀幹、幽冥魂火胸腔與可碎裂冥甲
  // =========================================================================
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.24, 0);
  bodyRig.add(torsoPivot);

  const spineColumn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.92, 7)),
    weatheredBoneMat
  );
  spineColumn.position.set(0, 0.44, -0.06);
  spineColumn.castShadow = true;
  torsoPivot.add(spineColumn);

  // 胸腔內燃燒的幽冥青焰魂火核（附帶雙符文光環）
  const eclipseCoreMesh = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
    ghostfireMat
  );
  eclipseCoreMesh.position.set(0, 0.56, 0.14);
  torsoPivot.add(eclipseCoreMesh);

  const exposedCoreMesh = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.32, 0)),
    violetFireMat
  );
  exposedCoreMesh.position.set(0, 0.56, 0.16);
  exposedCoreMesh.visible = false;
  torsoPivot.add(exposedCoreMesh);

  const coreOrbitRingA = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.46, 0.028, 6, 28)),
    ribGlowMat
  );
  coreOrbitRingA.position.set(0, 0.56, 0.14);
  coreOrbitRingA.rotation.x = Math.PI * 0.25;
  torsoPivot.add(coreOrbitRingA);

  const coreOrbitRingB = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.56, 0.024, 6, 28)),
    violetFireMat
  );
  coreOrbitRingB.position.set(0, 0.56, 0.14);
  coreOrbitRingB.rotation.y = Math.PI * 0.35;
  torsoPivot.add(coreOrbitRingB);

  const coreLight = new THREE.PointLight(0x2dd4bf, 2.35, 9.2, 1.6);
  coreLight.position.set(0, 0.65, 0.45);
  torsoPivot.add(coreLight);

  // 環抱幽冥核心的巨型骸骨肋籠
  for (let r = 0; r < 3; r++) {
    const ry = 0.34 + r * 0.19;
    const ribRadius = 0.42 + (r === 1 ? 0.08 : r === 2 ? 0.03 : -0.04);
    for (let side = -1; side <= 1; side += 2) {
      const rib = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(ribRadius, 0.056, 6, 10, Math.PI * 0.72)),
        weatheredBoneMat
      );
      rib.position.set(side * 0.04, ry, 0.04);
      rib.rotation.x = Math.PI * 0.5 + 0.12;
      rib.rotation.z = side > 0 ? -0.35 : Math.PI + 0.35;
      rib.castShadow = true;
      torsoPivot.add(rib);
    }
  }

  // 背脊大型骨刺與冥火晶簇
  for (let b = 0; b < 4; b++) {
    const dorsalSpike = new THREE.Mesh(
      trackGeo(createHexCrystalGeometry(0.068 - b * 0.008, 0.38 - b * 0.04)),
      b % 2 === 0 ? violetFireMat : ghostfireMat
    );
    dorsalSpike.position.set(0, 0.86 - b * 0.2, -0.3 - b * 0.02);
    dorsalSpike.rotation.x = -0.85;
    torsoPivot.add(dorsalSpike);
  }

  // 可碎裂胸肩骨甲片（部位碎甲破壞時飛散隱藏，露出內部暴走幽冥核心）
  const ghostfireArmorPieces: THREE.Object3D[] = [];
  const chestBreastplate = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.46, 0.36, 0.42, 6, 1, false, -0.85, 1.7)),
    darkStoneArmorMat
  );
  chestBreastplate.position.set(0, 0.6, 0.14);
  chestBreastplate.castShadow = true;
  torsoPivot.add(chestBreastplate);
  ghostfireArmorPieces.push(chestBreastplate);

  const chestRuneCross = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.13, 0)),
    ribGlowMat
  );
  chestRuneCross.position.set(0, 0.62, 0.56);
  chestRuneCross.scale.set(0.9, 1.45, 0.45);
  torsoPivot.add(chestRuneCross);
  ghostfireArmorPieces.push(chestRuneCross);

  // =========================================================================
  // 3) 巨角骷髏頭盔與雙肩浮游骨鎧肩甲
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.06, 0.08);
  torsoPivot.add(headPivot);

  const skullCranium = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.28, 0)),
    weatheredBoneMat
  );
  skullCranium.scale.set(1.0, 1.08, 1.12);
  skullCranium.castShadow = true;
  headPivot.add(skullCranium);

  const skullJaw = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.14, 0.24)),
    darkStoneArmorMat
  );
  skullJaw.position.set(0, -0.18, 0.12);
  headPivot.add(skullJaw);

  const helmCrest = new THREE.Mesh(
    trackGeo(createHexCrystalGeometry(0.058, 0.32)),
    violetFireMat
  );
  helmCrest.position.set(0, 0.24, 0.08);
  helmCrest.rotation.x = 0.24;
  headPivot.add(helmCrest);

  const eyeGeo = trackGeo(new THREE.OctahedronGeometry(0.052, 0));
  const hornGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.48, 6));
  for (let side = -1; side <= 1; side += 2) {
    const eye = new THREE.Mesh(eyeGeo, ghostfireMat);
    eye.scale.set(1.35, 0.58, 0.6);
    eye.position.set(side * 0.11, 0.02, 0.24);
    eye.rotation.z = side * -0.22;
    headPivot.add(eye);

    const horn = new THREE.Mesh(hornGeo, weatheredBoneMat);
    horn.position.set(side * 0.25, 0.22, -0.02);
    horn.rotation.set(-0.18, 0, side * -0.58);
    horn.castShadow = true;
    headPivot.add(horn);

    const hornTip = new THREE.Mesh(
      trackGeo(createHexCrystalGeometry(0.038, 0.22)),
      ghostfireMat
    );
    hornTip.position.set(side * 0.37, 0.41, -0.06);
    hornTip.rotation.set(-0.18, 0, side * -0.58);
    headPivot.add(hornTip);
  }

  // 雙肩浮游幽冥骨甲（同步隨呼吸上下懸浮，碎甲時隱藏）
  const floatingPauldrons: THREE.Group[] = [];
  for (let side = -1; side <= 1; side += 2) {
    const pauldronGroup = new THREE.Group();
    pauldronGroup.position.set(side * 0.66, 1.54, 0);

    const plate = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.28, 0)),
      darkStoneArmorMat
    );
    plate.scale.set(1.18, 0.78, 1.08);
    plate.rotation.z = side * -0.28;
    plate.castShadow = true;
    pauldronGroup.add(plate);

    for (let s = 0; s < 2; s++) {
      const spike = new THREE.Mesh(
        trackGeo(createHexCrystalGeometry(0.052, 0.32 - s * 0.07)),
        s === 0 ? ghostfireMat : violetFireMat
      );
      spike.position.set(side * (0.06 + s * 0.12), 0.2 + s * 0.04, -s * 0.08);
      spike.rotation.z = side * (-0.36 - s * 0.25);
      pauldronGroup.add(spike);
    }

    bodyRig.add(pauldronGroup);
    floatingPauldrons.push(pauldronGroup);
    ghostfireArmorPieces.push(pauldronGroup);
  }

  // =========================================================================
  // 4) 雙臂與巨型冥界戰斧／魂火骨錘武器
  // =========================================================================
  const armPivotR = new THREE.Group();
  armPivotR.position.set(-0.56, 0.84, 0);
  torsoPivot.add(armPivotR);

  const armPivotL = new THREE.Group();
  armPivotL.position.set(0.56, 0.84, 0);
  torsoPivot.add(armPivotL);

  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.12, 0.48, 6));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.18, 0.5, 6));

  for (const [side, armPivot] of [
    [-1, armPivotR] as const,
    [1, armPivotL] as const,
  ]) {
    const upper = new THREE.Mesh(upperArmGeo, weatheredBoneMat);
    upper.position.set(0, -0.22, 0);
    upper.castShadow = true;
    armPivot.add(upper);

    const elbow = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.15, 0)),
      darkStoneArmorMat
    );
    elbow.position.set(0, -0.45, 0);
    armPivot.add(elbow);

    const forearm = new THREE.Mesh(forearmGeo, darkStoneArmorMat);
    forearm.position.set(0, -0.68, 0.06);
    forearm.rotation.x = -0.25;
    forearm.castShadow = true;
    armPivot.add(forearm);

    if (side > 0) {
      // 左腕裝備幽冥重盾護臂（碎甲時一同飛散）
      const buckler = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.32, 0.26, 0.1, 6)),
        darkStoneArmorMat
      );
      buckler.rotation.z = Math.PI * 0.5;
      buckler.position.set(0.18, -0.68, 0.12);
      armPivot.add(buckler);
      ghostfireArmorPieces.push(buckler);
    }
  }

  // 右手冥界雙刃戰斧／魂火骨錘
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, -0.92, 0.18);
  weaponGroup.rotation.x = Math.PI * 0.45;
  armPivotR.add(weaponGroup);

  const shaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.068, 2.25, 6)),
    weatheredBoneMat
  );
  shaft.position.set(0, 0.45, 0);
  shaft.castShadow = true;
  weaponGroup.add(shaft);

  const maceHead = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.28, 0)),
    darkStoneArmorMat
  );
  maceHead.position.set(0, 1.32, 0);
  maceHead.scale.set(0.92, 1.25, 1.35);
  maceHead.castShadow = true;
  weaponGroup.add(maceHead);

  const axeEdgeGeo = trackGeo(new THREE.ConeGeometry(0.26, 0.72, 4));
  const axeEdgeFwd = new THREE.Mesh(axeEdgeGeo, violetFireMat);
  axeEdgeFwd.position.set(0, 1.32, 0.42);
  axeEdgeFwd.rotation.x = Math.PI * 0.5;
  axeEdgeFwd.scale.set(0.45, 1.0, 1.2);
  weaponGroup.add(axeEdgeFwd);

  const axeEdgeBack = new THREE.Mesh(axeEdgeGeo, ghostfireMat);
  axeEdgeBack.position.set(0, 1.32, -0.38);
  axeEdgeBack.rotation.x = -Math.PI * 0.5;
  axeEdgeBack.scale.set(0.45, 0.88, 1.1);
  weaponGroup.add(axeEdgeBack);

  const tipCrystal = new THREE.Mesh(
    trackGeo(createHexCrystalGeometry(0.095, 0.44)),
    ghostfireMat
  );
  tipCrystal.position.set(0, 1.78, 0);
  weaponGroup.add(tipCrystal);

  // =========================================================================
  // 5) 巨型骸骨戰尾（支援走位後方切斷「斷尾」與截斷骨樁外觀）
  // =========================================================================
  const tailBasePivot = new THREE.Group();
  tailBasePivot.position.set(0, 0.12, -0.28);
  tailBasePivot.rotation.x = -0.18;
  torsoPivot.add(tailBasePivot);

  const tailSeg1 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.25, 0.58, 7)),
    weatheredBoneMat
  );
  tailSeg1.rotation.x = Math.PI * 0.5;
  tailSeg1.position.set(0, 0, -0.28);
  tailSeg1.castShadow = true;
  tailBasePivot.add(tailSeg1);

  const tailStumpCap = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.19, 0)),
    ghostfireMat
  );
  tailStumpCap.position.set(0, 0, -0.58);
  tailStumpCap.scale.set(1, 0.9, 0.52);
  tailStumpCap.visible = false;
  tailBasePivot.add(tailStumpCap);

  const tailMidPivot = new THREE.Group();
  tailMidPivot.position.set(0, 0, -0.56);
  tailBasePivot.add(tailMidPivot);

  const tailSeverGroup = new THREE.Group();
  tailMidPivot.add(tailSeverGroup);

  const tailSeg2 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.12, 0.18, 0.62, 7)),
    darkStoneArmorMat
  );
  tailSeg2.rotation.x = Math.PI * 0.5;
  tailSeg2.position.set(0, 0, -0.3);
  tailSeg2.castShadow = true;
  tailSeverGroup.add(tailSeg2);

  const tailTipFlail = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.24, 0)),
    weatheredBoneMat
  );
  tailTipFlail.position.set(0, 0.02, -0.72);
  tailTipFlail.scale.set(1.15, 0.85, 1.3);
  tailTipFlail.castShadow = true;
  tailSeverGroup.add(tailTipFlail);

  const tailTipCrystal = new THREE.Mesh(
    trackGeo(createHexCrystalGeometry(0.08, 0.42)),
    violetFireMat
  );
  tailTipCrystal.rotation.x = -Math.PI * 0.46;
  tailTipCrystal.position.set(0, 0.06, -0.94);
  tailSeverGroup.add(tailTipCrystal);

  function setPartBreakVisual(kind: 'sever' | 'shatter', broken: boolean): void {
    if (kind === 'sever') {
      tailSeverGroup.visible = !broken;
      tailStumpCap.visible = broken;
      tailBasePivot.scale.set(broken ? 0.92 : 1, broken ? 0.92 : 1, broken ? 0.58 : 1);
    } else {
      for (let i = 0; i < ghostfireArmorPieces.length; i++) {
        ghostfireArmorPieces[i].visible = !broken;
      }
      exposedCoreMesh.visible = broken;
    }
  }

  function resetPartBreakVisuals(): void {
    setPartBreakVisual('sever', false);
    setPartBreakVisual('shatter', false);
  }

  return {
    obsidianMat: weatheredBoneMat,
    goldTrimMat: darkStoneArmorMat,
    chestArmorMat: ribGlowMat,
    eclipseCoreMat: ghostfireMat,
    axeEdgeCrystalMat: violetFireMat,
    coreLight,
    torsoPivot,
    headPivot,
    legPivots,
    floatingPauldrons,
    eclipseCoreMesh,
    coreOrbitRingA,
    coreOrbitRingB,
    armPivotR,
    armPivotL,
    weaponGroup,
    tailBasePivot,
    tailMidPivot,
    tailSeverGroup,
    tailStumpCap,
    ghostfireArmorPieces,
    exposedCoreMesh,
    baseArmorEmissiveHex: 0x090612,
    baseArmorEmissiveIntensity: 0.14,
    baseAccentEmissiveHex: 0x110a24,
    baseAccentEmissiveIntensity: 0.2,
    coreBaseIntensity: 2.6,
    getTailWorldPos: (out: THREE.Vector3) => tailMidPivot.getWorldPosition(out),
    getChestWorldPos: (out: THREE.Vector3) => chestBreastplate.getWorldPosition(out),
    setPartBreakVisual,
    resetPartBreakVisuals,
  };
}
