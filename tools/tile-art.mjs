// Placeholder background art drawn as ASCII, until Danger Noodle has real
// artwork. '.' or '0' is color 0, '1'-'3' colors 1-3 (which actual colors is up to
// the palette: src/palettes.c). tools/assets.mjs turns BOARD_TILES into
// build/gen/board.c like any other tiles.
//
// Two sizes share a room (docs/design/engine-plan.md):
//   - the noodle and its food are 8x8 tiles: the noodle moves on an 8x8 grid;
//   - the floor (and later enemies, switches, blocks) are 16x16 metatiles, laid
//     on a 16x16 grid inside the room's walls. A metatile becomes four 8x8
//     tiles: top-left, top-right, bottom-left, bottom-right.

/** Turn art on its side (rows become columns): a right-facing head faces down. */
export const transpose = (t) => t.map((_, y) => t.map((row) => row[y]).join(''));

/** A 16x16 metatile -> its four 8x8 tiles (top-left, top-right, bottom-left, bottom-right). */
export function quarters(mt, name = 'metatile') {
  if (mt.length !== 16 || mt.some((r) => r.length !== 16)) throw new Error(`${name}: a metatile is 16 rows of 16 characters`);
  const q = (x0, y0) => mt.slice(y0, y0 + 8).map((r) => r.slice(x0, x0 + 8));
  return [q(0, 0), q(8, 0), q(0, 8), q(8, 8)];
}

// --- 16x16: the floor ---
const grass = [
  '................',
  '..1.............',
  '.1.1............',
  '...........1....',
  '..........1.1...',
  '................',
  '.....1..........',
  '................',
  '................',
  '.............1..',
  '..1.........1.1.',
  '.1.1............',
  '................',
  '.......1........',
  '......1.1.......',
  '................',
];

// --- 8x8: the walls, seen from a little above and in front (1 lit top, 2 brick
// face, 3 shadow and edges). The back (top) wall is 16 px: its top, then its face.
// The side walls are 16 px of top with an edge where they drop to the floor; the
// near (bottom) wall is an 8 px top. Drawn for the left side; src/room.c flips
// them for the right ---
const wallCap = [
  '11111111',
  '11121111',
  '11111111',
  '11111121',
  '12111111',
  '11111111',
  '11112111',
  '11111111',
];
const wallEdge = [  // the side wall's inner column: its edge on the right
  '11111123',
  '11211123',
  '11111123',
  '11111123',
  '11112123',
  '11111123',
  '12111123',
  '11111123',
];
const wallFace = [  // the back wall's bricks
  '22232222',
  '22232222',
  '33333333',
  '22222223',
  '22222223',
  '33333333',
  '22232222',
  '33333333',
];
const wallBottom = [  // the near wall: an edge along the top
  '33333333',
  '22222222',
  '11111111',
  '11121111',
  '11111111',
  '11111121',
  '12111111',
  '11111111',
];
const wallCorner = [  // where the left wall meets the near wall
  '11111123',
  '11111122',
  '11111111',
  '11121111',
  '11111111',
  '11111121',
  '12111111',
  '11111111',
];

