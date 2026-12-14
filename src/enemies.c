#pragma bank 255
// The enemies (play.c's other half, for room in its bank): beetles and
// skeletons, their bones and the puff, how they move and how they're drawn.
#include <gb/gb.h>
#include <rand.h>
#include "sfx.h"
#include "gfx.h"
#include "room.h"
#include "play_int.h"

// The skeleton's frames and animations (build/gen/skeleton.h), copied to RAM:
// they're read every frame.
uint8_t sk_frames[SKELETON_FRAME_COUNT * 4], sk_anims[SKELETON_ANIM_COUNT * 2];
// The King Slime's frames (build/gen/king.h), likewise.
static uint8_t kg_frames[KING_FRAME_COUNT * 4];

void enemies_load(void) BANKED {
    banked_sprite_data(S_KING, KING_COLUMN_COUNT * 2, king_tiles, BANK(king));
    banked_memcpy(kg_frames, king_frames, sizeof(kg_frames), BANK(king));
    banked_memcpy(sk_frames, skeleton_frames, sizeof(sk_frames), BANK(skeleton));
    banked_memcpy(sk_anims, skeleton_anims, sizeof(sk_anims), BANK(skeleton));
}

// Sprites n and n + 1 at room px (px, py): frame f of the skeleton's sheet
// (its bone's too).
static void sk_show(uint8_t n, uint8_t f, uint8_t pal, uint8_t px, uint8_t py) {
    const uint8_t *fr = &sk_frames[f << 2];
    set_sprite_tile(n, S_SKELETON + (fr[0] << 1));
    set_sprite_prop(n, pal | fr[1]);
    set_sprite_tile(n + 1, S_SKELETON + (fr[2] << 1));
    set_sprite_prop(n + 1, pal | fr[3]);
    place(n, px, py);
    place(n + 1, px + 8, py);
}

// A skeleton's walk and throw, by the way it faces (DIR_*).
static const uint8_t sk_walk[4] = {SKELETON_ANIM_WALK_RIGHT, SKELETON_ANIM_WALK_LEFT, SKELETON_ANIM_WALK_UP, SKELETON_ANIM_WALK_DOWN};
static const uint8_t sk_throw[4] = {SKELETON_ANIM_THROW_RIGHT, SKELETON_ANIM_THROW_LEFT, SKELETON_ANIM_THROW_UP, SKELETON_ANIM_THROW_DOWN};
// A skull's hop: px up, by frames into it (it slides a block meanwhile).
static const uint8_t skull_hop[] = {0, 3, 5, 6, 6, 5, 3, 0};

// The King Slime at room px (px, py), 32x32: its left half from its sheet
// (top, then bottom), the right half mirrored. Its slot's two sprites (n,
// n + 1) and the six at SPR_KING.
static void king_show(uint8_t n, uint8_t pal, uint8_t px, uint8_t py) {
    static const uint8_t *fr;
    for (uint8_t r = 0; r < 2; r++) {
        fr = &kg_frames[r << 2];
        uint8_t s0 = r ? SPR_KING : n, s1 = r ? SPR_KING + 1 : n + 1, s2 = SPR_KING + 2 + (r << 1), s3 = s2 + 1;
        uint8_t y = py + (r << 4);
        set_sprite_tile(s0, S_KING + (fr[0] << 1));
        set_sprite_prop(s0, pal | fr[1]);
        set_sprite_tile(s1, S_KING + (fr[2] << 1));
        set_sprite_prop(s1, pal | fr[3]);
        set_sprite_tile(s2, S_KING + (fr[2] << 1));
        set_sprite_prop(s2, pal | (fr[3] ^ S_FLIPX));
        set_sprite_tile(s3, S_KING + (fr[0] << 1));
        set_sprite_prop(s3, pal | (fr[1] ^ S_FLIPX));
        place(s0, px, y);
        place(s1, px + 8, y);
        place(s2, px + 16, y);
        place(s3, px + 24, y);
    }
}

