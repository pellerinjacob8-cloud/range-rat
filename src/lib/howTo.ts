// How-to cards for the games: three short slides each. Shown by itself the
// first time a golfer opens a game on this phone, then from the "?" in the
// corner. Pictures live in src/components/GameArt.tsx.

export type HowToGame = "closest-to-pin" | "up-and-down" | "grid" | "fairway" | "random-solo" | "random-game";

export interface HowToSlide {
  title: string;
  body: string;
}

export const HOW_TO: Record<HowToGame, { name: string; line: string; slides: [HowToSlide, HowToSlide, HowToSlide] }> = {
  "closest-to-pin": {
    name: "Closest to Pin",
    line: "The ball closest to the pin wins the round.",
    slides: [
      { title: "Both hit", body: "Aim at the same pin." },
      { title: "Closest wins", body: "The ball nearest the pin wins the round." },
      { title: "Tap who won", body: "First to the winning score wins. A tie? Nobody gets a point." },
    ],
  },
  "up-and-down": {
    name: "Up and Down",
    line: "Chip it close, then putt it in. Try to do it in 2 shots.",
    slides: [
      { title: "Pick a spot", body: "Drop one ball near the green." },
      { title: "Chip, then putt", body: "Get it in the hole." },
      { title: "Tap your shots", body: "2 shots is an up and down. Par is 2, and the lowest total wins." },
    ],
  },
  grid: {
    name: "Grid Game",
    line: "Call a window in the air, then hit your ball through it.",
    slides: [
      { title: "Nine windows", body: "Picture them floating in the air. Window 1 is high and left." },
      { title: "Call it, hit it", body: "Hit your ball through the window you call." },
      { title: "Match it or get a letter", body: "Hit your window and your friend has to match it, or get a letter. Miss it and the call goes to them. Spell RAT or RANGE and you lose." },
    ],
  },
  fairway: {
    name: "Fairway Game",
    line: "Hit your ball between two markers.",
    slides: [
      { title: "Pick two markers", body: "They are the edges of your fairway." },
      { title: "Hit between them", body: "In the middle is good." },
      { title: "Tap Hit or Miss", body: "Playing a friend? Most hits wins." },
    ],
  },
  "random-solo": {
    name: "Random Practice",
    line: "The app picks the shot. You hit it.",
    slides: [
      { title: "Get a shot", body: "The app picks your club, shape and distance." },
      { title: "Hit it", body: "Try to hit the shot on the card." },
      { title: "Tap Yes or No", body: "Did you hit it? Be honest. We keep track of how many you make." },
    ],
  },
  "random-game": {
    name: "Game Mode",
    line: "Same shot for both of you. Make it when they miss.",
    slides: [
      { title: "Same shot", body: "You both get the same card." },
      { title: "Each hit it", body: "One ball each, then tap Yes or No." },
      { title: "Make it, they miss", body: "That earns you a point. Both make it or both miss? No point. First to the winning score wins." },
    ],
  },
};

const SEEN_KEY = "range-rat:howto-seen";

// Also kept in memory, so a phone that refuses the save still opens each game's slides
// only once until the app is reloaded.
const seenNow = new Set<string>();

function loadSeen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function hasSeenHowTo(game: HowToGame): boolean {
  return seenNow.has(game) || loadSeen().includes(game);
}

export function markHowToSeen(game: HowToGame) {
  seenNow.add(game);
  try {
    const seen = loadSeen();
    if (!seen.includes(game)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, game]));
  } catch {}
}

/** For testing: every game opens its slides by itself one more time on this phone. */
export function resetHowToSeen() {
  seenNow.clear();
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {}
}
