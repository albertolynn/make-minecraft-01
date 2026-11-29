// The seven block kinds of Skyroot Isles: their names, colours, and how they behave.
// Face order everywhere in the project is [top, bottom, +x, -x, +z, -z].

export const AIR = 0;
export const MOSS = 1;
export const LOAM = 2;
export const SLATE = 3;
export const SUNWOOD = 4;
export const SUNLEAF = 5;
export const SUNSHARD = 6;
export const SUNSEED = 7;

// Each face is lit differently so a block reads as a solid object without textures.
const FACE_SHADE = [1, 0.5, 0.79, 0.69, 0.9, 0.62];

const rgb = (hex) => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

function define({ id, key, name, short, colors, solid = true, opaque = true, climbable = false, plant = false, emissive = false, swatch }) {
  const faceColors = colors.map((hex, face) => {
    const channel = rgb(hex);
    const shade = FACE_SHADE[face];
    return channel.map((value) => Math.round(value * shade));
  });
  return { id, key, name, short, solid, opaque, climbable, plant, emissive, faceColors, swatch: swatch ?? colors[0] };
}

export const BLOCKS = {
  [AIR]: define({ id: AIR, key: 'air', name: 'Open sky', short: 'Air', colors: ['#ffffff'], solid: false, opaque: false }),
  [MOSS]: define({
    id: MOSS,
    key: 'moss',
    name: 'Moss',
    short: 'Moss',
    colors: ['#7fcf5c', '#4c5a33', '#6c9148', '#618342', '#5c7d3f', '#698c46'],
  }),
  [LOAM]: define({
    id: LOAM,
    key: 'loam',
    name: 'Loam',
    short: 'Loam',
    colors: ['#8a6644', '#5a412c', '#785737', '#6d4f31', '#705134', '#745536'],
  }),
  [SLATE]: define({
    id: SLATE,
    key: 'slate',
    name: 'Slate',
    short: 'Slate',
    colors: ['#93a1ad', '#55606c', '#75828f', '#687582', '#6f7c89', '#63707d'],
  }),
  [SUNWOOD]: define({
    id: SUNWOOD,
    key: 'sunwood',
    name: 'Sunwood trunk',
    short: 'Wood',
    colors: ['#d8af68', '#8b5d31', '#bb8547', '#a7733d', '#b27e43', '#ab773f'],
    climbable: true,
  }),
  [SUNLEAF]: define({
    id: SUNLEAF,
    key: 'sunleaf',
    name: 'Sunleaf',
    short: 'Leaf',
    colors: ['#61c58d', '#2f7354', '#479f73', '#3d8e66', '#41976c', '#3a8862'],
    climbable: true,
    solid: false,
  }),
  [SUNSHARD]: define({
    id: SUNSHARD,
    key: 'sunshard',
    name: 'Sun shard',
    short: 'Shard',
    colors: ['#ffe27a', '#ffcc4d', '#ffd45e', '#ffc747', '#ffdc66', '#ffc950'],
    emissive: true,
  }),
  [SUNSEED]: define({
    id: SUNSEED,
    key: 'sunseed',
    name: 'Sunseed sprout',
    short: 'Seed',
    colors: ['#a7e86a', '#79b54a', '#97da5e', '#8acb56', '#92d75c', '#84c552'],
    solid: false,
    opaque: false,
    plant: true,
  }),
};

export const HOTBAR = [MOSS, LOAM, SLATE, SUNWOOD, SUNLEAF, SUNSEED];

export const START_INVENTORY = {
  [MOSS]: 24,
  [LOAM]: 16,
  [SLATE]: 12,
  [SUNWOOD]: 8,
  [SUNLEAF]: 6,
  [SUNSHARD]: 0,
  [SUNSEED]: 3,
};

export const isOpaque = (id) => BLOCKS[id] !== undefined && BLOCKS[id].opaque;
export const isSolid = (id) => BLOCKS[id] !== undefined && BLOCKS[id].solid;