// --- 8x8: the noodle (1 outline, 2 scales, 3 shine) and its food ---
// The body is a string of round beads, one a cell, each a little wider than its
// cell so the one nearer the head overlaps it. A piece shows its own bead (from
// the tail side) under the start of the next (toward the head): straight, or a
// bend (src/play.c flips them to fit). The head is a 16x16 sprite, the tail tip
// an 8x8 one, both sliding along over the body.
const BEAD = [  // 9 wide, 8 tall: a cell and a pixel of overlap
  '..11111..',
  '.1332221.',
  '133222221',
  '122222221',
  '122222221',
  '122222221',
  '.1222221.',
  '..11111..',
];
const BEAD_V = BEAD[0].split('').map((_, y) => BEAD.map((r) => r[y]).join(''));  // 8 wide, 9 tall
/** An 8x8 tile of art pieces [rows, x, y], later ones on top; '.' shows what's under. */
function compose(parts, under = '.') {
  const g = Array.from({ length: 8 }, () => Array(8).fill(under));
  for (const [rows, ox, oy] of parts) {
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      const X = x + ox, Y = y + oy;
      if (c !== '.' && X >= 0 && X < 8 && Y >= 0 && Y < 8) g[Y][X] = c;
    }));
  }
  return g.map((r) => r.join(''));
}
// Across: the tail on the left, the next bead coming in on the right.
const segment = compose([[BEAD, -3, 0], [BEAD, 5, 0]]);
// A bend: from the left, turning down (its transpose: from the top, turning right).
const bend = compose([[BEAD, -3, 0], [BEAD_V, 0, 5]]);
// The head, 16x16 facing right (left is a flip; going up or down it keeps the way
// it last faced). Its cell is the middle 8x8: it hangs 4 px over each side.
// Drawn here for the placeholder art; with the packs it's the Pixel Plains dino's
// (tools/pack-art.mjs).
const head16 = [
  '................',
  '................',
  '................',
  '....111111111...',
  '...13333332221..',
  '..1332222222221.',
  '..1322222211221.',
  '..1222222213221.',
  '..1222222222221.',
  '..1222222211111.',
  '...122222221....',
  '....1111111.....',
  '................',
  '................',
  '................',
  '................',
];
const quarter16 = (t, qx, qy) => t.slice(qy * 8, qy * 8 + 8).map((r) => r.slice(qx * 8, qx * 8 + 8));
// The tip, its body going on to the right: a small bead under the next one. Its own
// palette (play.c): 3 is the floor, masking the body piece it slides over.
const tailRight = compose([
  [['..1111.', '.122221', '1222222', '1222222', '.122221', '..1111.'], 0, 1],
  [BEAD.map((r) => r.replace(/3/g, '2')), 5, 0],
], '3');
// A swallowed lump going down the body (src/play.c, gulp): a fat bead, 12x12
// in a 16x16 sprite centered on the body, so it bulges out past the beads.
const lump16 = [
  '................',
  '................',
  '.....111111.....',
  '...1133332211...',
  '...1332222221...',
  '..133222222221..',
  '..132222222221..',
  '..122222222221..',
  '..122222222221..',
  '..122222222221..',
  '..122222222221..',
  '...1222222221...',
  '...1122222211...',
  '.....111111.....',
  '................',
  '................',
];
/** Upside down: a down-facing piece faces up (8x16 sprites can't flip in Y alone). */
const flipY = (t) => [...t].reverse();
// A gem (a coin: it scores): 1 outline, 2 body, 3 shine. (T_FOOD: it was an
// apple once.)
const food = [
  '........',
  '..1111..',
  '.133221.',
  '13322221',
  '.122221.',
  '..1221..',
  '...11...',
  '........',
];
// A heart (food: it grows the noodle), in the spikes' palette: 1 shine, 2 the
// dark, 3 red.
const heart = [
  '.22.22..',
  '2332332.',
  '2133332.',
  '2333332.',
  '.23332..',
  '..232...',
  '...2....',
  '........',
];

/**
 * A tile squashed to w px wide (centered), for a spin: each column sampled from
 * the full width, then any row whose outline (color 1) was at an edge gets it
 * back at both its new edges. Rows: strings of '.' and digits.
 */
export function squash(rows, w) {
  const x0 = (8 - w) >> 1;
  return rows.map((r) => {
    const out = Array(8).fill('.');
    for (let x = 0; x < w; x++) out[x0 + x] = r[Math.floor(((x + 0.5) * 8) / w)];
    const first = r.search(/[^.]/), last = 7 - [...r].reverse().join('').search(/[^.]/);
    const a = out.findIndex((c) => c !== '.'), b = out.findLastIndex((c) => c !== '.');
    if (first >= 0 && a >= 0) {
      if (r[first] === '1') out[a] = '1';
      if (r[last] === '1') out[b] = '1';
    }
    return out.join('');
  });
}
// The food's spin (src/play.c swaps T_FOOD's pixels for these): 6, 4, then 3 px
// wide (edge on: outline, color, outline).
export const SPIN_WIDTHS = [6, 4, 3];

