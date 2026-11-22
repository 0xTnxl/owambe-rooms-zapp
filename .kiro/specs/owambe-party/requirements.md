# Requirements: Owambe Party (3D rounds, spraying, outfits, soundtrack)

Builds on `owambe-rooms` (v1). The rules, matchmaking, safety and Zend loops there still hold;
this spec changes how a round looks and plays, adds spraying and outfits, and replaces the purple
look with Zend's.

## R1 The party

1. A round SHALL be drawn as a small 3D party on Zend's paper: a dance floor, a canopy with the
   DJ, string lights, chairs, balloons. The canopy stripes, trim and balloons take the room's
   aso-ebi colours.
2. Six guests stand round the floor, you nearest the camera. Away players sit on a chair.
3. A crown and the DJ's spotlight SHALL follow the biggest bag (after it has held for ~1 s, so it
   doesn't flicker).
4. Every gift SHALL play out in the scene: jollof flies to them, a chain lands on their neck, a
   danfo drives up and honks, a duplex drops from the sky, a jet flies over and drops notes.
5. The MC SHALL walk out for each auction; the winning bid flies to the MC and is gone.
6. At results, the loser sits on a gold throne under falling notes; funniest and most generous
   get confetti.
7. Phones without WebGL 2 SHALL get the card screen for the same round, with the same actions.
8. The 3D code loads on demand: first paint ≤ 60 KB gzipped, the party ≤ 220 KB gzipped.

## R2 Spraying

1. **Spray** is a gift of `sprayAmount` (₦500M, shown as a wad of ₦1M notes). Pick a person, then
   flick up on the floor, or hold **Spray** (about 4 a second).
2. At most `sprayCap` (₦10B) sprayed in a row on one person; then you must spray someone else.
   Spraying or gifting someone else resets both caps. The server enforces it (`SPRAY_CAP`).
3. Sprays follow every gift rule: not yourself, not someone away, only while playing, and never
   more than your bag minus your top bid.
4. Bots spray too, pace themselves (keep part of the start bag in step with the time left) and
   give big when holding far more than the start.

## R2b Items, the Chairman's Seat, winners

1. Gifts: jollof ₦2M, gold chain ₦500M, danfo ₦1B, generator ₦1B, G-Wagon ₦5B, Lekki duplex ₦8B,
   yacht ₦10B, private jet ₦20B. Each plays out in the scene.
2. **The Chairman's Seat** flashes once a round, for 2 seconds, at a seeded random moment, never in
   the first 10 seconds of play (and done 3 s before the end). It costs exactly ₦50B. The first tap
   that can pay gets it; the price leaves the game. Pages learn of it only when it appears.
3. The buyer is the Chairman: nobody can spray or gift them for 30 seconds (`GUARDED`). Two
   bodyguards walk with them while it lasts; the Chairman can still give money away.
4. Bots react 0.7 s after it appears at the earliest, and only when holding more than the start bag.
5. **Winners:** when the music stops, the smallest bag wins (ties: whoever gave away more, then a
   seeded pick); the biggest bag loses. They're never the same person. Results show both; the
   winner stands on a gold podium, the loser sits on the throne.

## R3 Controls

1. Name tags SHALL be tappable; tapping a guest, a tag, ‹ › or "👑 {leader}" picks who you spray.
2. The tray SHALL show who you're spraying, how much of the spray cap you've used, your bag,
   Spray, the five gifts (name and price), and reactions behind one button.
3. The top SHALL show the clock (a bar drains; red and pulsing in the last 10 s), where you stand
   (biggest bag and by how much, or how safe you are), and a ticker of what just happened.
4. First round: a "Tap me" hint on a tag until your first spray.
5. A settings sheet: sound on/off, music off with effects kept, leave.
6. Online: ⋯ on a human opens mute, report and "don't match me" (R6 of v1).

## R4 Outfits

1. Dress up SHALL offer, in five tabs (You, Outfit, Colours, Head, Extras): skin, body, outfit,
   fabric (plain, ankara, aso-oke, adire), aso-ebi, second colour, headwear (gele, fila, cap),
   hair, extras and a signature dance. No option may be cut off on a 360 × 740 screen.
2. An outfit is a short code (`look.ts`, version 2; version 1 codes still read).
3. Signed in, the outfit SHALL be saved on the game server and shown to everyone in online
   rounds. Signed out, it stays on the phone.
4. A failing outfit store SHALL never stop a round: that guest gets the outfit picked from their id.
5. Home shows your guest dancing; tapping it opens dress up.

## R5 Sound

1. Music and effects are made in code (Web Audio); nothing to download or license. The songs are
   our own (lead sheets in `music.md`): "Spray Am", "Chairman", "Lagos Sunset", "Odogwu".
2. "DJ Jollof" mixes between them on the bar line (filter sweep, echo, scratch) and rewinds into
   the hook when the Chairman's Seat is taken or a jet is sent.
2. Cues follow the game: lobby, party, countdown (last 10 s), vote, results.
3. Sound starts only after a tap. Hidden tabs are silent.

## R6 Copy

1. User-facing copy follows the Zend language rules.
2. Text that can land inside Zend (share text, chat notes, feed cards) SHALL use `formatPlay`
   ("50B in play money"), never ₦. ₦ appears only inside the game, next to "play money, not real".
