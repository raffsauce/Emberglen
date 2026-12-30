// Colours, outfits and per-frame pose tables for the hero rig.
// Frames per view: 0 idle, 1-4 walk (contact, passing, contact, passing),
// 5-8 attack (windup, swing, strike, recover), 9 cast.

export const OUT = [26, 18, 30];
export const SKIN = [246, 206, 168];
export const SKIN_SH = [212, 152, 116];
export const EYE = [40, 28, 44];
export const WHITE = [255, 255, 255];
export const MOUTH = [156, 82, 70];
export const BLUSH = [240, 160, 140];
// Hair sheets are drawn in grey values and tinted with the hair colour in game
// (modulate multiplies, so white becomes the hair colour and the dark rim stays dark).
export const HAIR = { hi: [255, 255, 255], bd: [200, 200, 200], sh: [136, 136, 136], out: [22, 16, 26] };

export const FRAMES = ['idle', 'walk0', 'walk1', 'walk2', 'walk3', 'atk0', 'atk1', 'atk2', 'atk3', 'cast'];
export const NFRAMES = FRAMES.length;

// ------------------------------------------------------------------ outfits

const robeSkirt = (to, flare = 4.2) => ({ to, flare, hemTrim: true });

const BASE = {
  cloth2: null, trim: [246, 206, 110], trimDark: [188, 130, 52], belt: null, sash: null,
  sleeves: null, vestTo: 0, skirt: null, plate: false, pads: false, quilt: false,
  buttons: false, stole: false, furCollar: null, scarf: null, tabard: null, tabardTo: 0,
};

export const OUTFITS = {
  // --- classes -------------------------------------------------------------
  warrior: {
    ...BASE, cloth: [198, 72, 58], sleeves: [198, 72, 58], belt: [92, 58, 38], buckle: true,
    pants: [92, 62, 46], boots: [128, 82, 50], skirt: { to: 47, flare: 1.0 },
    vneck: true, cuffs: [246, 206, 110],
  },
  mage: {
    ...BASE, cloth: [74, 104, 204], sleeves: [74, 104, 204], sash: [236, 196, 104],
    pants: [64, 54, 92], boots: [82, 64, 104], skirt: robeSkirt(56, 4.2),
    collarBand: [104, 134, 230], cuffs: [236, 196, 104],
  },
  thief: {
    ...BASE, cloth: [56, 126, 78], cloth2: [64, 64, 82], sleeves: [64, 64, 82],
    belt: [72, 50, 36], buckle: true, trim: [200, 208, 222], trimDark: [128, 138, 158],
    pants: [98, 68, 48], boots: [96, 60, 40], vestTo: 43, scarf: [206, 72, 64],
  },
  priest: {
    ...BASE, cloth: [232, 224, 204], cloth2: [72, 108, 190], sleeves: [232, 224, 204], sash: [72, 108, 190],
    pants: [86, 66, 52], boots: [122, 82, 52], skirt: robeSkirt(58, 4.6),
    stole: true, collarBand: [72, 108, 190], cuffs: [230, 186, 86],
  },
  // --- armour (replaces the whole class outfit) ---------------------------
  armor_leather: {
    ...BASE, cloth: [156, 106, 64], cloth2: [210, 192, 158], sleeves: [210, 192, 158],
    belt: [78, 50, 34], buckle: true, trim: [220, 190, 130], trimDark: [132, 94, 56],
    pants: [92, 66, 46], boots: [112, 72, 44], vestTo: 43, skirt: { to: 46, flare: 0.8 },
  },
  armor_fur: {
    ...BASE, cloth: [134, 102, 72], sleeves: [134, 102, 72], belt: [72, 48, 34],
    trim: [212, 190, 150], trimDark: [150, 124, 90], furCollar: [224, 208, 176],
    pants: [86, 62, 48], boots: [104, 66, 42], skirt: { to: 47, flare: 1.4 },
  },
  armor_padded: {
    ...BASE, cloth: [158, 140, 88], sleeves: [158, 140, 88], belt: [84, 58, 40],
    trim: [112, 96, 58], trimDark: [84, 72, 44], quilt: true,
    pants: [88, 64, 48], boots: [116, 76, 46], skirt: { to: 46, flare: 0.8 },
  },
  armor_plate: {
    ...BASE, cloth: [174, 188, 206], sleeves: [174, 188, 206], plate: true, pads: true,
    belt: [72, 54, 46], trim: [246, 206, 110], trimDark: [188, 130, 52],
    pants: [96, 88, 92], boots: [134, 144, 160], skirt: { to: 46, flare: 0.6 },
    tabard: [178, 62, 56], tabardTo: 51,
  },
  armor_jerkin: {
    ...BASE, cloth: [78, 76, 142], cloth2: [58, 54, 90], sleeves: [78, 76, 142],
    belt: [58, 44, 40], buckle: true, trim: [202, 212, 230], trimDark: [122, 130, 160],
    pants: [62, 58, 84], boots: [72, 60, 84], vestTo: 42, buttons: true, skirt: { to: 47, flare: 0.8 },
  },
  armor_robe: {
    ...BASE, cloth: [112, 82, 176], sleeves: [112, 82, 176], sash: [246, 206, 110],
    pants: [72, 58, 98], boots: [78, 62, 100], skirt: robeSkirt(57, 4.4),
    collarBand: [144, 112, 210], cuffs: [246, 206, 110],
  },
};

