# Engine plan

How the design ([README.md](README.md)) maps onto the Game Boy Color and the RogueGB
engine. Proposals, not decisions: change freely.

## Dungeons: two grids, the body in background tiles

- **Two grids** (decided 2026-11-11). The noodle moves on **8×8 cells**; the floor,
  enemies, switches and pushable blocks sit on **16×16 blocks**, Zelda-style. A block
  covers 2×2 cells; block (bx, by) starts at cell (2 + 2bx, 2 + 2by).
- **Walls with depth** (decided 2026-11-12): rooms are seen from a little above and in
  front. The back (top) wall is 16 px, its top and then its brick face; the side walls
  are 16 px; the near (bottom) wall is 8 px. A room of W×H blocks is (4 + 2W)×(3 + 2H)
  cells. The HUD is one row, so the playfield is 160×136 and a **one-screen room is
  8×7 blocks** (16×14 = 224 open cells).
- **Rooms larger than the screen scroll** (decided 2026-11-12), up to **14×14 blocks**
  (32×31 cells), so a whole room fits the 32×32 background map: it's drawn once, the
  body's cell updates go straight to the map, and scrolling is only the scroll
  registers (no streaming). The camera (`src/room.c`) eases after the head, looking
  24 px ahead the way it's going, and stays inside the room. Rooms beyond 14 blocks
  would need RogueGB's row/column streaming (`camera.c`, `room_fill.s`) and body
  updates that skip cells outside the drawn area.
- **What the two grids mean for the rules (to decide while prototyping):** a 16×16
  enemy fills 2×2 cells, so a tight coil around one is a ring of 12 cells. A 16×16
  switch could press when any of its 4 cells is under the body, or need all 4
  (a "weighted" switch for free). Pushable blocks move a block (2 cells) at a time.
- **Smooth movement** (done 2026-11-12): the head and tail tip are sprites that slide
  between cells. The noodle moves on a slow beat, like a roguelike's turns (decided
  2026-11-12): each move is a 6-frame eased step (1, 1, 2, 2, 1, 1 px), then a rest
  until the next beat (16 frames at first, 8 at top speed), while the
  body behind them stays background tiles that change once per step. The cell the head
  is entering stays floor until the next step makes it body. The body fills its cells
  edge to edge, a segment a cell: straight pieces with a divider on the tail side only
  (flipped to suit), so they run into each other, and bends: flips can't move a
  divider to another edge, so the bend and its rotation are two tiles, flipped for
  all eight turns. The head and tip
  are their own pieces, open where they meet it,
  so they slide out of it with no seam. The tip has its own sprite palette whose
  color 3 is grass, masking the body under its taper; into a bend it steps at once,
  since a straight tip can't follow a curve inside one cell. Round a bend the head starts half
  out of it and goes at half pace: at the old cell, facing the new way, it would
  cover the bend and stick out past the body. In 8×16 sprite mode a
  vertical flip swaps the pair's halves, so up-facing pieces are drawn, not flipped.