// A stone set in the floor: a room's shape is drawn in them, for the noodle to
// cover (1 face, 2 rune, 3 rim). Its own palette: src/play.c lights it up.
const mark = [
  '........',
  '.333333.',
  '.311113.',
  '.312213.',
  '.312213.',
  '.311113.',
  '.333333.',
  '........',
];
// The door in the back wall, its left half (the right is flipped): a barred
// gate under a lintel, and the dark way through once it opens.
const doorShut = [
  '22222222',
  '13313313',
  '13313313',
  '23323323',
  '13313313',
  '13313313',
  '13313313',
  '33333333',
];
const doorOpen = [
  '22222222',
  '33333333',
  '33333333',
  '33333333',
  '33333333',
  '33333333',
  '33333333',
  '33333333',
];
// Locked: a slab with a keyhole down the middle (its right half is a flip).
const doorLock = [
  '22222222',
  '13333333',
  '13111111',
  '13111133',
  '13111133',
  '13111113',
  '13111113',
  '33333333',
];
// The same three in the near (bottom) wall, its left half: an 8 px wall, the
// edge along its top.
const doorSShut = [
  '33333333',
  '13313313',
  '13313313',
  '23323323',
  '13313313',
  '13313313',
  '13313313',
  '13313313',
];
const doorSOpen = Array(8).fill('23333333');
const doorSLock = [
  '33333333',
  '21111111',
  '21111133',
  '21111133',
  '21111113',
  '21111113',
  '21111111',
  '22222222',
];
// And in a side wall's inner column, its top half (the bottom is a flip in Y,
// the right wall's a flip in X): bars across the way through.
const doorWShut = [
  '22222222',
  '33333333',
  '11111113',
  '33333333',
  '11111113',
  '33333333',
  '11111113',
  '33333333',
];
const doorWOpen = ['22222222', ...Array(7).fill('33333333')];
const doorWLock = [
  '22222222',
  '21111113',
  '21111113',
  '21111113',
  '21111113',
  '21111113',
  '21133113',
  '21133113',
];
// A small key (gold, on the lit stones' palette): 3 outline, 2 metal, 1 shine.
const key = [
  '........',
  '.333....',
  '3212333.',
  '32.22223',
  '3222323.',
  '.333.3..',
  '........',
  '........',
];
// The dungeon map (on the window, the HUD's palette: 0 dark, 2 green, 3 light):
// rooms seen, the room you're in, and the doors between (a dotted one is shut).
const mapRoom = Array(8).fill('22222222');
const mapHere = Array(8).fill('33333333');
const mapDoorH = ['........', '........', '........', '........', '........', '........', '22222222', '22222222'];
const mapShutH = ['........', '........', '........', '........', '........', '........', '22..22..', '22..22..'];
const mapDoorV = Array(8).fill('...22...');
const mapShutV = ['...22...', '...22...', '........', '........', '...22...', '...22...', '........', '........'];

