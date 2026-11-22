# Tasks: Owambe Party

Gate: `pnpm typecheck && pnpm test && pnpm build` pass; first paint ≤ 60 KB and the party
≤ 220 KB gzipped; copy checked against the Zend language rules.

## Done

- [x] 1. Engine: spray action, `SPRAY_CAP`, outfit codes v2 (v1 still read), bot spraying and pacing; tests (27).
- [x] 2. Stage, venue, guests, faces, prints, gift moments, notes, confetti, crown, spotlight, throne.
- [x] 3. Soundtrack and effects; music follows the phase; music-only mute.
- [x] 4. Zend look across every screen; purple removed.
- [x] 5. HUD: tappable tags, target row with ‹ ›, spray-cap meter, standing, ticker, auction bar,
  final countdown, reactions behind a button, settings sheet, first-round hint.
- [x] 6. Dress up in five tabs; nothing cut off at 360 × 740 (checked); Home's dancing guest.
- [x] 7. Online rounds in 3D: mute, report, don't match, friends (add, add back, chat), post to
  feed, rematch. Card screen gets Spray.
- [x] 8. Share text without ₦ (lobby invite, results share on both screens).
- [x] 9. Outfits on the server: `/api/look`, seated at round start, `PgLooks` with Supabase; tests
  (server 19); checked against the real database with `pnpm --filter @owambe/server dbcheck`.
- [x] 10. Camera lower and closer; afro as one shape; see-through shades; `?fps=1` meter.

- [x] 11a. Generator, G-Wagon and yacht, with their scene moments; tray in two rows.
- [x] 11b. The Chairman's Seat (2 s, ₦50B, not in the first 10 s, first tap, 30 s guard), bots,
  bodyguards, the flash button; tests.
- [x] 11c. Winners: smallest bag wins; results, podium, share text and feed card; tests (engine 35).
- [x] 11d. Four original songs and DJ mixing (`music.md`).

## Needs the owner

- [ ] 11. Set `DATABASE_URL` on Render (session pooler, `@` in the password as `%40`), after
  rotating the database password.
- [ ] 12. Play a round on a real phone, including a cheap Android: listen to the soundtrack, open
  with `?fps=1` and note the fps.
- [ ] 13. Staging round with two accounts in real Zend (`owambe-rooms` task 22), which also needs
  `owambe-core` tasks 14-17 deployed.
