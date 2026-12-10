import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import type { ActivityEvent, StreakInfo } from "@/lib/activity";
import { GolfCalendar } from "@/components/GolfCalendar";

interface StreakSheetProps {
  open: boolean;
  onClose: () => void;
  streak: StreakInfo;
  events: ActivityEvent[];
  isPro: boolean;
  onLocked: () => void;
}

export function streakLine(s: StreakInfo): string {
  if (s.thisWeekDone) return "This week counts. Get one in next week to keep it going.";
  if (s.current > 0) return "Practice or play once this week to keep it going.";
  return "Practice or play once a week to build a streak.";
}

// Opened by tapping the streak on Home: the streak plus this month's calendar.
export function StreakSheet({ open, onClose, streak, events, isPro, onLocked }: StreakSheetProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div
        className="w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-[22px] bg-background border border-border p-5 mb-4 sm:mb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-[26px] leading-tight">
              {streak.current} week streak
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground leading-snug">{streakLine(streak)}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-muted-foreground -mr-1 p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-4">
          <GolfCalendar events={events} isPro={isPro} onLocked={onLocked} streak={streak.current} />
        </div>
        <p className="mt-4 text-[12px] text-muted-foreground">
          Sessions, tests, short game and rounds (course or sim) all count. Best run: {streak.best} {streak.best === 1 ? "week" : "weeks"}.{" "}
          <Link to="/stats" search={{ tab: "calendar" }} className="font-semibold text-primary">Calendar in Stats</Link>
        </p>
      </div>
    </div>
  );
}
