# Owambe Rooms: the soundtrack

Four original songs, written for Owambe, played live in the page by a synthesised band
(`web/src/audio/music.ts`). We own them outright: no samples, no licences. These lead sheets are
the source of truth; a producer can record full versions from them later, and the cue names stay
the same so recordings can replace the synth band without code changes.

The DJ ("DJ Jollof") moves between songs on the bar line: the outgoing song sweeps down through a
low-pass filter with an echo tail, a scratch leads in, the new song lands with a crash and a kick.
When the room goes wild (someone takes the Chairman's Seat, someone sends a jet) he "rewinds":
a long scratch, and the song drops back into its hook.

Notes are written as note names with octave (A4 = 440 Hz). 1 bar = 16 sixteenths.

## 1. "Spray Am" (the party)

- **Style:** afrobeats. 104 BPM, light swing (10%). A minor.
- **Chords (one per bar):** Am – F – C – G.
- **Form:** intro 4 · verse 8 · hook 8 · drop 2 · hook 8 · verse 8 · break 4 · hook 8, then back to the verse.
- **Drums:** kick on 1, the "and" of 1, 2, and 3 (`x..x..x...x.....`); rim (verse) or clap (hook) on 2 and 4;
  shaker every 16th with an accent on the "e"; agogo bell `x.x.xx.x.x.x.xx.` (high on 1, 2, 3, 4); hi-hat offbeats.
- **Bass:** root on `x..x..x...x.x...`, octave jump on the 4th 16th, fifth on the 11th.
- **Verse riff (marimba, 1 bar):** A4 · C5 · E5 · D5 · C5 · A4 · G4 on 16ths 1, 4, 7, 9, 11, 13, 15.
- **The hook (marimba doubled by a sung "ooh" an octave down), 2 bars:**

  ```
  bar 1:  E5 (2) . D5 (1) C5 (2) . A4 (3) . . . C5 D5 E5 (3)
  bar 2:  D5 (2) . C5 A4 (2) . G4 (2) . A4 (6, held)
  ```

  Sing it: "*spray am, spray am, oya spray am-o*". The second time round the answer climbs
  (… C5 (2), E5 (6)) instead of falling home, so the hook feels like a question and an answer.
- **Drop:** everything out but the voice singing the hook; talking drum fill into the next hook.
- **Talking drum:** bends up on the last bar of each hook.

## 2. "Chairman" (the last 10 seconds)

- **Style:** amapiano. 112 BPM, slight swing (6%). F♯ minor.
- **Chords:** F♯m7 – Dmaj7 – Bm7 – C♯m7, soft electric piano on beat 1 and the "and" of 3.
- **Form:** hook 8 · log 8 · hook 8, looping.
- **Drums:** four-on-the-floor kick, claps on 2 and 4, shaker 16ths, open hat on the last 16th.
- **Log drum (the amapiano sound):** `x..x..x...x.x..x`, root with fifths on 7 and 16, a long one on 11.
  In the "log" section, a rising fill on the last beat of every other bar.
- **Whistle lead, 2 bars:**

  ```
  bar 1:  C♯6 (2) . B5 A5 (3) . F♯5 (2) . . A5 B5 C♯6 (2)
  bar 2:  B5 (2) . A5 F♯5 (4) . . E5 F♯5 (5)
  ```

## 3. "Lagos Sunset" (the lobby and the vote)

- **Style:** highlife. 96 BPM, 12% swing. G major.
- **Chords:** G – C – D – G.
- **Form:** guitar 8 · horns 8, looping.
- **Guitars:** two interlocking: one picks chord tones on every 8th, the other answers high on the 4th 16th of each beat.
- **Horn line (two horns a fourth apart), 2 bars:** B4 D5 E5 D5 (held) . B4 A4 / G4 (held) . A4 B4 (held).
- **The vote:** the same song at 92 BPM, drums out, a pad and soft guitar, so people can think.

## 4. "Odogwu" (the results)

- A brass fanfare in A minor (Am – Am – F – G – A with a crash on beat 4), straight into the
  "Spray Am" hook with everything in, then the verse.

## Recording them for real

Hand a producer these sheets and ask for, per song: a full mix, stems (drums, bass, keys/marimba,
lead, voice), and a 4-bar loopable section for each part of the form, at the BPMs above. Get the
rights in writing (work for hire / full buyout, including use in apps and games). Then add a
track player that plays the recordings on the same cues, keeping the synth band as the offline
and data-saver fallback.
