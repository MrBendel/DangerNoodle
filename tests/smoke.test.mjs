// The game shell (title -> play -> game over -> title) and the placeholder
// noodle game. Keep at least "boots" and one golden screen per major screen.
import { test } from 'node:test';
import {
  assert, matchGolden, settle, bootToTitle, startGame, moves, FRAME_LIMIT,
  TITLE, PLAY, GAME_OVER, RIGHT, LEFT, UP, DOWN,
} from './helpers.mjs';
import { loadDungeons } from '../tools/rooms.mjs';

const ROOM_COUNT = loadDungeons().reduce((n, d) => n + d.rooms.length, 0);

// The first dungeon's rooms (dungeons/1-first.txt), by id; the study dungeon's follow.
const ROOMS = { ENTRANCE: 0, TWO: 1, QUICK: 2, S: 3, CORNERS: 4, BITE: 5, RING: 6, GUARD: 7, HEADTAIL: 8, ORDER: 9, HEAVY: 10, TREASURE: 11, BLADES: 12, SPIKES: 13, BONES: 14,
  ARRIVAL: 15, DEN: 16, SHOVE: 17, CACHE: 18, HALL: 19, GATE: 20, THRONE: 21, STUDY_TREASURE: 22 };
const NONE = 0xFF;

test('boots to the title screen and runs one loop per frame', () => {
  const emu = bootToTitle();
  const f0 = emu.v('frame_count', 'u16');
  emu.run(60);
  const fc = emu.v('frame_count', 'u16') - f0;
  // One game loop per frame: a slowdown or a hang shows up here.
  assert.ok(fc >= 59 && fc <= 61, `frame_count advanced ${fc} in 60 frames`);
});

test('the title waits for START', () => {
  const emu = bootToTitle().hold('RIGHT+UP+B+SELECT', 60).idle(5);
  assert.equal(emu.v('game_state'), TITLE);
});

test('START begins a game seeded by press timing', () => {
  const play = (wait) => settle(bootToTitle().idle(wait).tap('START'), PLAY, 'play state');
  const a = play(10), b = play(37);
  assert.notEqual(a.v('game_seed', 'u16'), b.v('game_seed', 'u16'));
  // Same timing, same seed: replays reproduce games.
  assert.equal(play(10).v('game_seed', 'u16'), a.v('game_seed', 'u16'));
});

test('the noodle starts 3 long heading right, and keeps moving on its own', () => {
  const emu = startGame();
  assert.equal(emu.v('noodle_len'), 3);
  assert.equal(emu.v('noodle_dir'), RIGHT);
  const x0 = emu.v('head_x');
  moves(emu, 3);
  assert.equal(emu.v('head_x'), x0 + 3);
});

test('the d-pad turns it', () => {
  const emu = startGame();
  emu.tap('DOWN');
  moves(emu);
  assert.equal(emu.v('noodle_dir'), DOWN);
  // Two quick turns between moves both happen: DOWN -> LEFT -> UP is a U-turn.
  const y = emu.v('head_y');
  emu.tap('LEFT').tap('UP');
  moves(emu, 2);
  assert.equal(emu.v('noodle_dir'), UP);
  assert.equal(emu.v('head_y'), y - 1);
});

test('the opposite way doubles it back in a hairpin, away from its body', () => {
  const emu = startGame();
  const x = emu.v('head_x'), y = emu.v('head_y');
  // Heading right, never turned: it bends up first.
  emu.tap('LEFT');
  moves(emu);
  assert.equal(emu.v('noodle_dir'), UP, 'first a step to the side');
  moves(emu);
  assert.equal(emu.v('noodle_dir'), LEFT);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [x - 1, y - 1], 'running back beside itself');
  // Again: it bends the way it went before its last turn (up), not into its body.
  emu.tap('RIGHT');
  moves(emu, 2);
  assert.equal(emu.v('noodle_dir'), RIGHT);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [x, y - 2]);
  assert.equal(emu.v('dead_timer'), 0);
});

test('a hairpin into a wall bends the other way', () => {
  const emu = startGame();
  // Up against the back wall (row 2 is the top open row), heading right.
  emu.tap('UP');
  emu.until((e) => e.v('head_y') === 2, 300, 'the top row');
  emu.tap('RIGHT');
  moves(emu);
  const x = emu.v('head_x');
  emu.tap('LEFT');
  moves(emu, 2);
  assert.equal(emu.v('noodle_dir'), LEFT);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [x - 1, 3]);
  assert.equal(emu.v('dead_timer'), 0);
});

test('a one-screen room is 8x7 blocks and fills the playfield', () => {
  const emu = startGame();
  assert.deepEqual([emu.v('room_bw'), emu.v('room_bh')], [8, 7]);
  assert.deepEqual([emu.v('room_tw'), emu.v('room_th')], [20, 17], '16 px back and side walls, an 8 px near wall');
  assert.deepEqual([emu.v('room_x1'), emu.v('room_y1')], [17, 15], 'the last open column and row');
  moves(emu, 5);
  assert.deepEqual([emu.v('scroll_x'), emu.v('scroll_y')], [0, 0], 'it never scrolls');
});

test('a bigger room scrolls after the head, looking ahead', () => {
  const emu = startGame(undefined, 4242, ROOMS.RING);
  assert.deepEqual([emu.v('room_tw'), emu.v('room_th')], [32, 27]);
  // The head starts near the top-left corner: the view is there too, already
  // looking a little ahead (right).
  assert.deepEqual([emu.v('scroll_x'), emu.v('scroll_y')], [7 * 8 + 4 - 80 + 24, 0]);
  // Heading right across the room, the view follows with the head left of centre.
  emu.until((e) => e.v('head_x') === 18, 300, 'the middle of the room');
  emu.idle(20);
  const sx = emu.v('scroll_x');
  const onScreen = emu.v('head_x') * 8 - sx;
  assert.ok(sx > 0, 'scrolled right');
  assert.ok(onScreen >= 40 && onScreen < 80, `head at screen x ${onScreen}: behind centre, room to see ahead`);
  // Down to the bottom row, then right to the last column: the view scrolls
  // down and right, and stops at the room's edges.
  emu.tap('DOWN');
  emu.until((e) => e.v('head_y') === emu.v('room_y1'), 300, 'the bottom row');
  emu.tap('RIGHT');
  emu.until((e) => e.v('head_x') === emu.v('room_x1'), 300, 'the last column');
  assert.equal(emu.v('dead_timer'), 0);
  assert.equal(emu.v('scroll_y'), 27 * 8 - 136, 'the near wall at the bottom of the view');
  assert.equal(emu.v('scroll_x'), 32 * 8 - 160, 'the right wall at the right of the view');
});

