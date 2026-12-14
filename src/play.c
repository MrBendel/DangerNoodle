#pragma bank 255
// Play: the noodle in the dungeon (room.c). It moves a cell (8x8) at a time
// inside a room's walls, over a floor of 16x16 blocks (game.h: the two grids),
// and the camera follows it round rooms bigger than the screen. The d-pad
// turns it (two turns can be queued between moves; straight back makes a
// hairpin), and gems make it longer and a little faster: killed enemies and
// smashed pots drop them, and a room that needs it longer sends enemies in. Running into a wall,
// its own body, an armored beetle or a closed door parks it: it waits until a
// turn leads somewhere open. Only a park with no way out, or a hit with no
// tail left to lose, is a crash, and the room starts again. START pauses and
// shows the dungeon's map.
//
// A hit (a beetle's bite, spikes, a blade) knocks one piece off the tail: the
// noodle flashes and the screen wiggles, and for HURT_FRAMES nothing can hit
// it again.
//
// Each room is a puzzle: switches the body presses, beetles to bite and eat.
// When every switch is down at once and every beetle eaten, the room is solved
// for good and its shutters open (and its key, if it has one, appears). A key
// opens a locked door. Through a door, the next room slides in (a bigger room
// fades in instead) and the noodle feeds in through the door on its far side,
// its length kept. The HUD shows the room's name at first, then the score, the
// keys, the noodle's length and the length the room needs.
//
// The body is background tiles, a tube of straight and bent pieces; each move
// changes a few cells (old head -> body, tail -> floor, new food), queued with
// gfx_strip_attr and written in vblank. The head and the tail tip are sprites
// that slide from cell to cell between moves, so the noodle glides instead of
// jumping 8 px. The cell the head is entering stays floor until the next move
// makes it body. The whole room is in the background map (room.c), so a cell's
// map tile is its own.
#include <gb/gb.h>
#include <gb/cgb.h>
#include <rand.h>
#include <string.h>
#include "sfx.h"
#include "state.h"
#include "input.h"
#include "gfx.h"
#include "game.h"
#include "room.h"
#include "board.h"
#include "noodle_spr.h"
#include "skeleton.h"
#include "play_int.h"

static void hurt_end(void);


uint16_t game_seed;
uint16_t test_seed;
uint16_t score, best_score;
uint8_t noodle_len, noodle_dir, noodle_prev_dir;
uint8_t head_x, head_y;
uint8_t gem_x[GEM_MAX], gem_y[GEM_MAX], gem_heart[GEM_MAX];
uint8_t drop_count;  // drops so far (every HEART_EVERY-th is a heart)
uint8_t pot_on[POT_MAX];
uint8_t blk_x[BLOCK_MAX], blk_y[BLOCK_MAX];
uint8_t spawn_timer;  // to the next enemy coming in (rooms that need you longer)
uint8_t food_kind, gem_count;
uint16_t slow_timer;
uint16_t gem_timer;
uint8_t step_delay, step_timer;
uint8_t paused;
uint8_t dead_timer;
uint8_t food_eaten;
uint8_t noodle_parked;  // up against its own body, waiting for a way out
uint8_t grow_pending;   // segments still to grow: the tail waits a move each
uint8_t door_open;
uint8_t exit_timer;     // counts up once the head is in the doorway (0: not yet)
uint8_t exit_side, exit_off;  // the door it went through (DIR_*), and which half
uint8_t play_fresh;     // a new game: the dungeon starts over (title.c sets it)
uint8_t entry_side = 0xFF, entry_off;
uint8_t carry_len;      // the length it brings into the next room
uint8_t noodle_cap;     // the longest it can grow (START_CAP for now)
uint8_t name_timer;     // the HUD shows a note (at first the room's name) while this counts down
const char *hud_note;
char room_title[ROOM_NAME_MAX + 1];
// The next room sliding in (slide_dir: the way, DIR_*; 0xFF: none): slide_t px
// so far, and its lines (columns or rows, in the order they come into view)
// drawn so far.
uint8_t slide_dir = 0xFF, slide_t, slide_line;

// Switches (game.h; their cells come from room.c).
uint8_t sw_cover[SW_MAX], sw_down[SW_MAX];
uint8_t sw_was[SW_MAX];    // pressed last frame (a press is an edge)
uint8_t sw_timer[SW_MAX];  // a timed button's frames left
uint8_t sw_next;           // the next button in turn (SW_ORDER)

// Beetles.
uint8_t en_state[ENEMY_MAX];
uint8_t en_own[ENEMY_MAX];
uint8_t en_hp[ENEMY_MAX];
uint8_t en_timer[ENEMY_MAX];  // to its next step; cracked: to hardening
uint8_t en_bite[ENEMY_MAX];   // to its next bite
uint8_t en_held[ENEMY_MAX];   // the body is touching it: it freezes, trembling
uint8_t en_k[ENEMY_MAX];      // frames since its step (the slide)
int8_t en_bx[ENEMY_MAX], en_by[ENEMY_MAX];  // where it stepped from (-1, 0, 1)
uint8_t en_step[ENEMY_MAX];   // its legs: steps taken
uint8_t en_face[ENEMY_MAX];   // a skeleton: the way it faces (DIR_*)
uint8_t en_throw[ENEMY_MAX];  // ... winding up: frames to the throw (0: not)
// Each skeleton's bone in flight: on, its 16x16 box's top-left (room px), its way.
uint8_t bn_on[ENEMY_MAX], bn_x[ENEMY_MAX], bn_y[ENEMY_MAX], bn_dir[ENEMY_MAX];
// The puff a skull goes up in when it's bitten again: frames to go (0: none),
// and the skull's 16x16 box's top-left (room px).
uint8_t poof_timer, poof_x, poof_y;

// Hazards.
uint8_t spike_clock;  // frames into SPIKE_PERIOD
uint8_t bl_x[BLADE_MAX], bl_y[BLADE_MAX], bl_state[BLADE_MAX];
uint8_t bl_dir[BLADE_MAX], bl_timer[BLADE_MAX];
uint8_t head_face;  // the way the head looks: DIR_RIGHT or DIR_LEFT (the last it went)
uint8_t cuts;  // times a hazard (or a beetle) has cut the body
uint8_t hurt_timer;  // frames left flashing (safe from hits) after one

// The slide: frames since the last move (up to step_delay), and how far (px)
// the ends have moved by then. Each move is a step on a beat, like a roguelike's
// turns: the ends ease in and out of the move over its first 6 frames, then
// rest until the next (MIN_DELAY keeps a rest even at top speed).
uint8_t slide_k;
// Where each end came from, as a step back from its cell (-1, 0, 1).
int8_t head_bx, head_by, tail_bx, tail_by;
uint8_t move_dir;  // the way the head went on its last move
uint8_t head_turned;  // that move was a turn (the head rounds the bend)
uint8_t chomp_timer;  // to the next bite (A): see chomp()

// The body, a ring of cells: the head at body_i, the tail noodle_len - 1 behind.
// uint8_t indices wrap at 256 on their own.
uint8_t body_x[256], body_y[256];
uint8_t body_i;
// Each cell's body and switch bits (game.h).
uint8_t occupied[ROOM_TH_MAX << 5];
// Turns pressed but not yet made (so a quick RIGHT, DOWN both count).
uint8_t dir_queue[2], dir_queued;


static void cover_in(uint8_t x, uint8_t y);

// What it eats goes down as a lump, along the body to the tail, which grows when
// it gets there. A lump sits at ring index gl_k, gl_f px on toward the tail
// (the body's cells stay put on screen while the noodle moves, so it slides
// down them); gl_n is what it's worth in segments (0: none).
uint8_t gl_k[GULP_MAX], gl_f[GULP_MAX], gl_n[GULP_MAX];
static void gulp(uint8_t n) {
    for (uint8_t i = 0; i < GULP_MAX; i++) {
        if (gl_n[i]) continue;
        gl_k[i] = body_i;
        gl_f[i] = 0;
        gl_n[i] = n;
        return;
    }
    grow_pending += n;  // too many at once: straight to the tail
}
// Every frame: down a little; at the tail (or cut off with it), it grows.
static void gulp_update(void) {
    for (uint8_t i = 0; i < GULP_MAX; i++) {
        if (!gl_n[i]) continue;
        if ((gl_f[i] += GULP_SPEED) >= 8) {
            gl_f[i] -= 8;
            gl_k[i]--;
        }
        if ((uint8_t)(body_i - gl_k[i]) >= noodle_len - 1) {
            grow_pending += gl_n[i];
            gl_n[i] = 0;
        }
    }
}
// Segments swallowed, still on the way down.
uint8_t gulp_total(void) BANKED {
    uint8_t n = 0;
    for (uint8_t i = 0; i < GULP_MAX; i++) n += gl_n[i];
    return n;
}

