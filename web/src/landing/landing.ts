import { clamp, silkSplit, smooth } from "./silk";

const find = <T extends Element>(selector: string) =>
  document.querySelector<T>(selector)!;
const story = find<HTMLElement>(".story"),
  track = find<HTMLElement>(".track"),
  stage = find<HTMLElement>(".stage"),
  hero = find<HTMLElement>(".hero"),
  art = find<HTMLElement>(".line"),
  bands = document.querySelectorAll<SVGPathElement>(".portal path"),
  shown = hero.querySelectorAll<HTMLElement>("h1 span, .copy p, .copy .button");
// The same query as the pinned hero's in landing.css.
const moving = matchMedia(
  "screen and (prefers-reduced-motion: no-preference) and (height >= 26rem)",
);
const blend = 4; // Words fading in at once.
let frame = 0,
  lastCursor = 0,
  lastEntry = -1,
  lift = 0;

/** One span per word, for its colour only. The spaces between stay, so selecting and copying are unchanged. */
function splitWords() {
  const walker = document.createTreeWalker(story, NodeFilter.SHOW_TEXT),
    texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (text.data.trim() && !text.parentElement!.closest(".art"))
      texts.push(text);
  }
  for (const text of texts)
    text.replaceWith(
      ...text.data.split(/(\s+)/).map((part) => {
        if (!part.trim()) return part;
        const word = document.createElement("span");
        word.dataset.word = "";
        word.textContent = part;
        return word;
      }),
    );
  story.dataset.ready = "";
  return story.querySelectorAll<HTMLElement>("[data-word], .art");
}

/** `entry` runs 0 to 1 over the pinned hero's scroll: the portal opens, the picture settles, the words arrive. */
function reveal(entry: number, offset: number) {
  const split = clamp((entry - 0.043) / 0.784),
    clear = split >= 0.84; // Both ribbons are past the corners.
  if (clear) hero.style.clipPath = "";
  else {
    const travel = Math.min(1, entry / 0.2),
      height = stage.clientHeight;
    const cy =
      height / 2 +
      (height * 0.2 + offset) * (1 - travel) ** 2 * (1 + 0.2 * travel);
    hero.style.clipPath = `path("${silkSplit(bands, stage.clientWidth, height, cy, split)}")`;
  }
  track.toggleAttribute("data-split", clear);
  track.toggleAttribute("data-open", entry >= 0.968);
  story.style.opacity =
    entry === 1 ? "" : String(1 - smooth(entry, 0.157, 0.306));
  const cover = smooth(entry, 0.211, 0.349) - smooth(entry, 0.822, 0.968);
  stage.style.backgroundColor = cover
    ? `color-mix(in srgb, var(--surface) ${cover * 100}%, transparent)`
    : "";
  track.toggleAttribute("data-cover", cover >= 0.5);
  const raised = 1 - smooth(entry, 0.495, 0.853);
  art.style.transform = raised
    ? `translateY(${-lift * raised}px) scale(${1 + 0.19 * raised})`
    : "";
  shown.forEach((element, index) => {
    const start = 0.646 + index * 0.045;
    element.style.setProperty(
      "--show",
      String(smooth(entry, start, start + 0.18)),
    );
  });
}

const words = splitWords();
function paint() {
  frame = 0;
  const { top, height } = track.getBoundingClientRect();
  const origin = top + scrollY,
    offset = Math.min(0, origin);
  const entry = moving.matches
    ? clamp((offset - top) / Math.max(1, height - innerHeight + offset))
    : 1;
  if (entry !== lastEntry) reveal(entry, offset);
  lastEntry = entry;

  // Only the words crossed since the last frame change colour.
  const distance = origin - innerHeight * 0.12;
  const cursor =
    (!moving.matches || distance <= 0 ? 1 : clamp(scrollY / distance)) *
    (words.length + blend);
  if (cursor === lastCursor) return;
  const from = Math.max(0, Math.floor(Math.min(cursor, lastCursor)) - blend);
  const to = Math.min(words.length, Math.max(cursor, lastCursor));
  for (let i = from; i < to; i++)
    words[i].style.setProperty("--ink", smooth(cursor, i, i + blend).toFixed(3));
  lastCursor = cursor;
}
function schedule() {
  frame ||= requestAnimationFrame(paint);
}

document.documentElement.dataset.js = "";
bands.forEach((band, index) => band.style.setProperty("--i", String(index)));
new ResizeObserver(() => {
  // How far the picture rises to sit in the middle of the opening.
  lift = art.offsetTop + art.offsetHeight / 2 - hero.offsetHeight / 2;
  lastEntry = -1;
  schedule();
}).observe(hero);
moving.addEventListener("change", schedule);
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", schedule);
paint();