// The enemies, sliding a block at a time. A beetle: its shell (red before a
// bite), or soft once cracked (flashing as it hardens). A skeleton: walking
// (striding while it slides), winding up to throw (flashing red), or, bitten,
// its skull hopping about (shaking, then getting up, when its time's nearly
// up). Held by the body, either trembles.
void enemies_draw(void) BANKED {
    uint8_t king = 0;
    for (uint8_t i = 0; i < ENEMY_MAX; i++) {
        uint8_t n = SPR_ENEMY + (i << 1);
        if (!en_state[i]) {
            move_sprite(n, 0, 0);
            move_sprite(n + 1, 0, 0);
            continue;
        }
        uint8_t k = en_k[i] > START_DELAY ? START_DELAY : en_k[i];
        uint8_t back = 16 - (slide_px[k] << 1);
        uint8_t px = (en_cx[i] << 3) + en_bx[i] * back, py = (en_cy[i] << 3) + en_by[i] * back;
        if (en_held[i] && en_state[i] == EN_ARMORED && ((uint8_t)frame_count & 4)) px++;  // trembling
        uint8_t tile, pal;
        if (en_kind[i] == EK_KING) {
            king = 1;
            // Red, flashing when bitten, white before a bite of its own;
            // hopping a block (a big hop).
            pal = en_throw[i] && (en_throw[i] & 4) ? SPR_PAL_FLASH
                : en_bite[i] < BITE_WARN && (en_bite[i] & 4) ? SPR_PAL_FLASH : SPR_PAL_ANGRY;
            if (k < sizeof skull_hop) py -= skull_hop[k] << 1;
            king_show(n, pal, px, py);
            continue;
        }
        if (en_kind[i] == EK_SKELETON) {
            pal = SPR_PAL_STEEL;
            if (en_state[i] == EN_CRACKED) {
                tile = sk_anims[SKELETON_ANIM_SKULL << 1];
                if (en_timer[i] < SKULL_RISE) tile++;  // getting up
                else if (en_timer[i] < SKULL_SHAKE) px += (uint8_t)frame_count & 2 ? 1 : -1;
                else if (k < sizeof skull_hop) py -= skull_hop[k];
            } else if (en_throw[i]) {
                tile = sk_anims[sk_throw[en_face[i]] << 1] + (en_throw[i] <= THROW_WIND / 3);
                if (en_throw[i] & 4) pal = SPR_PAL_ANGRY;
            } else {
                tile = sk_anims[sk_walk[en_face[i]] << 1];
                if (en_k[i] < 10) tile += 1 + (en_step[i] & 1);  // a stride while it steps
            }
            sk_show(n, tile, pal, px, py);
            continue;
        }
        if (en_kind[i] >= EK_SLIME) {
            // A slime: sitting, or stretched up while it hops (a block).
            uint8_t half = en_kind[i] == EK_SLIMELET;
            tile = sk_anims[(half ? SKELETON_ANIM_SLIMELET : SKELETON_ANIM_SLIME) << 1];
            if (k < sizeof skull_hop) {
                py -= skull_hop[k] << (!half);
                if (!half && k > 1 && k < 6) tile++;
            }
            pal = !half && en_bite[i] < BITE_WARN && (en_bite[i] & 4) ? SPR_PAL_ANGRY : SPR_PAL_BEETLE;
            if (half && en_held[i] && ((uint8_t)frame_count & 4)) px++;  // trembling
            sk_show(n, tile, pal, px, py);
            continue;
        }
        if (en_state[i] == EN_CRACKED) {
            tile = S_BEETLE + 4;
            pal = en_timer[i] < CRACK_WARN && (en_timer[i] & 8) ? SPR_PAL_BEETLE : SPR_PAL_SOFT;
        } else {
            tile = S_BEETLE + ((en_step[i] & 1) << 1);
            pal = en_bite[i] < BITE_WARN && (en_bite[i] & 4) ? SPR_PAL_ANGRY : SPR_PAL_BEETLE;
        }
        set_sprite_tile(n, tile);
        set_sprite_tile(n + 1, tile);
        set_sprite_prop(n, pal);
        set_sprite_prop(n + 1, pal | S_FLIPX);
        place(n, px, py);
        place(n + 1, px + 8, py);
    }
    if (!king)
        for (uint8_t n = SPR_KING; n < SPR_KING + 6; n++) move_sprite(n, 0, 0);
}

// The skeletons' bones in flight, spinning.
void bones_draw(void) BANKED {
    uint8_t f = sk_anims[SKELETON_ANIM_BONE << 1] + (((uint8_t)frame_count >> 2) & 3);
    for (uint8_t i = 0; i < BONE_MAX; i++) {
        uint8_t n = SPR_BONE + (i << 1);
        if (!bn_on[i]) {
            move_sprite(n, 0, 0);
            move_sprite(n + 1, 0, 0);
            continue;
        }
        sk_show(n, f, SPR_PAL_STEEL, bn_x[i], bn_y[i]);
    }
}

