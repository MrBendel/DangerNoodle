// Danger Noodle's art from the purchased packs, kept in the private gameboy-art
// repo (github.com/MrBendel/gameboy-art), shared by the Game Boy projects. Their
// licences forbid sharing the files or anything made from them, so the packs are
// never committed here (README, Art). This file holds only where each tile is in a
// pack and the palette it's reduced to: no pixels. tools/assets.mjs reads the
// tiles from the pack at build time into build/gen/ (also never committed).
//
// Without the packs (a clone, a cloud session), or with NOODLE_ART=placeholder,
// the build uses the placeholder art in tools/tile-art.mjs instead, and the game
// draws rooms the placeholder way (src/room.c, ART_PACK).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { glyphs, SPIN_WIDTHS, CRACK, CRACK_SIDE } from './tile-art.mjs';

// Where the packs are: $GB_ART/packs (a checkout of gameboy-art), else
// ../gameboy-art/packs beside this project, else artwork/Asset Packs/ (the old
// place, ignored by git). The first that's there wins.
const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PACKS = [
  process.env.GB_ART && path.resolve(process.env.GB_ART, 'packs'),
  path.resolve(PROJECT, '..', 'gameboy-art', 'packs'),
  path.join(PROJECT, 'artwork', 'Asset Packs'),
].find((d) => d && fs.existsSync(d)) ?? path.join(PROJECT, 'artwork', 'Asset Packs');
const pack = (...p) => path.join(PACKS, ...p);

const DUNGEON_GATHERING = pack('Dungeon Gathering Full Ver. 1.1');
const sheet = (f) => path.join(DUNGEON_GATHERING, f);

// Buttons: Set 1.5's raised square plate (16x16 at 304, 32), our glyph (what
// kind of button: tools/tile-art.mjs) pressed into its face in the dark color,
// the head glyph's eyes in the highlight. src/palettes.c lights it gold when down.
const buttons = Object.fromEntries(Object.entries(glyphs).flatMap(([g, rows]) => {
  const overlay = { x: 309, y: 35, rows: rows.map((r) => r.replace(/2/g, 'x').replace(/3/g, '1').replace(/x/g, '3')) };
  return ['TL', 'TR', 'BL', 'BR'].map((q, k) => [`BUTTON_${g.toUpperCase()}_${q}`,
    { sheet: sheet('Set 1.5.png'), x: 304 + (k & 1) * 8, y: 32 + (k >> 1) * 8, pal: 'mark', overlay }]);
}));

// The back wall's door: the bottom of Set 1.1's arch (its left half; the right
// is flipped), open; barred when shut; a slab with a keyhole when locked.
const ARCH = { sheet: sheet('Set 1.1.png'), x: 176, y: 72, pal: 'wall' };
const at = (rows) => ({ x: ARCH.x, y: ARCH.y, rows });

// The noodle's head: Pixel Plains' dino (Characters 24x24, "Special 3"), its
// head down to the chin, from its first idle frame: the 16x16 box at (4, 5),
// below the chin (y 17 on) left clear. Every pixel goes to the nearest of its
// three colors (the red spines to the outline). Color 0 is see-through on a
// sprite, so it's a color nothing matches.
const DINO_COLORS = [[29, 34, 53], [79, 164, 184], [112, 198, 188]];
const DINO = pack('Pixel Plains Premium Pack', 'Characters 24x24', 'Special 3 v1.png');
const CLEAR = { x: 4, y: 17, rows: Array(4).fill('0'.repeat(16)) };
const headQ = (qx, qy) => ({ sheet: DINO, x: 4 + qx * 8, y: 5 + qy * 8, pal: 'head', overlay: CLEAR });
export const NOODLE_HEAD = {
  sheet: DINO,
  palettes: { head: [[255, 0, 255], ...DINO_COLORS] },
  tiles: { HEAD_TL: headQ(0, 0), HEAD_BL: headQ(0, 1), HEAD_TR: headQ(1, 0), HEAD_BR: headQ(1, 1) },
};