// Buttons: 16x16 stones raised from the floor (1 face, 2 glyph and shade, 3
// rim), on the stones' palette (lit: pressed). A glyph in the middle says what
// kind: src/room.c picks one per button.
const buttonBase = [
  '................',
  '..333333333333..',
  '.31111111111113.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31111111111123.',
  '.31222222222223.',
  '..333333333333..',
  '................',
];
export const glyphs = {
  plain: ['......', '..22..', '.2..2.', '.2..2.', '..22..', '......'],
  one: ['..22..', '.222..', '..22..', '..22..', '..22..', '.2222.'],
  two: ['.222..', '2..22.', '...22.', '..22..', '.22...', '22222.'],
  three: ['2222..', '...22.', '.222..', '...22.', '...22.', '2222..'],
  head: ['.2222.', '232232', '222222', '222222', '.2222.', '..22..'],
  tail: ['....22', '...222', '..222.', '.222..', '222...', '22....'],
  heavy: ['22..22', '22..22', '......', '......', '22..22', '22..22'],
  timed: ['222222', '.2222.', '..22..', '..22..', '.2222.', '222222'],
};
const button = (g) => buttonBase.map((row, y) =>
  y < 5 || y > 10 ? row : row.slice(0, 5) + [...g[y - 5]].map((c, i) => (c === '.' ? row[5 + i] : c)).join('') + row.slice(11));

// Order matters: src/room.h names them (T_GRASS ...).

// --- Hazards: a spike plate set in a wall (palette PLAY_PAL_SPIKE: 1 steel,
// 2 dark steel, 3 red), its holes glowing red a moment before it fires, and the
// spikes out over the floor cell beside it (pointing down; right: transposed;
// src/play.c flips them for up and left) ---
const plate = [
  '22222222',
  '21111112',
  '21211212',
  '21111112',
  '21111112',
  '21211212',
  '21111112',
  '22222222',
];
const plateWarn = plate.map((r, y) => (y === 2 || y === 5 ? '21311312' : r));
const spikeDown = [
  '12211221',
  '12211221',
  '.12..12.',
  '.12..12.',
  '.12..12.',
  '..1...1.',
  '..1...1.',
  '........',
];

// Tiles only the pack art draws (tools/pack-art.mjs; src/room.c, ART_PACK): finer
// walls, and the floor's border. Here they're copies of the placeholders, never shown.
const [grassTL] = quarters(grass, 'grass');
const PACK_ONLY = {
  F_PLAIN: grassTL, F_BORD_T_A: grassTL, F_BORD_T_B: grassTL, F_BORD_B_A: grassTL, F_BORD_B_B: grassTL,
  F_BORD_L_A: grassTL, F_BORD_L_B: grassTL, F_CORNER_T: grassTL, F_CORNER_B: grassTL,
  W_TOP_OUT: wallCap, W_TOP_CORNER: wallCap, W_TOP_A: wallCap, W_TOP_B: wallCap,
  W_FACE_OUT: wallCap, W_FACE_CORNER: wallEdge, W_FACE_A: wallFace, W_FACE_B: wallFace,
  W_SIDE_OUT_A: wallCap, W_SIDE_OUT_B: wallCap, W_SIDE_A: wallEdge, W_SIDE_B: wallEdge,
  W_NEAR_OUT: wallCap, W_NEAR_CORNER: wallCorner, W_NEAR_A: wallBottom, W_NEAR_B: wallBottom,
};