// The puff (POOF_STEP frames each of three), 32x16 over the skull's box: the
// right half as drawn, the left mirrored.
void poof_draw(void) BANKED {
    if (!poof_timer) {
        for (uint8_t n = SPR_POOF; n < SPR_POOF + 4; n++) move_sprite(n, 0, 0);
        return;
    }
    const uint8_t *fr = &sk_frames[(sk_anims[SKELETON_ANIM_POOF << 1] + (poof_timer > 2 * POOF_STEP ? 0 : poof_timer > POOF_STEP ? 1 : 2)) << 2];
    for (uint8_t c = 0; c < 2; c++) {
        uint8_t t = S_SKELETON + (fr[c << 1] << 1), f = fr[(c << 1) + 1];
        set_sprite_tile(SPR_POOF + 2 + c, t);  // the right half: columns 0, 1
        set_sprite_prop(SPR_POOF + 2 + c, SPR_PAL_STEEL | f);
        place(SPR_POOF + 2 + c, poof_x + 8 + (c << 3), poof_y);
        set_sprite_tile(SPR_POOF + 1 - c, t);  // the left: mirrored
        set_sprite_prop(SPR_POOF + 1 - c, SPR_PAL_STEEL | (f ^ S_FLIPX));
        place(SPR_POOF + 1 - c, poof_x - (c << 3), poof_y);
    }
}

// Enemy i can step to cell (x, y) (its top-left): inside the room, not on the
// body, a pot or another enemy (the King Slime is 2x2 blocks).
static uint8_t enemy_can_go(uint8_t i, uint8_t x, uint8_t y) {
    uint8_t n = EN_SIZE(i);
    if (x < ROOM_X0 || x + n - 1 > room_x1 || y < ROOM_Y0 || y + n - 1 > room_y1) return 0;
    for (uint8_t b = 0; b < n; b += 2)
        for (uint8_t a = 0; a < n; a += 2)
            if (pot_at(x + a, y + b)) return 0;
    for (uint8_t b = 0; b < n; b++)
        for (uint8_t a = 0; a < n; a++)
            if (occupied[CELL(x + a, y + b)] & OCC_BODY) return 0;
    for (uint8_t j = 0; j < ENEMY_MAX; j++) {
        if (j == i || !en_state[j]) continue;
        uint8_t m = EN_SIZE(j);
        if ((uint8_t)(x - en_cx[j] + n - 1) < n + m - 1 && (uint8_t)(y - en_cy[j] + n - 1) < n + m - 1) return 0;
    }
    return 1;
}

// The body is next to the beetle's block (it can bite).
static uint8_t enemy_touching(uint8_t i) {
    uint8_t x = en_cx[i], y = en_cy[i], n = EN_SIZE(i);
    for (uint8_t k = 0; k < n; k++) {
        if (occupied[CELL(x - 1, y + k)] & OCC_BODY) return 1;
        if (occupied[CELL(x + n, y + k)] & OCC_BODY) return 1;
        if (occupied[CELL(x + k, y - 1)] & OCC_BODY) return 1;
        if (occupied[CELL(x + k, y + n)] & OCC_BODY) return 1;
    }
    return 0;
}

// The way from skeleton i to the head, if the head is in its row or column of
// blocks (0xFF: it isn't).
static uint8_t in_line(uint8_t i) {
    uint8_t x = en_cx[i], y = en_cy[i];
    if ((uint8_t)(head_y - y) < 2) return head_x > x ? DIR_RIGHT : DIR_LEFT;
    if ((uint8_t)(head_x - x) < 2) return head_y > y ? DIR_DOWN : DIR_UP;
    return 0xFF;
}

// Enemy i steps a block a random way, or the next way round that's free.
static void enemy_wander(uint8_t i) {
    uint8_t d = rand() & 3;
    for (uint8_t tries = 0; tries < 4; tries++, d = (d + 1) & 3) {
        int8_t dx = d == DIR_RIGHT ? 2 : d == DIR_LEFT ? -2 : 0;
        int8_t dy = d == DIR_DOWN ? 2 : d == DIR_UP ? -2 : 0;
        uint8_t x = en_cx[i] + dx, y = en_cy[i] + dy;
        if (!enemy_can_go(i, x, y)) continue;
        en_cx[i] = x;
        en_cy[i] = y;
        en_bx[i] = -(dx >> 1);
        en_by[i] = -(dy >> 1);
        en_k[i] = 0;
        en_step[i]++;
        en_face[i] = d;
        return;
    }
}

