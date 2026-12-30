// Colours, outfits and per-frame pose tables for the painted hero rig.
// Frame: 64x128 art px, feet at row 127, body centre x = 32.
// Frames per view: 0 idle, 1-4 walk (contact, passing, contact, passing),
// 5-8 attack (windup, swing, strike, recover), 9 cast.
// The hero is right handed: facing the camera the weapon hand is on screen left,
// facing away it is on screen right, and in the side view it is the near hand.

export const FRAMES = ['idle', 'walk0', 'walk1', 'walk2', 'walk3', 'atk0', 'atk1', 'atk2', 'atk3', 'cast'];
export const NFRAMES = FRAMES.length;

export const OUT = [46, 28, 40];
export const SKIN = { light: [253, 224, 196], base: [240, 196, 160], dark: [198, 140, 110], deep: [152, 96, 80] };
export const SKIN_INK = [112, 66, 58];
export const EYE_COL = { warrior: [178, 106, 44], mage: [80, 110, 198], thief: [62, 138, 86], priest: [72, 138, 166], armor: [120, 104, 88] };
export const EYE_DARK = [42, 26, 36];
export const WHITE = [252, 250, 246];
export const MOUTH = [186, 96, 88];
export const BLUSH = [240, 150, 130];
// Hair sheets are drawn in grey values and tinted with the hair colour in game.
export const HAIR = { hi: [255, 255, 255], light: [236, 236, 236], base: [204, 204, 204], dark: [146, 146, 146], deep: [110, 110, 110], ink: [26, 20, 30] };

const T = (light, base, dark) => ({ light, base, dark });