// Pots: the stone-grey vase from the Break Update (16x16, its first frame), in
// the switches' palette (src/room.h, PLAY_PAL_POT).
const VASE = sheet('Break Update/All Vase Shine 16x16.png');
// Its five greys, by the switches' colors they become (nearest would lose it in
// the floor): the shine, the face, the outline.
const VASE_MATCH = [[], [[146, 161, 185]], [[113, 127, 156], [66, 76, 110]], [[42, 47, 78], [26, 25, 50]]];
const vaseQ = (k) => ({ sheet: VASE, x: (k & 1) * 8, y: 32 + (k >> 1) * 8, pal: 'mark', match: VASE_MATCH });

// Blocks: the big boulder in rocks.png (16x16 at 16, 16), like the vase.
const ROCK = sheet('rocks.png');
const ROCK_MATCH = [[], [[173, 184, 203], [146, 161, 185]], [[101, 115, 146], [66, 76, 110]], [[26, 25, 50]]];
const rockQ = (k) => ({ sheet: ROCK, x: 16 + (k & 1) * 8, y: 16 + (k >> 1) * 8, pal: 'mark', match: ROCK_MATCH });

// Food: the small blue gem in the items sheet (row 10, column 4).
const GEM = { sheet: sheet('New Items [Update]/16x16 Items Black outline Pack v1.png'), x: 68, y: 164, pal: 'food' };