test('screen: a bigger room, scrolled', () => {
  const emu = startGame(undefined, 4242, ROOMS.RING);
  emu.tap('DOWN');
  moves(emu, 8);
  matchGolden(emu.idle(30), 'play-big-room');
});

/** Segments swallowed, still going down the body (play.c, gl_n). */
const gulped = (emu) => [0, 1, 2].reduce((n, i) => n + emu.read8(emu.symbols.addr('gl_n') + i), 0);
/** Wait for what it ate to reach the tail and grow there. */
const digest = (emu) => emu.until((e) => !gulped(e) && !e.v('grow_pending'), 300, 'the tail growing');

/** Gems on the floor (play.c, gem_x: 0xFF is none). */
const gems = (emu) => [...Array(8).keys()].filter((i) => emu.read8(emu.symbols.addr('gem_x') + i) !== 0xFF).length;
/** A gem (slot 0) at cell (x, y); or a heart. */
const putGem = (emu, x, y, heart = 0) => {
  emu.write8(emu.symbols.addr('gem_x'), x);
  emu.write8(emu.symbols.addr('gem_y'), y);
  emu.write8(emu.symbols.addr('gem_heart'), heart);
  return emu;
};
const putHeart = (emu, x, y) => putGem(emu, x, y, 1);

test('no gems are handed out: the floor starts bare', () => {
  const emu = startGame();
  assert.equal(gems(emu), 0);
  moves(emu, 3);
  assert.equal(gems(emu), 0);
});

test('a gem is a coin: it scores, and the noodle doesn\'t grow', () => {
  const emu = startGame();
  putGem(emu, emu.v('head_x') + 1, emu.v('head_y'));
  moves(emu);
  assert.equal(emu.v('score', 'u16'), 1);
  assert.equal(gulped(emu) + emu.v('grow_pending'), 0);
  assert.equal(gems(emu), 0, 'none comes back');
});

test('a heart is food: the tail grows when the lump gets down to it', () => {
  const emu = startGame();
  putHeart(emu, emu.v('head_x') + 1, emu.v('head_y'));
  moves(emu);
  assert.equal(emu.v('score', 'u16'), 0, 'no points');
  assert.equal(emu.v('noodle_len'), 3, 'not yet');
  assert.equal(gulped(emu), emu.v('room_food'), 'on its way down');
  assert.equal(gems(emu), 0, 'none comes back');
  digest(emu);
  assert.equal(emu.v('noodle_len'), 4);
});

test('chasing its own tail while it grows: the growth waits, the head goes on', () => {
  const emu = grow(startGame(), 1);
  digest(emu);  // 4 long, heading right
  turn(emu, 'DOWN');
  turn(emu, 'LEFT');  // a square: the tail is just above the head
  emu.write8(emu.symbols.addr('grow_pending'), 1);
  const at = [emu.v('head_x'), emu.v('head_y')];
  turn(emu, 'UP');
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [at[0], at[1] - 1], 'into where the tail was');
  assert.equal(emu.v('noodle_parked'), 0);
  assert.equal(emu.v('noodle_len'), 4);
  assert.equal(emu.v('grow_pending'), 1, 'still to grow');
  moves(emu);
  assert.equal(emu.v('noodle_len'), 5);
});

test('screen: a lump going down a long body', () => {
  const emu = grow(startGame(), 6);
  digest(emu);
  const len = emu.v('noodle_len');
  moves(emu.tap('DOWN'));  // round a bend
  putHeart(emu, emu.v('head_x'), emu.v('head_y') + 1);
  moves(emu);
  assert.equal(gulped(emu), emu.v('room_food'), 'swallowed');
  const k0 = emu.read8(emu.symbols.addr('gl_k'));
  emu.idle(10);
  assert.ok(((k0 - emu.read8(emu.symbols.addr('gl_k'))) & 255) >= 2, 'it slides toward the tail');
  assert.equal(emu.v('noodle_len'), len, 'the tail waits for it');
  matchGolden(emu, 'play-gulp');
  digest(emu);
  assert.equal(emu.v('noodle_len'), len + emu.v('room_food'));
});

/** Eat n times: a heart put right in front of the head before each move. */
function grow(emu, n) {
  for (let i = 0; i < n; i++) moves(putHeart(emu, emu.v('head_x') + 1, emu.v('head_y')));
  return emu;
}

// Special gems (src/game.h, GEM_*): the gems' kind poked before one's eaten.
const GEM_RARE = 1, GEM_SLOW = 2, GEM_SHRINK = 3;
/** Put a gem of this kind right in front of the head, and eat it. */
const eatGem = (emu, kind) => {
  emu.write8(emu.symbols.addr('food_kind'), kind);
  return moves(putGem(emu, emu.v('head_x') + 1, emu.v('head_y')));
};

// Pots: the entrance's south-east one is the block at cells (16, 14).
/** From the entrance's start, to (16, 12): the pot 2 cells below the head. */
const toPot = (emu) => path(emu, [['RIGHT', 9], ['DOWN', 6]]);

test('a bitten pot smashes and leaves gems; they score', () => {
  const emu = toPot(startGame());
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [16, 12]);
  matchGolden(emu, 'room-pot');
  emu.tap('A');
  assert.equal(emu.read8(emu.symbols.addr('pot_on')), 1, 'the others still there');
  assert.equal(emu.read8(emu.symbols.addr('pot_on') + 2), 0, 'smashed');
  assert.equal(gems(emu), 2, 'two gems');
  matchGolden(emu.idle(4), 'room-pot-smashed');
  moves(emu, 2);  // onto the first
  assert.equal(gems(emu), 1);
  assert.equal(emu.v('score', 'u16'), 1);
});

test('a pot stops the noodle like a wall', () => {
  const emu = path(startGame(), [['RIGHT', 9], ['DOWN', 7]]);  // (16, 13): the pot next
  emu.idle(40);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [16, 13]);
  assert.equal(emu.v('noodle_parked'), 1, 'parked on the pot');
  assert.equal(emu.v('dead_timer'), 0);
});

test('every fifth gem dropped onto a bare floor is special; it blinks, then turns blue', () => {
  const emu = toPot(startGame());
  emu.write8(emu.symbols.addr('gem_count'), 3);  // these two make five
  emu.tap('A');
  assert.notEqual(emu.v('food_kind'), 0, 'special');
  emu.idle(2);
  matchGolden(emu, 'play-gem-special');
  emu.until((e) => e.v('food_kind') === 0, 400, 'it turning blue');
  assert.equal(emu.v('gem_timer', 'u16'), 0);
});

test('a purple gem is worth more points', () => {
  const emu = eatGem(startGame(), GEM_RARE);
  assert.equal(emu.v('score', 'u16'), 5);
});