// ------------------------------------------------------------------ poses
// Legs: [knee, foot]. Front views use L/R (screen left/right); side uses near/far (camera side).
// m = weapon hand, o = off hand (side: f = far hand), a = weapon angle in degrees (0 = up, + = clockwise).

const HIPF_L = [12.3, 46], HIPF_R = [19.7, 46];
export const HIPF = { L: HIPF_L, R: HIPF_R };
export const HIPS = { near: [15.8, 46], far: [13.6, 46] };
export const SHOULDER_F = { L: [8.4, 30.6], R: [23.0, 30.6] };
export const SHOULDER_S = { near: [18.8, 30.6], far: [12.4, 30.6] };

const iL = [[12.3, 54.6], [12.3, 62.2]], iR = [[19.7, 54.6], [19.7, 62.2]];

const down = {
  idle:  { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [24.6, 42.6], o: [7.4, 42.6], a: 12 },
  walk0: { bob: 1, lean: 0, hem: -0.8, L: [[12.3, 54.9], [12.3, 62.8]], R: [[19.2, 54.0], [17.7, 59.0]], m: [24.6, 43.6], o: [7.4, 41.6], a: 18 },
  walk1: { bob: -1, lean: 0, hem: 0, L: [[12.6, 54.6], [12.8, 62.2]], R: [[19.4, 54.6], [19.2, 62.2]], m: [24.6, 42.1], o: [7.4, 42.1], a: 12 },
  walk2: { bob: 1, lean: 0, hem: 0.8, L: [[12.8, 54.0], [14.3, 59.0]], R: [[19.7, 54.9], [19.7, 62.8]], m: [24.6, 41.6], o: [7.4, 43.6], a: 6 },
  walk3: { bob: -1, lean: 0, hem: 0, L: [[12.6, 54.6], [12.8, 62.2]], R: [[19.4, 54.6], [19.2, 62.2]], m: [24.6, 42.1], o: [7.4, 42.1], a: 12 },
  atk0:  { bob: 1, lean: 0, hem: 0, L: iL, R: iR, m: [25.6, 29.2], o: [7.0, 40.0], a: 2 },
  atk1:  { bob: -1, lean: 0, hem: 0, L: iL, R: iR, m: [26.8, 29.2], o: [6.8, 42.0], a: 48 },
  atk2:  { bob: 1, lean: 0, hem: -0.8, L: [[12.3, 54.9], [12.3, 62.8]], R: [[19.2, 54.2], [18.0, 59.4]], m: [25.0, 38.0], o: [6.6, 41.0], a: 112 },
  atk3:  { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [24.6, 42.2], o: [7.4, 42.6], a: 68 },
  cast:  { bob: -1, lean: 0, hem: 0, L: iL, R: iR, m: [24.8, 24.4], o: [7.0, 38.4], a: -6 },
};

