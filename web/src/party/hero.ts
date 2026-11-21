import { music } from "../audio/music";
import { myLook } from "../outfit";
import { getStage } from "./stage";
import { Wardrobe } from "./wardrobe";

/** Home's hero: your own guest, dancing, in `host`. Returns its cleanup. */
export function mountHero(host: HTMLElement): () => void {
  const stage = getStage();
  const view = new Wardrobe(myLook(), () => music.beat(), true);
  stage.mount(host, view);
  return () => stage.unmount(view);
}