// Skeleton i lets its bone go, from its hand (half a block out from where it
// stands), the way it faces.
static void bone_throw(uint8_t i) {
    uint8_t d = en_face[i];
    bn_on[i] = 1;
    bn_dir[i] = d;
    bn_x[i] = (en_cx[i] << 3) + (d == DIR_RIGHT ? 8 : d == DIR_LEFT ? -8 : 0);
    bn_y[i] = (en_cy[i] << 3) + (d == DIR_DOWN ? 8 : d == DIR_UP ? -8 : 0);
}

// A room that needs you longer than you are (and isn't solved) sends enemies
// in to be killed for their gems: a beetle every SPAWN_EVERY frames, in a free
// slot (the room's own enemies keep theirs), on a free block away from the
// head, with a puff.
void spawn_update(void) BANKED {
    if (door_open || noodle_len + grow_pending + gulp_total() >= room_need) {
        spawn_timer = SPAWN_FIRST;
        return;
    }
    if (--spawn_timer) return;
    spawn_timer = SPAWN_EVERY;
    uint8_t i = en_count;
    while (i < ENEMY_MAX && en_state[i]) i++;
    if (i >= ENEMY_MAX) return;
    en_kind[i] = EK_BEETLE;  // (its size, for enemy_can_go)
    for (uint8_t tries = 0; tries < 16; tries++) {
        uint8_t bx = rand() & 15, by = rand() & 15;
        if (bx >= room_bw || by >= room_bh) continue;
        uint8_t x = ROOM_X0 + (bx << 1), y = ROOM_Y0 + (by << 1);
        if ((uint8_t)(x - head_x + 5) < 11 && (uint8_t)(y - head_y + 5) < 11) continue;  // too close
        if (!enemy_can_go(i, x, y)) continue;
        en_kind[i] = EK_BEETLE;
        en_own[i] = 0;
        en_cx[i] = x;
        en_cy[i] = y;
        en_state[i] = EN_ARMORED;
        en_timer[i] = ENEMY_BEAT;
        en_bite[i] = BITE_EVERY;
        en_held[i] = en_k[i] = en_step[i] = 0;
        en_bx[i] = en_by[i] = 0;
        en_throw[i] = 0;
        poof_at(x, y);
        sfx_play(SFX_CRACK);
        return;
    }
}

// Every frame, on their own clock: beetles wander a block at a time, bite
// what's next to them, and harden again if not eaten in time; a bitten
// skeleton's skull hops about, then gets up again. Returns the
// number of the room's own left (ones that came in later don't hold the door).
uint8_t enemies_update(void) BANKED {
    uint8_t left = 0;
    for (uint8_t i = 0; i < ENEMY_MAX; i++) {
        if (!en_state[i]) continue;
        if (en_own[i]) left++;
        if (en_k[i] < 255) en_k[i]++;
        if (en_kind[i] == EK_SLIMELET) {
            // A half hops about quickly, unless the body pins it; it never
            // hardens and never bites.
            en_held[i] = enemy_touching(i);
            if (--en_timer[i]) continue;
            en_timer[i] = SLIMELET_BEAT;
            if (!en_held[i]) enemy_wander(i);
            continue;
        }
        if (en_state[i] == EN_CRACKED) {
            if (!--en_timer[i]) {
                en_state[i] = EN_ARMORED;
                en_timer[i] = ENEMY_BEAT;
                en_bite[i] = BITE_EVERY;
            } else if (en_kind[i] == EK_SKELETON && en_timer[i] >= SKULL_SHAKE && !--en_bite[i]) {
                // A skull hops a block, unless the body pins it.
                en_bite[i] = SKULL_BEAT;
                if (!enemy_touching(i)) enemy_wander(i);
            }
            continue;
        }
        if (en_kind[i] == EK_KING && en_throw[i]) en_throw[i]--;  // its flash, bitten
        // Touched by the body, it freezes where it is (and trembles): pin it,
        // then bite.
        uint8_t held = en_held[i] = enemy_touching(i);
        if (en_kind[i] == EK_SKELETON) {
            // It stands still to throw; held, it can't.
            if (en_throw[i]) {
                if (!--en_throw[i]) bone_throw(i);
                continue;
            }
            if (en_bite[i]) en_bite[i]--;
            if (!held && !en_bite[i] && i < BONE_MAX && !bn_on[i]) {
                uint8_t d = in_line(i);
                if (d != 0xFF) {
                    en_face[i] = d;
                    en_throw[i] = THROW_WIND;
                    en_bite[i] = THROW_EVERY;
                    continue;
                }
            }
        } else if (!--en_bite[i]) {
            en_bite[i] = BITE_EVERY;
            if (held) shrink();
        }
        if (--en_timer[i]) continue;
        en_timer[i] = en_kind[i] == EK_SLIME ? SLIME_BEAT : en_kind[i] == EK_KING ? KING_BEAT : ENEMY_BEAT;
        if (held) continue;
        if (en_kind[i] != EK_SKELETON && en_bite[i] < BITE_WARN) continue;  // it stands still before a bite
        enemy_wander(i);
    }
    return left;
}