// Room cell (x, y) is map tile (x + map_ox, y + map_oy), wrapping.
static void put_now(uint8_t x, uint8_t y, uint8_t tile, uint8_t attr) {
    x = (x + map_ox) & 31;
    y = (y + map_oy) & 31;
    VBK_REG = 1;
    set_bkg_tile_xy(x, y, attr);
    VBK_REG = 0;
    set_bkg_tile_xy(x, y, tile);
}

// One cell, queued for the next vblank.
static void put(uint8_t x, uint8_t y, uint8_t tile, uint8_t attr) {
    uint8_t *t = gfx_strip_attr(x + map_ox, y + map_oy, 0, 1);
    t[0] = tile;
    t[STRIP_MAX_LEN] = attr;
}

// What cell (x, y) shows without the body, again (as the tail leaves it, or
// when a switch or door changes): grass, a switch's stone or button (lit while
// it's held down), food, the key, a door.
static void put_floor(uint8_t x, uint8_t y) {
    uint8_t t = room_cell(x, y);
    put(x, y, t, cell_attr);
}

// A side's door, after it opens.
static void door_redraw(uint8_t d) {
    uint8_t x, y;
    if (d >= DIR_UP) {
        x = door_x;
        y = d == DIR_UP ? DOOR_Y : room_th - 1;
        put_floor(x, y);
        put_floor(x + 1, y);
    } else {
        x = d == DIR_LEFT ? 1 : room_tw - 2;
        y = door_y;
        put_floor(x, y);
        put_floor(x, y + 1);
    }
}

// A button's cells that show (not under the body), after it goes up or down.
static void sw_redraw(uint8_t i) {
    for (uint8_t k = sw_first[i], e = k + sw_n[i]; k < e; k++) {
        uint8_t x = sw_cx[k], y = sw_cy[k];
        if (!(occupied[CELL(x, y)] & OCC_BODY)) put_floor(x, y);
    }
}

// The gem at cell (x, y), as its index + 1 (0: none).
static uint8_t gem_at(uint8_t x, uint8_t y) {
    for (uint8_t i = 0; i < GEM_MAX; i++)
        if (gem_x[i] == x && gem_y[i] == y) return i + 1;
    return 0;
}

// The block covering cell (x, y), as its index + 1 (0: none).
static uint8_t block_at(uint8_t x, uint8_t y) {
    for (uint8_t i = 0; i < blk_count; i++)
        if ((uint8_t)(x - blk_x[i]) < 2 && (uint8_t)(y - blk_y[i]) < 2) return i + 1;
    return 0;
}

// A blade covers cell (x, y) (its 16x16 box, wherever it is on its run).
static uint8_t blade_at(uint8_t x, uint8_t y) {
    for (uint8_t i = 0; i < bl_count; i++)
        if ((uint8_t)((x << 3) - bl_x[i] + 7) < 23 && (uint8_t)((y << 3) - bl_y[i] + 7) < 23) return 1;
    return 0;
}

// The body piece for a cell whose neighbours along the body are directions a
// (toward the tail) and b (toward the head): a straight segment, its divider
// flipped to the tail side so it runs on into the next one toward the head, or
// a bend, likewise.
static uint8_t piece_attr;
static uint8_t piece(uint8_t a, uint8_t b) {
    piece_attr = PLAY_PAL_NOODLE;
    if ((a ^ 1) == b) {
        // Drawn with the divider on the left (across) or the top (down).
        if (a == DIR_RIGHT) piece_attr |= A_FLIPX;
        if (a == DIR_DOWN) piece_attr |= A_FLIPY;
        return a <= DIR_LEFT ? T_TUBE_H : T_TUBE_V;
    }
    // A bend: the tail side picks the drawing (its divider on that edge), flips
    // turn it to the head side.
    if (a <= DIR_LEFT) {  // from the left (flipped: right), turning down (up)
        if (a == DIR_RIGHT) piece_attr |= A_FLIPX;
        if (b == DIR_UP) piece_attr |= A_FLIPY;
        return T_BEND_H;
    }
    // From the top (flipped: bottom), turning right (left).
    if (a == DIR_DOWN) piece_attr |= A_FLIPY;
    if (b == DIR_LEFT) piece_attr |= A_FLIPX;
    return T_BEND_V;
}

// A sprite tile facing d: right, down and up are drawn; left flips right.
static void face(uint8_t n, uint8_t right, uint8_t pal, uint8_t d) {
    set_sprite_tile(n, d <= DIR_LEFT ? right : d == DIR_DOWN ? right + 2 : right + 4);
    set_sprite_prop(n, pal | (d == DIR_LEFT ? S_FLIPX : 0));
}

// The way from cell (x, y) to its neighbour (nx, ny).
static uint8_t dir_to(uint8_t x, uint8_t y, uint8_t nx, uint8_t ny) {
    if (nx > x) return DIR_RIGHT;
    if (nx < x) return DIR_LEFT;
    return ny < y ? DIR_UP : DIR_DOWN;
}

// The head and tail sprites, part way along their slide. After the camera, so
// they move with this frame's scroll.
static void noodle_draw(void) {
    uint8_t back = 8 - slide_px[slide_k];
    // The head is drawn side on: going up or down, it keeps looking the way it
    // last went across.
    if (noodle_dir <= DIR_LEFT) head_face = noodle_dir;
    uint8_t fl = head_face == DIR_LEFT;
    set_sprite_tile(SPR_HEAD, S_HEAD + (fl << 1));
    set_sprite_tile(SPR_HEAD + 1, S_HEAD + (!fl << 1));
    set_sprite_prop(SPR_HEAD, SPR_PAL_NOODLE | (fl ? S_FLIPX : 0));
    set_sprite_prop(SPR_HEAD + 1, SPR_PAL_NOODLE | (fl ? S_FLIPX : 0));
    // Round a bend, the head starts half out of it (at the old cell, facing the
    // new way, it would cover the bend and stick out past the body) and goes
    // at half pace. Its 16x16 box is centered on its 8x8 cell.
    uint8_t hb = head_turned ? back >> 1 : back;
    uint8_t hx = (head_x << 3) + head_bx * hb - 4, hy = (head_y << 3) + head_by * hb - 4;
    // A bite: out 4 px and back.
    if (chomp_timer > CHOMP_COOL - CHOMP_LUNGE) {
        uint8_t t = CHOMP_COOL - chomp_timer, l = t < 4 ? t + 1 : CHOMP_LUNGE - t;
        switch (noodle_dir) {
            case DIR_RIGHT: hx += l; break;
            case DIR_LEFT: hx -= l; break;
            case DIR_UP: hy -= l; break;
            default: hy += l; break;
        }
    }
    place(SPR_HEAD, hx, hy);
    place(SPR_HEAD + 1, hx + 8, hy);
    // The tip points along its slide; when it isn't sliding, along the body.
    uint8_t t = TAIL(), u = t + 1;
    face(SPR_TAIL, S_TAIL_R, SPR_PAL_TAIL, tail_bx || tail_by
        ? dir_to(body_x[t] + tail_bx, body_y[t] + tail_by, body_x[t], body_y[t])
        : dir_to(body_x[t], body_y[t], body_x[u], body_y[u]));
    place(SPR_TAIL, (body_x[t] << 3) + tail_bx * back, (body_y[t] << 3) + tail_by * back);
    // The lumps, under the head and tail: 16x16, centered on the body.
    for (uint8_t i = 0; i < GULP_MAX; i++) {
        uint8_t n = SPR_GULP + (i << 1);
        if (!gl_n[i]) {
            move_sprite(n, 0, 0);
            move_sprite(n + 1, 0, 0);
            continue;
        }
        uint8_t k = gl_k[i], k2 = k - 1, f = gl_f[i];
        uint8_t px = (body_x[k] << 3) - 4, py = (body_y[k] << 3) - 4;
        if (body_x[k2] > body_x[k]) px += f;
        else if (body_x[k2] < body_x[k]) px -= f;
        else if (body_y[k2] > body_y[k]) py += f;
        else py -= f;
        set_sprite_tile(n, S_GULP);
        set_sprite_tile(n + 1, S_GULP + 2);
        set_sprite_prop(n, SPR_PAL_NOODLE);
        set_sprite_prop(n + 1, SPR_PAL_NOODLE);
        place(n, px, py);
        place(n + 1, px + 8, py);
    }
}