test('the noodle grows only up to its cap; past it, a heart is wasted', () => {
  const emu = startGame();
  assert.equal(emu.v('noodle_cap'), 12);
  emu.write8(emu.symbols.addr('noodle_cap'), 4);  // room for one more segment
  putHeart(emu, emu.v('head_x') + 1, emu.v('head_y'));
  moves(emu);
  assert.equal(gulped(emu), 1, 'only what fits');
  digest(emu);
  assert.equal(emu.v('noodle_len'), 4);
  putHeart(emu, emu.v('head_x') + 1, emu.v('head_y'));
  moves(emu);
  assert.equal(gulped(emu) + emu.v('grow_pending'), 0, 'full: nothing to grow');
  moves(emu, 4);
  assert.equal(emu.v('noodle_len'), 4);
});

test('drops: hearts while the noodle is short of what the room needs, then every fourth', () => {
  const emu = toPot(startGame());  // 3 long; the entrance needs 3
  emu.write8(emu.symbols.addr('room_need'), 4);  // one short
  emu.tap('A');
  const heart = (i) => emu.read8(emu.symbols.addr('gem_heart') + i);
  assert.equal(gems(emu), 2);
  assert.deepEqual([heart(0), heart(1)], [1, 0], 'a heart makes it up; then a gem');
  matchGolden(emu.idle(30), 'room-heart');
});

test('a gold gem takes segments off the tail', () => {
  const emu = grow(startGame(), 3);
  emu.tap('DOWN');
  digest(emu);
  const len = emu.v('noodle_len');
  emu.write8(emu.symbols.addr('food_kind'), GEM_SHRINK);
  putGem(emu, emu.v('head_x'), emu.v('head_y') + 1);  // below: it's heading down
  moves(emu);
  assert.equal(emu.v('noodle_len'), len - 3, 'three off');
  assert.equal(gulped(emu) + emu.v('grow_pending'), 0, 'and nothing on its way down');
  assert.equal(emu.v('cuts'), 0, 'not a hit');
  assert.equal(emu.v('dead_timer'), 0);
});

/** Tap a turn, then make n moves. */
const turn = (emu, dir, n = 1) => moves(emu.tap(dir), n);

test('each move is an eased step on a beat, then a rest', () => {
  const emu = startGame();
  moves(emu);
  // The head sprite's x (shadow OAM, sprite 0) on each frame until the next move.
  const oamX = () => emu.read8(emu.symbols.addr('shadow_OAM') + 1);
  const xs = [oamX()];
  const x0 = emu.v('head_x');
  while (emu.v('head_x') === x0) xs.push(emu.idle(1) && oamX());
  xs.pop();  // the frame of the next move
  const deltas = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(deltas.every((d) => d >= 0) && xs.at(-1) - xs[0] <= 8, `forward, at most a cell: ${xs}`);
  const moving = deltas.filter((d) => d > 0);
  assert.ok(moving.length <= 6, `the step takes a few frames: ${xs}`);
  assert.ok(deltas.slice(-6).every((d) => d === 0), `then a rest: ${xs}`);
  assert.ok(Math.max(...moving) > moving[0] && Math.max(...moving) > moving.at(-1), `eased in and out: ${xs}`);
});

test('round a bend, the head starts half out of it', () => {
  const emu = startGame();
  const oam = emu.symbols.addr('shadow_OAM');
  moves(emu.tap('UP'), 2);
  const bendX = emu.v('head_x') * 8;
  moves(emu.tap('RIGHT'));
  const x = emu.read8(oam + 1) - 8 + 4;  // the 16x16 box's middle cell
  assert.ok(x - bendX >= 4, `head ${x - bendX} px out of the bend cell`);
});

test('the head sprite (16x16) sits centered on its cell, whichever way it goes', () => {
  const emu = startGame();
  const oam = emu.symbols.addr('shadow_OAM');
  for (const dir of ['UP', 'LEFT', 'DOWN', 'RIGHT']) {
    moves(emu.tap(dir), 2);
    emu.until((e) => e.v('slide_k') === e.v('step_delay'), 30, 'the end of a slide');
    const at = [emu.read8(oam + 1) - 8 + 4, emu.read8(oam) - 16 + 4];
    assert.deepEqual(at, [emu.v('head_x') * 8, emu.v('head_y') * 8], `going ${dir}`);
    assert.equal(emu.v('head_face'), dir === 'LEFT' ? 1 : dir === 'RIGHT' ? 0 : emu.v('head_face'));
  }
});

test('running into its own body parks it until a turn leads out', () => {
  const emu = grow(startGame(), 3);  // 6 long, heading right
  turn(emu, 'DOWN');
  turn(emu, 'LEFT');
  emu.tap('UP');  // straight up into its own body
  emu.until((e) => e.v('noodle_parked'), 30, 'parking');
  const at = [emu.v('head_x'), emu.v('head_y')];
  emu.idle(60);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], at, 'it waits');
  assert.equal(emu.v('dead_timer'), 0);
  assert.equal(emu.v('noodle_len'), 6);
  // A turn somewhere open goes at once.
  emu.tap('LEFT').idle(1);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [at[0] - 1, at[1]]);
  assert.equal(emu.v('noodle_parked'), 0);
});

test('parked with no way out is a crash, and the room starts again', () => {
  const emu = startGame();
  emu.write8(emu.symbols.addr('grow_pending'), 6);  // not by eating: a gem's kind varies
  digest(emu);
  assert.equal(emu.v('noodle_len'), 9, '9 long, heading right');
  const start = [emu.v('head_x'), emu.v('head_y')];
  // Coil into a pocket walled by its own body: down 2, left 2, up 1, right 1.
  turn(emu, 'DOWN', 2);
  turn(emu, 'LEFT', 2);
  turn(emu, 'UP');
  emu.tap('RIGHT');
  emu.until((e) => e.v('dead_timer'), 60, 'the crash');  // in, then nowhere to go
  emu.until((e) => !e.v('dead_timer'), 200, 'the room again');
  settle(emu, PLAY, 'play again');
  assert.equal(emu.v('noodle_len'), 3, 'at the length it came in with');
  assert.equal(emu.v('noodle_dir'), RIGHT);
  assert.ok(emu.v('head_x') <= start[0] + 1 && emu.v('head_y') === start[1], 'back at the start');
});

test('hitting a wall parks it until a turn leads out', () => {
  const emu = startGame();
  emu.until((e) => e.v('noodle_parked'), 300, 'parking at the wall');
  assert.equal(emu.v('head_x'), 17, 'against the right wall (columns 18-19 are the wall)');
  assert.equal(emu.v('head_y'), 6, 'above the door');
  emu.idle(60);
  assert.equal(emu.v('head_x'), 17, 'it waits');
  assert.equal(emu.v('dead_timer'), 0);
  emu.tap('UP').idle(1);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [17, 5], 'a turn goes at once');
  assert.equal(emu.v('noodle_parked'), 0);
});