// The dungeon: walls and floor, taken from the third mock-up room in Dungeon
// Gathering's "All tiles v2" sheet. Cells are 8x8, counted from the room's
// top-left. Each becomes one board tile (tools/tile-art.mjs, BOARD_NAMES), every
// pixel mapped to the nearest color of its palette.
export const DUNGEON = {
  sheet: path.join(DUNGEON_GATHERING, 'All tiles v2.png'),
  origin: [991, 15],
  palettes: {
    // Color 0 is the bare floor: every board palette shares it (src/palettes.c),
    // so the noodle, food and switches sit on the same stone.
    floor: [[101, 115, 146], [90, 103, 134], [66, 76, 110], [42, 47, 78]],
    // The void around the rooms, then the bricks: highlight, light, mortar.
    wall: [[24, 20, 37], [199, 207, 221], [146, 161, 185], [66, 76, 110]],
    // Switches (buttons, a shape's stones): highlight, face, outline. Lit, they
    // turn gold (src/palettes.c).
    mark: [[101, 115, 146], [199, 207, 221], [146, 161, 185], [26, 25, 50]],
    // Spikes: steel, the dark of the slot, and red for the slot about to fire.
    spike: [[101, 115, 146], [199, 207, 221], [24, 20, 37], [232, 48, 32]],
    // Food, a blue gem: outline, blue, shine. The special gems are the same
    // tile in other colors (src/palettes.c): their palettes, from the pack's gems.
    food: [[101, 115, 146], [26, 25, 50], [0, 190, 240], [200, 255, 255]],
    gem_rare: [[101, 115, 146], [26, 25, 50], [202, 82, 201], [253, 210, 237]],
    gem_slow: [[101, 115, 146], [26, 25, 50], [90, 197, 79], [211, 252, 126]],
    gem_shrink: [[101, 115, 146], [26, 25, 50], [255, 162, 20], [255, 235, 87]],
    // The noodle (its body pieces and sprites): the dino's outline, teal and light teal.
    noodle: [[101, 115, 146], ...DINO_COLORS],
  },
  // name: [cell x, cell y, palette] in the mock-up room, or { sheet, x, y (its
  // top-left pixel), palette, overlay }: an overlay draws our own marks over
  // the pack's pixels ({ x, y, rows }: sheet pixels; '.' keeps the pack's, a digit
  // is that palette color). Where a piece alternates (16 px patterns),
  // A is for even cells and B for odd ones. Pieces are drawn for the left side;
  // src/room.c flips them for the right.
  tiles: {
    // The floor: 16x16 slabs (T_GRASS's four quarters), a plain ring inside a
    // key-pattern border along the walls.
    GRASS_TL: [4, 12, 'floor'], GRASS_TR: [5, 12, 'floor'], GRASS_BL: [4, 13, 'floor'], GRASS_BR: [5, 13, 'floor'],
    F_PLAIN: [3, 11, 'floor'],
    F_BORD_T_A: [4, 10, 'floor'], F_BORD_T_B: [3, 10, 'floor'],
    F_BORD_B_A: [4, 19, 'floor'], F_BORD_B_B: [5, 19, 'floor'],
    F_BORD_L_A: [2, 12, 'floor'], F_BORD_L_B: [2, 13, 'floor'],
    F_CORNER_T: [2, 10, 'floor'], F_CORNER_B: [2, 19, 'floor'],
    // The back wall: a ledge over the void, then its face (in floor colors).
    W_TOP_OUT: [28, 0, 'wall'], W_TOP_CORNER: [29, 0, 'wall'],
    W_TOP_A: [14, 8, 'wall'], W_TOP_B: [15, 8, 'wall'],
    W_FACE_OUT: [28, 1, 'wall'], W_FACE_CORNER: [29, 1, 'wall'],
    W_FACE_A: [14, 9, 'floor'], W_FACE_B: [15, 9, 'floor'],
    // The side walls: shadow on the outside, bricks on the inside.
    W_SIDE_OUT_A: [0, 12, 'wall'], W_SIDE_OUT_B: [0, 13, 'wall'],
    W_SIDE_A: [1, 12, 'wall'], W_SIDE_B: [1, 13, 'wall'],
    // The near wall: a brick ledge.
    W_NEAR_OUT: [0, 20, 'wall'], W_NEAR_CORNER: [1, 20, 'wall'],
    W_NEAR_A: [4, 20, 'wall'], W_NEAR_B: [5, 20, 'wall'],
    ...buttons,
    // Spikes, from Set 3.0's 8x8 floor trap: its slot (in the wall beside the
    // cells it covers), the slot glowing red, and the spikes up.
    PLATE: { sheet: sheet('Set 3.0.png'), x: 0, y: 0, pal: 'spike' },
    PLATE_WARN: { sheet: sheet('Set 3.0.png'), x: 0, y: 0, pal: 'spike', overlay: { x: 1, y: 5, rows: ['333333', '333333'] } },
    SPIKE_D: { sheet: sheet('Set 3.0.png'), x: 48, y: 0, pal: 'spike' },
    SPIKE_R: { sheet: sheet('Set 3.0.png'), x: 48, y: 0, pal: 'spike' },
    BLOCK_TL: rockQ(0), BLOCK_TR: rockQ(1), BLOCK_BL: rockQ(2), BLOCK_BR: rockQ(3),
    POT_TL: vaseQ(0), POT_TR: vaseQ(1), POT_BL: vaseQ(2), POT_BR: vaseQ(3),
    FOOD: GEM,
    // ... spinning: squashed (tools/tile-art.mjs, squash).
    ...Object.fromEntries(SPIN_WIDTHS.map((w, i) => [`FOOD_SPIN_${i + 1}`, { ...GEM, squash: w }])),
    DOOR_OPEN: ARCH,
    DOOR_SHUT: { ...ARCH, overlay: at(['........', '........', '...1..1.', '...1..1.', '...1..1.', '...1..1.', '...1..1.', '........']) },
    DOOR_LOCK: { ...ARCH, overlay: at(['..222222', '..222222', '..222200', '..222200', '..222220', '..222220', '..222222', '........']) },
  },
};

