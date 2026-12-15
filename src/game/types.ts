import type * as THREE from 'three';

export type DistrictId =
  | 'gamla_stan'
  | 'norrmalm'
  | 'sodermalm'
  | 'harbour'
  | 'archipelago'
  | 'full_shift';

export type MailType = 'letter' | 'package';

export type VehicleType = 'foot' | 'bike' | 'truck' | 'boat';

export type QualityPreset = 'low' | 'ultra';

export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface IslandPolygon {
  id: string;
  name: string;
  y: number;
  surface: 'cobble' | 'asphalt' | 'park' | 'harbour' | 'forest' | 'island';
  /** Clockwise/CCW 2D shoreline vertices [x, z] projected from Stockholm map coordinates */
  polygon: Array<[number, number]>;
}

export interface RoadSpline {
  id: string;
  name: string;
  width: number;
  surface: 'cobble' | 'asphalt' | 'gravel';
  dashed: boolean;
  points: Array<[number, number]>;
}

export interface BridgeSpec extends Rect2D {
  id: string;
  name: string;
  axis: 'x' | 'z';
  baseY: number;
  archHeight: number;
  style: 'stone' | 'steel' | 'wood';
}

export interface TunnelSpec extends Rect2D {
  id: string;
  name: string;
  axis: 'x' | 'z';
  roadY: number;
  roofY: number;
  clearanceH: number;
}

export interface DockZone extends Rect2D {
  id: string;
  name: string;
  dockY: number;
  boatSpawn: [number, number, number];
  boatHeading: number;
  disembarkPos: [number, number, number];
}

export interface ObstacleBox extends Rect2D {
  id: string;
  maxY?: number;
  allowsVehicle?: boolean;
}

export interface EnterableBuilding {
  id: string;
  name: string;
  brandSubtitle: string;
  kind: 'cafe' | 'cornershop' | 'apartment';
  district: Exclude<DistrictId, 'full_shift'>;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  doorSide: 'N' | 'S' | 'E' | 'W';
  doorPos: [number, number, number];
  interiorBounds: Rect2D;
  upperShell: THREE.Group | null;
  roofLights: THREE.PointLight[];
  canBuyFika?: boolean;
}

export interface DeliveryAddress {
  id: string;
  district: Exclude<DistrictId, 'full_shift'>;
  streetName: string;
  buildingName: string;
  recipient: string;
  mailType: MailType;
  dropPos: [number, number, number];
  isInterior: boolean;
  buildingId?: string;
  hint: string;
}

export interface VehicleState {
  id: string;
  type: Exclude<VehicleType, 'foot'>;
  name: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steerAngle: number;
  group: THREE.Group;
  wheels: THREE.Object3D[];
  beacon?: THREE.Mesh;
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'shift_complete';

export interface DistrictSummary {
  id: DistrictId;
  name: string;
  swedishName: string;
  description: string;
  recommendedVehicle: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  quality: QualityPreset;
  district: DistrictId;
  districtName: string;
  vehicle: VehicleType;
  vehicleLabel: string;
  speedKmh: number;
  isDashing: boolean;
  isStumbling: boolean;
  insideBuildingName: string | null;
  insideBuildingKind: 'cafe' | 'cornershop' | 'apartment' | null;
  insideTunnel: boolean;
  fikaBoostSeconds: number;
  score: number;
  deliveriesDone: number;
  deliveriesTotal: number;
  lettersRemaining: number;
  packagesRemaining: number;
  activeTarget: DeliveryAddress | null;
  targetDistanceM: number;
  targetBearingDeg: number;
  nearbyPrompt: string | null;
  nearbyActionKind: 'deliver' | 'enter_vehicle' | 'exit_vehicle' | 'fika' | null;
  elapsedSeconds: number;
  muted: boolean;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  addresses: Array<{
    id: string;
    streetName: string;
    buildingName: string;
    mailType: MailType;
    isInterior: boolean;
    delivered: boolean;
    x: number;
    z: number;
  }>;
  toastMessage: string | null;
}
