import { ASO, BODIES, DANCES, EXTRAS, HAIRS, HEADS, type Look, mulberry32, OUTFITS, PRINTS, randomLook, SKIN } from "@owambe/engine";
import { audio } from "../audio/audio";
import { music } from "../audio/music";
import * as sfx from "../audio/sfx";
import type { Ctx, Screen } from "../ctx";
import { h, paint } from "../h";
import { myLook, saveLook } from "../outfit";
import { getStage } from "./stage";
import { Wardrobe } from "./wardrobe";

type Key = keyof Look;
type Tab = "you" | "outfit" | "colours" | "head" | "extras";
const TABS: { id: Tab; label: string }[] = [
  { id: "you", label: "You" },
  { id: "outfit", label: "Outfit" },
  { id: "colours", label: "Colours" },
  { id: "head", label: "Head" },
  { id: "extras", label: "Extras" },
];

/**
 * Dress up: a big preview of your guest, and the options in four tabs (you, outfit, head,
 * extras) so nothing scrolls under the buttons. Changes show at once; nothing saves until "Let's party".
 */
export function dressUp(ctx: Ctx, then: Screen): () => void {
  let look: Look = { ...myLook() };
  let tab: Tab = "outfit";
  const wardrobe = new Wardrobe(look, () => music.beat());
  const stage = getStage();
  const dice = h("button", { class: "d-dice", "aria-label": "Surprise me" }, "🎲");
  const preview = h("div", { class: "d-preview" }, h("p", { class: "d-turn" }, "Drag to turn"), dice);
  const panel = h("div", { class: "d-panel" });
  const root = h("section", { class: "dress" },
    h("header", { class: "d-head" },
      h("p", { class: "kicker" }, "Dress up"),
      h("h1", { class: "d-title" }, h("span", null, "This is you"), h("span", { class: "soft" }, "at the party."))),
    preview,
    panel);
  ctx.root.replaceChildren(root);
  document.body.classList.add("in-dress");
  music.play("lobby");

  const apply = (next: Look, sound: () => void = sfx.tap) => {
    audio.unlock();
    look = next;
    wardrobe.setLook(look);
    wardrobe.show();
    sound();
    render();
  };
  const set = (k: Key, v: number) => apply({ ...look, [k]: v });

  dice.addEventListener("pointerdown", (e) => e.stopPropagation());
  dice.addEventListener("click", () => apply({ ...randomLook(mulberry32((Math.random() * 2 ** 31) | 0)), skin: look.skin, body: look.body }, sfx.pop));

  const swatches = (k: Key, colours: readonly string[], label: string, note?: string) =>
    h("div", { class: "d-row" },
      h("p", { class: "d-label" }, label, note ? h("small", null, ` · ${note}`) : null),
      h("div", { class: "d-swatches" },
        colours.map((c, i) => h("button", {
          class: `d-swatch${look[k] === i ? " on" : ""}`, style: { background: c }, "aria-label": `${label} ${i + 1}`,
          "aria-pressed": look[k] === i ? "true" : "false", onclick: () => set(k, i),
        }))));

  const chips = (k: Key, names: readonly string[], label: string) =>
    h("div", { class: "d-row" },
      h("p", { class: "d-label" }, label),
      h("div", { class: "d-chips" },
        names.map((n, i) => h("button", {
          class: `d-chip${look[k] === i ? " on" : ""}`, "aria-pressed": look[k] === i ? "true" : "false", onclick: () => set(k, i),
        }, n))));

  function rows(): HTMLElement[] {
    switch (tab) {
      case "you":
        return [swatches("skin", SKIN, "Skin"), chips("body", BODIES, "Body")];
      case "outfit":
        return [chips("outfit", OUTFITS, "Outfit"), chips("print", PRINTS, "Fabric")];
      case "colours":
        return [
          swatches("color", ASO, "Aso-ebi"),
          swatches("accent", ASO, "Second colour", look.print ? "the print, trims and headwear" : "trims and headwear"),
        ];
      case "head":
        return [chips("head", HEADS, "On your head"), chips("hair", HAIRS, look.head && (look.hair === 1 || look.hair === 4) ? "Hair (tucked under)" : "Hair")];
      case "extras":
        return [chips("extra", EXTRAS, "Extras"), chips("dance", DANCES, "Your dance")];
    }
  }

  function render() {
    paint(panel, h("div", null,
      h("nav", { class: "d-tabs", role: "tablist" },
        TABS.map((t) => h("button", {
          class: `d-tab${tab === t.id ? " on" : ""}`, role: "tab", "aria-selected": tab === t.id ? "true" : "false",
          onclick: () => {
            tab = t.id;
            sfx.tap();
            // Show off the dance when they open Extras.
            if (t.id === "extras") wardrobe.show();
            render();
          },
        }, t.label))),
      h("div", { class: "d-inner", role: "tabpanel" }, ...rows()),
      h("div", { class: "d-done" },
        h("button", { class: "pill ghost", onclick: () => ctx.go(then) }, "Cancel"),
        h("button", {
          class: "pill ink",
          onclick: () => {
            saveLook(look);
            sfx.cash();
            ctx.go(then);
          },
        }, "Let's party"))));
  }

  // Drag the preview to spin the guest.
  let lastX: number | null = null;
  const down = (e: PointerEvent) => {
    audio.unlock();
    lastX = e.clientX;
    preview.setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (lastX === null) return;
    wardrobe.drag(e.clientX - lastX);
    lastX = e.clientX;
  };
  const up = () => {
    lastX = null;
    wardrobe.release();
  };
  preview.addEventListener("pointerdown", down);
  preview.addEventListener("pointermove", move);
  preview.addEventListener("pointerup", up);
  preview.addEventListener("pointercancel", up);

  stage.mount(preview, wardrobe);
  render();
  return () => {
    stage.unmount(wardrobe);
    document.body.classList.remove("in-dress");
  };
}