// The blades: steel, red while they shudder before they go.
static void blades_draw(void) {
    for (uint8_t i = 0; i < BLADE_MAX; i++) {
        uint8_t n = SPR_BLADE + (i << 1);
        if (i >= bl_count) {
            move_sprite(n, 0, 0);
            move_sprite(n + 1, 0, 0);
            continue;
        }
        uint8_t pal = bl_state[i] == BL_WIND ? SPR_PAL_ANGRY : SPR_PAL_STEEL;
        int8_t j = bl_state[i] == BL_WIND ? (bl_timer[i] & 2) - 1 : 0;  // a shudder
        set_sprite_tile(n, S_BLADE);
        set_sprite_tile(n + 1, S_BLADE);
        set_sprite_prop(n, pal);
        set_sprite_prop(n + 1, pal | S_FLIPX);
        place(n, bl_x[i] + j, bl_y[i]);
        place(n + 1, bl_x[i] + j + 8, bl_y[i]);
    }
}

static void hud_score(void) {
    if (paused || name_timer) return;
    win_number(0, 0, score, 4, 1);
    win_number(7, 0, keys, 1, 1);
    win_number(15, 0, noodle_len, 2, 1);
}

// The HUD row: a note for a moment (the room's name as it comes in, a door
// opening), then the score, the keys and the length.
static void hud_draw(void) {
    if (paused) return;  // the map is up
    fill_win_rect(0, 0, SCREEN_TW, HUD_ROWS, 0);
    if (name_timer) {
        win_text(1, 0, hud_note);
        return;
    }
    // 0000  K1   LEN 03/08: the length, and what the room needs (until it's solved).
    set_win_tile_xy(6, 0, (uint8_t)T_KEY);
    win_text(11, 0, "LEN");
    if (!door_open) {
        win_text(17, 0, "/");
        win_number(18, 0, room_need, 2, 1);
    }
    hud_score();
}

static void note(const char *s) {
    hud_note = s;
    name_timer = NAME_FRAMES;
    hud_draw();
}

// The food becomes a kind of gem (GEM_*): its colors, and its clock if it's
// special. live: on screen now too (not waiting for a fade).
extern uint16_t pal_bg[PAL_COUNT * 4];
extern volatile uint8_t pal_dirty;
static void food_set(uint8_t kind, uint8_t live) {
    food_kind = kind;
    gem_timer = kind ? GEM_FRAMES : 0;
    palettes_food(kind);
    if (live) {
        memcpy(&pal_bg[PLAY_PAL_FOOD << 2], &pal_base_bg[PLAY_PAL_FOOD << 2], 8);
        pal_dirty = 1;
    }
}
// Every frame: a special gem's clock. It blinks (its colors all floor, then
// its own) before it turns blue.
static void gem_update(void) {
    if (!gem_timer) return;
    if (!--gem_timer) {
        food_set(GEM_BLUE, 1);
        return;
    }
    if (gem_timer > GEM_BLINK || (gem_timer & 7)) return;
    uint8_t p = PLAY_PAL_FOOD << 2;
    uint16_t c = gem_timer & 8 ? pal_base_bg[p] : 0;
    for (uint8_t i = 1; i < 4; i++) pal_bg[p + i] = c ? c : pal_base_bg[p + i];
    pal_dirty = 1;
}

// The next drop a heart? Yes while the noodle (with what's on its way down and
// the hearts already on the floor) is shorter than the room needs; never if
// that's its cap; else every HEART_EVERY-th drop.
static uint8_t heart_next(void) {
    uint8_t have = noodle_len + grow_pending + gulp_total();
    for (uint8_t i = 0; i < GEM_MAX; i++)
        if (gem_x[i] != 0xFF && gem_heart[i]) have += room_food;
    if (have >= noodle_cap) return 0;
    if (have < room_need) return 1;
    return (drop_count & (HEART_EVERY - 1)) == 0;
}

// Drops (gems, or hearts: heart_next) in the 16x16 block at cell (cx, cy): up
// to n, on its cells that are bare floor (not the body, a switch, a pot, the key
// or another drop). If the floor had none and enough gems have dropped since the
// last special, they're special.
static const uint8_t drop_order[4] = {0, 3, 1, 2};  // TL, BR, TR, BL
static void drop_gems(uint8_t cx, uint8_t cy, uint8_t n) {
    uint8_t none = 1;
    for (uint8_t i = 0; i < GEM_MAX; i++)
        if (gem_x[i] != 0xFF) none = 0;
    for (uint8_t k = 0; k < 4 && n; k++) {
        uint8_t q = drop_order[k], x = cx + (q & 1), y = cy + (q >> 1);
        if (!OPEN(x, y) || occupied[CELL(x, y)] || gem_at(x, y) || pot_at(x, y) || block_at(x, y) || (x == key_x && y == key_y)) continue;
        for (uint8_t i = 0; i < GEM_MAX; i++) {
            if (gem_x[i] != 0xFF) continue;
            gem_x[i] = x;
            gem_y[i] = y;
            drop_count++;
            if ((gem_heart[i] = heart_next())) put(x, y, T_HEART, PLAY_PAL_HEART);
            else {
                put(x, y, T_FOOD, PLAY_PAL_FOOD);
                gem_count++;
            }
            n--;
            break;
        }
    }
    if (none && gem_count >= GEM_EVERY) {
        gem_count = 0;
        food_set(gem_pick[DIV_REG & 3], 1);
    }
}

// Spike run i's k-th open cell, beside its plate: in sp_x, sp_y.
static uint8_t sp_x, sp_y;
static void spike_at(uint8_t i, uint8_t k) {
    uint8_t a = spk_from[i] + k;
    switch (spk_side[i]) {
        case DIR_UP: sp_x = a; sp_y = ROOM_Y0; break;
        case DIR_DOWN: sp_x = a; sp_y = room_y1; break;
        case DIR_LEFT: sp_x = ROOM_X0; sp_y = a; break;
        default: sp_x = room_x1; sp_y = a; break;
    }
}

