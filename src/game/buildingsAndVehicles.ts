import * as THREE from 'three';
import type { TextureLibrary } from './textures';
import type { EnterableBuilding, ObstacleBox, VehicleState } from './types';
import { DOCKS, ENTERABLE_BLUEPRINTS, LAND_Y, WATER_Y } from './worldData';

export interface CarrierRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  carriedLetter: THREE.Mesh;
  carriedPackage: THREE.Group;
}

export interface WorldActorsResult {
  enterables: EnterableBuilding[];
  obstacles: ObstacleBox[];
  carrier: CarrierRig;
  vehicles: VehicleState[];
  deliveryMarkers: Map<string, THREE.Group>;
}

function addContactShadow(
  parent: THREE.Group,
  textures: TextureLibrary,
  radiusX: number,
  radiusZ: number,
  yOffset = 0.04,
) {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yOffset;
  parent.add(mesh);
}

export function buildCityBuildingsAndVehicles(
  scene: THREE.Scene,
  textures: TextureLibrary,
  isSoftwareGl: boolean,
): WorldActorsResult {
  const obstacles: ObstacleBox[] = [];
  const enterables: EnterableBuilding[] = [];

  // Shared PBR materials calibrated for natural Nordic daylight (no plastic gloss)
  const glassFacadeMat = new THREE.MeshPhysicalMaterial({
    map: textures.glassTower,
    color: 0x9ecae0,
    roughness: 0.16,
    metalness: 0.48,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.35,
  });
  const steelTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.58,
    metalness: 0.78,
  });
  const roofSlateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.86, metalness: 0.08 });
  const copperGreenMat = new THREE.MeshStandardMaterial({
    color: 0x3f8f72,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.62,
    metalness: 0.38,
  });
  const terracottaRoofMat = new THREE.MeshStandardMaterial({ color: 0x9c4829, roughness: 0.84 });
  const whiteTrimMat = new THREE.MeshStandardMaterial({ color: 0xebe8df, roughness: 0.72 });
  const interiorFloorMat = new THREE.MeshStandardMaterial({
    map: textures.interiorFloor,
    roughness: 0.62,
    metalness: 0.04,
  });
  const woodCounterMat = new THREE.MeshStandardMaterial({ color: 0x73492a, roughness: 0.74 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc28516,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.34,
    metalness: 0.86,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  // ------------------------------------------------------------------
  // 1. ENTERABLE BUILDINGS WITH TALL SUNLIT WINDOWS & INTERIORS
  // ------------------------------------------------------------------
  for (const bp of ENTERABLE_BLUEPRINTS) {
    const group = new THREE.Group();
    group.position.set(bp.centerX, LAND_Y, bp.centerZ);

    const w = bp.width;
    const d = bp.depth;
    const wallH = 3.7;
    const wallT = 0.45;
    const doorW = 3.4;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, d - 0.1), interiorFloorMat);
    floor.position.y = 0.04;
    floor.receiveShadow = true;
    group.add(floor);

    const wallColor =
      bp.kind === 'cafe'
        ? 0xecdab6
        : bp.kind === 'cornershop'
          ? 0xe4e8ec
          : bp.district === 'gamla_stan'
            ? 0xdba95c
            : 0xd9d3c7;
    const extWallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.86 });
    const intWallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.88 });

    const addWallBox = (lx: number, lz: number, bw: number, bd: number, bh = wallH, ly = bh / 2) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), [
        extWallMat,
        extWallMat,
        intWallMat,
        intWallMat,
        extWallMat,
        extWallMat,
      ]);
      m.position.set(lx, ly, lz);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };

    const addObstacleLocal = (lx: number, lz: number, bw: number, bd: number, suffix: string) => {
      obstacles.push({
        id: `${bp.id}_${suffix}`,
        minX: bp.centerX + lx - bw / 2,
        maxX: bp.centerX + lx + bw / 2,
        minZ: bp.centerZ + lz - bd / 2,
        maxZ: bp.centerZ + lz + bd / 2,
      });
    };

    // Build wall with doorway OR tall sunlit window bay
    const buildDoorWallSegment = (
      side: 'N' | 'S' | 'E' | 'W',
      isDoorSide: boolean,
    ) => {
      const isNS = side === 'N' || side === 'S';
      const span = isNS ? w : d;
      const fixedCoord =
        side === 'N'
          ? -d / 2 + wallT / 2
          : side === 'S'
            ? d / 2 - wallT / 2
            : side === 'W'
              ? -w / 2 + wallT / 2
              : w / 2 - wallT / 2;

      if (isDoorSide) {
        const wing = (span - doorW) / 2;
        // Left & right side piers + tall window glazing slots flanking door
        if (isNS) {
          addWallBox(-span / 2 + wing / 2, fixedCoord, wing, wallT, 1.0, 0.5);
          addWallBox(-span / 2 + wing / 2, fixedCoord, wing, wallT, 0.75, wallH - 0.375);
          const winL = new THREE.Mesh(new THREE.BoxGeometry(wing - 0.4, wallH - 1.75, 0.08), windowGlassMat);
          winL.position.set(-span / 2 + wing / 2, 1.0 + (wallH - 1.75) / 2, fixedCoord);
          addWallBox(span / 2 - wing / 2, fixedCoord, wing, wallT, 1.0, 0.5);
          addWallBox(span / 2 - wing / 2, fixedCoord, wing, wallT, 0.75, wallH - 0.375);
          const winR = new THREE.Mesh(new THREE.BoxGeometry(wing - 0.4, wallH - 1.75, 0.08), windowGlassMat);
          winR.position.set(span / 2 - wing / 2, 1.0 + (wallH - 1.75) / 2, fixedCoord);
          addWallBox(0, fixedCoord, doorW, wallT, 0.7, wallH - 0.35);
          group.add(winL, winR);
          addObstacleLocal(-span / 2 + wing / 2, fixedCoord, wing, wallT, `${side}1`);
          addObstacleLocal(span / 2 - wing / 2, fixedCoord, wing, wallT, `${side}2`);
        } else {
          addWallBox(fixedCoord, -span / 2 + wing / 2, wallT, wing, 1.0, 0.5);
          addWallBox(fixedCoord, -span / 2 + wing / 2, wallT, wing, 0.75, wallH - 0.375);
          const winL = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH - 1.75, wing - 0.4), windowGlassMat);
          winL.position.set(fixedCoord, 1.0 + (wallH - 1.75) / 2, -span / 2 + wing / 2);
          addWallBox(fixedCoord, span / 2 - wing / 2, wallT, wing, 1.0, 0.5);
          addWallBox(fixedCoord, span / 2 - wing / 2, wallT, wing, 0.75, wallH - 0.375);
          const winR = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH - 1.75, wing - 0.4), windowGlassMat);
          winR.position.set(fixedCoord, 1.0 + (wallH - 1.75) / 2, span / 2 - wing / 2);
          addWallBox(fixedCoord, 0, wallT, doorW, 0.7, wallH - 0.35);
          group.add(winL, winR);
          addObstacleLocal(fixedCoord, -span / 2 + wing / 2, wallT, wing, `${side}1`);
          addObstacleLocal(fixedCoord, span / 2 - wing / 2, wallT, wing, `${side}2`);
        }
      } else {
        // Side/back wall with tall sunlit transom window strip so daylight streams inside!
        if (isNS) {
          addWallBox(0, fixedCoord, span, wallT, 1.4, 0.7);
          addWallBox(0, fixedCoord, span, wallT, 0.65, wallH - 0.325);
          const win = new THREE.Mesh(new THREE.BoxGeometry(span * 0.72, wallH - 2.05, 0.08), windowGlassMat);
          win.position.set(0, 1.4 + (wallH - 2.05) / 2, fixedCoord);
          addWallBox(-span * 0.43, fixedCoord, span * 0.14, wallT, wallH, wallH / 2);
          addWallBox(span * 0.43, fixedCoord, span * 0.14, wallT, wallH, wallH / 2);
          group.add(win);
          addObstacleLocal(0, fixedCoord, span, wallT, side);
        } else {
          addWallBox(fixedCoord, 0, wallT, span, 1.4, 0.7);
          addWallBox(fixedCoord, 0, wallT, span, 0.65, wallH - 0.325);
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH - 2.05, span * 0.72), windowGlassMat);
          win.position.set(fixedCoord, 1.4 + (wallH - 2.05) / 2, 0);
          addWallBox(fixedCoord, -span * 0.43, wallT, span * 0.14, wallH, wallH / 2);
          addWallBox(fixedCoord, span * 0.43, wallT, span * 0.14, wallT > 0 ? wallH : wallH, wallH / 2);
          group.add(win);
          addObstacleLocal(fixedCoord, 0, wallT, span, side);
        }
      }
    };

    buildDoorWallSegment('N', bp.doorSide === 'N');
    buildDoorWallSegment('S', bp.doorSide === 'S');
    buildDoorWallSegment('W', bp.doorSide === 'W');
    buildDoorWallSegment('E', bp.doorSide === 'E');

    // Fascia Signage & Awning over Doorway
    const signTex =
      bp.kind === 'cafe'
        ? textures.cafeSign
        : bp.id === 'kvarterskiosken'
          ? textures.shopSign7Eleven
          : bp.kind === 'cornershop'
            ? textures.shopSignPressbyran
            : textures.apartmentSign;
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.15, 0.25), signMat);
    const awningColor =
      bp.kind === 'cafe' ? 0x7c3410 : bp.kind === 'cornershop' ? 0x0d5e3a : 0x1e293b;
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.2, 1.4),
      new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.78 }),
    );
    const doormat = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.04, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.92 }),
    );

    if (bp.doorSide === 'S') {
      signBoard.position.set(0, 3.85, d / 2 + 0.16);
      awning.position.set(0, 3.05, d / 2 + 0.65);
      doormat.position.set(0, 0.06, d / 2 - 0.1);
    } else if (bp.doorSide === 'N') {
      signBoard.position.set(0, 3.85, -d / 2 - 0.16);
      signBoard.rotation.y = Math.PI;
      awning.position.set(0, 3.05, -d / 2 - 0.65);
      doormat.position.set(0, 0.06, -d / 2 + 0.1);
    } else if (bp.doorSide === 'E') {
      signBoard.position.set(w / 2 + 0.16, 3.85, 0);
      signBoard.rotation.y = Math.PI / 2;
      awning.position.set(w / 2 + 0.65, 3.05, 0);
      awning.rotation.y = Math.PI / 2;
      doormat.position.set(w / 2 - 0.1, 0.06, 0);
      doormat.rotation.y = Math.PI / 2;
    } else {
      signBoard.position.set(-w / 2 - 0.16, 3.85, 0);
      signBoard.rotation.y = -Math.PI / 2;
      awning.position.set(-w / 2 - 0.65, 3.05, 0);
      awning.rotation.y = Math.PI / 2;
      doormat.position.set(-w / 2 + 0.1, 0.06, 0);
      doormat.rotation.y = Math.PI / 2;
    }
    group.add(signBoard, awning, doormat);

    // Interior Props
    const oppSignX = bp.doorSide === 'W' ? 1 : bp.doorSide === 'E' ? -1 : 0;
    const oppSignZ = bp.doorSide === 'N' ? 1 : bp.doorSide === 'S' ? -1 : 0;

    if (bp.kind === 'cafe') {
      const counter = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.05, 1.1), woodCounterMat);
      counter.position.set(oppSignX * (w * 0.24), 0.52, oppSignZ * (d * 0.24));
      if (oppSignX !== 0) counter.rotation.y = Math.PI / 2;
      const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.6), steelTrimMat);
      espresso.position.set(counter.position.x, 1.38, counter.position.z);
      const pastryCase = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.55, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.2, transparent: true, opacity: 0.68 }),
      );
      pastryCase.position.set(
        counter.position.x + (oppSignX === 0 ? 1.1 : 0),
        1.32,
        counter.position.z + (oppSignX !== 0 ? 1.1 : 0),
      );
      group.add(counter, espresso, pastryCase);

      for (const offset of [-1, 1]) {
        const tx = oppSignX === 0 ? offset * 3.2 : -oppSignX * 1.4;
        const tz = oppSignX === 0 ? 1.4 : offset * 2.5;
        const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 14), woodCounterMat);
        tableTop.position.set(tx, 0.78, tz);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.75, 8), steelTrimMat);
        leg.position.set(tx, 0.38, tz);
        group.add(tableTop, leg);
      }
    } else if (bp.kind === 'cornershop') {
      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 1.05, 1.1),
        new THREE.MeshStandardMaterial({ color: 0x0d5e3a, roughness: 0.65 }),
      );
      counter.position.set(oppSignX * (w * 0.22), 0.52, oppSignZ * (d * 0.22));
      if (oppSignX !== 0) counter.rotation.y = Math.PI / 2;
      const register = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.5), steelTrimMat);
      register.position.set(counter.position.x, 1.28, counter.position.z);

      const cooler = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 2.3, 0.8),
        new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.42,
          roughness: 0.25,
        }),
      );
      cooler.position.set(oppSignX === 0 ? -w * 0.32 : oppSignX * 0.5, 1.15, oppSignX === 0 ? 0 : -d * 0.34);
      if (oppSignX === 0) cooler.rotation.y = Math.PI / 2;

      const parcelShelf = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 1.7, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xd9a406, roughness: 0.68 }),
      );
      parcelShelf.position.set(oppSignX === 0 ? w * 0.32 : oppSignX * 0.5, 0.85, oppSignX === 0 ? 0 : d * 0.32);
      if (oppSignX === 0) parcelShelf.rotation.y = Math.PI / 2;

      group.add(counter, register, cooler, parcelShelf);
    } else {
      const mailboxBank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.55), brassMat);
      mailboxBank.position.set(oppSignX * (w * 0.3), 1.15, oppSignZ * (d * 0.3));
      if (oppSignX !== 0) mailboxBank.rotation.y = Math.PI / 2;

      const lobbyBench = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.5, 0.7), woodCounterMat);
      lobbyBench.position.set(oppSignX === 0 ? -w * 0.28 : 0, 0.25, oppSignX === 0 ? 0.5 : -d * 0.28);
      if (oppSignX === 0) lobbyBench.rotation.y = Math.PI / 2;

      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.3, 0.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x8b3112, roughness: 0.82 }),
      );
      pot.position.set(oppSignX === 0 ? w * 0.3 : 0, 0.3, oppSignX === 0 ? 0.5 : d * 0.28);
      const plant = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.65, 1),
        new THREE.MeshStandardMaterial({ color: 0x2f7540, roughness: 0.88 }),
      );
      plant.position.set(pot.position.x, 1.05, pot.position.z);
      group.add(mailboxBank, lobbyBench, pot, plant);
    }

    const interiorLight = new THREE.PointLight(0xffdfb0, 1.5, 16, 1.6);
    interiorLight.position.set(0, 3.0, 0);
    group.add(interiorLight);

    // Upper Shell
    const upperShell = new THREE.Group();
    const upperH = bp.district === 'norrmalm' ? 11.5 : bp.district === 'archipelago' ? 2.4 : 6.8;
    const upperTex =
      bp.district === 'gamla_stan' ? textures.oldTownFacade : textures.residentialFacade;
    const upperMat = new THREE.MeshStandardMaterial({
      color: bp.district === 'archipelago' ? 0x912924 : wallColor,
      map: bp.district === 'archipelago' ? undefined : upperTex,
      roughness: 0.84,
    });
    const upperBox = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, d), upperMat);
    upperBox.position.y = wallH + upperH / 2;
    upperBox.castShadow = true;
    upperBox.receiveShadow = true;
    upperShell.add(upperBox);

    const ceilingCap = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.2, d - 0.1), intWallMat);
    ceilingCap.position.y = wallH + 0.1;
    upperShell.add(ceilingCap);

    const roofGeo = new THREE.ConeGeometry(Math.max(w, d) * 0.72, 2.8, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(
      roofGeo,
      bp.kind === 'cornershop' ? roofSlateMat : terracottaRoofMat,
    );
    roof.position.y = wallH + upperH + 1.4;
    roof.castShadow = true;
    upperShell.add(roof);

    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.8, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x702c14, roughness: 0.9 }),
    );
    chimney.position.set(w * 0.22, wallH + upperH + 1.8, -d * 0.18);
    upperShell.add(chimney);

    addContactShadow(group, textures, w * 0.6, d * 0.6, 0.03);
    group.add(upperShell);
    scene.add(group);

    enterables.push({
      ...bp,
      upperShell,
      roofLights: [interiorLight],
    });
  }

  // ------------------------------------------------------------------
  // 2. SURROUNDING STOCKHOLM LANDMARKS
  // ------------------------------------------------------------------
  const addStaticBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    style: 'tower' | 'oldtown' | 'residential' | 'warehouse' | 'cottage',
    colorHex: number,
  ) => {
    const g = new THREE.Group();
    g.position.set(cx, LAND_Y, cz);

    if (style === 'tower') {
      const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 4.2, d + 1.4), steelTrimMat);
      podium.position.y = 2.1;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassFacadeMat);
      shaft.position.y = 4.2 + h / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 2.6, d * 0.78), steelTrimMat);
      crown.position.y = 4.2 + h + 1.3;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 4.5, 6), steelTrimMat);
      spire.position.y = 4.2 + h + 4.8;
      g.add(podium, shaft, crown, spire);
      obstacles.push({ id: `bld_${cx}_${cz}`, minX: cx - w / 2 - 0.7, maxX: cx + w / 2 + 0.7, minZ: cz - d / 2 - 0.7, maxZ: cz + d / 2 + 0.7 });
    } else if (style === 'oldtown') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: colorHex, map: textures.oldTownFacade, roughness: 0.85 }),
      );
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 2.8, 4), terracottaRoofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h + 1.4;
      const gable = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.65, 1.4, 0.45),
        new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 }),
      );
      gable.position.set(0, h + 0.7, d / 2 - 0.25);
      g.add(body, roof, gable);
      obstacles.push({ id: `bld_${cx}_${cz}`, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    } else if (style === 'cottage') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: 0x8f2929, roughness: 0.88 }),
      );
      body.position.y = h / 2;
      body.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.28, d + 0.2), whiteTrimMat);
      trim.position.y = h - 0.14;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 2.4, 4), roofSlateMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h + 1.2;
      const porch = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 1.4), whiteTrimMat);
      porch.position.set(0, 0.12, d / 2 + 0.7);
      g.add(body, trim, roof, porch);
      obstacles.push({ id: `bld_${cx}_${cz}`, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    } else {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          map: style === 'warehouse' ? undefined : textures.residentialFacade,
          roughnessMap: style === 'warehouse' ? textures.metalScratchedRoughness : undefined,
          roughness: style === 'warehouse' ? 0.78 : 0.86,
          metalness: style === 'warehouse' ? 0.28 : 0.04,
        }),
      );
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3), roofSlateMat);
      roof.position.y = h + 0.25;
      g.add(body, roof);
      obstacles.push({ id: `bld_${cx}_${cz}`, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
    }

    addContactShadow(g, textures, w * 0.58, d * 0.58, 0.03);
    scene.add(g);
  };

  // Gamla Stan colorful townhouses & Storkyrkan Church Spire
  addStaticBuilding(24, -18, 9, 8.5, 9.5, 'oldtown', 0xc97014);
  addStaticBuilding(24, -4, 8.5, 7.5, 8.5, 'oldtown', 0xb34218);
  addStaticBuilding(-24, -16, 10, 9, 10.5, 'oldtown', 0xd6a118);
  addStaticBuilding(-24, 24, 10, 7.5, 9.0, 'oldtown', 0xa64e14);
  addStaticBuilding(18, 25, 10, 7.5, 8.5, 'oldtown', 0xc97014);

  const church = new THREE.Group();
  church.position.set(-15, LAND_Y, -21);
  const cNave = new THREE.Mesh(
    new THREE.BoxGeometry(11, 10, 14),
    new THREE.MeshStandardMaterial({ color: 0xdfd0b2, roughness: 0.85 }),
  );
  cNave.position.y = 5;
  cNave.castShadow = true;
  const cTower = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 17, 5.2),
    new THREE.MeshStandardMaterial({ color: 0xd6bf9a, roughness: 0.84 }),
  );
  cTower.position.set(0, 8.5, 4.5);
  cTower.castShadow = true;
  const cSpire = new THREE.Mesh(new THREE.ConeGeometry(3.2, 11, 8), copperGreenMat);
  cSpire.position.set(0, 22.5, 4.5);
  const cRoof = new THREE.Mesh(new THREE.ConeGeometry(8, 3.2, 4), copperGreenMat);
  cRoof.rotation.y = Math.PI / 4;
  cRoof.position.y = 11.6;
  church.add(cNave, cTower, cSpire, cRoof);
  scene.add(church);
  obstacles.push({ id: 'storkyrkan', minX: -20.6, maxX: -9.4, minZ: -28.2, maxZ: -13.8 });

  // Norrmalm Downtown Glass Towers
  addStaticBuilding(-10, -112, 12, 11, 34, 'tower', 0x3b82f6);
  addStaticBuilding(10, -112, 12, 11, 40, 'tower', 0x3b82f6);
  addStaticBuilding(28, -110, 13, 12, 29, 'tower', 0x3b82f6);
  addStaticBuilding(-44, -110, 13, 12, 26, 'tower', 0x3b82f6);
  addStaticBuilding(28, -92, 11, 10, 22, 'tower', 0x3b82f6);
  addStaticBuilding(-42, -92, 11, 10, 20, 'tower', 0x3b82f6);

  // Central Post Depot
  const depot = new THREE.Group();
  depot.position.set(-32, LAND_Y, -62);
  const depotBody = new THREE.Mesh(
    new THREE.BoxGeometry(16, 5.5, 11),
    new THREE.MeshStandardMaterial({
      color: 0x0b699e,
      roughnessMap: textures.metalScratchedRoughness,
      roughness: 0.72,
      metalness: 0.22,
    }),
  );
  depotBody.position.y = 2.75;
  depotBody.castShadow = true;
  const depotStripe = new THREE.Mesh(
    new THREE.BoxGeometry(16.2, 1.1, 11.2),
    new THREE.MeshStandardMaterial({ color: 0xe6b817, roughness: 0.65 }),
  );
  depotStripe.position.y = 4.6;
  const depotAwning = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 3.2), steelTrimMat);
  depotAwning.position.set(0, 3.4, 6.8);
  depot.add(depotBody, depotStripe, depotAwning);
  scene.add(depot);
  obstacles.push({ id: 'post_depot', minX: -40.2, maxX: -23.8, minZ: -67.6, maxZ: -56.4 });

  // Södermalm Residential Blocks
  addStaticBuilding(-82, 14, 14, 11, 11.5, 'residential', 0xe5ca82);
  addStaticBuilding(-82, -22, 12, 10, 10.0, 'residential', 0xb3c4b5);
  addStaticBuilding(-104, -22, 10, 10, 11.0, 'residential', 0xcf978e);
  addStaticBuilding(-66, 44, 13, 12, 12.5, 'residential', 0xd6c4ae);

  // Frihamnen Harbour Warehouses
  addStaticBuilding(80, -24, 16, 12, 7.5, 'warehouse', 0x8f3314);
  addStaticBuilding(82, 20, 14, 11, 6.5, 'warehouse', 0x475569);
  addStaticBuilding(96, -88, 10, 8, 5.5, 'cottage', 0x8f2929);

  // Outer Cottages
  addStaticBuilding(-92, -104, 8, 7, 3.8, 'cottage', 0x8f2929);
  addStaticBuilding(173, -16, 8, 6.5, 3.6, 'cottage', 0x8f2929);
  addStaticBuilding(186, 4, 8.5, 7, 3.8, 'cottage', 0x8f2929);

  // ------------------------------------------------------------------
  // 3. ARTICULATED PLAYABLE CARRIER RIG (Supports IK knee-bend & ragdoll impact blend)
  // ------------------------------------------------------------------
  const carrierGroup = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.72; // Hip center

  const postBlueMat = new THREE.MeshStandardMaterial({ color: 0x0b5f90, roughness: 0.78 });
  const postYellowMat = new THREE.MeshStandardMaterial({ color: 0xe6b817, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xedc2a4, roughness: 0.74 });
  const darkPantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

  // Torso relative to hip center
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.36), postBlueMat);
  torso.position.y = 0.4;
  torso.castShadow = true;
  const hiVisBand = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.38), postYellowMat);
  hiVisBand.position.y = 0.3;

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.82;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
  head.position.y = 0.18;
  head.castShadow = true;
  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.14, 12), postBlueMat);
  capCrown.position.y = 0.34;
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.24), postYellowMat);
  capVisor.position.set(0, 0.28, 0.2);
  headPivot.add(head, capCrown, capVisor);

  // Satchel
  const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.42), postYellowMat);
  satchel.position.set(-0.36, 0.2, 0);

  // Two-bone articulated Legs (Hip -> Thigh -> Knee -> Shin/Boot) for grounded foot-plant IK
  const makeLeg = (xOff: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.24), darkPantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.22), darkPantsMat);
    shin.position.y = -0.17;
    shin.castShadow = true;
    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.1, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 }),
    );
    boot.position.set(0, -0.31, 0.05);
    knee.add(shin, boot);
    hip.add(thigh, knee);
    return { hip, knee };
  };

  const legL = makeLeg(-0.16);
  const legR = makeLeg(0.16);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.41, 0.7, 0);
  const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.2), postBlueMat);
  leftArmMesh.position.y = -0.28;
  leftArm.add(leftArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.41, 0.7, 0);
  const rightArmMesh = leftArmMesh.clone();
  rightArm.add(rightArmMesh);

  const carriedLetter = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.04, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.65 }),
  );
  carriedLetter.position.set(0.42, 0.24, 0.26);

  const carriedPackage = new THREE.Group();
  const pkgBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.34, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xb68252, roughness: 0.84 }),
  );
  const pkgTape = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.12), postYellowMat);
  pkgTape.position.y = 0.16;
  carriedPackage.add(pkgBox, pkgTape);
  carriedPackage.position.set(0, 0.32, 0.44);

  bodyPivot.add(torso, hiVisBand, headPivot, satchel, legL.hip, legR.hip, leftArm, rightArm, carriedLetter, carriedPackage);
  addContactShadow(carrierGroup, textures, 0.58, 0.58, 0.04);
  carrierGroup.add(bodyPivot);
  scene.add(carrierGroup);

  const carrier: CarrierRig = {
    group: carrierGroup,
    bodyPivot,
    headPivot,
    leftLeg: legL.hip,
    rightLeg: legR.hip,
    leftKnee: legL.knee,
    rightKnee: legR.knee,
    leftArm,
    rightArm,
    carriedLetter,
    carriedPackage,
  };

  // ------------------------------------------------------------------
  // 4. POSTAL VEHICLES (Weathered Scratched Metal + Contact Shadows)
  // ------------------------------------------------------------------
  const vehicles: VehicleState[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.92 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.35,
    metalness: 0.88,
  });
  const truckPaintMat = new THREE.MeshStandardMaterial({
    color: 0xe6b817,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.58,
    metalness: 0.18,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.5,
  });

  const spawnCargoBike = (id: string, x: number, z: number, heading: number) => {
    const g = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const wheelGeo = new THREE.TorusGeometry(0.38, 0.09, 8, 18);
    wheelGeo.rotateY(Math.PI / 2);

    const wBack = new THREE.Mesh(wheelGeo, tireMat);
    wBack.position.set(0, 0.42, -0.82);
    const wFL = new THREE.Mesh(wheelGeo, tireMat);
    wFL.position.set(-0.56, 0.42, 0.65);
    const wFR = new THREE.Mesh(wheelGeo, tireMat);
    wFR.position.set(0.56, 0.42, 0.65);
    wheels.push(wBack, wFL, wFR);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.6), postBlueMat);
    frame.position.set(0, 0.55, -0.1);
    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.68, 0.92), truckPaintMat);
    cargoBox.position.set(0, 0.92, 0.62);
    cargoBox.castShadow = true;
    const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), chromeMat);
    seatPost.position.set(0, 0.9, -0.52);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.34), tireMat);
    saddle.position.set(0, 1.22, -0.55);
    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.08), chromeMat);
    handlebar.position.set(0, 1.32, 0.18);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), headlightMat);
    lamp.position.set(0, 1.15, 1.1);

    addContactShadow(g, textures, 1.1, 1.4, 0.04);
    g.add(wBack, wFL, wFR, frame, cargoBox, seatPost, saddle, handlebar, lamp);
    g.position.set(x, LAND_Y, z);
    g.rotation.y = heading;
    scene.add(g);

    vehicles.push({
      id,
      type: 'bike',
      name: 'Postcykel Cargo Bike',
      x,
      y: LAND_Y,
      z,
      heading,
      speed: 0,
      steerAngle: 0,
      group: g,
      wheels,
    });
  };

  const spawnPostalTruck = (id: string, x: number, z: number, heading: number) => {
    const g = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const wGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 16);
    wGeo.rotateZ(Math.PI / 2);

    const wPos: Array<[number, number]> = [
      [-1.12, 1.35],
      [1.12, 1.35],
      [-1.12, -1.35],
      [1.12, -1.35],
    ];
    for (const [wx, wz] of wPos) {
      const w = new THREE.Mesh(wGeo, tireMat);
      w.position.set(wx, 0.46, wz);
      w.castShadow = true;
      g.add(w);
      wheels.push(w);
    }

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 4.6), steelTrimMat);
    chassis.position.set(0, 0.55, 0);
    const cargoBody = new THREE.Mesh(new THREE.BoxGeometry(2.24, 1.95, 3.0), truckPaintMat);
    cargoBody.position.set(0, 1.65, -0.75);
    cargoBody.castShadow = true;
    cargoBody.receiveShadow = true;
    const blueBand = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.34, 3.04), postBlueMat);
    blueBand.position.set(0, 1.3, -0.75);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.65, 1.45), truckPaintMat);
    cab.position.set(0, 1.5, 1.45);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.72, 0.14),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, roughness: 0.12, metalness: 0.2, clearcoat: 0.8 }),
    );
    windshield.position.set(0, 1.82, 2.15);
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.1), headlightMat);
    hlL.position.set(-0.75, 0.92, 2.2);
    const hlR = hlL.clone();
    hlR.position.x = 0.75;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 1.0 }),
    );
    beacon.position.set(0, 2.45, 1.45);

    addContactShadow(g, textures, 1.65, 2.8, 0.04);
    g.add(chassis, cargoBody, blueBand, cab, windshield, hlL, hlR, beacon);
    g.position.set(x, LAND_Y, z);
    g.rotation.y = heading;
    scene.add(g);

    vehicles.push({
      id,
      type: 'truck',
      name: 'Postbil Delivery Van',
      x,
      y: LAND_Y,
      z,
      heading,
      speed: 0,
      steerAngle: 0,
      group: g,
      wheels,
      beacon,
    });
  };

  const spawnMailBoat = (id: string, x: number, z: number, heading: number) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 6.2), postBlueMat);
    hull.position.set(0, 0.35, 0);
    hull.castShadow = true;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.2, 4), postBlueMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.38, 4.1);
    const gunwale = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.2, 6.3), truckPaintMat);
    gunwale.position.set(0, 0.85, 0);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.12, 5.8),
      new THREE.MeshStandardMaterial({ map: textures.woodDeck, roughness: 0.88 }),
    );
    deck.position.set(0, 0.86, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.55, 2.5), whiteTrimMat);
    cabin.position.set(0, 1.65, 0.45);
    cabin.castShadow = true;
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.2, 2.7), truckPaintMat);
    cabinRoof.position.set(0, 2.45, 0.45);
    const cabinWin = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.65, 2.56),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.16, metalness: 0.4 }),
    );
    cabinWin.position.set(0, 1.85, 0.45);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.6, 8), chromeMat);
    mast.position.set(0, 3.2, 0.2);
    const cargoCrate = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.8, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xb68252, roughness: 0.85 }),
    );
    cargoCrate.position.set(0, 1.25, -1.8);

    g.add(hull, bow, gunwale, deck, cabin, cabinRoof, cabinWin, mast, cargoCrate);
    g.position.set(x, WATER_Y, z);
    g.rotation.y = heading;
    scene.add(g);

    vehicles.push({
      id,
      type: 'boat',
      name: 'Skärgårdspost Mail Boat',
      x,
      y: WATER_Y,
      z,
      heading,
      speed: 0,
      steerAngle: 0,
      group: g,
      wheels: [],
    });
  };

  spawnCargoBike('bike_gamla', 5, 16, 0);
  spawnCargoBike('bike_depot', -21, -60, 0);
  spawnCargoBike('bike_soder', -53, 8, Math.PI);

  spawnPostalTruck('truck_depot', -14, -64, Math.PI * 0.5);
  spawnPostalTruck('truck_soder', -54, -22, 0);
  spawnPostalTruck('truck_harbour', 74, -4, Math.PI * 0.5);

  const dockGS = DOCKS[0];
  spawnMailBoat('boat_gamla', dockGS.boatSpawn[0], dockGS.boatSpawn[2], dockGS.boatHeading);
  const dockHarbour = DOCKS[1];
  spawnMailBoat('boat_harbour', dockHarbour.boatSpawn[0], dockHarbour.boatSpawn[2], dockHarbour.boatHeading);

  void isSoftwareGl;
  return {
    enterables,
    obstacles,
    carrier,
    vehicles,
    deliveryMarkers: new Map<string, THREE.Group>(),
  };
}