export const OUTFITS = {
  // ---- classes ----------------------------------------------------------
  warrior: {
    cloth: T([230, 100, 78], [190, 60, 50], [124, 32, 38]), trim: T([255, 228, 146], [226, 172, 72], [150, 98, 44]),
    sleeves: T([230, 100, 78], [190, 60, 50], [124, 32, 38]), belt: T([156, 104, 64], [112, 70, 44], [64, 38, 28]),
    pants: T([128, 92, 68], [94, 64, 48], [58, 38, 30]), boots: T([178, 118, 74], [136, 86, 52], [78, 46, 34]),
    ink: [62, 28, 36], kind: 'tunic', hem: 87, cuffs: T([255, 228, 146], [226, 172, 72], [150, 98, 44]),
    collar: 'v', padL: true,
  },
  mage: {
    cloth: T([124, 158, 250], [72, 106, 212], [42, 60, 140]), trim: T([255, 228, 146], [228, 176, 78], [150, 98, 44]),
    sleeves: T([124, 158, 250], [72, 106, 212], [42, 60, 140]), cloth2: T([246, 238, 220], [220, 208, 182], [160, 146, 124]),
    sash: T([255, 232, 156], [228, 180, 86], [152, 100, 46]),
    pants: T([90, 84, 130], [64, 58, 100], [40, 36, 68]), boots: T([126, 116, 168], [88, 78, 130], [50, 44, 86]),
    ink: [30, 32, 74], kind: 'robe', hem: 121.5, flare: 11.5, collar: 'v', stole: false, cuffs: T([255, 228, 146], [228, 176, 78], [150, 98, 44]),
  },
  thief: {
    cloth: T([104, 172, 116], [52, 116, 74], [26, 70, 50]), trim: T([214, 224, 236], [156, 168, 190], [94, 106, 132]),
    sleeves: T([98, 96, 120], [62, 60, 82], [36, 34, 52]), cloth2: T([98, 96, 120], [62, 60, 82], [36, 34, 52]),
    belt: T([156, 104, 64], [110, 68, 42], [62, 38, 28]), scarf: T([246, 108, 94], [206, 72, 64], [132, 36, 42]),
    pants: T([126, 92, 68], [92, 64, 48], [56, 38, 30]), boots: T([172, 114, 72], [126, 80, 50], [72, 44, 32]),
    ink: [30, 46, 40], kind: 'vest', vestTo: 80, collar: 'scarf', buttons: false,
  },
  priest: {
    cloth: T([255, 250, 236], [228, 218, 196], [168, 156, 138]), trim: T([255, 228, 146], [226, 172, 72], [150, 98, 44]),
    sleeves: T([255, 250, 236], [228, 218, 196], [168, 156, 138]), cloth2: T([132, 164, 232], [76, 110, 192], [46, 68, 134]),
    sash: T([132, 164, 232], [76, 110, 192], [46, 68, 134]),
    pants: T([126, 104, 82], [88, 68, 54], [54, 40, 34]), boots: T([168, 116, 78], [122, 80, 52], [72, 46, 34]),
    ink: [84, 62, 50], kind: 'robe', hem: 122, flare: 11.8, collar: 'v', stole: true, cuffs: T([255, 228, 146], [226, 172, 72], [150, 98, 44]),
  },
  // ---- armour (replaces the whole class outfit) -------------------------
  armor_leather: {
    cloth: T([214, 156, 100], [160, 106, 66], [92, 56, 38]), cloth2: T([246, 234, 214], [218, 200, 170], [158, 140, 116]),
    sleeves: T([246, 234, 214], [218, 200, 170], [158, 140, 116]), trim: T([236, 202, 136], [196, 154, 86], [120, 84, 44]),
    belt: T([150, 100, 62], [104, 64, 40], [58, 36, 26]), pants: T([126, 92, 68], [92, 64, 48], [56, 38, 30]),
    boots: T([170, 114, 72], [126, 80, 50], [72, 44, 32]), ink: [58, 34, 30], kind: 'vest', vestTo: 80, collar: 'v', laces: true,
  },
  armor_fur: {
    cloth: T([180, 144, 108], [126, 94, 68], [74, 52, 40]), cloth2: T([180, 144, 108], [126, 94, 68], [74, 52, 40]),
    sleeves: T([180, 144, 108], [126, 94, 68], [74, 52, 40]), trim: T([236, 214, 176], [196, 170, 134], [122, 100, 76]),
    fur: T([250, 238, 212], [214, 196, 166], [150, 130, 106]), belt: T([140, 94, 60], [98, 62, 40], [56, 36, 26]),
    pants: T([116, 86, 66], [84, 58, 46], [52, 36, 30]), boots: T([160, 108, 70], [118, 76, 48], [68, 42, 32]),
    ink: [52, 34, 30], kind: 'tunic', hem: 87, collar: 'fur',
  },
  armor_padded: {
    cloth: T([208, 188, 122], [160, 140, 86], [100, 84, 52]), sleeves: T([208, 188, 122], [160, 140, 86], [100, 84, 52]),
    trim: T([128, 112, 70], [94, 80, 48], [60, 50, 32]), belt: T([136, 92, 60], [94, 60, 40], [54, 36, 26]),
    pants: T([120, 88, 66], [88, 62, 48], [54, 38, 30]), boots: T([164, 110, 72], [120, 78, 50], [70, 44, 32]),
    ink: [56, 44, 32], kind: 'tunic', hem: 87, quilt: true, collar: 'v',
  },
  armor_plate: {
    cloth: T([250, 252, 255], [190, 200, 218], [112, 126, 154]), trim: T([255, 228, 146], [228, 176, 78], [150, 98, 44]),
    sleeves: T([236, 240, 250], [168, 180, 204], [96, 110, 140]), plate: true, pads: true,
    belt: T([140, 100, 66], [96, 64, 42], [56, 36, 28]), tabard: T([230, 96, 82], [182, 58, 52], [118, 32, 38]),
    pants: T([150, 150, 164], [108, 110, 128], [66, 68, 88]), boots: T([236, 242, 252], [164, 176, 200], [92, 106, 136]),
    ink: [46, 44, 62], kind: 'tunic', hem: 87, collar: 'plate', tassets: true,
  },
  armor_jerkin: {
    cloth: T([140, 136, 222], [86, 82, 166], [46, 44, 102]), cloth2: T([84, 80, 128], [56, 52, 90], [32, 30, 56]),
    sleeves: T([140, 136, 222], [86, 82, 166], [46, 44, 102]), trim: T([234, 240, 250], [166, 178, 200], [96, 106, 134]),
    belt: T([120, 84, 60], [80, 54, 40], [46, 30, 26]), pants: T([104, 92, 128], [74, 64, 96], [44, 38, 62]),
    boots: T([120, 106, 142], [84, 72, 106], [48, 40, 68]), ink: [30, 28, 62], kind: 'vest', vestTo: 79, collar: 'v', buttons: true,
  },
  armor_robe: {
    cloth: T([184, 150, 246], [112, 82, 186], [64, 44, 120]), cloth2: T([250, 236, 250], [228, 208, 232], [166, 146, 176]),
    sleeves: T([184, 150, 246], [112, 82, 186], [64, 44, 120]), trim: T([255, 228, 146], [228, 176, 78], [150, 98, 44]),
    sash: T([255, 232, 156], [228, 180, 86], [152, 100, 46]),
    pants: T([96, 84, 130], [68, 58, 98], [40, 34, 66]), boots: T([134, 116, 166], [96, 80, 128], [54, 44, 84]),
    ink: [40, 28, 76], kind: 'robe', hem: 122, flare: 11.8, collar: 'v', cuffs: T([255, 228, 146], [228, 176, 78], [150, 98, 44]),
  },
};