// A room starts (room_load has run): its switches, beetles and key as the
// dungeon left them, and the noodle at its start (a new game) or in the door
// it came in by (entry_side), feeding in from there: two cells in, the rest of
// its length still to come. Draws nothing: the room's drawing (room_cell)
// covers all of it but the body.
static void room_begin(void) {
    uint8_t done = room_done[room_id];
    memset(occupied, 0, sizeof(occupied));
    for (uint8_t i = 0; i < sw_count; i++) {
        for (uint8_t k = sw_first[i], e = k + sw_n[i]; k < e; k++)
            occupied[CELL(sw_cx[k], sw_cy[k])] = (i + 1) << 1;
        sw_cover[i] = sw_was[i] = sw_timer[i] = 0;
        sw_down[i] = done;
    }
    sw_next = 1;
    for (uint8_t i = 0; i < ENEMY_MAX; i++) {
        en_state[i] = !done && i < en_count ? EN_ARMORED : EN_NONE;
        en_own[i] = i < en_count;
        en_timer[i] = ENEMY_BEAT;
        en_bite[i] = BITE_EVERY;
        en_held[i] = en_k[i] = en_step[i] = 0;
        en_bx[i] = en_by[i] = 0;
        en_face[i] = DIR_DOWN;
        en_throw[i] = bn_on[i] = 0;
        if (en_kind[i] == EK_SKELETON) en_bite[i] = THROW_EVERY >> 1;
        if (en_kind[i] == EK_KING) en_timer[i] = KING_BEAT;
        en_hp[i] = KING_HP;
    }
    // Hazards: the spikes' cells, the clock, the blades at home.
    spike_clock = 0;
    for (uint8_t i = 0; i < spk_count; i++) {
        spk_state[i] = SPK_IDLE;
        for (uint8_t k = 0; k < spk_n[i]; k++) {
            spike_at(i, k);
            // Spikes never cover a switch, and a cell two walls share (a
            // corner) keeps the first one's.
            uint8_t *o = &occupied[CELL(sp_x, sp_y)];
            if (!*o) *o = OCC_SPIKE | (i << 6);
        }
    }
    for (uint8_t i = 0; i < bl_count; i++) {
        bl_x[i] = bl_hx[i];
        bl_y[i] = bl_hy[i];
        // Patrols all set off together, so they keep in step.
        bl_state[i] = bl_len[i] ? BL_OUT : BL_REST;
        bl_timer[i] = bl_len[i] ? PATROL_PAUSE : BLADE_REST;
        bl_dir[i] = bl_go[i];
    }
    hurt_end();
    slow_timer = chomp_timer = poof_timer = 0;
    memset(gl_n, 0, sizeof(gl_n));
    if (!sw_count && !en_count) done = room_done[room_id] = 1;  // nothing to solve
    door_open = done;
    room_seen[room_id] = 1;
    key_shown = key_x != 0xFF && !key_got[room_id] && done;
    exit_timer = 0;
    paused = 0;
    dead_timer = 0;
    dir_queued = 0;
    noodle_parked = 0;
    step_timer = step_delay;
    slide_k = START_DELAY;  // at rest
    head_bx = head_by = tail_bx = tail_by = 0;
    head_turned = 0;
    body_i = 0xFF;
    if (entry_side == 0xFF) {
        // A new game: START_LEN cells heading right, tail first so the head
        // lands at body_i (play_enter draws them).
        noodle_dir = DIR_RIGHT;
        noodle_prev_dir = DIR_UP;  // so the first double-back bends upward
        noodle_len = START_LEN;
        grow_pending = room_start_len - START_LEN;
        head_x = room_start_x;
        head_y = room_start_y;
        for (uint8_t i = 0; i < START_LEN; i++) {
            body_i++;
            body_x[body_i] = head_x - START_LEN + 1 + i;
            body_y[body_i] = head_y;
        }
    } else {
        // Through a door: the tail in the doorway, the head just inside.
        uint8_t tx, ty, d = entry_side;
        if (d >= DIR_UP) {
            tx = head_x = door_x + entry_off;
            ty = d == DIR_UP ? DOOR_Y : room_th - 1;
            head_y = d == DIR_UP ? ROOM_Y0 : room_y1;
            noodle_dir = d == DIR_UP ? DIR_DOWN : DIR_UP;
            noodle_prev_dir = DIR_RIGHT;
        } else {
            ty = head_y = door_y + entry_off;
            tx = d == DIR_LEFT ? 1 : room_tw - 2;
            head_x = d == DIR_LEFT ? ROOM_X0 : room_x1;
            noodle_dir = d == DIR_LEFT ? DIR_RIGHT : DIR_LEFT;
            noodle_prev_dir = DIR_UP;
        }
        body_i = 1;
        body_x[0] = tx;
        body_y[0] = ty;
        body_x[1] = head_x;
        body_y[1] = head_y;
        noodle_len = 2;
        // The room feeds you up to the length its puzzle starts from.
        if (carry_len < room_start_len) carry_len = room_start_len;
        grow_pending = carry_len - 2;
        cover_in(head_x, head_y);
    }
    move_dir = noodle_dir;
    for (uint8_t i = body_i - noodle_len + 1; i != (uint8_t)(body_i + 1); i++)
        occupied[CELL(body_x[i], body_y[i])] |= OCC_BODY;
    memset(gem_x, 0xFF, sizeof(gem_x));
    memset(gem_y, 0xFF, sizeof(gem_y));
    memset(gem_heart, 0, sizeof(gem_heart));
    memset(pot_on, 1, sizeof(pot_on));
    memcpy(blk_x, blk_hx, sizeof(blk_x));
    memcpy(blk_y, blk_hy, sizeof(blk_y));
    gem_count = 0;
    food_set(GEM_BLUE, 0);
    spawn_timer = SPAWN_FIRST;
    room_name(room_id, room_title);
    hud_note = room_goal ? "DUNGEON CLEAR!" : room_title;
    name_timer = NAME_FRAMES;
}

void play_enter(void) BANKED {
    palettes_play();
    banked_bkg_data(SCENE_TILES, BOARD_TILE_COUNT, board_tiles, BANK(board));
    banked_sprite_data(0, NOODLE_SPR_TILE_COUNT, noodle_spr_tiles, BANK(noodle_spr));
    banked_sprite_data(S_SKELETON, SKELETON_COLUMN_COUNT * 2, skeleton_tiles, BANK(skeleton));
    enemies_load();
    if (play_fresh) {
        // A new game: the dungeon as it was, the noodle at the room's start.
        play_fresh = 0;
        memset(room_done, 0, sizeof(room_done));
        memset(room_seen, 0, sizeof(room_seen));
        memset(room_locks, 0, sizeof(room_locks));
        memset(key_got, 0, sizeof(key_got));
        keys = 0;
        score = 0;
        noodle_cap = START_CAP;
        drop_count = 0;
        food_eaten = 0;
        step_delay = START_DELAY;
        entry_side = 0xFF;
        initrand(game_seed);
    }
    // Drawn whole at the top-left of the map: a new game, or a bigger room
    // fading in.
    map_ox = map_oy = 0;
    slide_dir = 0xFF;
    room_load();
    room_begin();
    palettes_marks_lit(door_open);
    room_draw();
    // The body (the head's cell stays floor: the head is a sprite; through a
    // door, the tail tip is in the doorway and the body still to come).
    if (entry_side == 0xFF)
        for (uint8_t i = body_i - noodle_len + 1; i != body_i; i++) put_now(body_x[i], body_y[i], T_TUBE_H, PLAY_PAL_NOODLE);
    // The HUD on the window, at the bottom (gfx.h HUD_WY). Its attributes are
    // BG_PAL_UI everywhere (gfx_init).
    move_win(7, HUD_WY);
    SHOW_WIN;
    gfx_sprite_split(HUD_WY);  // sprites stop above the HUD
    hud_draw();
    camera_update(1);
    noodle_draw();
    enemies_draw();
    blades_draw();
    bones_draw();
    poof_draw();
}

// The cell next to (x, y) in direction d, in ahead_x/ahead_y.
static uint8_t ahead_x, ahead_y;
static void next_to(uint8_t x, uint8_t y, uint8_t d) {
    ahead_x = x;
    ahead_y = y;
    switch (d) {
        case DIR_RIGHT: ahead_x++; break;
        case DIR_LEFT: ahead_x--; break;
        case DIR_UP: ahead_y--; break;
        default: ahead_y++; break;
    }
}
#define ahead(d) next_to(head_x, head_y, d)

// The head can go to (x, y): open floor, not the body, a pot or an armored enemy.
static uint8_t free_cell(uint8_t x, uint8_t y) {
    if (!OPEN(x, y) || (occupied[CELL(x, y)] & OCC_BODY) || blade_at(x, y) || pot_at(x, y) || block_at(x, y)) return 0;
    uint8_t e = enemy_at(x, y);
    return !e || en_state[e - 1] == EN_CRACKED;
}

static void queue_turn(uint8_t d) {
    uint8_t last = dir_queued ? dir_queue[dir_queued - 1] : noodle_dir;
    if (dir_queued == 2 || d == last) return;
    // DIR_* pairs differ in bit 0: d is straight back. The noodle doubles back in
    // a hairpin: one step the way it went before its last turn (away from its own
    // body; the other side if that cell is blocked), then the way pressed.
    if (d == (last ^ 1)) {
        if (dir_queued) return;
        uint8_t side = noodle_prev_dir;
        ahead(side);
        if (!free_cell(ahead_x, ahead_y)) side ^= 1;
        dir_queue[0] = side;
        dir_queue[1] = d;
        dir_queued = 2;
        return;
    }
    dir_queue[dir_queued++] = d;
}

static void crash(void) {
    dead_timer = 1;
    hurt_timer = 0;
    sfx_play(SFX_DEATH);
    // The noodle greys out.
    pal_base_bg[(PLAY_PAL_NOODLE << 2) + 2] = RGB8(120, 120, 112);
    pal_base_obj[(SPR_PAL_NOODLE << 2) + 2] = RGB8(120, 120, 112);
    pal_base_obj[(SPR_PAL_TAIL << 2) + 2] = RGB8(120, 120, 112);
    gfx_set_fade(0);
}

// Block i can be shoved a block (2 cells) the way d: inside the room, onto
// nothing (the body, a pot, an enemy, another block, a gem or the key).
static uint8_t block_can_go(uint8_t i, uint8_t d) {
    uint8_t x = blk_x[i], y = blk_y[i];
    switch (d) {
        case DIR_RIGHT: x += 2; break;
        case DIR_LEFT: x -= 2; break;
        case DIR_UP: y -= 2; break;
        default: y += 2; break;
    }
    if (x < ROOM_X0 || x + 1 > room_x1 || y < ROOM_Y0 || y + 1 > room_y1) return 0;
    for (uint8_t k = 0; k < 4; k++) {
        uint8_t cx = x + (k & 1), cy = y + (k >> 1), b = block_at(cx, cy);
        if ((occupied[CELL(cx, cy)] & OCC_BODY) || pot_at(cx, cy) || enemy_at(cx, cy) || gem_at(cx, cy)) return 0;
        if ((b && b != i + 1) || (cx == key_x && cy == key_y && key_shown)) return 0;
    }
    ahead_x = x;  // where it would go
    ahead_y = y;
    return 1;
}

