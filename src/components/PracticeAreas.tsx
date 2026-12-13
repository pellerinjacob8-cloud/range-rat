import { CircleDot, Flag, Target } from "lucide-react";

// The practice areas, shared by the Practice tab's picker and the Start
// sheet so both use the same names, words and icons.
export const PRACTICE_AREAS = [
  { key: "range" as const, Icon: Target, label: "Driving Range", sub: "Build a full swing session" },
  { key: "putting" as const, Icon: CircleDot, label: "Putting Green", sub: "Stations, drills and games" },
  { key: "chipping" as const, Icon: Flag, label: "Chipping", sub: "Shot mix, ladder, Up and Down" },
];

export type PracticeAreaKey = (typeof PRACTICE_AREAS)[number]["key"];

export const YOUR_SESSIONS = {
  label: "Your sessions",
  sub: (count: number) => (count > 0 ? `Saved and My Sessions · ${count}` : "Build your own or save one"),
};
