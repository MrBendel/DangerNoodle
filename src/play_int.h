// Play's insides, shared by play.c and enemies.c (both banked: what one calls
// in the other is BANKED). Not for the rest of the game: that's game.h.
#ifndef PLAY_INT_H
#define PLAY_INT_H
#include <gb/gb.h>
#include "game.h"
#include "state.h"
#include "skeleton.h"
#include "noodle_spr.h"
#include "king.h"
#include "board.h"

#define START_LEN 3     // it grows out to the room's start length as it moves
#define START_DELAY 16  // frames a move at first: a slow, steady beat
#define MIN_DELAY 8
#define FOOD_PER_SPEEDUP 4
// Special gems (src/game.h).
#define GEM_EVERY 5
#define GEM_FRAMES 360    // 6 s, then it's an ordinary gem
#define GEM_BLINK 120     // ... blinking for the last 2
#define HEART_EVERY 4    // when long enough: every 4th drop is a heart
#define GEM_RARE_SCORE 4
#define GEM_SHRINK_CUT 3  // (never below 3 long)
#define SLOW_FRAMES 300
// The special picked by the hardware's divider (the moment it's placed), so
// the random number sequence the rooms run on stays as it was.
static const uint8_t gem_pick[4] = {GEM_RARE, GEM_SLOW, GEM_SHRINK, GEM_SLOW};
#define DEATH_FRAMES 60  // the crash shows this long before the room starts again
#define EXIT_FRAMES 10   // the head slides into the doorway, then the next room
#define SLIDE_SPEED 4    // px a frame the next room slides in (a screen: 40 frames)
#define NAME_FRAMES 120  // the HUD shows the room's name this long
#define TIMED_FRAMES 240 // a timed button stays down this long after the body leaves
// Beetles.
#define ENEMY_BEAT 40     // frames between its steps (a block, 16 px)
#define BITE_EVERY 180    // frames between bites (a real-time clock, not the noodle's)
#define BITE_WARN 40      // it turns red this long before biting, and stands still
#define CRACK_FRAMES 240  // cracked this long before its shell hardens again
#define CRACK_WARN 90     // it flashes when its time is nearly up
#define CHOMP_COOL 24     // frames from one bite (A) to the next
#define CHOMP_LUNGE 8     // the head snaps forward for this many of them
#define CHOMP_REACH 2     // cells ahead of the head a bite reaches
// Skeletons.
#define THROW_EVERY 120   // frames from one throw to the next it can make
#define THROW_WIND 24     // frames it winds up (flashing) before the bone goes
#define BONE_SPEED 2      // px a frame
#define SKULL_FIRST 32    // bitten, its skull hops off after this many frames
#define SKULL_BEAT 24     // ... then a hop (a block) this often
#define SKULL_SHAKE 60    // it shakes in place this long before it gets up again
#define SKULL_RISE 12     // ... the last of them getting up
#define SLIME_BEAT 48      // frames between a slime's hops
#define SLIMELET_BEAT 20   // ... and a half's
#define KING_BEAT 72        // frames between the King Slime's hops
#define KING_HP 3
#define KING_DROP 4         // gems it leaves
#define KING_HURT 24        // frames it flashes, bitten
#define POOF_STEP 6       // frames each of the puff's three frames shows
#define ENEMY_DROP 2      // gems a killed enemy leaves
#define POT_DROP 2        // ... and a smashed pot
#define SPAWN_FIRST 90    // frames into a room before an enemy comes (if it's needed)
#define SPAWN_EVERY 180   // ... then one this often, while there's room for it
#define EAT_SCORE 5
// Hazards (game.h).
#define SPIKE_PERIOD 180  // frames: each run fires once a period
#define SPIKE_WARN 120    // ... glowing red from here
#define SPIKE_OUT 150     // ... and out from here to the end of the period
#define BLADE_WIND 12     // frames it shudders before it goes
#define BLADE_SPEED 2     // px a frame out (and 1 back)
#define BLADE_REST 60     // frames at home before it can go again
#define PATROL_PAUSE 20   // frames a patrol waits at each end of its run
#define HURT_FRAMES 48    // after a hit: flashing, and safe from another
#define WIGGLE_FRAMES 16  // ... and the screen wiggles this long

