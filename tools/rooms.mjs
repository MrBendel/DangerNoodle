// Dungeons from text: dungeons/*.txt (in name order) -> build/gen/dungeons.h
// (the counts, for src/game.h) and build/gen/rooms_data.h (the room table,
// included by src/room.c). Never committed; rebuilt when a file changes.
//
// The format (one dungeon a file; '#' starts a comment, but in a '|' row it's a stone):
//
//   dungeon FIRST DUNGEON          its name
//   room ENTRANCE                  a room (its name, up to 18 characters) ...
//   at 2 2                         ... its place on the dungeon's grid (x, y)
//   start 7 6                      the head's cell on a new game (heading right)
//   length 3 need 3 food 1         the length it grows out to, the length its
//                                  puzzle needs (enemies come in until you are),
//                                  and what a gem is worth
//   doors right=lock left=open     its doors by side (right left up down):
//                                  wall (the default), open, mine (a shutter that
//                                  opens when this room is solved), theirs (...
//                                  when the room beyond is), lock (a key opens it),
//                                  crack (a cracked wall: a bite opens it; give
//                                  both rooms' sides it)
//   goal                           this room clears the dungeon
//   key 9 10                       a key at a cell (out once the room's solved)
//   key drop                       the key comes from the room's last enemy
//   spikes up 4 14 0               spikes in a wall (right left up down), from a
//                                  cell along it, how many, and their phase
//                                  (frames into the spike clock, < 180)
//   patrol 0 4 right 4             a blade patrol: its block, its way, and how
//                                  many blocks it goes
//   floor                          then the room, a character a block (16x16):
//   P......P                       8 x 7 is a screen; up to 14 x 14 scrolls
//   ........
//   |..........###..               '|' rows: the floor's cells (8x8), for a
//                                  shape's stones ('#'), top row first
//
// Floor characters (blocks):
//   .  floor              P  a pot (bite it for gems)
//   B  a beetle           S  a skeleton (throws bones)
//   G  a slime (bitten, it splits in two halves: bite or eat each)
//   K  the King Slime (2x2 blocks: K is its top-left; three bites)
//   X  a blade trap       o  a button that stays down
//   O  a heavy button (all four cells; stays down)
//   +  a button held down only while covered
//   t  a timed button     1 2 3  buttons pressed in turn
//   H  only the head presses it      T  only the tail tip does
//   =  a block the head shoves (onto a button, it holds it down)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DUNGEON_DIR = path.join(ROOT, 'dungeons');
const GEN_DIR = path.join(ROOT, 'build', 'gen');

const SIDES = ['right', 'left', 'up', 'down'];  // DIR_* order
const DOORS = { wall: 'D_WALL', open: 'D_OPEN', mine: 'D_MINE', theirs: 'D_THEIRS', lock: 'D_LOCK', crack: 'D_CRACK' };
const BUTTONS = {
  o: 'SW_LATCH', O: 'SW_LATCH | SW_HEAVY', '+': '0', t: 'SW_TIMED',
  1: 'SW_ORDER(1)', 2: 'SW_ORDER(2)', 3: 'SW_ORDER(3)', H: 'SW_HEAD', T: 'SW_TAIL',
};
const KEYWORDS = new Set(['dungeon', 'room', 'at', 'start', 'length', 'doors', 'goal', 'key', 'spikes', 'patrol', 'floor']);
const NAME_MAX = 18;