test('the game over screen goes back to the title on START', () => {
  // Nothing in play leads here yet (later: out of hearts).
  const emu = startGame();
  emu.write8(emu.symbols.addr('next_state'), GAME_OVER);
  settle(emu, GAME_OVER, 'game over screen');
  emu.tap('START');
  assert.equal(emu.v('next_state'), GAME_OVER, 'input is ignored for a moment');
  emu.idle(30).tap('START');
  settle(emu, TITLE, 'title screen');
});

test('START pauses (the map) and resumes', () => {
  const emu = startGame().tap('START');
  assert.equal(emu.v('paused'), 1);
  const x = emu.v('head_x');
  emu.idle(60);
  assert.equal(emu.v('head_x'), x, 'frozen while paused');
  emu.tap('START');
  assert.equal(emu.v('paused'), 0);
  moves(emu);
  assert.equal(emu.v('head_x'), x + 1);
});

test('a game fits the frame budget', () => {
  const emu = startGame();
  let worst = 0;
  const legs = ['DOWN', 'LEFT', 'UP', 'RIGHT'];
  for (let f = 0; f < 400; f++) {
    emu.hold(f % 30 === 0 ? legs[(f / 30) % 4] : [], 1);
    worst = Math.max(worst, emu.lastFrameCycles);
  }
  assert.ok(worst < FRAME_LIMIT / 2, `worst frame ${worst} cycles`);
});

test('screen: title', () => {
  matchGolden(bootToTitle().idle(10), 'title');
});

test('screen: play', () => {
  matchGolden(moves(startGame(), 2).idle(1), 'play');
});

test('screen: paused', () => {
  matchGolden(startGame().idle(10).tap('START').idle(5), 'paused');
});

test('screen: game over', () => {
  const emu = startGame();
  emu.write8(emu.symbols.addr('next_state'), GAME_OVER);
  matchGolden(settle(emu, GAME_OVER, 'game over screen'), 'game-over');
});

test('screen: corners (the bead nearer the head on top, round every bend)', () => {
  const emu = grow(startGame(), 6);
  turn(emu, 'DOWN', 2);
  turn(emu, 'LEFT', 2);
  turn(emu, 'DOWN', 2);
  turn(emu, 'RIGHT');
  matchGolden(emu.idle(10), 'play-corners');
});

// The ring's shape (src/room.c): 8 stones, cells (12-14, 4-6) less the middle.
function coilTheRing() {
  const emu = grow(startGame(undefined, 4242, ROOMS.RING), 5);  // 8 long, head at (12, 8)
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [12, 8]);
  turn(emu, 'UP', 4);
  turn(emu, 'RIGHT', 2);
  turn(emu, 'DOWN', 2);
  assert.equal(emu.v('sw_cover'), 7);
  assert.equal(emu.v('door_open'), 0, 'not yet: one stone left');
  turn(emu, 'LEFT');
  return emu;
}

test('covering every stone of the shape at once opens the door', () => {
  const emu = coilTheRing();
  assert.equal(emu.v('sw_cover'), 8);
  assert.equal(emu.v('door_open'), 1);
  matchGolden(emu.idle(10), 'play-shape-made');
  // It stays open as the body moves off the stones.
  turn(emu, 'DOWN');
  assert.equal(emu.v('sw_cover'), 7);
  assert.equal(emu.v('door_open'), 1);
});

// --- The dungeon's rooms (src/room.c), each solved along a planned path. ---
const SFX_TURN = 2, SFX_UNLOCK = 4, SFX_WRONG = 6, SFX_CRACK = 7, SFX_BITE = 8, SFX_KEY = 9;
const room = (n) => startGame(undefined, 4242, n);

/** Follow a path: [dir, moves] pairs. */
const path = (emu, steps) => {
  for (const [d, n] of steps) turn(emu, d, n);
  return emu;
};
const doorOpens = (emu) => {
  emu.idle(1);  // switches settle each frame
  assert.equal(emu.v('door_open'), 1, 'the door opens');
  assert.equal(emu.v('dead_timer'), 0);
};

test('LEFT and RIGHT on the title pick the room to start in', () => {
  const emu = bootToTitle();
  emu.write8(emu.symbols.addr('room_id'), 0);
  emu.tap('RIGHT').tap('RIGHT');
  assert.equal(emu.v('room_id'), 2);
  emu.tap('LEFT').tap('LEFT').tap('LEFT');
  assert.equal(emu.v('room_id'), ROOM_COUNT - 1, 'it wraps round');
  matchGolden(emu.idle(2), 'title-room-pick');
});

/** The room's enemies gone (killed elsewhere): these tests are about its switches. */
const noEnemies = (emu) => {
  u8s(emu, 'en_state', 0, 0);
  u8s(emu, 'en_state', 1, 0);
  return emu;
};
/** Length earned (from gems) before the puzzle: grow out to n. */
const earn = (emu, n) => {
  emu.write8(emu.symbols.addr('grow_pending'), n - emu.v('noodle_len'));
  return emu;
};

test('two buttons: each stays down once pressed', () => {
  const emu = path(noEnemies(room(ROOMS.TWO)), [['UP', 3], ['LEFT', 2]]);  // (5, 5)
  emu.idle(1);
  assert.equal(emu.v('sw_down'), 1);
  path(emu, [['DOWN', 7], ['RIGHT', 9]]);  // (14, 12)
  doorOpens(emu);
});

test('four corners: all four held at once', () => {
  const emu = path(earn(room(ROOMS.CORNERS), 10), [['RIGHT', 2], ['UP', 7], ['RIGHT', 3], ['DOWN', 2]]);
  emu.idle(1);
  assert.equal(emu.v('door_open'), 0, 'three of four');
  turn(emu, 'DOWN');  // a U through the four, 10 long
  assert.equal(emu.v('noodle_len'), 10);
  doorOpens(emu);
  matchGolden(emu.idle(30), 'room-four-corners');
});

test('heavy buttons: fold over each to cover all four cells', () => {
  const emu = path(room(ROOMS.HEAVY), [['UP', 4], ['LEFT', 1]]);
  emu.idle(1);
  assert.equal(emu.v('sw_down'), 0, 'three cells are not enough');
  turn(emu, 'DOWN');
  emu.idle(1);
  assert.equal(emu.v('sw_down'), 1);
  path(emu, [['DOWN', 5], ['RIGHT', 7], ['DOWN', 1], ['LEFT', 1]]);
  doorOpens(emu);
});

test('quick steps: timed buttons stay down a while', () => {
  const emu = path(room(ROOMS.QUICK), [['RIGHT', 6], ['UP', 2]]);  // the third button
  path(emu, [['UP', 4], ['LEFT', 3], ['LEFT', 4], ['UP', 3]]);
  doorOpens(emu);
});