// ------------------------------------------------------------------ poses
// Legs: { knee, ankle, toe }. Front views use L/R (screen left/right); side uses near/far.
// m = weapon hand, o = off hand (side: f = far hand), a = weapon angle in degrees (0 = up, + = clockwise).
export const HIPF = { L: [27.4, 82], R: [36.6, 82] };
export const HIPS = { near: [32.8, 82], far: [30.2, 82] };
export const SHOULDER_F = { L: [21.4, 49], R: [42.6, 49] };
export const SHOULDER_S = { near: [35.2, 49], far: [29.6, 49] };
export const HEAD = { x: 32, y: 26 }; // head centre in the front/back views
export const HEAD_S = { x: 32.6, y: 26 }; // head centre in the side view

const legF = (x, kx, ky, ax, ay, tx, ty) => ({ knee: [kx ?? x, ky ?? 103], ankle: [ax ?? x, ay ?? 121.5], toe: [tx ?? x + 0.5, ty ?? 125.3] });
const iL = legF(27.4), iR = legF(36.6, 36.6, 103, 36.6, 121.5, 36.1, 125.3);
const iNear = { knee: [33.2, 103], ankle: [33.0, 121.5], toe: [37.4, 125.0] };
const iFar = { knee: [30.6, 103], ankle: [30.0, 121.5], toe: [33.4, 124.9] };
const lFwd = legF(27.4, 27.4, 104, 27.4, 122.4, 27.0, 126.0);
const lUp = { knee: [27.1, 101.5], ankle: [27.4, 114.5], toe: [27.9, 117.0] };
const lPass = { knee: [27.9, 103], ankle: [28.2, 121.0], toe: [27.8, 124.8] };
const rFwd = legF(36.6, 36.6, 104, 36.6, 122.4, 37.0, 126.0);
const rUp = { knee: [36.9, 101.5], ankle: [36.6, 114.5], toe: [36.1, 117.0] };
const rPass = { knee: [36.2, 103], ankle: [35.8, 121.0], toe: [36.2, 124.8] };

const down = {
  idle: { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [19.6, 85.0], o: [44.4, 85.0], a: -10 },
  walk0: { bob: 2, lean: 0, hem: -1.5, L: lFwd, R: rUp, m: [19.6, 83.0], o: [44.4, 87.0], a: -16 },
  walk1: { bob: -2, lean: 0, hem: 0, L: lPass, R: rPass, m: [19.6, 84.5], o: [44.4, 84.5], a: -10 },
  walk2: { bob: 2, lean: 0, hem: 1.5, L: lUp, R: rFwd, m: [19.6, 87.0], o: [44.4, 83.0], a: -4 },
  walk3: { bob: -2, lean: 0, hem: 0, L: lPass, R: rPass, m: [19.6, 84.5], o: [44.4, 84.5], a: -10 },
  atk0: { bob: 1.5, lean: 0, hem: 0, L: iL, R: iR, m: [20.2, 44.5], o: [45.4, 78.0], a: -6 },
  atk1: { bob: -1.5, lean: 0, hem: 0, L: iL, R: iR, m: [15.0, 43.0], o: [46.4, 82.0], a: -52 },
  atk2: { bob: 1.5, lean: 0, hem: -1.5, L: lFwd, R: rUp, m: [20.6, 68.0], o: [45.0, 76.0], a: -112 },
  atk3: { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [19.8, 81.0], o: [44.4, 85.0], a: -64 },
  cast: { bob: -2, lean: 0, hem: 0, L: iL, R: iR, m: [19.0, 36.0], o: [43.2, 74.0], a: 2 },
};