/** Parse one dungeon file: { name, rooms: [...] }. */
export function parseDungeon(file) {
  const text = fs.readFileSync(file, 'utf8');
  const where = (n) => `${path.relative(ROOT, file)}:${n}`;
  const d = { name: '', rooms: [] };
  let room = null, inFloor = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    // '#' starts a comment, except in a stone row ('|'), where it's a stone.
    const t = raw.trim();
    const line = t.startsWith('|') ? t.replace(/\s+#.*$/, '') : t.replace(/#.*$/, '').trim();
    if (!line) return;
    const fail = (msg) => { throw new Error(`${where(n)}: ${msg}`); };
    const [word, ...args] = line.split(/\s+/);
    if (KEYWORDS.has(word)) inFloor = false;
    if (line.startsWith('|')) {
      if (!room) fail('stones outside a room');
      room.cells.push(line.slice(1));
      return;
    }
    if (inFloor || !KEYWORDS.has(word)) {
      if (!room || !inFloor) fail(`unknown line "${line}"`);
      if (/[^.PBSGKXoO+t123HT=]/.test(line)) fail(`unknown floor character in "${line}"`);
      room.floor.push(line);
      return;
    }
    const num = (k) => {
      const v = Number(args[k]);
      if (!Number.isInteger(v) || v < 0 || v > 255) fail(`"${word}" wants a number, got "${args[k]}"`);
      return v;
    };
    const side = (s) => {
      const k = SIDES.indexOf(s);
      if (k < 0) fail(`"${s}" isn't a side (right left up down)`);
      return k;
    };
    switch (word) {
      case 'dungeon': d.name = args.join(' '); break;
      case 'room': {
        const name = args.join(' ');
        if (!name || name.length > NAME_MAX) fail(`a room's name is 1 to ${NAME_MAX} characters`);
        room = { name, at: null, start: null, length: 3, need: 3, food: 1, doors: ['D_WALL', 'D_WALL', 'D_WALL', 'D_WALL'],
          goal: false, key: null, spikes: [], patrols: [], floor: [], cells: [], line: n };
        d.rooms.push(room);
        break;
      }
      default: {
        if (!room) fail(`"${word}" outside a room`);
        if (word === 'at') room.at = [num(0), num(1)];
        else if (word === 'start') room.start = [num(0), num(1)];
        else if (word === 'length') {
          // "length 3 need 3 food 1": the first number is the length.
          room.length = num(0);
          for (let k = 1; k < args.length; k += 2) {
            if (args[k] === 'need') room.need = num(k + 1);
            else if (args[k] === 'food') room.food = num(k + 1);
            else fail(`unknown "${args[k]}" (need, food)`);
          }
        } else if (word === 'doors') {
          for (const a of args) {
            const [s, kind] = a.split('=');
            if (!DOORS[kind]) fail(`"${kind}" isn't a door (${Object.keys(DOORS).join(' ')})`);
            room.doors[side(s)] = DOORS[kind];
          }
        } else if (word === 'goal') room.goal = true;
        else if (word === 'key') room.key = args[0] === 'drop' ? 'drop' : [num(0), num(1)];
        else if (word === 'spikes') room.spikes.push([side(args[0]), num(1), num(2), num(3)]);
        else if (word === 'patrol') room.patrols.push([num(0), num(1), side(args[2]), num(3)]);
        else if (word === 'floor') inFloor = true;
      }
    }
  });
  for (const r of d.rooms) {
    const fail = (msg) => { throw new Error(`${where(r.line)}: room ${r.name}: ${msg}`); };
    if (!r.at) fail('no "at"');
    if (r.at[0] > 4 || r.at[1] > 3) fail('the map has room for a dungeon 5 x 4 rooms (at 0 0 to 4 3)');
    if (!r.start) fail('no "start"');
    const bh = r.floor.length, bw = r.floor[0]?.length ?? 0;
    if (bw < 8 || bh < 7 || bw > 14 || bh > 14) fail(`its floor is ${bw}x${bh} blocks (8x7 to 14x14)`);
    if (r.floor.some((row) => row.length !== bw)) fail('its floor rows differ in length');
    if (r.cells.length > bh * 2 || r.cells.some((row) => row.length > bw * 2)) fail('its stone rows go past the floor');
  }
  return d;
}

/** All the dungeons, in file name order. */
export function loadDungeons() {
  const files = fs.readdirSync(DUNGEON_DIR).filter((f) => f.endsWith('.txt')).sort();
  if (!files.length) throw new Error('no dungeons in dungeons/');
  return files.map((f) => parseDungeon(path.join(DUNGEON_DIR, f)));
}

