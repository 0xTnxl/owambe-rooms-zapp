import { decodeLook, DEFAULT_LOOK, encodeLook, type Look } from "@owambe/engine";
import { api, hasSession } from "./api";

/**
 * The player's outfit. Signed in, the game server keeps it (so other players see it in online
 * rounds); this phone keeps a copy so dress-up and practice work offline and signed out.
 */
const KEY = "owambe.look";

function local(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return decodeLook(v) ? v : null;
  } catch {
    return null;
  }
}

function keep(code: string): void {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Private mode: the outfit lasts this visit only.
  }
}

export const myLook = (): Look => decodeLook(local()) ?? DEFAULT_LOOK;
export const hasDressed = () => local() !== null;
export const myLookCode = () => encodeLook(myLook());

/** Saves here and, when signed in, on the server. A failed upload is retried at the next sign-in. */
export function saveLook(l: Look): void {
  const code = encodeLook(l);
  keep(code);
  if (hasSession()) void api("POST", "/api/look", { look: code }).catch(() => {});
}

/**
 * After sign-in: the server's outfit wins if it has one (you dressed up on another phone);
 * otherwise this phone's outfit is uploaded.
 */
export async function syncLook(): Promise<void> {
  if (!hasSession()) return;
  try {
    const r = await api<{ look: string | null }>("GET", "/api/look");
    if (r.look && decodeLook(r.look)) keep(r.look);
    else {
      const mine = local();
      if (mine) await api("POST", "/api/look", { look: mine });
    }
  } catch {
    // Offline or the store is down: keep the copy here.
  }
}