test('in order: out of turn they all pop up', () => {
  const emu = path(noEnemies(room(ROOMS.ORDER)), [['RIGHT', 5], ['DOWN', 4]]);  // "3" first
  emu.idle(1);
  assert.equal(emu.v('sfx_last'), SFX_WRONG);
  assert.equal(emu.v('sw_next'), 1);
  path(emu, [['DOWN', 1], ['LEFT', 2], ['UP', 9], ['RIGHT', 2]]);  // "1"
  emu.idle(1);
  assert.equal(emu.v('sw_next'), 2);
  path(emu, [['DOWN', 6], ['LEFT', 7]]);  // "2"
  emu.idle(1);
  assert.equal(emu.v('sw_next'), 3);
  path(emu, [['DOWN', 2], ['RIGHT', 7]]);  // "3"
  doorOpens(emu);
});

test('head and tail: the length has to match the gap', () => {
  const emu = path(earn(room(ROOMS.HEADTAIL), 8), [['UP', 4], ['RIGHT', 8]]);  // head (13, 8): not yet
  emu.idle(1);
  assert.equal(emu.v('door_open'), 0);
  turn(emu, 'RIGHT');
  doorOpens(emu);
});

/** The beetle, held still (its step and bite clocks wound back). */
const pin = (emu) => {
  emu.write8(emu.symbols.addr('en_timer'), 200);
  emu.write8(emu.symbols.addr('en_bite'), 200);
  return emu;
};
const pinnedPath = (emu, steps) => {
  for (const [d, n] of steps) {
    emu.tap(d);
    for (let i = 0; i < n; i++) moves(pin(emu));
  }
  return emu;
};

test('bite a beetle (A) to crack it, then go into it to eat it', () => {
  const emu = pin(room(ROOMS.BITE));
  assert.deepEqual([emu.v('en_cx'), emu.v('en_cy')], [12, 6]);
  pinnedPath(emu, [['UP', 1], ['RIGHT', 3]]);  // (10, 7): it's 2 cells ahead
  assert.equal(emu.v('en_state'), 1, 'armored');
  emu.tap('A');
  assert.equal(emu.v('en_state'), 2, 'cracked');
  assert.equal(emu.v('sfx_last'), SFX_CRACK);
  matchGolden(emu.idle(2), 'room-beetle-bitten');
  moves(emu, 2);  // into it
  assert.equal(emu.v('en_state'), 0, 'killed');
  assert.equal(emu.v('score', 'u16'), 5);
  assert.equal(gems(emu), 2, 'it leaves two gems');
  assert.ok(emu.v('poof_timer') > 0, 'in a puff');
  doorOpens(emu);
});

test('a room that needs you longer sends beetles in until you are', () => {
  const emu = room(ROOMS.S);  // 3 long, needs 11
  assert.equal(emu.v('en_state'), 0);
  emu.idle(95);
  assert.equal(emu.v('en_state'), 1, 'a beetle came in');
  assert.ok(emu.v('poof_timer') > 0, 'in a puff');
  assert.equal(emu.v('door_open'), 0);
  emu.write8(emu.symbols.addr('grow_pending'), 8);  // long enough now
  u8s(emu, 'en_state', 0, 0);
  emu.idle(200);
  assert.equal(emu.v('en_state'), 0, 'no more come');
});

test('a second bite swallows it; a bite at nothing just snaps', () => {
  const emu = pin(room(ROOMS.BITE));
  emu.tap('A');
  assert.equal(emu.v('sfx_last'), SFX_TURN, 'nothing there');
  assert.ok(emu.v('chomp_timer') > 0);
  assert.equal(emu.v('en_state'), 1);
  pinnedPath(emu, [['UP', 1], ['RIGHT', 3]]);
  emu.tap('A');
  assert.equal(emu.v('en_state'), 2, 'cracked');
  emu.tap('A');
  assert.equal(emu.v('en_state'), 2, 'too soon: one bite at a time');
  emu.until((e) => !e.v('chomp_timer'), 30, 'the next bite');
  pin(emu).tap('A');
  assert.equal(emu.v('en_state'), 0, 'swallowed');
  assert.equal(emu.v('score', 'u16'), 5);
});

test('a beetle the body touches freezes where it is', () => {
  const emu = pin(room(ROOMS.BITE));
  pinnedPath(emu, [['RIGHT', 4], ['UP', 1]]);  // (11, 7), beside it
  emu.write8(emu.symbols.addr('en_timer'), 2);  // it would step now
  emu.idle(4);
  assert.equal(emu.v('en_held'), 1);
  assert.deepEqual([emu.v('en_cx'), emu.v('en_cy')], [12, 6], 'still there');
});

// Skeletons (BONE THROWERS): skeleton 0 at cells (4, 4), 1 at (12, 10).
const u8s = (emu, name, i, v) => emu.write8(emu.symbols.addr(name) + i, v);

test('a skeleton throws a bone down its column at the head, and it knocks a piece off', () => {
  const emu = room(ROOMS.BONES);
  for (const i of [0, 1]) u8s(emu, 'en_timer', i, 250);  // no wandering
  u8s(emu, 'en_cy', 1, 14);  // skeleton 1 on the bottom row: a long throw
  turn(emu, 'RIGHT', 5);  // (12, 8): skeleton 1's column
  emu.until((e) => e.read8(e.symbols.addr('en_throw') + 1) > 0, 30, 'the wind-up');
  assert.equal(emu.read8(emu.symbols.addr('en_face') + 1), 2, 'facing up');
  const cuts = emu.v('cuts');
  emu.until((e) => e.read8(e.symbols.addr('bn_on') + 1), 30, 'the bone thrown');
  matchGolden(emu.idle(8), 'room-bone');
  assert.equal(emu.read8(emu.symbols.addr('bn_on') + 1), 1, 'still flying');
  emu.until((e) => !e.read8(e.symbols.addr('bn_on') + 1), 30, 'the bone lands');
  assert.equal(emu.v('cuts'), cuts + 1, 'it hit the body');
  assert.ok(emu.v('hurt_timer') > 0, 'flashing');
  assert.equal(emu.v('dead_timer'), 0);
});

// One skeleton in the head's row, 2 cells ahead of it at (8, 8), bitten.
const bittenSkeleton = () => {
  const emu = room(ROOMS.BONES);
  u8s(emu, 'en_state', 1, 0);  // just the one
  u8s(emu, 'en_cx', 0, 10);
  u8s(emu, 'en_cy', 0, 8);
  pinnedPath(emu, [['RIGHT', 1]]);
  emu.tap('A');
  assert.equal(emu.v('en_state'), 2, 'fallen apart');
  return emu;
};

