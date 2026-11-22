# Design: Owambe Party

## Choices

| Choice | Picked | Why |
|---|---|---|
| 3D library | three.js 0.187 | 135 KB gzipped for this scene vs Babylon.js 400 KB (measured, same scene). Babylon's extras (particles, GUI, audio) are built here in a few hundred lines. |
| Characters | Built in code from simple shapes | No downloads, any colour, any print. Ready Player Me closed in Jan 2026. |
| Sound | Web Audio synth and sequencer | Nothing to download or license; commissioned tracks can replace cues later. |
| Outfit storage | Supabase Postgres via `DATABASE_URL` (session pooler) | The host has no disk. Direct `db.…` addresses are IPv6 only. |

## Layout

```
packages/engine/src/look.ts      outfit codes (shared by page and server)
packages/engine/src/round.ts     spray action and caps
packages/engine/src/bots.ts      spraying, pacing, panic
server/src/looks.ts              FileLooks (dev, disk) and PgLooks (Postgres)
web/src/lazy.ts                  loads web/src/party on demand
web/src/party/stage.ts           one WebGL canvas, pixel ratio drops on slow phones, ?fps=1 meter
web/src/party/party.ts           the scene director: reads the round, acts out events
web/src/party/guest.ts           toy guest: lathed outfits, rig, dances, moods
web/src/party/face.ts, cloth.ts  painted faces, fabric prints
web/src/party/venue.ts, props.ts, notes.ts   the venue, gift moments, flying notes
web/src/party/screen.ts          HUD on top of the scene
web/src/party/dressup.ts, wardrobe.ts, hero.ts   dress up and Home's dancing guest
web/src/audio/                   context, music cues, effects
web/src/social.ts                report, mute, friends, feed, share (copy without ₦)
```

## Outfits on the server

- `GET /api/look` and `POST /api/look { look }` (signed in). Codes are checked with `decodeLook`.
- `Rounds.start` reads the humans' outfits once and puts them on their seats; bots get random
  ones. Errors are logged (`looks_get_failed`) and the round starts anyway.
- `PgLooks` creates `public.owambe_looks (player, look, updated_at)` on first use, with row level
  security on and no policies, so Supabase's public keys can't reach it. Reads cached 5 minutes.
  All values are bound parameters.
- The page keeps a copy in `localStorage`; after sign-in the server's copy wins, or the phone's is
  uploaded if the server has none.

## Rendering budget

Toon materials and geometry are shared and cached; notes and confetti are instanced; shadows are
blobs, not shadow maps. The stage caps the pixel ratio at 1.5 and lowers it after 2 s under ~28 fps.