/** A room's objects, as src/room.c reads them (O_* codes). */
function objects(r) {
  const o = [];
  const stones = [];
  r.cells.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') stones.push(2 + x, 2 + y);
  }));
  if (stones.length) o.push('O_STONES', stones.length / 2, ...stones);
  r.floor.forEach((row, by) => [...row].forEach((c, bx) => {
    if (c in BUTTONS) o.push('O_BUTTON', BUTTONS[c], bx, by);
    else if (c === 'B') o.push('O_BEETLE', bx, by);
    else if (c === 'S') o.push('O_SKELETON', bx, by);
    else if (c === 'G') o.push('O_SLIME', bx, by);
    else if (c === 'K') {
      if (bx + 1 >= r.floor[0].length || by + 1 >= r.floor.length) throw new Error(`room ${r.name}: the King Slime (K) is 2x2 blocks: it doesn't fit at ${bx} ${by}`);
      o.push('O_KING', bx, by);
    }
    else if (c === 'P') o.push('O_POT', bx, by);
    else if (c === 'X') o.push('O_BLADE', bx, by);
    else if (c === '=') o.push('O_BLOCK', bx, by);
  }));
  const dir = (k) => `DIR_${SIDES[k].toUpperCase()}`;
  for (const [bx, by, d, n] of r.patrols) o.push('O_PATROL', bx, by, dir(d), n);
  if (r.key === 'drop') o.push('O_KEY_DROP');
  else if (r.key) o.push('O_KEY', ...r.key);
  for (const [d, from, n, phase] of r.spikes) o.push('O_SPIKES', dir(d), from, n, phase);
  o.push('O_END');
  return o;
}

const write = (file, text) => {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
};

/** Writes build/gen/dungeons.h and rooms_data.h if they changed. */
export function buildRooms() {
  fs.mkdirSync(GEN_DIR, { recursive: true });
  const dungeons = loadDungeons();
  const rooms = dungeons.flatMap((d, k) => d.rooms.map((r) => ({ ...r, dungeon: k })));
  if (rooms.length > 64) throw new Error('more than 64 rooms');
  // Rooms on the same grid square of one dungeon would be ambiguous.
  const seen = new Set();
  for (const r of rooms) {
    const k = `${r.dungeon}:${r.at}`;
    if (seen.has(k)) throw new Error(`room ${r.name}: another room is at ${r.at} in its dungeon`);
    seen.add(k);
  }
  const head = [
    '// Generated by tools/rooms.mjs from dungeons/*.txt. Do not edit.',
    '#ifndef GEN_DUNGEONS_H', '#define GEN_DUNGEONS_H',
    `#define ROOM_COUNT ${rooms.length}`,
    `#define DUNGEON_COUNT ${dungeons.length}`,
    '#endif', '',
  ].join('\n');
  write(path.join(GEN_DIR, 'dungeons.h'), head);
  const lines = ['// Generated by tools/rooms.mjs from dungeons/*.txt. Do not edit.',
    '// Included by src/room.c (its O_*, D_* and Room).'];
  rooms.forEach((r, i) => lines.push(`static const uint8_t room_objects_${i}[] = {${objects(r).join(', ')}};`));
  lines.push('static const Room rooms[ROOM_COUNT] = {');
  rooms.forEach((r, i) => {
    const bw = r.floor[0].length, bh = r.floor.length;
    lines.push(`    {${bw}, ${bh}, ${r.start[0]}, ${r.start[1]}, ${r.length}, ${r.need}, ${r.food}, ${r.at[0]}, ${r.at[1]}, ` +
      `{${r.doors.join(', ')}}, room_objects_${i}, ${JSON.stringify(r.name)}, ${r.dungeon}, ${r.goal ? 1 : 0}},`);
  });
  lines.push('};');
  lines.push(`static const char *const dungeon_names[DUNGEON_COUNT] = {${dungeons.map((d) => JSON.stringify(d.name)).join(', ')}};`, '');
  write(path.join(GEN_DIR, 'rooms_data.h'), lines.join('\n'));
  return rooms;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rooms = buildRooms();
  console.log(`[rooms] ${rooms.length} rooms`);
}