test('a bitten skeleton falls apart, its skull pops up, and eaten it goes up in a puff', () => {
  const emu = bittenSkeleton();
  matchGolden(emu.idle(4), 'room-skeleton-skull');  // in the air
  moves(emu, 2);  // into the skull
  assert.equal(emu.v('en_state'), 0, 'eaten');
  assert.ok(emu.v('poof_timer') > 0, 'a puff');
  matchGolden(emu.idle(8), 'room-skeleton-poof');
  emu.until((e) => !e.v('poof_timer'), 30, 'the puff to clear');
  doorOpens(emu);
});

test('a skull left alone hops about, then shakes, and the skeleton gets up again', () => {
  const emu = bittenSkeleton();
  emu.tap('UP');  // out of its way
  const at = () => [emu.v('en_cx'), emu.v('en_cy')];
  const was = at();
  emu.write8(emu.symbols.addr('en_bite'), 1);
  emu.idle(2);
  assert.notDeepEqual(at(), was, 'it hopped');
  const SKULL_SHAKE = 60;
  emu.write8(emu.symbols.addr('en_timer'), SKULL_SHAKE);
  emu.write8(emu.symbols.addr('en_bite'), 1);
  const there = at();
  emu.idle(4);
  assert.deepEqual(at(), there, 'shaking, it stays put');
  assert.equal(emu.v('en_state'), 2);
  emu.write8(emu.symbols.addr('en_timer'), 3);
  emu.idle(4);
  assert.equal(emu.v('en_state'), 1, 'up again');
});

test('a green gem slows the enemies to half speed', () => {
  const emu = pin(room(ROOMS.BITE));
  emu.tap('RIGHT');
  eatGem(pin(emu), GEM_SLOW);
  assert.ok(emu.v('slow_timer') > 0);
  const t0 = emu.v('en_timer');
  emu.idle(20);
  assert.ok(Math.abs(t0 - emu.v('en_timer') - 10) <= 1, `its clock ran ${t0 - emu.v('en_timer')} in 20 frames`);
});

test('the beetle bites a segment off when you are next to it', () => {
  const emu = pin(room(ROOMS.BITE));
  pinnedPath(emu, [['RIGHT', 4], ['UP', 1]]);  // (11, 7), beside it
  emu.write8(emu.symbols.addr('grow_pending'), 0);
  const len = emu.v('noodle_len');
  emu.write8(emu.symbols.addr('en_bite'), 2);
  emu.idle(3);
  assert.equal(emu.v('noodle_len'), len - 1);
  assert.equal(emu.v('sfx_last'), SFX_BITE);
});

// --- The dungeon: rooms joined by doors (src/room.c's map). ---
// The entrance: its west door is open, its north one a shutter (the heavy
// buttons open it), its east one locked. A one-screen room's doors: the back
// and near walls' at cells 8-9, the side walls' at rows 8-9.

test('a shut or locked door parks the noodle, not a crash', () => {
  const emu = startGame();  // the entrance, head (7, 6) heading right
  moves(emu, 1);
  turn(emu, 'UP', 4);  // (8, 2), under the shutter
  emu.until((e) => e.v('noodle_parked'), 30, 'parking at the shutter');
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [8, 2]);
  path(emu, [['RIGHT', 8], ['DOWN', 6]]);  // (17, 8), beside the locked door (a turn while parked goes at once)
  emu.tap('RIGHT');
  emu.until((e) => e.v('noodle_parked'), 30, 'parking at the lock');
  assert.equal(emu.v('sfx_last'), SFX_WRONG);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [17, 8]);
  assert.equal(emu.v('dead_timer'), 0);
});

/** Run until the next room has slid in; returns the worst frame on the way. */
function slideIn(emu) {
  emu.until((e) => e.v('slide_dir') !== NONE, 60, 'the slide');
  let worst = 0;
  while (emu.v('slide_dir') !== NONE) {
    emu.idle(1);
    worst = Math.max(worst, emu.lastFrameCycles);
  }
  return worst;
}

test('through an open door the next room slides in, and the noodle feeds in through it', () => {
  const emu = startGame();
  path(emu, [['DOWN', 2], ['LEFT', 5]]);  // (2, 8), beside the west door
  turn(emu, 'LEFT');  // into the doorway
  emu.until((e) => e.v('slide_dir') !== NONE, 60, 'the slide');
  assert.equal(emu.v('room_id'), ROOMS.TWO);
  emu.until((e) => e.v('slide_t') >= 80, 60, 'half way');
  matchGolden(emu, 'room-slide');
  const worst = slideIn(emu);
  assert.ok(worst < FRAME_LIMIT, `worst frame of the slide ${worst} cycles`);
  // In by its east door: the tail in the doorway, the head just inside.
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [17, 8]);
  assert.equal(emu.v('noodle_dir'), LEFT);
  assert.equal(emu.v('noodle_len'), 2);
  assert.equal(emu.v('scroll_x'), 12 * 8, 'the room sits 20 tiles to the left in the map (wrapped)');
  moves(emu, 2);
  assert.equal(emu.v('noodle_len'), 3, 'the rest of it follows');
  assert.equal(emu.v('dead_timer'), 0);
  matchGolden(emu.idle(20), 'room-came-in');
});

test('a solved room stays solved; the map shows the rooms seen', () => {
  // Two buttons, solved; then west through its shutter into quick steps, and
  // back: its buttons are still down, its door still open.
  const emu = path(noEnemies(room(ROOMS.TWO)), [['UP', 3], ['LEFT', 2], ['DOWN', 7], ['RIGHT', 9]]);  // (14, 12)
  doorOpens(emu);
  path(emu, [['UP', 4], ['LEFT', 12]]);  // (2, 8)
  turn(emu, 'LEFT');
  slideIn(emu);
  assert.equal(emu.v('room_id'), ROOMS.QUICK);
  assert.equal(emu.v('door_open'), 0);
  moves(emu, 3);
  turn(emu, 'DOWN');
  turn(emu, 'RIGHT');
  emu.until((e) => e.v('head_x') === 17, 120, 'back to the east door');
  turn(emu, 'UP');  // (17, 8)
  turn(emu, 'RIGHT');
  slideIn(emu);
  assert.equal(emu.v('room_id'), ROOMS.TWO);
  assert.equal(emu.v('door_open'), 1, 'still solved');
  assert.deepEqual([emu.v('sw_down'), emu.v('sw_down', 'u16') >> 8], [1, 1], 'both buttons down');
  emu.tap('START');
  assert.equal(emu.v('paused'), 1);
  matchGolden(emu.idle(2), 'map');
});

