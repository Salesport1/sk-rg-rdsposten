import type {
  BridgeSpec,
  DeliveryAddress,
  DistrictId,
  DistrictSummary,
  DockZone,
  EnterableBuilding,
  IslandPolygon,
  RoadSpline,
  TunnelSpec,
} from './types';

export const WATER_Y = 0.0;
export const LAND_Y = 1.2;

/**
 * Geographic projection helper rooted at Stortorget, Gamla Stan (59.3251° N, 18.0708° E).
 * Used to align Stockholm's islands, waterways, and curving streets to real map topology.
 */
const ORIGIN_LAT = 59.3251;
const ORIGIN_LON = 18.0708;
const MAP_SCALE = 0.16;

export function stockholmLatLonToXZ(lat: number, lon: number): [number, number] {
  const metersPerDegLat = 111132;
  const metersPerDegLon = 111132 * Math.cos((ORIGIN_LAT * Math.PI) / 180);
  const x = (lon - ORIGIN_LON) * metersPerDegLon * MAP_SCALE;
  const z = -(lat - ORIGIN_LAT) * metersPerDegLat * MAP_SCALE;
  return [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
}

export const DISTRICTS: DistrictSummary[] = [
  {
    id: 'gamla_stan',
    name: 'Gamla Stan',
    swedishName: 'Stadsholmen · Old Town',
    description: 'Curving cobblestone lanes, Skeppsbron quay, cafés, and historic apartments.',
    recommendedVehicle: 'Cargo Bike or On Foot',
  },
  {
    id: 'norrmalm',
    name: 'Norrmalm',
    swedishName: 'City & Kungsträdgården',
    description: 'Glass towers along Kungsgatan, flowing avenues, and 7–23 cornershops.',
    recommendedVehicle: 'Postal Truck or Bike',
  },
  {
    id: 'sodermalm',
    name: 'Södermalm',
    swedishName: 'Hornsgatan & Tantolunden',
    description: 'Sweeping waterfront apartments, birch parks, and Pressbyrån-style kiosks.',
    recommendedVehicle: 'Postal Truck or Bike',
  },
  {
    id: 'harbour',
    name: 'Frihamnen',
    swedishName: 'Harbour & Norra Länken',
    description: 'Curving port apron, gantry cranes, underpass tunnel, and pine ridge.',
    recommendedVehicle: 'Postal Truck',
  },
  {
    id: 'archipelago',
    name: 'Skärgården',
    swedishName: 'Fjäderholmarna & Fyrholmen',
    description: 'Pilot the postal boat across Saltsjön to outer cottage piers & lighthouse.',
    recommendedVehicle: 'Postal Boat',
  },
  {
    id: 'full_shift',
    name: 'All Districts',
    swedishName: 'Grand Stockholm Shift',
    description: 'Complete route across every island, flowing boulevard, tunnel, and shop.',
    recommendedVehicle: 'All Vehicles',
  },
];

// Organic Stockholm Island Shorelines (modeled from real Stadsholmen, Norrmalm, Södermalm, Frihamnen & outer skerries)
export const ISLAND_POLYGONS: IslandPolygon[] = [
  {
    id: 'gamla_stan',
    name: 'Gamla Stan (Stadsholmen)',
    y: LAND_Y,
    surface: 'cobble',
    polygon: [
      [-18, -32],
      [14, -32],
      [32, -24],
      [37, -8],
      [36, 12],
      [28, 28],
      [10, 33],
      [-12, 33],
      [-31, 25],
      [-37, 8],
      [-36, -12],
      [-28, -26],
    ],
  },
  {
    id: 'norrmalm',
    name: 'Norrmalm & Strömkajen',
    y: LAND_Y,
    surface: 'asphalt',
    polygon: [
      [-68, -126],
      [16, -132],
      [45, -118],
      [46, -68],
      [38, -50],
      [14, -47],
      [-14, -47],
      [-48, -48],
      [-69, -48],
      [-70, -76],
    ],
  },
  {
    id: 'nw_forest',
    name: 'Kungsholmen & Hagaparken Outskirts',
    y: LAND_Y,
    surface: 'forest',
    polygon: [
      [-115, -122],
      [-68, -126],
      [-68, -74],
      [-92, -72],
      [-116, -86],
      [-120, -106],
    ],
  },
  {
    id: 'sodermalm',
    name: 'Södermalm & Tantolunden',
    y: LAND_Y,
    surface: 'asphalt',
    polygon: [
      [-72, -31],
      [-48, -30],
      [-47, 14],
      [-51, 56],
      [-74, 65],
      [-104, 60],
      [-116, 36],
      [-116, -18],
      [-96, -32],
    ],
  },
  {
    id: 'harbour',
    name: 'Frihamnen & Strandvägen East',
    y: LAND_Y,
    surface: 'harbour',
    polygon: [
      [58, -116],
      [112, -116],
      [129, -92],
      [130, 28],
      [112, 36],
      [70, 35],
      [57, 16],
      [57, -20],
    ],
  },
  {
    id: 'tunnel_hill',
    name: 'Norra Länken Ridge',
    y: LAND_Y,
    surface: 'asphalt',
    polygon: [
      [44, -96],
      [59, -96],
      [59, -70],
      [44, -70],
    ],
  },
  {
    id: 'fjaderholmarna',
    name: 'Fjäderholmarna',
    y: LAND_Y,
    surface: 'island',
    polygon: [
      [160, -24],
      [182, -30],
      [201, -18],
      [204, 2],
      [190, 15],
      [164, 13],
      [158, -4],
    ],
  },
  {
    id: 'fyrholmen',
    name: 'Fyrholmen',
    y: LAND_Y,
    surface: 'island',
    polygon: [
      [94, 72],
      [120, 69],
      [135, 84],
      [133, 106],
      [110, 114],
      [90, 102],
      [89, 84],
    ],
  },
];

// Flowing Stockholm Streets built as smooth Catmull-Rom road ribbons!
export const ROAD_SPLINES: RoadSpline[] = [
  // Gamla Stan: Skeppsbron sweeping waterfront curve & Västerlånggatan S-curve
  {
    id: 'skeppsbron_curve',
    name: 'Skeppsbron & Norrbro',
    width: 7.4,
    surface: 'cobble',
    dashed: false,
    points: [
      [0, -49],
      [2, -32],
      [16, -24],
      [28, -12],
      [30, 4],
      [18, 22],
      [0, 32],
    ],
  },
  {
    id: 'vasterlanggatan',
    name: 'Västerlånggatan & Stortorget',
    width: 6.8,
    surface: 'cobble',
    dashed: false,
    points: [
      [0, -32],
      [-5, -14],
      [0, 3],
      [2, 16],
      [0, 32],
    ],
  },
  {
    id: 'kopmangatan_cross',
    name: 'Köpmangatan & Slussen',
    width: 7.2,
    surface: 'cobble',
    dashed: false,
    points: [
      [-49, 0],
      [-34, 1],
      [-10, 2],
      [10, 1],
      [34, 0],
      [58, 0],
    ],
  },
  // Norrmalm: Flowing Kungsgatan, Sveavägen, Strömkajen
  {
    id: 'sveavagen',
    name: 'Sveavägen',
    width: 8.8,
    surface: 'asphalt',
    dashed: true,
    points: [
      [0, -48],
      [0, -68],
      [-1, -92],
      [2, -124],
    ],
  },
  {
    id: 'kungsgatan',
    name: 'Kungsgatan & Tunnel Approach',
    width: 8.8,
    surface: 'asphalt',
    dashed: true,
    points: [
      [-64, -76],
      [-36, -82],
      [0, -83],
      [32, -83],
      [62, -83],
      [96, -82],
    ],
  },
  {
    id: 'vasterbron_approach',
    name: 'Västerbron Boulevard',
    width: 8.2,
    surface: 'asphalt',
    dashed: true,
    points: [
      [-59, -98],
      [-60, -70],
      [-60, -48],
      [-60, -28],
      [-56, 0],
      [-57, 30],
      [-64, 54],
    ],
  },
  {
    id: 'haga_forest_lane',
    name: 'Hagaparken Forest Road',
    width: 5.8,
    surface: 'gravel',
    dashed: false,
    points: [
      [-62, -82],
      [-76, -86],
      [-92, -92],
      [-106, -98],
    ],
  },
  // Södermalm: Flowing Hornsgatan & Folkungagatan
  {
    id: 'hornsgatan_curve',
    name: 'Hornsgatan & Tantolunden',
    width: 8.0,
    surface: 'asphalt',
    dashed: true,
    points: [
      [-50, 0],
      [-68, -2],
      [-92, -3],
      [-106, 6],
      [-106, 26],
      [-92, 42],
      [-70, 48],
    ],
  },
  // Frihamnen Harbour Crescent
  {
    id: 'frihamnen_crescent',
    name: 'Frihamnsgatan',
    width: 8.6,
    surface: 'asphalt',
    dashed: true,
    points: [
      [58, 0],
      [68, -10],
      [69, -46],
      [68, -82],
      [96, -82],
    ],
  },
  {
    id: 'harbour_quay_road',
    name: 'Frihamnen Container Quay',
    width: 8.2,
    surface: 'asphalt',
    dashed: true,
    points: [
      [68, -4],
      [92, -2],
      [114, 2],
      [127, 13],
    ],
  },
  // Outer islands paths
  {
    id: 'fjaderholmarna_trail',
    name: 'Talluddsvägen',
    width: 4.0,
    surface: 'gravel',
    dashed: false,
    points: [
      [160, -7],
      [172, -10],
      [186, -2],
      [194, 5],
    ],
  },
  {
    id: 'fyrholmen_trail',
    name: 'Fyrvägen',
    width: 4.0,
    surface: 'gravel',
    dashed: false,
    points: [
      [111, 70],
      [112, 84],
      [114, 96],
      [122, 99],
    ],
  },
];

export const BRIDGES: BridgeSpec[] = [
  {
    id: 'norrbro',
    name: 'Norrbro Bridge',
    minX: -7.5,
    maxX: 7.5,
    minZ: -49,
    maxZ: -31,
    axis: 'z',
    baseY: LAND_Y,
    archHeight: 1.4,
    style: 'stone',
  },
  {
    id: 'slussen',
    name: 'Slussen Bridge',
    minX: -49,
    maxX: -35,
    minZ: -7.5,
    maxZ: 7.5,
    axis: 'x',
    baseY: LAND_Y,
    archHeight: 1.15,
    style: 'steel',
  },
  {
    id: 'vasterbron',
    name: 'Västerbron Arch',
    minX: -66.5,
    maxX: -53.5,
    minZ: -49,
    maxZ: -29,
    axis: 'z',
    baseY: LAND_Y,
    archHeight: 2.3,
    style: 'steel',
  },
  {
    id: 'strandvagen',
    name: 'Strandvägen Bridge',
    minX: 35,
    maxX: 59,
    minZ: -7.5,
    maxZ: 7.5,
    axis: 'x',
    baseY: LAND_Y,
    archHeight: 1.55,
    style: 'stone',
  },
];

export const TUNNELS: TunnelSpec[] = [
  {
    id: 'norra_lanken',
    name: 'Norra Länken Tunnel',
    minX: 42,
    maxX: 60,
    minZ: -89,
    maxZ: -77,
    axis: 'x',
    roadY: LAND_Y,
    roofY: 7.4,
    clearanceH: 5.4,
  },
];

export const DOCKS: DockZone[] = [
  {
    id: 'gamla_stan_pier',
    name: 'Skeppsbron Mail Pier',
    minX: -5,
    maxX: 5,
    minZ: 31,
    maxZ: 45,
    dockY: LAND_Y - 0.15,
    boatSpawn: [8, WATER_Y, 44],
    boatHeading: Math.PI * 0.5,
    disembarkPos: [0, LAND_Y - 0.15, 39],
  },
  {
    id: 'harbour_pier',
    name: 'Frihamnen Boat Jetty',
    minX: 128,
    maxX: 141,
    minZ: 8,
    maxZ: 18,
    dockY: LAND_Y - 0.15,
    boatSpawn: [143, WATER_Y, 13],
    boatHeading: Math.PI * 0.5,
    disembarkPos: [135, LAND_Y - 0.15, 13],
  },
  {
    id: 'fjaderholmarna_pier',
    name: 'Fjäderholmarna Jetty',
    minX: 148,
    maxX: 161,
    minZ: -12,
    maxZ: -2,
    dockY: LAND_Y - 0.15,
    boatSpawn: [144, WATER_Y, -7],
    boatHeading: Math.PI * 0.5,
    disembarkPos: [154, LAND_Y - 0.15, -7],
  },
  {
    id: 'fyrholmen_pier',
    name: 'Fyrholmen Landing',
    minX: 106,
    maxX: 116,
    minZ: 58,
    maxZ: 71,
    dockY: LAND_Y - 0.15,
    boatSpawn: [111, WATER_Y, 54],
    boatHeading: 0,
    disembarkPos: [111, LAND_Y - 0.15, 64],
  },
];

export const ENTERABLE_BLUEPRINTS: Omit<EnterableBuilding, 'upperShell' | 'roofLights'>[] = [
  {
    id: 'cafe_kanel',
    name: 'Kafé Kanel',
    brandSubtitle: 'Gamla Stan Bakery & Espresso',
    kind: 'cafe',
    district: 'gamla_stan',
    centerX: 18,
    centerZ: 12,
    width: 12,
    depth: 10,
    doorSide: 'W',
    doorPos: [12, LAND_Y, 12],
    interiorBounds: { minX: 12.6, maxX: 23.4, minZ: 7.6, maxZ: 16.4 },
    canBuyFika: true,
  },
  {
    id: 'stortorget_apt',
    name: 'Stortorget 4',
    brandSubtitle: 'Historic Apartment Lobby',
    kind: 'apartment',
    district: 'gamla_stan',
    centerX: -19,
    centerZ: 12,
    width: 12,
    depth: 11,
    doorSide: 'E',
    doorPos: [-13, LAND_Y, 12],
    interiorBounds: { minX: -24.4, maxX: -13.6, minZ: 7.1, maxZ: 16.9 },
  },
  {
    id: 'kvarterskiosken',
    name: 'Närköp 7–23',
    brandSubtitle: 'Cornershop & Parcel Counter',
    kind: 'cornershop',
    district: 'norrmalm',
    centerX: 22,
    centerZ: -64,
    width: 14,
    depth: 10,
    doorSide: 'S',
    doorPos: [22, LAND_Y, -59],
    interiorBounds: { minX: 15.6, maxX: 28.4, minZ: -68.4, maxZ: -59.6 },
    canBuyFika: true,
  },
  {
    id: 'kungsgatan_apt',
    name: 'Kungsgatan 12',
    brandSubtitle: 'Downtown Residence Lobby',
    kind: 'apartment',
    district: 'norrmalm',
    centerX: -24,
    centerZ: -102,
    width: 13,
    depth: 10,
    doorSide: 'S',
    doorPos: [-24, LAND_Y, -97],
    interiorBounds: { minX: -29.9, maxX: -18.1, minZ: -106.4, maxZ: -97.6 },
  },
  {
    id: 'folkungagatan_apt',
    name: 'Folkungagatan 18',
    brandSubtitle: 'Södermalm Apartment Lobby',
    kind: 'apartment',
    district: 'sodermalm',
    centerX: -66,
    centerZ: 20,
    width: 12,
    depth: 12,
    doorSide: 'E',
    doorPos: [-60, LAND_Y, 20],
    interiorBounds: { minX: -71.4, maxX: -60.6, minZ: 14.6, maxZ: 25.4 },
  },
  {
    id: 'soder_pressbyran',
    name: 'Postkiosk & Kaffe',
    brandSubtitle: 'Pressbyrån-Style Cornershop',
    kind: 'cornershop',
    district: 'sodermalm',
    centerX: -66,
    centerZ: -12,
    width: 12,
    depth: 10,
    doorSide: 'E',
    doorPos: [-60, LAND_Y, -12],
    interiorBounds: { minX: -71.4, maxX: -60.6, minZ: -16.4, maxZ: -7.6 },
    canBuyFika: true,
  },
  {
    id: 'fika_bulle',
    name: 'Fika & Bulle',
    brandSubtitle: 'Parkside Neighbourhood Café',
    kind: 'cafe',
    district: 'sodermalm',
    centerX: -94,
    centerZ: -14,
    width: 12,
    depth: 10,
    doorSide: 'S',
    doorPos: [-94, LAND_Y, -9],
    interiorBounds: { minX: -99.4, maxX: -88.6, minZ: -18.4, maxZ: -9.6 },
    canBuyFika: true,
  },
  {
    id: 'skargardsbageriet',
    name: 'Skärgårdsbageriet',
    brandSubtitle: 'Island Harbour Café',
    kind: 'cafe',
    district: 'archipelago',
    centerX: 112,
    centerZ: 94,
    width: 11,
    depth: 9,
    doorSide: 'N',
    doorPos: [112, LAND_Y, 89.5],
    interiorBounds: { minX: 107.1, maxX: 116.9, minZ: 90.1, maxZ: 97.9 },
    canBuyFika: true,
  },
];

export const ALL_ADDRESSES: DeliveryAddress[] = [
  {
    id: 'gs_1',
    district: 'gamla_stan',
    streetName: 'Köpmangatan 8',
    buildingName: 'Kafé Kanel (Inside Counter)',
    recipient: 'Astrid Lindqvist',
    mailType: 'package',
    dropPos: [20.5, LAND_Y, 12],
    isInterior: true,
    buildingId: 'cafe_kanel',
    hint: 'Walk inside Kafé Kanel from the west cobblestone square',
  },
  {
    id: 'gs_2',
    district: 'gamla_stan',
    streetName: 'Stortorget 4',
    buildingName: 'Stortorget 4 (Apartment Lobby)',
    recipient: 'Henrik Ekström',
    mailType: 'letter',
    dropPos: [-22, LAND_Y, 12],
    isInterior: true,
    buildingId: 'stortorget_apt',
    hint: 'Step inside Stortorget 4 lobby and drop in the brass mailbox wall',
  },
  {
    id: 'gs_3',
    district: 'gamla_stan',
    streetName: 'Storkyrkobrinken 2',
    buildingName: 'Storkyrkan Parish House',
    recipient: 'Klara Berg',
    mailType: 'letter',
    dropPos: [-14, LAND_Y, -9],
    isInterior: false,
    hint: 'Mailbox beside the copper-spired Old Town church',
  },
  {
    id: 'gs_4',
    district: 'gamla_stan',
    streetName: 'Skeppsbron 14',
    buildingName: 'East Quay Townhouse',
    recipient: 'Oskar Sjöberg',
    mailType: 'package',
    dropPos: [23, LAND_Y, -14],
    isInterior: false,
    hint: 'Terracotta townhouse facing the eastern waterfront',
  },
  {
    id: 'nm_1',
    district: 'norrmalm',
    streetName: 'Sergelsgatan 7',
    buildingName: 'Närköp 7–23 (Inside Kiosk)',
    recipient: 'Maja Nyström',
    mailType: 'package',
    dropPos: [22, LAND_Y, -65.5],
    isInterior: true,
    buildingId: 'kvarterskiosken',
    hint: 'Enter the 7–23 Cornershop and deliver to the parcel counter',
  },
  {
    id: 'nm_2',
    district: 'norrmalm',
    streetName: 'Kungsgatan 12',
    buildingName: 'Kungsgatan 12 (Apartment Lobby)',
    recipient: 'Viktor Holm',
    mailType: 'letter',
    dropPos: [-24, LAND_Y, -103.5],
    isInterior: true,
    buildingId: 'kungsgatan_apt',
    hint: 'Walk inside Kungsgatan 12 lobby to the resident mailboxes',
  },
  {
    id: 'nm_3',
    district: 'norrmalm',
    streetName: 'Hötorgstorn 1',
    buildingName: 'Nordic Glass Tower A',
    recipient: 'Svea Tech AB',
    mailType: 'package',
    dropPos: [2, LAND_Y, -104],
    isInterior: false,
    hint: 'Front plaza reception drop outside the central glass tower',
  },
  {
    id: 'nm_4',
    district: 'norrmalm',
    streetName: 'Hagavägen 3',
    buildingName: 'Forest Overlook Cabin',
    recipient: 'Lars Vestergård',
    mailType: 'letter',
    dropPos: [-92, LAND_Y, -96],
    isInterior: false,
    hint: 'Follow Hagaparken road into the forested outskirts',
  },
  {
    id: 'sm_1',
    district: 'sodermalm',
    streetName: 'Folkungagatan 18',
    buildingName: 'Folkungagatan 18 (Apartment Lobby)',
    recipient: 'Freja Åkerman',
    mailType: 'letter',
    dropPos: [-68.5, LAND_Y, 20],
    isInterior: true,
    buildingId: 'folkungagatan_apt',
    hint: 'Walk inside Folkungagatan 18 lobby to the apartment postboxes',
  },
  {
    id: 'sm_2',
    district: 'sodermalm',
    streetName: 'Götgatan 31',
    buildingName: 'Postkiosk & Kaffe (Inside)',
    recipient: 'Nils Forsberg',
    mailType: 'package',
    dropPos: [-68, LAND_Y, -12],
    isInterior: true,
    buildingId: 'soder_pressbyran',
    hint: 'Enter the green-and-yellow Pressbyrån-style kiosk',
  },
  {
    id: 'sm_3',
    district: 'sodermalm',
    streetName: 'Hornsgatan 52',
    buildingName: 'Fika & Bulle (Inside Café)',
    recipient: 'Linnea Ström',
    mailType: 'letter',
    dropPos: [-94, LAND_Y, -15.5],
    isInterior: true,
    buildingId: 'fika_bulle',
    hint: 'Walk inside Fika & Bulle Café near Tantolunden park',
  },
  {
    id: 'sm_4',
    district: 'sodermalm',
    streetName: 'Tantolunden 9',
    buildingName: 'Park Pavilion & Fountain',
    recipient: 'Söder Garden Club',
    mailType: 'package',
    dropPos: [-92, LAND_Y, 38],
    isInterior: false,
    hint: 'Inside Tantolunden park by the birch trees and fountain',
  },
  {
    id: 'hb_1',
    district: 'harbour',
    streetName: 'Frihamnsgatan 4',
    buildingName: 'Harbour Customs Office',
    recipient: 'Kapten Johan Wallin',
    mailType: 'package',
    dropPos: [82, LAND_Y, -12],
    isInterior: false,
    hint: 'Pass through Norra Länken Tunnel or Strandvägen Bridge to the Harbour',
  },
  {
    id: 'hb_2',
    district: 'harbour',
    streetName: 'Kajplats 12',
    buildingName: 'Gantry Crane Terminal',
    recipient: 'Baltic Cargo Logistics',
    mailType: 'package',
    dropPos: [112, LAND_Y, -6],
    isInterior: false,
    hint: 'Beside the weathered red gantry cranes and shipping containers',
  },
  {
    id: 'hb_3',
    district: 'harbour',
    streetName: 'Skogshöjden 2',
    buildingName: 'North Pine Pierhouse',
    recipient: 'Ebba Norén',
    mailType: 'letter',
    dropPos: [94, LAND_Y, -82],
    isInterior: false,
    hint: 'Just east of the Norra Länken Tunnel exit',
  },
  {
    id: 'ar_1',
    district: 'archipelago',
    streetName: 'Talluddsvägen 1',
    buildingName: 'Red Pine Cottage',
    recipient: 'Sven & Ingrid Holm',
    mailType: 'letter',
    dropPos: [173, LAND_Y, -10],
    isInterior: false,
    hint: 'Take the Postal Boat east to Fjäderholmarna Pier and walk ashore',
  },
  {
    id: 'ar_2',
    district: 'archipelago',
    streetName: 'Talluddsvägen 5',
    buildingName: 'Archipelago Boathouse',
    recipient: 'Tove Lind',
    mailType: 'package',
    dropPos: [184, LAND_Y, 4],
    isInterior: false,
    hint: 'Eastern Falu-red cottage on Fjäderholmarna island',
  },
  {
    id: 'ar_3',
    district: 'archipelago',
    streetName: 'Fyrvägen 1',
    buildingName: 'Skärgårdsbageriet & Lighthouse',
    recipient: 'Fyrvaktare Anders',
    mailType: 'package',
    dropPos: [112, LAND_Y, 94.5],
    isInterior: true,
    buildingId: 'skargardsbageriet',
    hint: 'Sail south-east to Fyrholmen island and walk inside the bakery',
  },
];

export function getAddressesForDistrict(district: DistrictId): DeliveryAddress[] {
  if (district === 'full_shift') {
    return ALL_ADDRESSES;
  }
  return ALL_ADDRESSES.filter((a) => a.district === district);
}

export function pointInPolygon(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getGroundInfoAt(
  x: number,
  z: number,
): { onWalkable: boolean; onVehicleRoad: boolean; y: number; inTunnel: boolean } {
  for (const t of TUNNELS) {
    if (x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) {
      return { onWalkable: true, onVehicleRoad: true, y: t.roadY, inTunnel: true };
    }
  }

  for (const b of BRIDGES) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      const span = b.axis === 'z' ? b.maxZ - b.minZ : b.maxX - b.minX;
      const t = b.axis === 'z' ? (z - b.minZ) / span : (x - b.minX) / span;
      const arch = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * b.archHeight;
      return { onWalkable: true, onVehicleRoad: true, y: b.baseY + arch, inTunnel: false };
    }
  }

  for (const d of DOCKS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return { onWalkable: true, onVehicleRoad: false, y: d.dockY, inTunnel: false };
    }
  }

  for (const isl of ISLAND_POLYGONS) {
    if (pointInPolygon(x, z, isl.polygon)) {
      return { onWalkable: true, onVehicleRoad: true, y: isl.y, inTunnel: false };
    }
  }

  return { onWalkable: false, onVehicleRoad: false, y: WATER_Y, inTunnel: false };
}

void stockholmLatLonToXZ;