// Shove block i the way d (block_can_go said yes): redraw where it was and is.
static void block_shove(uint8_t i, uint8_t d) {
    uint8_t ox = blk_x[i], oy = blk_y[i];
    block_can_go(i, d);
    blk_x[i] = ahead_x;
    blk_y[i] = ahead_y;
    for (uint8_t k = 0; k < 4; k++) {
        put_floor(ox + (k & 1), oy + (k >> 1));
        put_floor(blk_x[i] + (k & 1), blk_y[i] + (k >> 1));
    }
    sfx_play(SFX_CLICK);
}

// Parked with no way out: every cell next to the head is a wall, body or a
// beetle (the tail's cell counts as open: it moves away as the head moves in;
// so does a blade's).
static uint8_t trapped(uint8_t tail) {
    for (uint8_t d = 0; d < 4; d++) {
        ahead(d);
        if (free_cell(ahead_x, ahead_y)) return 0;
        uint8_t b = block_at(ahead_x, ahead_y);
        if (b && block_can_go(b - 1, d)) return 0;
        if (OPEN(ahead_x, ahead_y) && !(occupied[CELL(ahead_x, ahead_y)] & OCC_BODY) && blade_at(ahead_x, ahead_y)) return 0;
        if (ahead_x == body_x[tail] && ahead_y == body_y[tail]) return 0;
    }
    return 1;
}

// The cells that change switches as the body moves: in, and out.
static void cover_in(uint8_t x, uint8_t y) {
    uint8_t id = SW_AT(CELL(x, y));
    if (id) sw_cover[id - 1]++;
}
static void cover_out(uint8_t x, uint8_t y) {
    uint8_t id = SW_AT(CELL(x, y));
    if (id) sw_cover[id - 1]--;
}

// The cell after the tail index t (where the tip goes next) is a bend: a
// straight tip can't follow the curve inside one cell, so the floor shows under
// it instead.
static uint8_t tail_on_bend(uint8_t t) {
    uint8_t u = t + 1, v = t + 2;
    return body_x[v] - body_x[u] != body_x[u] - body_x[t] || body_y[v] - body_y[u] != body_y[u] - body_y[t];
}

// The body is cut at index k: that segment and everything behind it falls off.
// The head and one segment always stay (cut nearer the head, the segment
// behind the head stays too); cut at the head, or with nothing behind the head
// and one segment to lose, it's a crash.
static void cut(uint8_t k) {
    if (k == body_i || noodle_len <= 2) {
        crash();
        return;
    }
    if (k == (uint8_t)(body_i - 1)) k--;
    cuts++;
    for (uint8_t t = TAIL(); t != (uint8_t)(k + 1); t++) {
        uint8_t x = body_x[t], y = body_y[t];
        occupied[CELL(x, y)] &= ~OCC_BODY;
        cover_out(x, y);
        put_floor(x, y);
    }
    noodle_len = body_i - k;
    tail_bx = tail_by = 0;
    // The new tail's cell: under the tip, a bend shows as floor (as in step).
    if (tail_on_bend(k)) put_floor(body_x[(uint8_t)(k + 1)], body_y[(uint8_t)(k + 1)]);
    sfx_play(SFX_BITE);
    hud_score();
}
// The noodle's colors (1-3: the body's palette and the head's; the tail tip's
// 3 is its grass mask), set straight on screen for a hit's flash; NULL puts its
// own back. Play is never mid-fade while it flashes.
extern uint16_t pal_bg[PAL_COUNT * 4], pal_obj[PAL_COUNT * 4];  // gfx.c: on screen
extern volatile uint8_t pal_dirty;
static const uint16_t hurt_white[3] = {RGB8(255, 255, 255), RGB8(255, 248, 232), RGB8(255, 255, 255)};
static const uint16_t hurt_red[3] = {RGB8(96, 8, 16), RGB8(248, 56, 48), RGB8(255, 200, 176)};
static void noodle_colors(const uint16_t *c) {
    for (uint8_t i = 1; i < 4; i++) {
        uint8_t b = (PLAY_PAL_NOODLE << 2) + i, o = (SPR_PAL_NOODLE << 2) + i, t = (SPR_PAL_TAIL << 2) + i;
        pal_bg[b] = c ? c[i - 1] : pal_base_bg[b];
        pal_obj[o] = c ? c[i - 1] : pal_base_obj[o];
        if (i < 3) pal_obj[t] = c ? c[i - 1] : pal_base_obj[t];
    }
    pal_dirty = 1;
}

// A hit knocks a piece off the tail (with only a head and one segment left,
// it's a crash), then the noodle flashes, safe from another, for HURT_FRAMES.
void hurt(void) BANKED {
    if (hurt_timer) return;
    if (noodle_len <= 2) {
        crash();
        return;
    }
    cut(TAIL());
    hurt_timer = HURT_FRAMES;
    noodle_colors(hurt_white);
}

// Every frame after a hit: the flash cycles white, red, its own colors, red.
static void hurt_update(void) {
    if (!hurt_timer || (--hurt_timer & 3)) return;
    uint8_t f = (hurt_timer >> 2) & 3;
    noodle_colors(f == 2 ? hurt_white : f & 1 ? hurt_red : NULL);
}
// Cut short (through a door, into a new room): its own colors again.
static void hurt_end(void) {
    if (!hurt_timer) return;
    hurt_timer = 0;
    noodle_colors(NULL);
}
// Just after a hit, the screen wiggles side to side (after the camera, before
// the sprites are placed, so everything moves together).
static void wiggle(void) {
    if (hurt_timer <= HURT_FRAMES - WIGGLE_FRAMES) return;
    int8_t w = hurt_timer > HURT_FRAMES - WIGGLE_FRAMES / 2 ? 2 : 1;
    if (hurt_timer & 2) w = -w;
    view_x += w;
    scroll_x += w;
}

// A hazard reaches the body: spike run `run`'s cells, or (run 0xFF) the 16x16
// box at (hit_x, hit_y) px, a blade's.
static uint8_t hit_x, hit_y;
static uint8_t body_hit(uint8_t run) {
    uint8_t j = body_i;
    for (uint8_t n = noodle_len; n; n--, j--) {
        uint8_t x = body_x[j], y = body_y[j];
        if (run != 0xFF) {
            uint8_t o = occupied[CELL(x, y)];
            if ((o & OCC_SPIKE) && (o >> 6) == run) return 1;
        } else if ((uint8_t)((x << 3) - hit_x + 7) < 23 && (uint8_t)((y << 3) - hit_y + 7) < 23) {
            return 1;
        }
    }
    return 0;
}

// The bite (A): the head snaps at what's just ahead. An armored enemy cracks
// (a skeleton falls apart, its skull hopping off); a cracked one is swallowed
// (a skull goes up in a puff). chomp_timer counts down
// from CHOMP_COOL.
static void kill_enemy(uint8_t i);
// The puff (POOF_STEP frames each of three) over the 16x16 block at cell (cx, cy).
void poof_at(uint8_t cx, uint8_t cy) BANKED {
    poof_timer = 3 * POOF_STEP;
    poof_x = cx << 3;
    poof_y = cy << 3;
}
// A pot smashed: a puff, and gems where it stood.
static void smash_pot(uint8_t i) {
    uint8_t x = pot_cx[i], y = pot_cy[i];
    pot_on[i] = 0;
    drop_gems(x, y, POT_DROP);
    for (uint8_t k = 0; k < 4; k++) put_floor(x + (k & 1), y + (k >> 1));
    poof_at(x, y);
    sfx_play(SFX_CRACK);
}
static void chomp(void) {
    if (chomp_timer) return;
    chomp_timer = CHOMP_COOL;
    uint8_t x = head_x, y = head_y;
    for (uint8_t n = 0; n < CHOMP_REACH; n++) {
        switch (noodle_dir) {
            case DIR_RIGHT: x++; break;
            case DIR_LEFT: x--; break;
            case DIR_UP: y--; break;
            default: y++; break;
        }
        if (!OPEN(x, y)) {
            // A cracked wall breaks open, for good.
            uint8_t d = door_at(x, y);
            if (d != 0xFF && door_state(d) == DS_CRACKED) {
                door_unlock(d);
                door_redraw(d);
                poof_at(x, y);
                sfx_play(SFX_UNLOCK);
                note("A WAY THROUGH");
                return;
            }
            break;
        }
        uint8_t e = pot_at(x, y);
        if (e) {
            smash_pot(e - 1);
            return;
        }
        e = enemy_at(x, y);
        if (!e) continue;
        e--;
        if (en_state[e] == EN_CRACKED) {
            kill_enemy(e);
        } else if (en_kind[e] == EK_SLIME) {
            slime_split(e);
        } else if (en_kind[e] == EK_KING) {
            if (king_bitten(e)) kill_enemy(e);
        } else {
            en_state[e] = EN_CRACKED;
            en_timer[e] = CRACK_FRAMES;
            // A skeleton falls apart, and its skull pops up to hop about.
            en_bite[e] = SKULL_FIRST;
            en_k[e] = 0;
            en_bx[e] = en_by[e] = 0;
            sfx_play(SFX_CRACK);
        }
        return;
    }
    sfx_play(SFX_TURN);  // a snap at nothing
}