// The skeleton (DG Monsters Expansion): a 16x16 box out of each 32x32 frame of
// its sheets, every pixel mapped to the nearest of three colors (light to dark;
// it shares the blades' sprite palette). The sheets' rows face down, right, up,
// left; left is right flipped. Each animation: [sheet, row, frames, crop, frame
// size (32x32 if not given)], with the same names and frame counts as the
// placeholder (tools/tile-art.mjs).
const SKELETONS = pack('DG Monsters Expansion', 'Skeletons');
// The puff a skull goes up in: BURST_VFX's small dust (24x16 frames), the half
// that blows right (src/play.c mirrors it for the left).
const DUST = path.relative(SKELETONS, pack('BURST_VFX', 'Dust', 'Dust_Small_A_Standard.png'));
// The slime: the Slimes Pack's blue one (48x48 frames; the slime in the middle
// 16x16), its colors matched by hand to the beetle's palette (light, body,
// outline: src/palettes.c), so it shares it. Its small half (a bitten slime
// splits in two) is the same, at half size.
const SLIME = path.relative(SKELETONS, pack('DG Monsters Expansion', 'Slimes Pack', 'Blue Slime.png'));
// The King Slime (48x48 frames), at 2/3 size: 32x32, two blocks square. In
// the 'angry' sprite palette (gold, red, dark red): a red king, crown gold.
const KING = path.relative(SKELETONS, pack('DG Monsters Expansion', 'King Slime Pack', 'Slime King Idle & Hit 1.png'));
const KING_MATCH = [
  [[240, 181, 65], [255, 206, 145], [235, 150, 61], [146, 232, 192], [222, 82, 62]],  // the crown all gold
  [[54, 135, 130], [79, 164, 184], [112, 198, 188]],
  [[42, 89, 79], [97, 30, 74], [35, 59, 54], [129, 32, 79]],
];
const SLIME_MATCH = [
  [[0, 205, 249], [12, 241, 255], [0, 210, 255], [0, 176, 255], [0, 167, 255]],
  [[0, 152, 220], [0, 128, 195], [52, 130, 192], [0, 105, 170]],
  [[0, 81, 139], [12, 46, 68], [108, 106, 161]],
];
export const SKELETON = {
  dir: SKELETONS,
  crop: [8, 9],
  palette: [[255, 255, 255], [170, 180, 204], [14, 7, 27]],
  anims: {
    walk_right: ['1Skeleton-Run.png', 1, [0, 1, 5]],
    walk_up: ['1Skeleton-Run.png', 2, [0, 1, 5]],
    walk_down: ['1Skeleton-Run.png', 0, [0, 1, 5]],
    throw_right: ['1Skeleton-Throwing.png', 1, [2, 5]],
    throw_up: ['1Skeleton-Throwing.png', 2, [2, 5]],
    throw_down: ['1Skeleton-Throwing.png', 0, [2, 5]],
    skull: ['1Skeleton-Death 2.png', 0, [7, 3]],  // bitten: the loose skull, and getting up
    bone: ['1Skeleton-Bone.png', 0, [0, 1, 2, 3], [8, 8]],  // its own crop
    poof: [DUST, 0, [0, 1, 2], [4, 0], [24, 16]],
    slime: [SLIME, 0, [0, 6], [16, 16], [48, 48], { match: SLIME_MATCH }],  // sitting, and stretched up (a hop)
    slimelet: [SLIME, 0, [0], [16, 16], [48, 48], { match: SLIME_MATCH, half: true }],
    king: [KING, 0, [0], [0, 0], [48, 48], { match: KING_MATCH, big: [1, 3, 46, 39] }],  // the left half: top, bottom
  },
};

// Cracked walls: the wall pieces with our crack (tools/tile-art.mjs) drawn over.
const crackOf = ([cx, cy, pal], rows) => {
  const x = DUNGEON.origin[0] + cx * 8, y = DUNGEON.origin[1] + cy * 8;
  // In the pack's colors 3 is the mortar and 0 the dark outline: the crack's 0.
  return { sheet: DUNGEON.sheet, x, y, pal, overlay: { x, y, rows: rows.map((r) => r.replaceAll('3', '0')) } };
};
DUNGEON.tiles.CRACK_UP = crackOf(DUNGEON.tiles.W_FACE_A, CRACK);  // in floor colors (src/room.c)
DUNGEON.tiles.CRACK_DOWN = crackOf(DUNGEON.tiles.W_NEAR_A, CRACK);
DUNGEON.tiles.CRACK_SIDE = crackOf(DUNGEON.tiles.W_SIDE_A, CRACK_SIDE);

/** Use the pack art? Only if it's there and not switched off. */
export function packArtOn(root) {
  if (process.env.NOODLE_ART === 'placeholder') return false;
  return fs.existsSync(path.resolve(root, DUNGEON.sheet));
}