#define GULP_MAX 3
#define GULP_SPEED 2  // px a frame
// Sprites (8x16 mode): the head (16x16: two), the tail tip (the art in the top
// half), and two per enemy (its left column, and the right).
#define SPR_HEAD 0
#define SPR_TAIL 2
#define SPR_ENEMY 3
#define S_HEAD 0    // facing right: its left column, then (+2) its right; left flips
#define S_TAIL_R 4  // the tip whose body goes on to the right
#define S_TAIL_D 6
#define S_TAIL_U 8
#define S_BEETLE 10  // its legs' other step at +2, cracked at +4
#define S_BLADE 16
#define SPR_BLADE (SPR_ENEMY + 2 * ENEMY_MAX)
#define SPR_BONE (SPR_BLADE + 2 * BLADE_MAX)
#define SPR_GULP (SPR_BONE + 2 * BONE_MAX)
#define S_GULP 18   // a swallowed lump, 16x16: its left column, then (+2) its right
#define SPR_POOF (SPR_GULP + 2 * GULP_MAX)  // 32x16: four
#define SPR_KING (SPR_POOF + 4)  // the King Slime's other six (it has its slot's two too)
#if SPR_KING + 6 > 40
#error "more than 40 sprites"
#endif
// The skeleton's sprite tiles, after the noodle's (8x16 mode: an even tile).
#define S_SKELETON ((NOODLE_SPR_TILE_COUNT + 1) & ~1)
#if S_SKELETON + SKELETON_COLUMN_COUNT * 2 > 128
#error "skeleton sprite tiles run into the background's (0x8800)"
#endif
// The King Slime's tiles: at the top of the block sprites share with the
// background (0x8800-0x8FFF), above the play scene's tiles.
#define S_KING (256 - KING_COLUMN_COUNT * 2)
#if SCENE_TILES + BOARD_TILE_COUNT > S_KING
#error "the King Slime's sprite tiles run into the board's"
#endif

#define OCC_BODY 1
#define SW_AT(c) ((occupied[c] >> 1) & 15)
#define CELL(x, y) (((uint16_t)(y) << 5) | (x))
#define VIEW_PX_W 160  // the playfield
#define VIEW_PX_H (PLAYFIELD_TH * 8)
#define OPEN(x, y) ((x) >= ROOM_X0 && (x) <= room_x1 && (y) >= ROOM_Y0 && (y) <= room_y1)
#define TAIL() ((uint8_t)(body_i - noodle_len + 1))

// How far (px) a slide has gone, by frames into it (a copy in each bank: a
// banked file's const data is only there while its bank is).
static const uint8_t slide_px[START_DELAY + 1] = {0, 1, 2, 4, 6, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8};
extern uint8_t occupied[];
extern uint8_t grow_pending, spawn_timer, hurt_timer;
extern uint8_t en_timer[ENEMY_MAX], en_bite[ENEMY_MAX], en_held[ENEMY_MAX], en_k[ENEMY_MAX];
extern int8_t en_bx[ENEMY_MAX], en_by[ENEMY_MAX];
extern uint8_t en_step[ENEMY_MAX], en_face[ENEMY_MAX], en_throw[ENEMY_MAX];
extern uint8_t bn_on[ENEMY_MAX], bn_x[ENEMY_MAX], bn_y[ENEMY_MAX], bn_dir[ENEMY_MAX];
extern uint8_t poof_timer, poof_x, poof_y;
extern uint8_t sk_frames[SKELETON_FRAME_COUNT * 4], sk_anims[SKELETON_ANIM_COUNT * 2];

// play.c
void poof_at(uint8_t cx, uint8_t cy) BANKED;
uint8_t gulp_total(void) BANKED;
void hurt(void) BANKED;
#define shrink() hurt()

// enemies.c
void enemies_load(void) BANKED;
uint8_t enemies_update(void) BANKED;
void spawn_update(void) BANKED;
void bones_update(void) BANKED;
void enemies_draw(void) BANKED;
void bones_draw(void) BANKED;
void poof_draw(void) BANKED;
void slime_split(uint8_t i) BANKED;
uint8_t king_bitten(uint8_t i) BANKED;  // 1: that was its last bite

// Small lookups both use (a copy in each bank).
// The beetle at cell (x, y), as its index + 1 (0: none).
static uint8_t enemy_at(uint8_t x, uint8_t y) {
    for (uint8_t i = 0; i < ENEMY_MAX; i++)
        if (en_state[i] && (uint8_t)(x - en_cx[i]) < EN_SIZE(i) && (uint8_t)(y - en_cy[i]) < EN_SIZE(i)) return i + 1;
    return 0;
}

// The pot (still whole) covering cell (x, y), as its index + 1 (0: none).
static uint8_t pot_at(uint8_t x, uint8_t y) {
    for (uint8_t i = 0; i < pot_count; i++)
        if (pot_on[i] && (uint8_t)(x - pot_cx[i]) < 2 && (uint8_t)(y - pot_cy[i]) < 2) return i + 1;
    return 0;
}

// A sprite at room pixel (px, py), hidden off screen.
static void place(uint8_t n, uint8_t px, uint8_t py) {
    int16_t sx = (int16_t)px - view_x;
    int16_t sy = (int16_t)py - view_y;
    if (sx <= -8 || sx >= 160 || sy <= -8 || sy >= HUD_WY) move_sprite(n, 0, 0);
    else move_sprite(n, (uint8_t)(sx + 8), (uint8_t)(sy + 16));
}

#endif