- **Parking** (decided 2026-11-12; walls too since 2026-11-14): running into a wall,
  its own body, a beetle or a closed door doesn't hurt; the noodle stops with its head
  against it and waits for a turn that leads somewhere open (which goes at once, not
  at the next beat). Only a park with no way out (every neighbouring cell wall or
  body, the tail's cell counting as open) costs: a crash, and the room starts again
  as it was when the noodle came in, at the length it came in with (later this also
  costs a heart). Hurting is left to hazards you can see: blade traps, spike walls,
  floor spikes (next).
- **The HUD is at the bottom, on the window layer** (as in RogueGB, decided there
  2026-10-12). The hardware draws the window from line WY down to the bottom of the
  screen for free; a top HUD would need a scanline interrupt every frame to switch the
  window off again. The only per-frame cost is `gfx_sprite_split(HUD_WY)`, which keeps
  sprites from drawing over it. It also suits the overworld: the background scrolls
  under a fixed window. `gfx.h` defines `HUD_ROWS` (1), `PLAYFIELD_TH` and `HUD_WY` (136).
- **The body is drawn in the background, not sprites.** The hardware shows 40 sprites,
  10 per scanline: a sprite body would flicker past ~10 segments in a row. Background
  tiles have no limit, and a move changes at most 4 cells (4 one-tile strips in the
  vblank queue), as the placeholder `src/play.c` does. When the tail leaves a cell, the
  floor comes back as the right quarter of its 16×16 block.
- **Coatings are tile attributes.** On the Color each background tile picks one of 8
  palettes, so a fire- or ice-coated segment is the same tile on another palette, and the
  bulge travelling down the body is a palette or tile change per move. Half-and-half
  bodies come at no cost.
- **Turns and corners:** a body style is a straight segment and a bend, each drawn
  across and rotated (flips give the rest), and head and tail sprites (right, down
  and up drawn; left flipped).
- **The noodle's look (2026-12-09, "not the Nokia snake"):** the body is round
  beads, a cell each and a pixel wider, the one nearer the head on top (each
  piece shows its bead under the start of the next: `compose` in
  `tools/tile-art.mjs`). The head is a 16x16 sprite (two 8x16s) centered on its
  8x8 cell, the hit box: with the packs, the Pixel Plains dino's head, and the
  body takes its colors. Those characters are drawn side on only, so going up or
  down the head keeps looking the way it last went across (`head_face`).
  What it eats goes down as a lump (a 12x12 bead sprite, up to 3 at once,
  `gulp` in `src/play.c`) at 2 px a frame along the body's cells, which stay
  put on screen; the tail grows only when a lump reaches it (a lump cut off
  with the tail grows anyway; a gold gem clears them). Next: a springy sprite
  neck, squash on parking.
- **Enemies** are 16×16 sprites on the block grid (RogueGB's `sprite_slot.c` draws
  16×16 characters); critters, keys and the bulge's highlight can be 8×8.
- **The bite (2026-12-11, replacing coiling):** coiling an enemy took a lot of
  length and patience, so A bites instead: the head lunges 4 px and back, and an
  enemy within 2 cells ahead (the way it's going) cracks; bitten again, or
  run into, it's swallowed. One bite every 24 frames (`chomp` in `src/play.c`).
  The coil's flood fill is gone; the rooms built for coiling start at length 3
  (4 for the beetle guard's heavy button).
- **Switches** are cells under the body: the room's switch list is checked against the
  cells that changed this move (head entering, tail leaving), not the whole body.
- **Shapes (first version, 2026-11-12):** stones set in the floor (8x8 cells, their
  own palette) trace a shape; when the body covers every stone at once they glow
  and the door in the back wall opens onto the next room. A count of stones under
  the body is kept per move (head in, tail out), so the check is one compare.
  The door is latched; the HUD shows `LEN 03/08` (length / length the shape needs).
  Room 1 is a ring of 8, room 0 an S-curve of 11 (`src/room.c`).
- **Demo rooms (2026-11-13):** ten rooms in `src/room.c`, one puzzle or enemy each.
  A room is a size, a start (the noodle grows out to the room's start length as it
  moves), the length it needs, food's worth, and objects: stones, 16x16 buttons,
  beetles and a key.
  - **Switches** are one system: a set of cells and a count of them under the body,
    kept per move. Flags make the kinds: latched, timed (down 4 s after the body
    leaves), heavy (all 4 cells: fold over yourself), head-only, tail-only, and in
    turn (out of turn, every turn button pops up). The door opens when all are
    down at once and every beetle is eaten.
  - **Beetles** step a block every 40 frames on their own clock and bite the tail
    off every 3 s when the body is beside them (red first, standing still).
    Running into one parks you. Touched by the body, one freezes (trembling):
    pin it, then bite. Bitten (once coiled; see the bite above), it cracks for
    4 s, and the head eats it for 3 segments.
  - **Skeletons** (2026-12-08: enemies with weapons) wander and freeze like
    beetles but don't bite: when the head comes into a skeleton's row or column
    of blocks, it turns to face it, winds up (flashing red, 24 frames) and
    throws a bone, 2 px a frame, from half a block out. The bone knocks a piece
    off whatever part of the body it reaches first and stops at the walls; one
    bone each in flight, 2 s between throws, none while held. Bitten, a
    skeleton falls apart (2026-12-12): its skull pops up and hops a block about
    every 24 frames (not while the body touches it). Bite it again, or go into
    it, and it goes up in a puff of dust (both ways from the skull: BURST_VFX's
    small dust, mirrored) and is eaten for 3 segments. Left 3 s, the skull
    shakes in place for 1 s and the skeleton gets up where it is. Art: DG
    Monsters Expansion's bone-throwing skeleton (its archers' bows need more
    colors than a sprite has); the skull is its Death 2 sheet's. The room BONE
    THROWERS, east of the blade traps, has two.
- **First dungeon (2026-11-13):** the demo rooms, an entrance and a treasure room on
  a 4x3 grid (`src/room.c` draws the map). Each side of a room has a door kind:
  wall, open, a shutter (open once the room on one side is solved), or locked.
  Solved rooms, rooms seen, locks opened and keys taken are kept until a new
  game. LEFT/RIGHT on the title picks the room to start in (for testing).
  - **Through a door** the next room slides in (4 px a frame). Rooms sit side by
    side in the 32x32 background map at an offset (`map_ox`, `map_oy`); the map
    wraps, so the new room is drawn a column or row at a time just before it comes
    into view, over the old room's far side, which has scrolled off by then. A
    bigger room fades in instead.
  - **The noodle feeds in** through the door: its tail in the doorway, its head just
    inside, the rest of its length (or the room's start length, if more) still to
    grow. Length carries from room to room.
  - **Closed doors park** the noodle like its body does; a key opens a locked one.
    A puzzle room's key appears when it's solved (the heavy buttons' opens the
    entrance's east door, onto the treasure).
  - **START shows the map** on the window over the whole screen: rooms seen, the
    doors between them (dotted while shut), the room's name and the keys.
  - The HUD: score, keys, length (and what the room needs until it's solved);
    notes (the room's name, DOOR OPEN, GOT A KEY, LOCKED) for 2 s.
- **Gems (2026-12-09):** the food is a blue gem (the pack's; the placeholder is
  an apple) that spins every 2 s. Every fifth one in a room is special, picked by
  the hardware divider so the rooms' random sequence doesn't change, and lasts
  6 s (blinking for the last 2) before it turns blue: purple is worth 2 more
  segments and 4 more points; green slows the enemies, blades, spikes and bones
  to half speed for 5 s (not the noodle); gold takes 3 segments off the tail
  instead of adding one (never below 3 long; it isn't a hit). One food at a
  time, so a special just recolors the food palette.
- **Gems are earned (2026-12-12, replacing food that appears on its own):** like
  Zelda's rupees, but more generous, since length is what the puzzles need. A
  killed enemy leaves 2 gems in its block (it's no longer swallowed: it goes up
  in a puff), and pots (16x16, solid like a wall; bite one to smash it) leave 2.
  Up to 8 gems lie on the floor at once, all one kind: the fifth gem dropped
  since the last special, onto a bare floor, makes them special; the last one
  eaten turns them blue again. Pots are back every visit, so you can farm a room
  by leaving and coming back. A room that needs you longer than you are (and
  isn't solved) sends a beetle in every 3 s (the first after 1.5 s) into a free
  enemy slot, on a block away from the head, until you're long enough; ones that
  came in later don't hold the door shut. Rooms: pots in the entrance, THE S,
  THE RING, FOUR CORNERS, HEAD AND TAIL and five in the treasure room; a beetle
  each in TWO BUTTONS and IN ORDER; FOUR CORNERS starts at 6 (needs 10) and HEAD
  AND TAIL at 5 (needs 8), so you earn the rest. Pot art: Dungeon Gathering's
  Break Update vase, in the switches' palette (all eight are taken), so it
  glows gold with them in a solved room; the placeholder's is a clay pot in the
  walls' colors.
- **Dungeons as text, and a study dungeon (2026-12-12):** dungeons are text
  files in `dungeons/` (the format is at the top of `tools/rooms.mjs`), a
  character a block, built into the room table. Each has its own grid (up to
  5 x 4 rooms), map (headed by its name) and goal room; room ids run on through
  the files. New pieces, tried in the STUDY DUNGEON (`dungeons/2-study.txt`, an
  original layout built from classic top-down dungeon habits: a hub, keys from
  cleared rooms, a shoved block opening a shutter, a secret wall, a room that
  wants you longer, a guarded key, a boss stand-in, a treasure room):
  - **Blocks** (16x16, `=`): the head shoves one a block ahead, and moves into
    where it was; one that can't go (a wall, the body, a pot, an enemy, a gem,
    another block) is a wall. One on a button holds it down. Back home each
    visit. Art: Dungeon Gathering's big boulder (`rocks.png`), in the pots'
    palette; the placeholder's is a stone block.
  - **Cracked walls** (`crack` doors, given to both rooms): a bite breaks one
    open for good. Hidden on the map till then. The crack is drawn over the
    wall's own tile (colour 0, the pack's dark outline, with the packs).
  - **Key drop** (`key drop`): the room's key comes from its last enemy, where
    it dies, and is out once the room is solved.
- **Slimes and the King Slime (2026-12-13):** the enemy code moved out of
  `src/play.c` into `src/enemies.c` (its own bank; what they share is in
  `src/play_int.h`, and a banked file's const tables are copied into each bank
  that reads them). Four enemy slots now (a slime's halves need the room);
  only the first two can throw bones.
  - **Slime** (`G`): hops a block every 48 frames, stretching up; bites what
    holds it, like a beetle. A bite splits it into two halves (one where it
    was, one sliding out beside it), soft for good: bite one or run into it,
    and it leaves 2 gems. Halves hop every 20 frames and never bite. A half of
    one of the room's own holds the door like its slime did. Art: the Slimes
    Pack's blue slime, in the beetle's palette; the halves are it at half size.
  - **King Slime** (`K`, 2x2 blocks): hops every 72 frames, bites what holds
    it, takes three bites; each flashes it and shakes a half out, and the last
    leaves a puff and 4 gems. Art: the King Slime Pack's, at 2/3 size (32x32),
    in the 'angry' palette (a red king, crown gold), its right half the left
    mirrored: 8 sprites, with its own tiles at the top of the block sprites
    share with the background (`S_KING`). In the study dungeon's THRONE.
- **Hazards (2026-11-14):** a hit (spikes, a blade, a beetle's bite) knocks one
  piece off the tail, wherever it lands, even on the head. The noodle flashes
  (white, red, its own colors: its palettes written straight to the screen's) and
  the screen wiggles side to side for a moment; for 48 frames nothing can hit it
  again, so a blade passing over the body costs one piece, not one per segment.
  With only a head and one segment left, a hit is a crash and the room starts
  again. Two rooms below the entrance try them:
  - **Spike walls**: runs of steel plates in a wall, each on a 3 s clock with its
    own phase: the holes glow red for half a second, then spikes come out over the
    open cells beside the run for half a second; while out, those cells are
    closed (the head parks). A cell's spike run is in its `occupied` bits, so the
    check is one pass over the body when a run fires, and a run redraws as two
    strips (its plates, its cells). Spikes never cover a switch (a button half
    under spikes reads as broken: 2026-12-08), and a cell two runs share keeps
    the first run's; rooms end their runs at their buttons.
  - **Blades**, 16x16 sprites, two kinds. A **trap** rests on a block; when the
    head comes into its row or column of blocks it shudders (12 frames), shoots
    along it at 2 px a frame until the wall or another blade, slides back at 1 px,
    and rests a second. A **patrol** goes back and forth along a run of blocks at
    1 px a frame, waiting a moment at each end; a room's patrols set off
    together, so they move as one, Zelda-style (the blade room has a pair
    sweeping a row). The head parks against a blade; a blade beside the head
    doesn't count as boxing it in, since it moves away.
  - Tuning knobs (`src/play.c`): `SPIKE_*`, `BLADE_*`, `PATROL_PAUSE`,
    `HURT_FRAMES`, `WIGGLE_FRAMES`.
- **Room data:** RogueGB's chunk format and editor (`web/chunks.html`, `tools/chunks.mjs`)
  can be adapted for hand-built rooms: walls, water, switches, doors, spawns.

## Thrown food: a length director

Enemies throw food to keep the noodle's length in the range the room is designed for,
not at random (design doc, Combat). A sketch:

- **Each room sets a target length range** (low, high): the same numbers its puzzles
  need, so the HUD's "length needed" and the director agree.
- **Who throws, and how often, comes from where the length sits:** below the range,
  throwers throw more often and nearer the head; inside it, a steady trickle; above it,
  little or nothing. One comparison of `noodle_len` with the range per throw decision:
  cheap, no per-frame cost.
- **It should be invisible:** throws come from enemies' own attack timers, so the
  director only picks which upcoming attack is a food throw, and the player sees
  enemies acting, not a meter being balanced.
- **Pending decisions:** whether thrown food also speeds the noodle up (probably not:
  speed would creep up mid-fight), and whether it can carry an element.

## Overworld: free movement, sprite body

- Smooth (pixel) movement while a direction is held, through RogueGB's scrolling camera
  (`camera.c`, `room_fill.s`) and player movement code.
- **Open question "overworld body":** the sprite limit makes this partly technical. A
  body drawn in sprites can be about 6-8 segments before it flickers on a line, so a
  **short fixed length that uncoils at dungeon doors** is the cheap option. A full
  trailing body in the overworld would have to be drawn in the background as it moves,
  which is harder with free (pixel) movement.

## Carried over from RogueGB later

| Need | RogueGB piece |
|---|---|
| Overworld scrolling | `camera.c`, `camera_lead.s`, `room_fill.s`, `room.c` |
| Enemies and critters | `actor.c`, `actor_draw.s`, `sprite_slot.c` |
| Save files (max length, rescues, hearts, items) | `save.c` (SRAM slots) |
| Family hints in the home burrow | `dialog.c`, `talk.c`, `tools/dialogue.mjs` |
| Cold data in spare RAM | `far.c` |

## Proposed first milestone: one Mossy Hollow room

The smallest slice that tests the dungeon rules:

1. Auto-movement on the 8×8 grid at a slow speed, with corner pieces, in a room of
   16×16 floor blocks inside the walls.
2. Walls and your own body park you; boxed in, lose a heart and restart the room at
   the length you entered with.
3. HUD: hearts, current length, the length the room needs.
4. Critters to eat (one segment each, a little faster each time).
5. A latched two-button switch that opens the exit door.
6. One armored enemy: bite to crack (coil, until 2026-12-11), then eat before its timer runs out; its attack on a
   real-time clock bites off a segment.

The boost question decides the input map early: in dungeons A and B are both free, so a
held-button boost costs nothing now and can become the Dash item later.

## A cap on length (2026-12-13)

The noodle grows only up to `noodle_cap` (`START_CAP`, 12, for now): its health
bar's size, like Zelda's heart containers. The longest room needs 11. A gem past
the cap is wasted (the HUD says FULL). Rescues will raise the cap later
(the design's "growing up"); save files will keep it.

## Coins and hearts (2026-12-13)

Drops work like Zelda's rupees and hearts. A gem is a coin: it only scores
(the special gems keep their effects). A heart (`gem_heart`, `T_HEART`, in the
spikes' red) is food: it grows the noodle `room_food` segments, up to the cap.
A drop is a heart while the noodle, counting what's on its way down and the
hearts already on the floor, is shorter than the room needs; otherwise every
`HEART_EVERY`-th drop (4) is one, and none drop once it's at the cap. The
placeholder gem is now a blue gem, not the old apple.