// A pot (16x16): bite it to smash it, and it leaves gems. In the walls' colors:
// 1 light, 2 clay, 3 dark.
const pot = [
  '................',
  '.....333333.....',
  '....31111113....',
  '.....322223.....',
  '......3223......',
  '....33222233....',
  '..332111122233..',
  '.32111111222223.',
  '.31111112222223.',
  '.31111122222223.',
  '.32111222222223.',
  '.32222222222223.',
  '..322222222223..',
  '...3322222233...',
  '.....333333.....',
  '................',
];
// A block the head shoves (16x16), in the walls' colors.
const block = [
  '.33333333333333.',
  '3111111111111123',
  '3122222222222223',
  '3122222222222223',
  '3122222322222223',
  '3122222232222223',
  '3122222222222223',
  '3122223222222223',
  '3122222222222223',
  '3122222222232223',
  '3122222222222223',
  '3122222222222223',
  '3122222222222223',
  '3222222222222223',
  '3333333333333333',
  '.33333333333333.',
];
// A cracked wall where a door could be (bite it open): the crack drawn over the
// wall. Its other half is a flip.
export const CRACK = [
  '.......3',
  '......33',
  '......3.',
  '.....33.',
  '......3.',
  '......33',
  '.....3..',
  '....33..',
];
export const CRACK_SIDE = [
  '....3...',
  '...33...',
  '...3....',
  '..33....',
  '...33...',
  '....33..',
  '.....3..',
  '....33..',
];
const cracked = (t, c) => t.map((r, y) => [...r].map((p, x) => (c[y][x] === '.' ? p : c[y][x])).join(''));
export const BOARD_TILES = [
  ...quarters(grass, 'grass'),  // T_GRASS: 4 tiles
  wallCap, wallEdge, wallFace, wallBottom, wallCorner,  // T_WALL_CAP ... T_WALL_CORNER
  segment, transpose(segment), bend, transpose(bend), food,  // T_TUBE_H, T_TUBE_V, T_BEND_H, T_BEND_V, T_FOOD
  mark, doorShut, doorOpen,  // T_MARK, T_DOOR_SHUT, T_DOOR_OPEN
  // T_BUTTON: 4 tiles each (TL TR BL BR), in BUTTON_* order (src/room.h)
  ...['plain', 'one', 'two', 'three', 'head', 'tail', 'heavy', 'timed'].flatMap((g) => quarters(button(glyphs[g]), g)),
  doorLock,                         // T_DOOR_LOCK
  doorSShut, doorSOpen, doorSLock,  // T_DOORS_SHUT ... (the near wall)
  doorWShut, doorWOpen, doorWLock,  // T_DOORW_SHUT ... (a side wall)
  key,                              // T_KEY
  mapRoom, mapHere, mapDoorH, mapDoorV, mapShutH, mapShutV,  // T_MAP_ROOM ...
  plate, plateWarn, spikeDown, transpose(spikeDown),  // T_PLATE, T_PLATE_WARN, T_SPIKE_D, T_SPIKE_R
  ...quarters(pot, 'pot'),  // T_POT: TL TR BL BR
  ...quarters(block, 'block'),  // T_BLOCK
  cracked(wallFace, CRACK), cracked(wallBottom, CRACK), cracked(wallEdge, CRACK_SIDE),  // T_CRACK_UP, _DOWN, _SIDE
  heart,  // T_HEART
];
const PACK_FIRST = BOARD_TILES.length;
BOARD_TILES.push(...Object.values(PACK_ONLY));
// The food spinning (both arts; the pack's squash its own gem: tools/pack-art.mjs).
const SPIN_FIRST = BOARD_TILES.length;
BOARD_TILES.push(...SPIN_WIDTHS.map((w) => squash(food, w)));
const SPIN_NAMES = SPIN_WIDTHS.map((_, i) => `FOOD_SPIN_${i + 1}`);