static void take_key(void) {
    key_shown = 0;
    key_got[room_id] = 1;
    keys++;
    sfx_play(SFX_KEY);
    note("GOT A KEY");
}

// Killed (bitten when cracked, or run into): it goes up in a puff and leaves
// gems.
static void kill_enemy(uint8_t i) {
    en_state[i] = EN_NONE;
    uint8_t big = en_kind[i] == EK_KING;
    uint8_t cx = en_cx[i] + big, cy = en_cy[i] + big;  // its middle block
    poof_at(cx, cy);
    // The room's last one leaves the key (out once the room's solved).
    if (key_drop && en_own[i]) {
        uint8_t left = 0;
        for (uint8_t j = 0; j < ENEMY_MAX; j++) if (en_own[j]) left |= en_state[j];
        if (!left) {
            key_x = cx;
            key_y = cy;
        }
    }
    drop_gems(cx, cy, big ? KING_DROP : ENEMY_DROP);
    score += EAT_SCORE;
    if (score > best_score) best_score = score;
    sfx_play(SFX_EAT);
}

// Solved: every switch is down and every beetle eaten. The room stays solved,
// its shutters open, the stones and buttons glow, and its key comes out.
static void unlock(void) {
    door_open = 1;
    room_done[room_id] = 1;
    for (uint8_t d = 0; d < 4; d++)
        if (room_doors[d]) door_redraw(d);
    palettes_marks_lit(1);
    gfx_set_fade(0);
    sfx_play(SFX_UNLOCK);
    note("DOOR OPEN");
    if (key_x != 0xFF && !key_got[room_id]) {
        key_shown = 1;
        if (head_x == key_x && head_y == key_y) take_key();
        else if (!(occupied[CELL(key_x, key_y)] & OCC_BODY)) put_floor(key_x, key_y);
    }
}

static void step(void) {
    if (dir_queued) {
        noodle_prev_dir = noodle_dir;
        noodle_dir = dir_queue[0];
        dir_queue[0] = dir_queue[1];
        dir_queued--;
        sfx_play(SFX_TURN);
    }
    ahead(noodle_dir);
    uint8_t x = ahead_x, y = ahead_y;
    uint8_t ate = gem_at(x, y);
    // A door in the wall: open, a way out; shut or locked, it parks the noodle
    // (a key opens a locked one).
    uint8_t side = OPEN(x, y) ? 0xFF : door_at(x, y);
    uint8_t ds = side == 0xFF ? DS_WALL : door_state(side);
    uint8_t door = ds == DS_OPEN;
    uint8_t e = door ? 0 : enemy_at(x, y);
    uint8_t occ = occupied[CELL(x, y)];
    uint8_t hazard = !door && (blade_at(x, y) || ((occ & OCC_SPIKE) && spk_state[occ >> 6] == SPK_OUT));
    // A block: shoved ahead if it can go, else it's a wall.
    uint8_t b = door ? 0 : block_at(x, y);
    if (b && block_can_go(b - 1, noodle_dir)) {
        block_shove(b - 1, noodle_dir);
        b = 0;
    }
    // Unless it grows, the tail moves on this step: its cell is free to enter.
    uint8_t grows = grow_pending && noodle_len < NOODLE_MAX;
    uint8_t tail = TAIL();
    // Into its own tail's cell, growing: the growth waits a move, so the tail
    // gets out of the way (a growing tail would block it for good).
    if (x == body_x[tail] && y == body_y[tail]) grows = 0;
    if (!grows) occupied[CELL(body_x[tail], body_y[tail])] &= ~OCC_BODY;
    if (hazard || (!door && (!OPEN(x, y) || (occupied[CELL(x, y)] & OCC_BODY) || pot_at(x, y) || b || (e && en_state[e - 1] != EN_CRACKED)))) {
        if (!grows) occupied[CELL(body_x[tail], body_y[tail])] |= OCC_BODY;
        if (ds == DS_LOCKED && keys) {
            keys--;
            door_unlock(side);
            door_redraw(side);
            sfx_play(SFX_KEY);
            note("UNLOCKED");
            noodle_parked = 1;  // through it on the next beat
            return;
        }
        if (ds == DS_LOCKED && !noodle_parked) {
            sfx_play(SFX_WRONG);
            note("LOCKED");
        }
        // A wall, its own body, a beetle or a closed door parks it, unless
        // there's no way out: then the room starts again.
        if (trapped(tail)) crash();
        else noodle_parked = 1;
        return;
    }
    noodle_parked = 0;
    // The new head's cell, ahead of time: a 2-long noodle's tail looks at it.
    body_x[(uint8_t)(body_i + 1)] = x;
    body_y[(uint8_t)(body_i + 1)] = y;
    // The old head cell joins the body: a tube from where the head came in to
    // where it goes now.
    uint8_t tile = piece(move_dir ^ 1, noodle_dir);
    head_turned = tile >= T_BEND_H;  // T_BEND_H, T_BEND_V
    put(head_x, head_y, tile, piece_attr);
    move_dir = noodle_dir;
    head_bx = head_x - x;
    head_by = head_y - y;
    if (grows) {
        noodle_len++;
        grow_pending--;
        tail_bx = tail_by = 0;  // the tail waits a move
    } else {
        cover_out(body_x[tail], body_y[tail]);
        put_floor(body_x[tail], body_y[tail]);
        // The tip slides along straights. Into a bend it steps at once, pointing
        // the new way: a straight tip can't follow the curve inside one cell.
        uint8_t t2 = tail + 1;
        tail_bx = body_x[tail] - body_x[t2];
        tail_by = body_y[tail] - body_y[t2];
        if (tail_on_bend(tail)) {
            tail_bx = tail_by = 0;
            // The tip covers the whole cell now; the bend under it would show.
            put_floor(body_x[t2], body_y[t2]);
        }
    }
    body_i++;
    body_x[body_i] = head_x = x;
    body_y[body_i] = head_y = y;
    occupied[CELL(x, y)] |= OCC_BODY;
    cover_in(x, y);
    slide_k = 0;
    if (e) kill_enemy(e - 1);  // cracked: the head finishes it
    if (key_shown && x == key_x && y == key_y) take_key();
    if (ate) {
        uint8_t i = ate - 1;
        gem_x[i] = gem_y[i] = 0xFF;
        if (gem_heart[i]) {
            // A heart is food: room_food segments, down the body to the tail,
            // up to the cap.
            gem_heart[i] = 0;
            uint8_t have = noodle_len + grow_pending + gulp_total();
            uint8_t n = have < noodle_cap ? noodle_cap - have : 0;
            if (n > room_food) n = room_food;
            if (n) gulp(n);
            else note("FULL");
        } else {
            // A gem is a coin.
            score++;
            switch (food_kind) {
                case GEM_RARE:
                    score += GEM_RARE_SCORE;
                    note("RARE GEM");
                    break;
                case GEM_SLOW:
                    slow_timer = SLOW_FRAMES;
                    note("TIME SLOWS");
                    break;
                case GEM_SHRINK: {
                    // Off the tail (not a hit: no flash, and it isn't counted).
                    grow_pending = 0;
                    memset(gl_n, 0, sizeof(gl_n));
                    uint8_t m = noodle_len > 3 + GEM_SHRINK_CUT ? GEM_SHRINK_CUT : noodle_len - 3;
                    if ((int8_t)m > 0) {
                        uint8_t c = cuts;
                        cut(TAIL() + m - 1);
                        cuts = c;
                    }
                    note("SHRUNK");
                    break;
                }
            }
            hud_score();
        }
        if (score > best_score) best_score = score;
        if (++food_eaten == FOOD_PER_SPEEDUP) {
            food_eaten = 0;
            if (step_delay > MIN_DELAY) step_delay--;
        }
        sfx_play(SFX_EAT);
        // The last one on the floor: the next are blue again.
        uint8_t any = 0;
        for (uint8_t i = 0; i < GEM_MAX; i++)
            if (gem_x[i] != 0xFF) any = 1;
        if (!any && food_kind) food_set(GEM_BLUE, 1);
    }
    if (grows) hud_score();
    if (door) {
        exit_timer = 1;
        exit_side = side;
        exit_off = side >= DIR_UP ? x - door_x : y - door_y;
        sfx_play(SFX_START);
    }
}