// Every frame: the bones in flight go on until they leave the floor or hit the
// body (a piece comes off: hurt). Their middle 8x8 is what hits.
void bones_update(void) BANKED {
    for (uint8_t i = 0; i < BONE_MAX; i++) {
        if (!bn_on[i]) continue;
        switch (bn_dir[i]) {
            case DIR_RIGHT: bn_x[i] += BONE_SPEED; break;
            case DIR_LEFT: bn_x[i] -= BONE_SPEED; break;
            case DIR_UP: bn_y[i] -= BONE_SPEED; break;
            default: bn_y[i] += BONE_SPEED; break;
        }
        uint8_t x = bn_x[i] + 4, y = bn_y[i] + 4;
        if (x < (ROOM_X0 << 3) || x > (room_x1 << 3) || y < (ROOM_Y0 << 3) || y > (room_y1 << 3)) {
            bn_on[i] = 0;
            continue;
        }
        uint8_t x0 = x >> 3, x1 = (x + 7) >> 3, y0 = y >> 3, y1 = (y + 7) >> 3;
        if ((occupied[CELL(x0, y0)] | occupied[CELL(x1, y0)] | occupied[CELL(x0, y1)] | occupied[CELL(x1, y1)]) & OCC_BODY) {
            bn_on[i] = 0;
            hurt();
            if (dead_timer) return;
        }
    }
}

// A slime's half comes out of enemy i (a slime splitting, or the King Slime
// bitten): into a free slot, on a free block beside it, sliding out. 0: no room.
static uint8_t shed_half(uint8_t i) {
    uint8_t j = 0;
    while (j < ENEMY_MAX && en_state[j]) j++;
    if (j >= ENEMY_MAX) return 0;
    en_kind[j] = EK_SLIMELET;  // (its size, for enemy_can_go)
    uint8_t n = EN_SIZE(i), d = rand() & 3;
    for (uint8_t tries = 0; tries < 4; tries++, d = (d + 1) & 3) {
        uint8_t x = en_cx[i] + (d == DIR_RIGHT ? n : d == DIR_LEFT ? -2 : 0);
        uint8_t y = en_cy[i] + (d == DIR_DOWN ? n : d == DIR_UP ? -2 : 0);
        if (!enemy_can_go(j, x, y)) continue;
        en_state[j] = EN_CRACKED;
        en_own[j] = en_own[i];
        en_cx[j] = x;
        en_cy[j] = y;
        en_bx[j] = d == DIR_RIGHT ? -1 : d == DIR_LEFT ? 1 : 0;  // it slides out of the slime
        en_by[j] = d == DIR_DOWN ? -1 : d == DIR_UP ? 1 : 0;
        en_k[j] = 0;
        en_timer[j] = SLIMELET_BEAT + (SLIMELET_BEAT >> 1);  // out of step with the other
        en_held[j] = en_step[j] = en_throw[j] = 0;
        return 1;
    }
    return 0;
}

// A slime bitten: it splits in two halves, soft for good, one where it was and
// one in a free block beside it (if there's one, and a free slot). Each is
// bitten, or run into, like a cracked beetle.
void slime_split(uint8_t i) BANKED {
    shed_half(i);
    en_kind[i] = EK_SLIMELET;
    en_state[i] = EN_CRACKED;
    en_timer[i] = SLIMELET_BEAT;
    en_k[i] = 255;
    en_bx[i] = en_by[i] = 0;
    sfx_play(SFX_CRACK);
}

// The King Slime bitten: it flashes and shakes a half out. Returns 1 on its
// last bite (play.c kills it: a puff and its gems).
uint8_t king_bitten(uint8_t i) BANKED {
    if (en_throw[i]) return 0;  // still flashing from the last
    if (!--en_hp[i]) return 1;
    en_throw[i] = KING_HURT;
    shed_half(i);
    sfx_play(SFX_CRACK);
    return 0;
}