// Board tiles by name, for the pack art to replace (tools/pack-art.mjs). The
// pack-only ones are also #defined in build/gen/board.h as BOARD_<name>.
const BUTTON_FIRST = BOARD_TILES.indexOf(doorOpen) + 1;
const PLATE_AT = BOARD_TILES.indexOf(plate);
const POT_AT = PLATE_AT + 4;
const BLOCK_AT = POT_AT + 4;
export const BOARD_NAMES = {
  GRASS_TL: 0, GRASS_TR: 1, GRASS_BL: 2, GRASS_BR: 3, FOOD: BOARD_TILES.indexOf(food),
  DOOR_SHUT: BOARD_TILES.indexOf(doorShut), DOOR_OPEN: BOARD_TILES.indexOf(doorOpen), DOOR_LOCK: BOARD_TILES.indexOf(doorLock),
  // BUTTON_<glyph>_<quarter>: BUTTON_PLAIN_TL ... BUTTON_TIMED_BR
  ...Object.fromEntries(Object.keys(glyphs).flatMap((g, i) => ['TL', 'TR', 'BL', 'BR'].map((q, k) => [`BUTTON_${g.toUpperCase()}_${q}`, BUTTON_FIRST + i * 4 + k]))),
  PLATE: PLATE_AT, PLATE_WARN: PLATE_AT + 1, SPIKE_D: PLATE_AT + 2, SPIKE_R: PLATE_AT + 3,
  POT_TL: POT_AT, POT_TR: POT_AT + 1, POT_BL: POT_AT + 2, POT_BR: POT_AT + 3,
  BLOCK_TL: BLOCK_AT, BLOCK_TR: BLOCK_AT + 1, BLOCK_BL: BLOCK_AT + 2, BLOCK_BR: BLOCK_AT + 3,
  CRACK_UP: BLOCK_AT + 4, CRACK_DOWN: BLOCK_AT + 5, CRACK_SIDE: BLOCK_AT + 6,
  ...Object.fromEntries(Object.keys(PACK_ONLY).map((k, i) => [k, PACK_FIRST + i])),
  ...Object.fromEntries(SPIN_NAMES.map((k, i) => [k, SPIN_FIRST + i])),
};
export const BOARD_DEFINES = [...Object.keys(PACK_ONLY), ...SPIN_NAMES];

// The noodle's moving ends as sprites (src/play.c slides them between cells):
// 8x16 sprite mode, so each 8x8 picture is the top of a pair with a blank bottom.
// A vertical flip in 8x16 mode swaps the pair's halves too (the picture would
// land 8 px low), so up-facing pieces are their own tiles; left is a flip of right.
// Order matters: src/play.c names them (S_HEAD_R ...).
const blank = Array(8).fill('........');
// The beetle, 16x16 from above: its left column (top, then bottom); the right is
// a flip. Two steps of its legs, and cracked (its shell split, soft inside).
// Sprite colors: 1 shine, 2 shell, 3 outline and legs.
const beetleA = [
  '....3...',
  '.....3..',
  '....3333',
  '...32222',
  '.3.33333',
  '..311113',
  '.3122223',
  '3.122223',
  '..122223',
  '.3122223',
  '3.122223',
  '..122223',
  '..312223',
  '...33333',
  '....3...',
  '........',
];
const beetleB = beetleA.map((r, y) => ([4, 7, 10].includes(y) ? r.replace(/^\.3|^3\./, (m) => m[1] + m[0]) : r));
const beetleCracked = [
  '....3...',
  '.....3..',
  '....3333',
  '...32222',
  '.3.33333',
  '..311.3.',
  '.3122.3.',
  '3.1223..',
  '..12.3..',
  '.3122.3.',
  '3.1223..',
  '..123...',
  '..3122.3',
  '...33333',
  '....3...',
  '........',
];
// A blade trap, 16x16: a spiked steel ball, its left column (the right is a
// flip). Sprite colors: 1 shine, 2 steel, 3 outline.
const blade = [
  '.......3',
  '......31',
  '.3...312',
  '.33.3122',
  '..331222',
  '..312222',
  '.3122221',
  '31222211',
  '31222211',
  '.3122221',
  '..312222',
  '..331222',
  '.33.3122',
  '.3...312',
  '......31',
  '.......3',
];
// The head's quarters by name, for the pack art to replace (tools/pack-art.mjs).
export const NOODLE_NAMES = { HEAD_TL: 0, HEAD_BL: 1, HEAD_TR: 2, HEAD_BR: 3 };
export const NOODLE_SPRITE_TILES = [
  quarter16(head16, 0, 0), quarter16(head16, 0, 1),  // S_HEAD: its left column
  quarter16(head16, 1, 0), quarter16(head16, 1, 1),  // ... and its right
  tailRight, blank,                    // S_TAIL_R
  transpose(tailRight), blank,         // S_TAIL_D
  flipY(transpose(tailRight)), blank,  // S_TAIL_U
  beetleA.slice(0, 8), beetleA.slice(8),              // S_BEETLE
  beetleB.slice(0, 8), beetleB.slice(8),              // S_BEETLE + 2: its other step
  beetleCracked.slice(0, 8), beetleCracked.slice(8),  // S_BEETLE + 4
  blade.slice(0, 8), blade.slice(8),                  // S_BLADE
  quarter16(lump16, 0, 0), quarter16(lump16, 0, 1),   // S_GULP: its left column
  quarter16(lump16, 1, 0), quarter16(lump16, 1, 1),   // ... and its right
];