test('the heavy buttons drop a key; it opens the entrance\'s locked door, onto the treasure', () => {
  const emu = path(room(ROOMS.HEAVY), [['UP', 4], ['LEFT', 1], ['DOWN', 1], ['DOWN', 5], ['RIGHT', 7], ['DOWN', 1], ['LEFT', 1]]);
  doorOpens(emu);
  assert.equal(emu.v('key_shown'), 1, 'the key is out');
  path(emu, [['LEFT', 2], ['UP', 2], ['LEFT', 1], ['DOWN', 1]]);  // onto it, (9, 10)
  assert.equal(emu.v('keys'), 1);
  assert.equal(emu.v('sfx_last'), SFX_KEY);
  // South through the open shutter: the entrance slides up into view.
  path(emu, [['DOWN', 6]]);
  slideIn(emu);
  assert.equal(emu.v('room_id'), ROOMS.ENTRANCE);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [9, 2], 'in by its north door');
  path(emu, [['DOWN', 6], ['RIGHT', 8]]);  // (17, 8)
  emu.tap('RIGHT');
  emu.until((e) => e.v('keys') === 0, 30, 'the key used');
  assert.equal(emu.v('dead_timer'), 0);
  slideIn(emu);
  assert.equal(emu.v('room_id'), ROOMS.TREASURE);
  matchGolden(emu.idle(4), 'treasure');
});

test('a bigger room fades in instead of sliding', () => {
  const emu = path(earn(room(ROOMS.RING), 8), [['DOWN', 4], ['RIGHT', 22]]);  // (29, 12), beside the ring's east door (long enough: no beetles come)
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [29, 12]);
  turn(emu, 'RIGHT');
  emu.until((e) => e.v('in_transition'), 60, 'the fade');
  settle(emu, PLAY, 'the next room');
  assert.equal(emu.v('room_id'), ROOMS.BITE);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [2, 8], 'in by its west door');
  assert.equal(emu.v('dead_timer'), 0);
});

// Hazards. The spike clock and the blades' rest are set by hand so the tests
// don't depend on how long the noodle took to get there.
const SPIKE_OUT = 150;
const setSpikeClock = (emu, t) => emu.write8(emu.symbols.addr('spike_clock'), t);

test('spike walls: the body beside them is cut when they fire, and they close those cells', () => {
  const emu = path(room(ROOMS.SPIKES), [['UP', 6]]);  // (7, 2), beside the back wall
  setSpikeClock(emu, 0);
  emu.tap('DOWN');  // a hairpin: (8, 2), then down
  moves(emu, 3);
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [8, 4]);
  assert.equal(emu.v('noodle_len'), 3);
  setSpikeClock(emu, SPIKE_OUT - 1);  // the back wall's run fires next frame
  emu.idle(2);
  assert.equal(emu.v('spk_state'), 2, 'out');
  assert.equal(emu.v('cuts'), 1);
  assert.equal(emu.v('noodle_len'), 2, 'the tail beside the wall came off');
  assert.equal(emu.v('dead_timer'), 0);
  matchGolden(emu.idle(1), 'room-spikes-out');
});

test('spike walls: they stop short of the buttons, and every spike cell has one wall', () => {
  const emu = room(ROOMS.SPIKES);
  const occ = (x, y) => emu.read8(emu.symbols.addr('occupied') + ((y << 5) | x));
  const OCC_SPIKE = 0x20;
  const count = emu.v('spk_count');
  let spikes = 0;
  for (let y = 0; y < emu.v('room_th'); y++) {
    for (let x = 0; x < emu.v('room_tw'); x++) {
      const o = occ(x, y);
      if (!(o & OCC_SPIKE)) continue;
      spikes++;
      assert.equal((o >> 1) & 15, 0, `a switch under the spikes at (${x}, ${y})`);
      assert.ok(o >> 6 < count, `spikes at (${x}, ${y}) belong to no wall`);
    }
  }
  assert.equal(spikes, 14 + 10 + 14);
});

test('spike walls: a hit on the head knocks a piece off too; on a noodle of two, it\'s a crash', () => {
  const emu = path(room(ROOMS.SPIKES), [['UP', 6]]);  // (7, 2), parked at the back wall
  setSpikeClock(emu, SPIKE_OUT - 1);
  emu.idle(2);
  assert.equal(emu.v('dead_timer'), 0);
  assert.equal(emu.v('noodle_len'), 2);
  emu.until((e) => !e.v('hurt_timer'), 60, 'the flash over');
  setSpikeClock(emu, SPIKE_OUT - 1);
  emu.idle(2);
  assert.ok(emu.v('dead_timer') > 0);
});

const blade = (emu, name, i) => emu.read8(emu.symbols.addr(name) + i);

test('blade traps: one goes for the head in its column and knocks a piece off', () => {
  const emu = room(ROOMS.BLADES);
  emu.write8(emu.symbols.addr('bl_timer'), 0);
  // Right along row 8 into the east blade's column (16-17): it comes down.
  emu.until((e) => e.v('bl_state') !== 0, 300, 'the blade waking');
  assert.equal(emu.v('head_x'), 16);
  emu.until((e) => e.v('cuts'), 60, 'the blade hitting the head');
  assert.equal(emu.v('dead_timer'), 0);
  assert.equal(emu.v('noodle_len'), 2, 'one piece off');
  assert.ok(emu.v('hurt_timer') > 0);
  // The screen wiggles, and the noodle flashes (its body palette, on screen).
  const sx = [];
  for (let k = 0; k < 8; k++) sx.push(emu.idle(1).v('scroll_x'));
  assert.ok(new Set(sx).size > 1, `scroll_x ${sx}`);
  // Safe until the flash is over: the blade's still on it, but no more off.
  emu.until((e) => !e.v('hurt_timer'), 60, 'the flash over');
  assert.equal(emu.v('cuts'), 1);
  assert.equal(emu.v('dead_timer'), 0);
});

test('blade traps: crossing its row, it catches the tail', () => {
  const emu = room(ROOMS.BLADES);
  // Up through the east blade's row (6-7), far from it.
  turn(emu, 'UP');  // (7, 7)
  emu.write8(emu.symbols.addr('bl_timer'), 0);
  emu.until((e) => e.v('bl_state') === 2, 60, 'the blade going');
  assert.equal(emu.v('bl_dir'), LEFT);
  emu.until((e) => e.v('cuts') || e.v('dead_timer'), 120, 'the hit');
  assert.equal(emu.v('dead_timer'), 0, 'the head got past');
  assert.equal(emu.v('noodle_len'), 2, 'one piece off');
  matchGolden(emu.idle(2), 'room-blade');
  // It goes back home and waits.
  emu.until((e) => e.v('bl_state') === 0, 200, 'the blade home');
  assert.equal(emu.v('bl_x'), 128);
});