const up = {
  idle:  { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [7.4, 42.6], o: [24.6, 42.6], a: -12 },
  walk0: { bob: 1, lean: 0, hem: 0.8, L: [[12.3, 54.9], [12.3, 62.8]], R: [[19.2, 54.0], [17.7, 59.0]], m: [7.4, 43.6], o: [24.6, 41.6], a: -18 },
  walk1: { bob: -1, lean: 0, hem: 0, L: [[12.6, 54.6], [12.8, 62.2]], R: [[19.4, 54.6], [19.2, 62.2]], m: [7.4, 42.1], o: [24.6, 42.1], a: -12 },
  walk2: { bob: 1, lean: 0, hem: -0.8, L: [[12.8, 54.0], [14.3, 59.0]], R: [[19.7, 54.9], [19.7, 62.8]], m: [7.4, 41.6], o: [24.6, 43.6], a: -6 },
  walk3: { bob: -1, lean: 0, hem: 0, L: [[12.6, 54.6], [12.8, 62.2]], R: [[19.4, 54.6], [19.2, 62.2]], m: [7.4, 42.1], o: [24.6, 42.1], a: -12 },
  atk0:  { bob: 1, lean: 0, hem: 0, L: iL, R: iR, m: [6.4, 29.2], o: [25.0, 40.0], a: -2 },
  atk1:  { bob: -1, lean: 0, hem: 0, L: iL, R: iR, m: [5.2, 29.2], o: [25.2, 42.0], a: -50 },
  atk2:  { bob: 1, lean: 0, hem: 0.8, L: [[12.8, 54.2], [14.0, 59.4]], R: [[19.7, 54.9], [19.7, 62.8]], m: [7.0, 38.0], o: [25.4, 41.0], a: -112 },
  atk3:  { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [7.4, 42.2], o: [24.6, 42.6], a: -68 },
  cast:  { bob: -1, lean: 0, hem: 0, L: iL, R: iR, m: [6.8, 24.4], o: [25.0, 38.4], a: 6 },
};

const side = {
  idle:  { bob: 0, lean: 0, hem: 0, near: [[15.4, 54.6], [15.4, 62.2]], far: [[13.6, 54.6], [13.0, 62.2]], m: [18.8, 42.6], f: [12.2, 42.2], a: 16 },
  walk0: { bob: 1, lean: 1, hem: -0.6, near: [[19.6, 54.8], [22.6, 62.0]], far: [[10.4, 54.6], [7.8, 62.0]], m: [12.4, 43.4], f: [20.2, 39.4], a: 6 },
  walk1: { bob: -1, lean: 0, hem: 0, near: [[16.6, 54.6], [16.2, 62.2]], far: [[17.6, 54.2], [19.6, 59.2]], m: [15.6, 41.8], f: [16.2, 41.2], a: 14 },
  walk2: { bob: 1, lean: 1, hem: 0.6, near: [[10.6, 54.6], [8.0, 62.0]], far: [[19.6, 54.8], [22.6, 62.0]], m: [21.2, 43.4], f: [11.6, 39.4], a: 22 },
  walk3: { bob: -1, lean: 0, hem: 0, near: [[16.2, 54.2], [18.6, 59.4]], far: [[14.6, 54.6], [14.2, 62.2]], m: [16.0, 41.8], f: [14.2, 41.2], a: 14 },
  atk0:  { bob: 0, lean: -1, hem: 0, near: [[11.6, 54.6], [9.0, 62.0]], far: [[18.6, 54.8], [21.6, 62.0]], m: [10.4, 29.2], f: [20.2, 37.2], a: -75 },
  atk1:  { bob: -1, lean: 0, hem: 0, near: [[15.4, 54.6], [15.0, 62.2]], far: [[13.8, 54.6], [12.8, 62.2]], m: [15.6, 25.6], f: [19.2, 37.6], a: 12 },
  atk2:  { bob: 1, lean: 1, hem: 0.6, near: [[19.6, 54.8], [22.6, 62.0]], far: [[10.6, 54.6], [8.0, 62.0]], m: [22.2, 36.2], f: [11.2, 39.2], a: 110 },
  atk3:  { bob: 0, lean: 0, hem: 0, near: [[19.2, 54.6], [21.8, 62.2]], far: [[11.2, 54.6], [9.2, 62.2]], m: [21.6, 41.0], f: [12.0, 41.0], a: 62 },
  cast:  { bob: -1, lean: 0, hem: 0, near: [[15.8, 54.6], [15.8, 62.2]], far: [[13.8, 54.6], [13.4, 62.2]], m: [23.0, 21.4], f: [11.2, 39.0], a: 6 },
};

export const POSES = { down, side, up };
export const VIEW_NAMES = ['down', 'side', 'up'];
