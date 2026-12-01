import * as THREE from 'three';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * 將單位長度（沿 Y 軸）的圓柱網格對齊於兩點之間
 */
export function alignLimbCylinder(
  mesh: THREE.Mesh,
  startPos: THREE.Vector3,
  endPos: THREE.Vector3
): void {
  _vec3C.subVectors(endPos, startPos);
  const len = Math.max(0.02, _vec3C.length());
  mesh.position.copy(startPos).addScaledVector(_vec3C, 0.5);
  mesh.scale.y = len;
  mesh.quaternion.setFromUnitVectors(_upAxis, _vec3C.normalize());
}

function createCrescentGeometry(
  innerR: number,
  outerR: number,
  arcAngle: number,
  segments: number
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = -arcAngle * 0.5 + u * arcAngle;
    const taper = Math.sin(u * Math.PI);
    const rIn = THREE.MathUtils.lerp(outerR - 0.06, innerR, taper);
    const rOut = outerR;
    const c = Math.cos(ang);
    const s = Math.sin(ang);

    positions.push(c * rIn, 0, s * rIn);
    positions.push(c * rOut, 0, s * rOut);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export type WeaponType = 'greatsword' | 'twinblades';

export interface RabbitModelRefs {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  footL: THREE.Mesh;
  footR: THREE.Mesh;
  cape: THREE.Mesh;
  weaponPivot: THREE.Group;
  weaponPivotBasePos: THREE.Vector3;
  swordGroup: THREE.Group;
  twinBladeR: THREE.Group;
  twinBladeL: THREE.Group;
  rightShoulderLocal: THREE.Vector3;
  rightArmMesh: THREE.Mesh;
  leftHand: THREE.Mesh;
  leftUpperArm: THREE.Mesh;
  leftForearm: THREE.Mesh;
  leftShoulderLocal: THREE.Vector3;
  leftElbowHint: THREE.Vector3;
  lowerGripAnchor: THREE.Object3D;
  bladeBaseAnchor: THREE.Object3D;
  bladeTipAnchor: THREE.Object3D;
  contactShadow: THREE.Mesh;
  slashPivot: THREE.Group;
  slashVfx: THREE.Mesh;
  slashMat: THREE.MeshBasicMaterial;
  slashCoreMat: THREE.MeshBasicMaterial;
  slamRing: THREE.Mesh;
  slamRingMat: THREE.MeshBasicMaterial;
  setWeaponVisual: (weapon: WeaponType) => void;
  dispose: () => void;
}

/**
 * 純程式碼建構《月蝕之刃：絨毛騎士》兔子角色、黑暗符文大劍、劍氣殘影與重劈衝擊環
 */
export function buildRabbitModel(scene: THREE.Scene): RabbitModelRefs {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // PBR 材質群
  const furMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f5f9,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0a8bc,
      roughness: 0.72,
      metalness: 0.02,
    })
  );
  const cloakMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2d1832,
      roughness: 0.86,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.5,
      metalness: 0.05,
    })
  );

  // 1. 圓滾滾軀幹與暗黑披風
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.4, 20, 16)), furMat);
  torso.scale.set(0.96, 1.12, 0.9);
  torso.position.y = 0.52;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  const collar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.3, 0.42, 0.2, 16, 1, true)),
    cloakMat
  );
  collar.position.y = 0.74;
  collar.castShadow = true;
  bodyPivot.add(collar);

  const cape = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.48, 0.05)), cloakMat);
  cape.position.set(0, 0.52, -0.34);
  cape.rotation.x = 0.26;
  cape.castShadow = true;
  bodyPivot.add(cape);

  // 2. 圓球尾巴
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 14, 12)), furMat);
  tail.position.set(0, 0.34, -0.38);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 3. 雙腳（面向 +Z 時，左腳為 +X、右腳為 -X）
  const footGeo = trackGeo(new THREE.SphereGeometry(0.12, 12, 10));
  const footL = new THREE.Mesh(footGeo, furMat);
  footL.scale.set(0.85, 0.58, 1.38);
  footL.position.set(0.2, 0.07, 0.1);
  footL.castShadow = true;
  bodyPivot.add(footL);

  const footR = new THREE.Mesh(footGeo, furMat);
  footR.scale.set(0.85, 0.58, 1.38);
  footR.position.set(-0.2, 0.07, 0.1);
  footR.castShadow = true;
  bodyPivot.add(footR);

  // 4. 頭部與發光雙眼
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.98, 0.05);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 20, 16)), furMat);
  head.scale.set(1.06, 0.96, 0.98);
  head.castShadow = true;
  headPivot.add(head);

  const muzzle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), furMat);
  muzzle.scale.set(1.25, 0.85, 0.85);
  muzzle.position.set(0, -0.05, 0.28);
  headPivot.add(muzzle);

  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.04, 10, 8)), noseMat);
  nose.position.set(0, -0.02, 0.36);
  headPivot.add(nose);

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.052, 12, 10));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.14, 0.05, 0.27);
  headPivot.add(eyeL);

  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.14, 0.05, 0.27);
  headPivot.add(eyeR);

  // 5. 兩隻長耳朵（含物理慣性樞紐）
  const earOuterGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.088, 0.54, 12));
  const earTipGeo = trackGeo(new THREE.SphereGeometry(0.055, 10, 8));
  const earInnerGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.05, 0.42, 10));

  function makeEar(side: number): THREE.Group {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.15, 0.24, -0.02);

    const outer = new THREE.Mesh(earOuterGeo, furMat);
    outer.position.y = 0.27;
    outer.scale.set(1, 1, 0.68);
    outer.castShadow = true;
    earPivot.add(outer);

    const tip = new THREE.Mesh(earTipGeo, furMat);
    tip.position.y = 0.54;
    tip.scale.set(1, 1, 0.68);
    earPivot.add(tip);

    const inner = new THREE.Mesh(earInnerGeo, innerEarMat);
    inner.position.set(0, 0.26, 0.026);
    inner.scale.set(1, 1, 0.45);
    earPivot.add(inner);

    earPivot.rotation.z = -side * 0.14;
    earPivot.rotation.x = -0.08;
    headPivot.add(earPivot);
    return earPivot;
  }

  const earL = makeEar(1);
  const earR = makeEar(-1);

  // =========================================================================
  // 6. 真實握劍結構：右前方 weaponPivot + (0,0,0) 共置 rightHand 與 swordGroup
  // =========================================================================
  const weaponPivotBasePos = new THREE.Vector3(-0.34, 0.68, 0.40);
  const weaponPivot = new THREE.Group();
  weaponPivot.position.copy(weaponPivotBasePos);
  weaponPivot.rotation.order = 'YXZ';
  bodyPivot.add(weaponPivot);

  // 右手白色圓球：局部座標 (0, 0, 0) 精準位於 weaponPivot 原點
  const rightHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 14, 12)), furMat);
  rightHand.position.set(0, 0, 0);
  rightHand.castShadow = true;
  weaponPivot.add(rightHand);

  // 右手臂（連接身體右肩至 weaponPivot 內的右手中心）
  const armUnitGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.068, 1, 10));
  const rightShoulderLocal = new THREE.Vector3(-0.3, 0.68, 0.1);
  const rightArmMesh = new THREE.Mesh(armUnitGeo, furMat);
  rightArmMesh.castShadow = true;
  alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);
  bodyPivot.add(rightArmMesh);

  // 黑暗符文大劍：與 rightHand 共同放入 weaponPivot 且局部座標為 (0, 0, 0)
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0, 0, 0);
  weaponPivot.add(swordGroup);

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      metalness: 0.9,
      roughness: 0.26,
    })
  );
  const hiltLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1714,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const bladeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x252d3d,
      metalness: 0.94,
      roughness: 0.2,
    })
  );
  const bladeRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.35,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  // 劍柄尾端（Pommel）：僅往下延伸至 y = -0.25，不刺穿身體
  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.046, 0)), darkMetalMat);
  pommel.scale.set(1.05, 1.0, 0.9);
  pommel.position.set(0, -0.204, 0);
  swordGroup.add(pommel);

  // 劍柄（Hilt）：涵蓋 y = -0.17 至 +0.16，中心精準通過 (0, 0, 0)
  const hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.33, 10)),
    hiltLeatherMat
  );
  hilt.position.set(0, -0.005, 0);
  swordGroup.add(hilt);

  // 供左手共握的劍柄下方世界座標錨點 (y = -0.1)
  const lowerGripAnchor = new THREE.Object3D();
  lowerGripAnchor.position.set(0, -0.1, 0);
  swordGroup.add(lowerGripAnchor);

  // 劍鍔／護手（Guard）：位於 y = +0.18
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 0.09)), darkMetalMat);
  guard.position.set(0, 0.18, 0);
  guard.castShadow = true;
  swordGroup.add(guard);

  // 一體成形大劍劍刃與劍尖（從 y = +0.2 連續延伸至 y = +1.6，絕無分離零件）
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.084, 0);
  bladeShape.lineTo(0.084, 0);
  bladeShape.lineTo(0.058, 1.15);
  bladeShape.lineTo(0, 1.39);
  bladeShape.lineTo(-0.058, 1.15);
  bladeShape.closePath();

  const bladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  bladeGeo.translate(0, 0, -0.011);
  const blade = new THREE.Mesh(bladeGeo, bladeSteelMat);
  blade.position.set(0, 0.2, 0);
  blade.castShadow = true;
  swordGroup.add(blade);

  // 劍脊青藍發光符文槽（完全嵌於 y = +0.28 ~ +1.24 劍身內）
  const runeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.96, 0.048)), bladeRuneMat);
  runeStrip.position.set(0, 0.76, 0);
  swordGroup.add(runeStrip);

  // 劍刃世界判定點（根部 y = +0.2 與劍尖 y = +1.6）
  const bladeBaseAnchor = new THREE.Object3D();
  bladeBaseAnchor.position.set(0, 0.2, 0);
  swordGroup.add(bladeBaseAnchor);

  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0, 1.6, 0);
  swordGroup.add(bladeTipAnchor);

  // =========================================================================
  // 7. 左手白色圓球與雙節手臂（精準貼合 swordGroup y = -0.1 形成雙手握持）
  // =========================================================================
  const leftHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.086, 14, 12)), furMat);
  leftHand.position.set(-0.32, 0.67, 0.41);
  leftHand.castShadow = true;
  bodyPivot.add(leftHand);

  const leftUpperArm = new THREE.Mesh(armUnitGeo, furMat);
  leftUpperArm.castShadow = true;
  bodyPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(armUnitGeo, furMat);
  leftForearm.castShadow = true;
  bodyPivot.add(leftForearm);

  const leftShoulderLocal = new THREE.Vector3(0.3, 0.68, 0.14);
  const leftElbowHint = new THREE.Vector3(0.34, 0.56, 0.42);

  // =========================================================================
  // 7.5 第二武器：月光雙刀（Twinblades）— 長度約 0.85，預設隱藏
  // =========================================================================
  const twinBladeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.55,
      roughness: 0.14,
      metalness: 0.2,
    })
  );

  const twinPommelGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  const twinHiltGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.22, 10));

  // 深色金屬翼狀護手幾何體
  const twinGuardShape = new THREE.Shape();
  twinGuardShape.moveTo(-0.12, 0.035);
  twinGuardShape.lineTo(-0.045, 0.0);
  twinGuardShape.lineTo(0.045, 0.0);
  twinGuardShape.lineTo(0.12, 0.035);
  twinGuardShape.lineTo(0.05, 0.055);
  twinGuardShape.lineTo(-0.05, 0.055);
  twinGuardShape.closePath();

  const twinGuardGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinGuardShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  twinGuardGeo.translate(0, 0, -0.016);

  // 短刃深色金屬刀脊（帶弧度尖銳菱形輪廓，總長至 y = +0.85）
  const twinSpineShape = new THREE.Shape();
  twinSpineShape.moveTo(-0.032, 0);
  twinSpineShape.lineTo(0.024, 0);
  twinSpineShape.quadraticCurveTo(0.042, 0.34, 0.022, 0.56);
  twinSpineShape.lineTo(0, 0.72);
  twinSpineShape.lineTo(-0.036, 0.44);
  twinSpineShape.quadraticCurveTo(-0.048, 0.22, -0.032, 0);
  twinSpineShape.closePath();

  const twinSpineGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinSpineShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  twinSpineGeo.translate(0, 0, -0.007);

  // 青藍色發光刃緣（包覆外側弧度至菱形刀尖 y = +0.85）
  const twinEdgeShape = new THREE.Shape();
  twinEdgeShape.moveTo(0.012, 0.01);
  twinEdgeShape.lineTo(0.052, 0.04);
  twinEdgeShape.quadraticCurveTo(0.078, 0.34, 0.042, 0.57);
  twinEdgeShape.lineTo(0, 0.72);
  twinEdgeShape.lineTo(-0.014, 0.55);
  twinEdgeShape.quadraticCurveTo(0.026, 0.32, 0.012, 0.01);
  twinEdgeShape.closePath();

  const twinEdgeGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinEdgeShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
    })
  );
  twinEdgeGeo.translate(0, 0, -0.005);

  const twinCoreGemGeo = trackGeo(new THREE.OctahedronGeometry(0.022, 0));

  function createTwinBlade(isLeftHand: boolean): THREE.Group {
    const dagger = new THREE.Group();
    dagger.position.set(0, 0, 0);
    if (isLeftHand) {
      // 對稱翻轉朝向（繞 Y 軸 180 度保持正向法線與銳利弧度對稱）
      dagger.rotation.y = Math.PI;
    }

    const pommelMesh = new THREE.Mesh(twinPommelGeo, darkMetalMat);
    pommelMesh.position.set(0, -0.14, 0);
    dagger.add(pommelMesh);

    const hiltMesh = new THREE.Mesh(twinHiltGeo, hiltLeatherMat);
    hiltMesh.position.set(0, -0.01, 0);
    dagger.add(hiltMesh);

    const guardMesh = new THREE.Mesh(twinGuardGeo, darkMetalMat);
    guardMesh.position.set(0, 0.095, 0);
    guardMesh.castShadow = true;
    dagger.add(guardMesh);

    const guardGem = new THREE.Mesh(twinCoreGemGeo, twinBladeGlowMat);
    guardGem.scale.set(0.8, 1.3, 1.1);
    guardGem.position.set(0, 0.125, 0);
    dagger.add(guardGem);

    const spineMesh = new THREE.Mesh(twinSpineGeo, bladeSteelMat);
    spineMesh.position.set(0, 0.13, 0);
    spineMesh.castShadow = true;
    dagger.add(spineMesh);

    const glowEdgeMesh = new THREE.Mesh(twinEdgeGeo, twinBladeGlowMat);
    glowEdgeMesh.position.set(0, 0.13, 0);
    dagger.add(glowEdgeMesh);

    dagger.visible = false;
    return dagger;
  }

  // 右手短刃綁定在 weaponPivot (0,0,0)；左手短刃綁定在 leftHand (0,0,0)
  const twinBladeR = createTwinBlade(false);
  weaponPivot.add(twinBladeR);

  const twinBladeL = createTwinBlade(true);
  leftHand.add(twinBladeL);

  function setWeaponVisual(weapon: WeaponType): void {
    const isTwin = weapon === 'twinblades';
    swordGroup.visible = !isTwin;
    twinBladeR.visible = isTwin;
    twinBladeL.visible = isTwin;
  }

  // =========================================================================
  // 8. 跟隨點光源、接觸陰影、半月形青藍劍氣殘影與重劈衝擊環
  // =========================================================================
  const heroLight = new THREE.PointLight(0x5eead4, 2.5, 10.5, 1.7);
  heroLight.position.set(0, 1.4, 0.35);
  root.add(heroLight);

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x020409,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.48, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const slashPivot = new THREE.Group();
  slashPivot.position.set(0, 0.72, 0.24);
  root.add(slashPivot);

  const slashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(0.95, 2.25, Math.PI * 0.95, 28)),
    slashMat
  );
  slashVfx.visible = false;
  slashPivot.add(slashVfx);

  const slashCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashCoreVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(1.65, 2.22, Math.PI * 0.85, 24)),
    slashCoreMat
  );
  slashVfx.add(slashCoreVfx);

  const slamRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slamRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.45, 0.78, 32)),
    slamRingMat
  );
  slamRing.rotation.x = -Math.PI / 2;
  slamRing.position.y = 0.04;
  slamRing.visible = false;
  scene.add(slamRing);

  // 初始待機姿勢（正前傾 + 右側外張，完全懸空不穿模）
  weaponPivot.rotation.set(0.38, -0.22, 0.52);
  root.position.set(0, 0, 4.5);
  root.rotation.y = Math.PI;
  scene.add(root);

  root.updateMatrixWorld(true);
  lowerGripAnchor.getWorldPosition(_vec3A);
  bodyPivot.worldToLocal(_vec3A);
  leftHand.position.copy(_vec3A);
  _vec3B.copy(leftShoulderLocal).lerp(leftHand.position, 0.45).lerp(leftElbowHint, 0.72);
  alignLimbCylinder(leftUpperArm, leftShoulderLocal, _vec3B);
  alignLimbCylinder(leftForearm, _vec3B, leftHand.position);

  function dispose(): void {
    scene.remove(root);
    scene.remove(slamRing);
    for (const geo of disposableGeometries) {
      geo.dispose();
    }
    for (const mat of disposableMaterials) {
      mat.dispose();
    }
  }

  return {
    root,
    bodyPivot,
    headPivot,
    earL,
    earR,
    footL,
    footR,
    cape,
    weaponPivot,
    weaponPivotBasePos,
    swordGroup,
    twinBladeR,
    twinBladeL,
    rightShoulderLocal,
    rightArmMesh,
    leftHand,
    leftUpperArm,
    leftForearm,
    leftShoulderLocal,
    leftElbowHint,
    lowerGripAnchor,
    bladeBaseAnchor,
    bladeTipAnchor,
    contactShadow,
    slashPivot,
    slashVfx,
    slashMat,
    slashCoreMat,
    slamRing,
    slamRingMat,
    setWeaponVisual,
    dispose,
  };
}