const up = {
  idle: { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [44.4, 85.0], o: [19.6, 85.0], a: 10 },
  walk0: { bob: 2, lean: 0, hem: 1.5, L: lFwd, R: rUp, m: [44.4, 87.0], o: [19.6, 83.0], a: 16 },
  walk1: { bob: -2, lean: 0, hem: 0, L: lPass, R: rPass, m: [44.4, 84.5], o: [19.6, 84.5], a: 10 },
  walk2: { bob: 2, lean: 0, hem: -1.5, L: lUp, R: rFwd, m: [44.4, 83.0], o: [19.6, 87.0], a: 4 },
  walk3: { bob: -2, lean: 0, hem: 0, L: lPass, R: rPass, m: [44.4, 84.5], o: [19.6, 84.5], a: 10 },
  atk0: { bob: 1.5, lean: 0, hem: 0, L: iL, R: iR, m: [43.8, 44.5], o: [18.6, 78.0], a: 6 },
  atk1: { bob: -1.5, lean: 0, hem: 0, L: iL, R: iR, m: [49.0, 43.0], o: [17.6, 82.0], a: 52 },
  atk2: { bob: 1.5, lean: 0, hem: 1.5, L: lUp, R: rFwd, m: [43.4, 68.0], o: [19.0, 76.0], a: 112 },
  atk3: { bob: 0, lean: 0, hem: 0, L: iL, R: iR, m: [44.2, 81.0], o: [19.6, 85.0], a: 64 },
  cast: { bob: -2, lean: 0, hem: 0, L: iL, R: iR, m: [45.0, 36.0], o: [21.0, 74.0], a: -2 },
};

const sFwdNear = { knee: [39.5, 103.5], ankle: [43.6, 121.0], toe: [47.4, 123.6] };
const sBackNear = { knee: [26.6, 104.5], ankle: [22.6, 121.5], toe: [24.6, 124.6] };
const sFwdFar = { knee: [39.3, 103.5], ankle: [43.2, 121.0], toe: [47.0, 123.8] };
const sBackFar = { knee: [26.8, 104.5], ankle: [22.8, 121.5], toe: [24.8, 124.7] };
const sPassNear = { knee: [33.8, 103], ankle: [33.4, 121.0], toe: [37.2, 124.7] };
const sPassFar = { knee: [31.4, 103], ankle: [31.0, 121.0], toe: [34.6, 124.8] };
const sLiftFar = { knee: [35.6, 102.0], ankle: [38.2, 113.0], toe: [41.2, 115.4] };
const sLiftNear = { knee: [35.2, 102.0], ankle: [37.6, 113.4], toe: [40.4, 115.8] };

const side = {
  idle: { bob: 0, lean: 0, hem: 0, near: iNear, far: iFar, m: [36.0, 85.0], f: [28.8, 84.0], a: 14 },
  walk0: { bob: 2, lean: 1.0, hem: -1.2, near: sFwdNear, far: sBackFar, m: [33.6, 85.5], f: [38.0, 82.0], a: 6 },
  walk1: { bob: -2, lean: 0, hem: 0, near: sPassNear, far: sLiftFar, m: [35.6, 84.0], f: [32.4, 83.0], a: 12 },
  walk2: { bob: 2, lean: 1.0, hem: 1.2, near: sBackNear, far: sFwdFar, m: [39.8, 85.5], f: [26.8, 82.0], a: 22 },
  walk3: { bob: -2, lean: 0, hem: 0, near: sLiftNear, far: sPassFar, m: [36.0, 84.0], f: [31.0, 83.0], a: 12 },
  atk0: { bob: 0, lean: -1.0, hem: 0, near: sBackNear, far: sFwdFar, m: [25.6, 50.0], f: [39.0, 70.0], a: -72 },
  atk1: { bob: -2, lean: 0, hem: 0, near: sPassNear, far: sPassFar, m: [32.0, 33.0], f: [38.0, 72.0], a: 10 },
  atk2: { bob: 2, lean: 1.2, hem: 1.2, near: sFwdNear, far: sBackFar, m: [45.0, 66.0], f: [26.4, 74.0], a: 106 },
  atk3: { bob: 0, lean: 0.4, hem: 0, near: { knee: [38.4, 103.5], ankle: [42.0, 121.2], toe: [45.8, 124.0] }, far: { knee: [27.8, 104.5], ankle: [24.0, 121.5], toe: [26.0, 124.6] }, m: [43.4, 80.0], f: [27.8, 80.0], a: 58 },
  cast: { bob: -2, lean: 0, hem: 0, near: { knee: [33.6, 103], ankle: [33.6, 121.5], toe: [37.8, 125.0] }, far: { knee: [30.6, 103], ankle: [30.0, 121.5], toe: [33.4, 124.9] }, m: [45.0, 36.0], f: [26.8, 76.0], a: 4 },
};

export const POSES = { down, side, up };
export const VIEW_NAMES = ['down', 'side', 'up'];