// The next room slides in beside this one: it's drawn at the map tiles beyond
// this room's (the map wraps, so it overwrites this room's far side, which has
// gone off screen by then), a line at a time just before it comes into view,
// while the view moves over. Both rooms are one screen (room_small).
static void stream_line(uint8_t k) {
    uint8_t d = slide_dir;
    if (d <= DIR_LEFT) {
        uint8_t x = d == DIR_RIGHT ? k : room_tw - 1 - k;
        uint8_t *t = gfx_strip_attr(map_ox + x, map_oy, 1, room_th);
        for (uint8_t y = 0; y < room_th; y++) {
            t[y] = room_cell(x, y);
            t[STRIP_MAX_LEN + y] = cell_attr;
        }
    } else {
        uint8_t y = d == DIR_DOWN ? k : room_th - 1 - k;
        uint8_t *t = gfx_strip_attr(map_ox, map_oy + y, 0, room_tw);
        for (uint8_t x = 0; x < room_tw; x++) {
            t[x] = room_cell(x, y);
            t[STRIP_MAX_LEN + x] = cell_attr;
        }
    }
}

static void slide_start(uint8_t next) {
    uint8_t w = room_tw, h = room_th;
    switch (exit_side) {
        case DIR_RIGHT: map_ox += w; break;
        case DIR_LEFT: map_ox -= w; break;
        case DIR_DOWN: map_oy += h; break;
        default: map_oy -= h; break;
    }
    map_ox &= 31;
    map_oy &= 31;
    room_id = next;
    room_load();
    room_begin();
    slide_dir = exit_side;
    slide_t = slide_line = 0;
}

static void slide_update(void) {
    uint8_t across = slide_dir <= DIR_LEFT;
    uint8_t n = across ? room_tw : room_th, end = across ? VIEW_PX_W : VIEW_PX_H;
    // A line comes into view about every 8 px; draw two ahead.
    while (slide_line < n && (slide_line << 3) <= slide_t + 16) stream_line(slide_line++);
    slide_t += SLIDE_SPEED;
    if (slide_t == end >> 1) {  // half way: the stones take the new room's colors
        palettes_marks_lit(door_open);
        gfx_set_fade(0);
    }
    int16_t t = slide_t;
    view_x = view_y = 0;
    switch (slide_dir) {
        case DIR_RIGHT: view_x = t - VIEW_PX_W; break;
        case DIR_LEFT: view_x = VIEW_PX_W - t; break;
        case DIR_DOWN: view_y = t - VIEW_PX_H; break;
        default: view_y = VIEW_PX_H - t; break;
    }
    scroll_x = (uint8_t)view_x + (map_ox << 3);
    scroll_y = (uint8_t)view_y + (map_oy << 3);
    if (slide_t >= end) {
        slide_dir = 0xFF;
        camera_update(1);
        hud_draw();
    }
    noodle_draw();
    enemies_draw();
    blades_draw();
    bones_draw();
    poof_draw();
}

// START: the map on the window, over the whole screen (and no sprites); again,
// back to the room.
static void pause_toggle(void) {
    paused ^= 1;
    if (paused) {
        map_draw();
        move_win(7, 0);
        gfx_sprites(0);
    } else {
        move_win(7, HUD_WY);
        gfx_sprites(1);
        hud_draw();
    }
}

// The switch i is pressed: down, unless it's out of turn (then every button in
// a turn order pops up again).
static void press(uint8_t i) {
    uint8_t order = sw_flags[i] >> 6;
    if (order && order != sw_next) {
        for (uint8_t j = 0; j < sw_count; j++) {
            if ((sw_flags[j] >> 6) && sw_down[j]) {
                sw_down[j] = 0;
                sw_redraw(j);
            }
        }
        sw_next = 1;
        sfx_play(SFX_WRONG);
        return;
    }
    if (order) sw_next++;
    sw_down[i] = 1;
    if (!(sw_flags[i] & SW_STONES)) {
        sfx_play(SFX_CLICK);
        sw_redraw(i);
    }
}

// Every frame: which switches are pressed, and which stay down. Returns 1 if
// they're all down.
static uint8_t switches_update(void) {
    uint8_t all = 1;
    for (uint8_t i = 0; i < sw_count; i++) {
        uint8_t f = sw_flags[i], p;
        if (f & SW_HEAD) p = SW_AT(CELL(head_x, head_y)) == i + 1;
        else if (f & SW_TAIL) {
            uint8_t t = TAIL();
            p = SW_AT(CELL(body_x[t], body_y[t])) == i + 1;
        } else {
            p = sw_cover[i] >= sw_need[i];
            // A block on a button holds it down.
            if (!(f & SW_STONES)) {
                uint8_t k = sw_first[i];
                for (uint8_t j = 0; j < blk_count; j++)
                    if (blk_x[j] == sw_cx[k] && blk_y[j] == sw_cy[k]) p = 1;
            }
        }
        if (p && !sw_was[i] && !sw_down[i]) press(i);
        sw_was[i] = p;
        if (f & SW_TIMED) {
            if (p) sw_timer[i] = TIMED_FRAMES;
            else if (sw_down[i] && !--sw_timer[i]) {
                sw_down[i] = 0;
                sw_redraw(i);
            }
        } else if (!p && sw_down[i] && !(f & (SW_LATCH | SW_ORDER(3)))) {
            sw_down[i] = 0;
            if (!(f & SW_STONES)) sw_redraw(i);
        }
        all &= sw_down[i];
    }
    return all;
}

// Spike run i, drawn as it is now: its plates (glowing or not), and the cells
// beside it (spikes out, or the floor again). Both are a strip.
static void spike_redraw(uint8_t i) {
    uint8_t s = spk_state[i], n = spk_n[i], side = spk_side[i];
    uint8_t across = side >= DIR_UP;  // a run along the back or near wall
    spike_at(i, 0);
    for (uint8_t pass = 0; pass < 2; pass++) {
        uint8_t x = sp_x, y = sp_y;
        if (!pass) {
            if (s == SPK_IDLE) continue;  // the plates look the same out and in
            switch (side) {
                case DIR_UP: y = DOOR_Y; break;
                case DIR_DOWN: y = room_th - 1; break;
                case DIR_LEFT: x = 1; break;
                default: x = room_tw - 2; break;
            }
        } else if (s == SPK_WARN) continue;  // the body may be on them: no change
        uint8_t *t = gfx_strip_attr(x + map_ox, y + map_oy, !across, n);
        for (uint8_t k = 0; k < n; k++) {
            t[k] = room_cell(x, y);
            t[STRIP_MAX_LEN + k] = cell_attr;
            if (across) x++;
            else y++;
        }
    }
}

// Every frame: each spike run on the clock. When one fires, the body beside it
// is cut.
static void spikes_update(void) {
    if (++spike_clock == SPIKE_PERIOD) spike_clock = 0;
    for (uint8_t i = 0; i < spk_count; i++) {
        uint16_t t = (uint16_t)spike_clock + spk_phase[i];
        if (t >= SPIKE_PERIOD) t -= SPIKE_PERIOD;
        uint8_t s = t >= SPIKE_OUT ? SPK_OUT : t >= SPIKE_WARN ? SPK_WARN : SPK_IDLE;
        if (s == spk_state[i]) continue;
        spk_state[i] = s;
        if (s == SPK_OUT) {
            sfx_play(SFX_CRACK);
            if (body_hit(i)) hurt();
        }
        spike_redraw(i);
    }
}