test('blade patrols: a pair sweeps its row and back, in step', () => {
  const emu = room(ROOMS.BLADES);
  const x0 = blade(emu, 'bl_hx', 1);
  assert.equal(blade(emu, 'bl_hx', 2), x0 + 32);
  let far = 0, back = false;
  for (let f = 0; f < 200; f++) {
    emu.idle(1);
    const a = blade(emu, 'bl_x', 1), b = blade(emu, 'bl_x', 2);
    assert.equal(b - a, 32, `frame ${f}: together`);
    assert.equal(blade(emu, 'bl_y', 1), blade(emu, 'bl_y', 2));
    far = Math.max(far, a - x0);
    if (far === 64 && a === x0) back = true;
  }
  assert.equal(far, 64, '4 blocks out');
  assert.ok(back, 'and home again');
});

test('blade patrols: one sweeping into the body knocks a piece off', () => {
  const emu = room(ROOMS.BLADES);
  turn(emu, 'DOWN');  // down column 7 into the patrols' row (10-11): parked against a blade, or hit
  emu.until((e) => e.v('cuts') || e.v('dead_timer'), 300, 'the hit');
  assert.equal(emu.v('dead_timer'), 0);
  assert.equal(emu.v('noodle_len'), 2);
  matchGolden(emu.idle(2), 'room-patrol');
});

// The study dungeon's new pieces.
test('a block shoves a block a go; onto a button, it holds it down', () => {
  const emu = room(ROOMS.SHOVE);
  assert.deepEqual([emu.v('blk_x'), emu.v('blk_y')], [10, 10]);
  matchGolden(emu.idle(2), 'room-block');
  path(emu, [['RIGHT', 7]]);  // (10, 12), under it
  turn(emu, 'UP');
  assert.equal(emu.v('blk_y'), 8, 'shoved a block up');
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [10, 11], 'into where it was');
  turn(emu, 'UP', 4);  // two more shoves: onto the button
  assert.equal(emu.v('blk_y'), 4);
  doorOpens(emu);
});

test('a block that can\'t go is a wall', () => {
  const emu = room(ROOMS.SHOVE);
  u8s(emu, 'blk_y', 0, 14);  // against the near wall
  path(emu, [['RIGHT', 7]]);  // (10, 12), over it
  turn(emu, 'DOWN');  // (10, 13)
  emu.idle(30);
  assert.equal(emu.v('blk_y'), 14, 'it stays');
  assert.deepEqual([emu.v('head_x'), emu.v('head_y')], [10, 13], 'parked');
  assert.equal(emu.v('dead_timer'), 0);
});

test('a bite breaks a cracked wall open, for good: a secret room beyond', () => {
  const emu = path(room(ROOMS.SHOVE), [['UP', 4], ['LEFT', 1]]);  // (2, 8)
  emu.idle(30);
  assert.equal(emu.v('head_x'), 2, 'the cracked wall parks it');
  emu.tap('START');
  matchGolden(emu.idle(2), 'map-crack-hidden');
  emu.tap('START').idle(2);
  emu.tap('A');
  assert.equal(emu.v('sfx_last'), SFX_UNLOCK);
  matchGolden(emu.idle(2), 'room-crack-bitten');
  slideIn(emu);
  assert.equal(emu.v('room_id'), ROOMS.CACHE);
  assert.equal(emu.v('pot_count'), 12);
});

test('the last enemy in a "key drop" room leaves the key where it dies', () => {
  const emu = room(ROOMS.DEN);
  u8s(emu, 'en_state', 1, 0);  // one left
  u8s(emu, 'en_state', 0, 2);  // cracked
  u8s(emu, 'en_cx', 0, 8);  // just ahead
  u8s(emu, 'en_cy', 0, 8);
  pin(emu).tap('A');
  assert.equal(emu.v('en_state'), 0, 'swallowed');
  assert.deepEqual([emu.v('key_x'), emu.v('key_y')], [8, 8]);
  doorOpens(emu);
  assert.equal(emu.v('key_shown'), 1);
  moves(emu, 2);  // onto it
  assert.equal(emu.v('keys'), 1);
});

test('the study dungeon has its own map, and its treasure room clears it', () => {
  const emu = room(ROOMS.ARRIVAL);
  emu.tap('START');
  matchGolden(emu.idle(2), 'map-study');
  emu.tap('START');
  const t = room(ROOMS.STUDY_TREASURE);
  assert.equal(t.v('room_goal'), 1);
});

test('a slime hops a block at a time, stretching up', () => {
  const emu = room(ROOMS.ARRIVAL);
  assert.equal(emu.v('en_kind'), 2, 'a slime');
  assert.deepEqual([emu.v('en_cx'), emu.v('en_cy')], [10, 4]);
  emu.until((e) => e.v('en_k') === 3, 200, 'a hop');
  matchGolden(emu, 'room-slime-hop');
});

test('a bitten slime splits in two halves; each is bitten (or eaten) like a cracked beetle', () => {
  const emu = room(ROOMS.ARRIVAL);
  u8s(emu, 'en_cx', 0, 8);  // just ahead
  u8s(emu, 'en_cy', 0, 8);
  pin(emu).tap('A');
  const halves = () => [0, 1, 2, 3].filter((i) => emu.read8(emu.symbols.addr('en_state') + i) === 2
    && emu.read8(emu.symbols.addr('en_kind') + i) === 3);
  assert.equal(halves().length, 2, 'two halves');
  assert.equal(emu.v('sfx_last'), SFX_CRACK);
  matchGolden(emu.idle(8), 'room-slime-split');
  moves(emu);  // into the half where the slime was: eaten
  assert.equal(halves().length, 1, 'one eaten');
  assert.equal(gems(emu), 2, 'it leaves two gems');
});

test('the King Slime: three bites, a half shaken out at each, then a puff and its gems', () => {
  const emu = room(ROOMS.THRONE);
  assert.equal(emu.v('en_kind'), 4, 'the king');
  matchGolden(emu.idle(2), 'room-king');
  u8s(emu, 'en_cx', 0, 8);  // just ahead
  u8s(emu, 'en_cy', 0, 6);
  const bite = () => {
    emu.until((e) => !e.v('chomp_timer') && !e.v('en_throw'), 60, 'the next bite');
    pin(emu).tap('A');
  };
  bite();
  assert.equal(emu.v('en_hp'), 2);
  assert.ok(emu.v('en_throw') > 0, 'flashing');
  const halves = () => [1, 2, 3].filter((i) => emu.read8(emu.symbols.addr('en_kind') + i) === 3
    && emu.read8(emu.symbols.addr('en_state') + i) === 2).length;
  assert.equal(halves(), 1, 'a half shaken out');
  matchGolden(emu.idle(4), 'room-king-bitten');
  u8s(emu, 'en_cx', 0, 8);
  u8s(emu, 'en_cy', 0, 6);
  bite();
  u8s(emu, 'en_cx', 0, 8);
  u8s(emu, 'en_cy', 0, 6);
  bite();
  assert.equal(emu.v('en_state'), 0, 'gone');
  assert.ok(gems(emu) >= 4, 'its gems');
});
