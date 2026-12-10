import { CircleDot, Flag, Target } from "lucide-react";

// The practice areas, shared by the Practice tab's picker and the Start
// sheet so both use the same names, words and icons.
export const PRACTICE_AREAS = [
  { key: "range" as const, Icon: Target, label: "Driving Range", sub: "Full-swing session builder" },
  { key: "putting" as const, Icon: CircleDot, label: "Putting Green", sub: "Stations, sets, and scoring" },
  { key: "chipping" as const, Icon: Flag, label: "Chipping", sub: "Shot mix, distance ladder, Up and Down" },
];

export type PracticeAreaKey = (typeof PRACTICE_AREAS)[number]["key"];

export const YOUR_SESSIONS = {
  label: "Your sessions",
  sub: (count: number) => (count > 0 ? `Saved and My Sessions · ${count}` : "Build your own session or save one you like"),
};