// A blade can be at (x, y) px: inside the room, clear of the other blades.
static uint8_t blade_can_go(uint8_t i, uint8_t x, uint8_t y) {
    if (x < (ROOM_X0 << 3) || x > ((room_x1 - 1) << 3) || y < (ROOM_Y0 << 3) || y > ((room_y1 - 1) << 3)) return 0;
    for (uint8_t j = 0; j < bl_count; j++)
        if (j != i && (uint8_t)(x - bl_x[j] + 15) < 31 && (uint8_t)(y - bl_y[j] + 15) < 31) return 0;
    return 1;
}

// Blade i touches the body: a piece comes off. Returns 1 on a crash.
static uint8_t blade_touch(uint8_t i) {
    if (hurt_timer) return 0;
    // A quick look at its cells, then the body.
    uint8_t x = bl_x[i], y = bl_y[i], x0 = x >> 3, y0 = y >> 3, any = 0;
    for (uint8_t cy = y0; cy <= (uint8_t)((y + 15) >> 3); cy++)
        for (uint8_t cx = x0; cx <= (uint8_t)((x + 15) >> 3); cx++)
            any |= occupied[CELL(cx, cy)];
    if (!(any & OCC_BODY)) return 0;
    hit_x = x;
    hit_y = y;
    if (body_hit(0xFF)) hurt();
    return dead_timer != 0;
}

// How far (px) blade i is from home.
static uint8_t blade_out(uint8_t i) {
    uint8_t dx = bl_x[i] > bl_hx[i] ? bl_x[i] - bl_hx[i] : bl_hx[i] - bl_x[i];
    uint8_t dy = bl_y[i] > bl_hy[i] ? bl_y[i] - bl_hy[i] : bl_hy[i] - bl_y[i];
    return dx + dy;
}

// Every frame: a trap at home waits for the head to come into its row or
// column of blocks, shudders, shoots along it until it can't go on, and slides
// home. A patrol goes out along its run and back, a px a frame, waiting a
// moment at each end. Any blade knocks a piece off the body it touches.
static void blades_update(void) {
    for (uint8_t i = 0; i < bl_count; i++) {
        uint8_t st = bl_state[i];
        if (st >= BL_OUT) {
            if (bl_timer[i]) {
                bl_timer[i]--;
            } else {
                uint8_t d = st == BL_OUT ? bl_dir[i] : bl_dir[i] ^ 1;  // DIR_* pairs differ in bit 0
                switch (d) {
                    case DIR_RIGHT: bl_x[i]++; break;
                    case DIR_LEFT: bl_x[i]--; break;
                    case DIR_UP: bl_y[i]--; break;
                    default: bl_y[i]++; break;
                }
                uint8_t far = blade_out(i);
                if (st == BL_OUT ? far == bl_len[i] : !far) {
                    bl_state[i] = st == BL_OUT ? BL_IN : BL_OUT;
                    bl_timer[i] = PATROL_PAUSE;
                }
            }
            if (blade_touch(i)) return;
            continue;
        }
        if (st == BL_REST) {
            if (bl_timer[i]) {
                bl_timer[i]--;
                continue;
            }
            uint8_t cx = bl_x[i] >> 3, cy = bl_y[i] >> 3;
            if ((uint8_t)(head_y - cy) < 2) bl_dir[i] = head_x < cx ? DIR_LEFT : DIR_RIGHT;
            else if ((uint8_t)(head_x - cx) < 2) bl_dir[i] = head_y < cy ? DIR_UP : DIR_DOWN;
            else continue;
            bl_state[i] = BL_WIND;
            bl_timer[i] = BLADE_WIND;
            continue;
        }
        if (st == BL_WIND) {
            if (!--bl_timer[i]) {
                bl_state[i] = BL_GO;
                sfx_play(SFX_TURN);
            }
            continue;
        }
        uint8_t x = bl_x[i], y = bl_y[i];
        if (st == BL_GO) {
            for (uint8_t px = BLADE_SPEED; px; px--) {
                uint8_t nx = x, ny = y;
                switch (bl_dir[i]) {
                    case DIR_RIGHT: nx++; break;
                    case DIR_LEFT: nx--; break;
                    case DIR_UP: ny--; break;
                    default: ny++; break;
                }
                if (!blade_can_go(i, nx, ny)) {
                    bl_state[i] = BL_BACK;
                    break;
                }
                x = nx;
                y = ny;
            }
        } else {  // BL_BACK, a px a frame
            if (x < bl_hx[i]) x++;
            else if (x > bl_hx[i]) x--;
            if (y < bl_hy[i]) y++;
            else if (y > bl_hy[i]) y--;
            if (x == bl_hx[i] && y == bl_hy[i]) {
                bl_state[i] = BL_REST;
                bl_timer[i] = BLADE_REST;
            }
        }
        bl_x[i] = x;
        bl_y[i] = y;
        if (blade_touch(i)) return;
    }
}

// The food spins (every food cell shows T_FOOD, so all of it at once): still for
// about 2 s, then 7 steps of 4 frames, narrowing to its edge and back, each a copy
// of a board tile's pixels (build/gen/board.h) over T_FOOD's.
#define SPIN_STEP 4
static const uint8_t spin_tiles[7] = {
    T_FOOD - SCENE_TILES, BOARD_FOOD_SPIN_1, BOARD_FOOD_SPIN_2, BOARD_FOOD_SPIN_3,
    BOARD_FOOD_SPIN_2, BOARD_FOOD_SPIN_1, T_FOOD - SCENE_TILES};
static void food_spin(void) {
    uint8_t t = (uint8_t)frame_count & 127;
    if (t & (SPIN_STEP - 1) || t >= 7 * SPIN_STEP) return;
    gfx_vram_copy((uint8_t *)(0x9000 + T_FOOD * 16), board_tiles + (spin_tiles[t >> 2] << 4), 16, BANK(board));
}

void play_update(void) BANKED {
    if (dead_timer) {
        // The room starts again as it was when the noodle came in, at the
        // length it came in with (entry_side, carry_len). Later: a heart.
        if (++dead_timer > DEATH_FRAMES) state_restart();
        return;
    }
    if (slide_dir != 0xFF) {
        slide_update();
        return;
    }
    // Through the door: let the head slide in, then the next room.
    if (exit_timer) {
        if (++exit_timer > EXIT_FRAMES) {
            uint8_t next = room_beyond(exit_side);
            carry_len = noodle_len + grow_pending + gulp_total();
            entry_side = exit_side ^ 1;  // DIR_* pairs differ in bit 0
            entry_off = exit_off;
            if (room_small(room_id) && room_small(next)) slide_start(next);
            else {
                room_id = next;  // a bigger room fades in
                state_restart();
            }
            return;
        }
        hurt_end();
        if (slide_k < step_delay) slide_k++;
        camera_update(0);
        noodle_draw();
        enemies_draw();
        blades_draw();
        bones_draw();
        poof_draw();
        return;
    }
    if (joy_pressed & J_START) {
        pause_toggle();
        return;
    }
    if (paused) return;
    if (name_timer && !--name_timer) hud_draw();
    uint8_t p = joy_pressed;
    if (chomp_timer) chomp_timer--;
    if (p & J_A) chomp();
    if (p & J_RIGHT) queue_turn(DIR_RIGHT);
    if (p & J_LEFT) queue_turn(DIR_LEFT);
    if (p & J_UP) queue_turn(DIR_UP);
    if (p & J_DOWN) queue_turn(DIR_DOWN);
    // Parked, a turn goes at once rather than at the next beat.
    if (noodle_parked && dir_queued) step_timer = 1;
    if (!--step_timer) {
        step_timer = step_delay;
        step();
        if (dead_timer || exit_timer) return;
    }
    uint8_t all = door_open || switches_update();
    // The enemies and hazards (half speed after a green gem: every other frame).
    static uint8_t left;
    if (slow_timer) slow_timer--;
    if (!(slow_timer & 1)) {
        left = enemies_update();
        spawn_update();
        spikes_update();
        blades_update();
        if (!dead_timer) bones_update();
    }
    food_spin();
    gulp_update();
    if (poof_timer) poof_timer--;
    gem_update();
    if (dead_timer) return;
    hurt_update();
    if (!door_open && all && !left) unlock();
    if (slide_k < step_delay) slide_k++;
    camera_update(0);
    wiggle();
    noodle_draw();
    enemies_draw();
    blades_draw();
    bones_draw();
    poof_draw();
}
