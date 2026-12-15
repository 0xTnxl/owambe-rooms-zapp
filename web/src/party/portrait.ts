import { decodeLook } from "@owambe/engine";
import { getStage } from "./stage";
import { Wardrobe } from "./wardrobe";

/** Pixels per side of a character picture, before the screen's pixel ratio. */
const SIZE = 96;

/** Pictures already drawn, by outfit code, so each outfit is drawn once. */
const cache = new Map<string, string>();

/**
 * A still picture (a data URL) of the character for an outfit code, or null if it can't be
 * drawn. It reuses the game's one shared 3D canvas: set it to a small square, draw one frame,
 * read it back. Call it only while no screen is using the stage.
 */
export function portrait(code: string): string | null {
  const hit = cache.get(code);
  if (hit) return hit;
  const look = decodeLook(code);
  if (!look) return null;
  try {
    const stage = getStage();
    if (stage.lost) return null;
    // The same guest and lights as the dress-up screen, facing front.
    const view = new Wardrobe(look, () => 0, true);
    // Closer than the full-body shot: head and shoulders.
    view.camera.position.set(0, 1.0, 1.8);
    view.camera.lookAt(0, 0.98, 0);
    // Let the joints settle into the pose.
    for (let i = 0; i < 20; i++) view.update(0.05, 0);
    stage.renderer.setSize(SIZE, SIZE, false);
    stage.renderer.render(view.scene, view.camera);
    const url = stage.canvas.toDataURL("image/png");
    cache.set(code, url);
    return url;
  } catch {
    return null;
  }
}