/** 8 strings -> 16 bytes of 2bpp. */
export function asciiTile(rows, name = 'tile') {
  if (rows.length !== 8 || rows.some((r) => r.length !== 8)) throw new Error(`${name}: a tile is 8 rows of 8 characters`);
  const out = [];
  for (const row of rows) {
    let lo = 0, hi = 0;
    for (let x = 0; x < 8; x++) {
      const c = row[x] === '.' ? 0 : Number(row[x]);
      if (!(c >= 0 && c <= 3)) throw new Error(`${name}: bad color '${row[x]}'`);
      lo |= (c & 1) << (7 - x);
      hi |= (c >> 1) << (7 - x);
    }
    out.push(lo, hi);
  }
  return out;
}

// --- The skeleton (a 16x16 sprite, 1 bone white, 2 grey, 3 outline): a
// placeholder for the pack's (tools/pack-art.mjs SKELETON), with the same
// animations and frame counts, which src/play.c counts on: walking (standing,
// then two strides), throwing (winding up, letting go), fallen apart (a pile,
// then getting up), and its bone, spinning ---
const skFront = [
  '................',
  '.....333333.....',
  '....31111113....',
  '...3111111113...',
  '...3133113313...',
  '...3133113313...',
  '...3111111113...',
  '....31212123....',
  '.....333333.....',
  '...3.31111.3....',
  '..313.3223.313..',
  '...3.31111.3....',
  '.....32112......',
  '.....31.13......',
  '.....31.13......',
  '....333.333.....',
];
const skBack = skFront.map((r, y) => (y === 4 || y === 5 ? '...3111111113...' : y === 7 ? '....31111113....' : r));
const skSide = [
  '................',
  '.....333333.....',
  '....31111113....',
  '...3111111113...',
  '...3111113313...',
  '...3111113313...',
  '...3111111113...',
  '....3111212.....',
  '.....33333......',
  '.....311113.....',
  '....3122213.....',
  '.....311113.....',
  '.....32112......',
  '.....31.13......',
  '.....31.13......',
  '.....333333.....',
];
const skStride = (a, flip) => {
  const legs = ['....31...13.....', '...31.....13....', '...33.....33....'];
  const b = a.slice(0, 13).concat(legs);
  return flip ? b.map((r, y) => (y >= 13 ? [...r].reverse().join('') : r)) : b;
};
const skWind = (a) => a.map((r, y) => (y === 0 ? '..........33....' : y === 1 ? '.....33333133...' : r));
const skThrow = (a) => a.map((r, y) => (y === 9 ? '...3.311113.....' : y === 10 ? '..3123122213....' : y === 11 ? '..3133311113....' : r));
// Bitten, it falls apart: the skull hops about on its own.
const skSkull = [
  ...Array(9).fill('................'),
  '......3333......',
  '.....311113.....',
  '....31331133....',
  '....31111113....',
  '.....312123.....',
  '......3333......',
  '................',
];
const skRising = [
  ...Array(4).fill('................'),
  '......3333......',
  '.....311113.....',
  '....31331133....',
  '....31111113....',
  '.....312123.....',
  '.....333333.....',
  '....3.3113.3....',
  '...313.33.313...',
  '...3.3111.3.....',
  '.33..3.33.3.33..',
  '3113.......3113.',
  '.33.........33..',
];
const skBone = [
  ...Array(6).fill('................'),
  '....33....33....',
  '...3113333113...',
  '....311111113...',
  '...3113333113...',
  '....33....33....',
  ...Array(5).fill('................'),
];
// The puff a skull goes up in (bitten again): the half that blows right; the
// game mirrors it for the left.
const poof = [[
  ...Array(6).fill('................'),
  '111.............',
  '1111............',
  '11111...........',
  '11111...........',
  '21111...........',
  '2211............',
  '222.............',
  ...Array(3).fill('................'),
], [
  ...Array(3).fill('................'),
  '....111.........',
  '1..11111........',
  '1111111111......',
  '111111111111....',
  '1111111111111...',
  '21111111111111..',
  '2211111111111...',
  '.221111221111...',
  '..2222..22222...',
  ...Array(4).fill('................'),
], [
  '................',
  '................',
  '.........111....',
  '........11111...',
  '........111111..',
  '.........2111...',
  '..........22....',
  '................',
  '................',
  '................',
  '...........11...',
  '..........1111..',
  '..........2112..',
  '...........22...',
  '................',
  '................',
]];
// A slime (my own drawing; the beetle's palette): sitting, and stretched up
// mid-hop. Its small half: the same, smaller (it hops, but doesn't stretch).
const slime = [
  ...Array(5).fill('................'),
  '......3333......',
  '....33111133....',
  '...3112222223...',
  '..312122222223..',
  '..312222222223..',
  '.31222222222223.',
  '.32222222222223.',
  '.32222222222223.',
  '..322222222223..',
  '...3333333333...',
  '................',
];
const slimeHop = [
  ...Array(3).fill('................'),
  '.......33.......',
  '.....331133.....',
  '....31122223....',
  '...3121222223...',
  '...3122222223...',
  '...3122222223...',
  '...3222222223...',
  '...3222222223...',
  '...3222222223...',
  '...3222222223...',
  '....32222223....',
  '.....333333.....',
  '................',
];
const slimelet = [
  ...Array(10).fill('................'),
  '......33........',
  '.....3113.......',
  '....312223......',
  '....322223......',
  '.....3333.......',
  '................',
].map((r) => '.' + r.slice(0, 15));
// The king slime (my own drawing): 32x32, its left half (the game mirrors it),
// top then bottom: a crown on a big slime.
const kingHalf = [[
  '................',
  '................',
  '................',
  '................',
  '..........1...1.',
  '..........11.111',
  '..........111111',
  '..........121111',
  '..........111111',
  '..........333333',
  '.......333222222',
  '.....33222222222',
  '....321122222222',
  '...3211222222222',
  '...3212222222222',
  '..32122222222222',
], [
  '..32222222222222',
  '.322222222222222',
  '.322222222222222',
  '.322222222222222',
  '3222222222222222',
  '3222222222222222',
  '3222222222222222',
  '3222222222222222',
  '3222222222222222',
  '3222222222222222',
  '.322222222222222',
  '.322222222222222',
  '..33222222222222',
  '....333333333333',
  '................',
  '................',
]];
// 16x16 transposed: the bone on end.
const transpose16 = (t) => t.map((_, y) => t.map((row) => row[y]).join(''));
export const SKELETON_ANIMS = {
  walk_right: [skSide, skStride(skSide), skStride(skSide, 1)],
  walk_up: [skBack, skStride(skBack), skStride(skBack, 1)],
  walk_down: [skFront, skStride(skFront), skStride(skFront, 1)],
  throw_right: [skWind(skSide), skThrow(skSide)],
  throw_up: [skWind(skBack), skBack],
  throw_down: [skWind(skFront), skFront],
  skull: [skSkull, skRising],
  bone: [skBone, skBone, transpose16(skBone), transpose16(skBone)],
  poof,
  slime: [slime, slimeHop],
  slimelet: [slimelet],
  king: kingHalf,
};
