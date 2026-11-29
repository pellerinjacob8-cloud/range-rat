// Home's "Up next" card: the one thing worth doing today, so nobody has to
// pick from a menu. Tests come up when there's no score yet or the last one
// is a week old; otherwise it's a practice session.

export interface UpNextInput {
  now: Date;
  lastTest: { completedAt: string; hits: number; total: number; testName: string; passed: boolean } | null;
}

export interface UpNext {
  title: string;
  sub: string;
  to: "/tests" | "/practice";
  kind: "test" | "practice";
}

const DAY = 24 * 60 * 60 * 1000;
export const RETEST_DAYS = 7;

export function pickUpNext({ now, lastTest }: UpNextInput): UpNext {
  if (!lastTest) {
    return {
      kind: "test",
      to: "/tests",
      title: "Take your first test",
      sub: "30 balls, one club. Get a real number for your dispersion.",
    };
  }
  const days = Math.floor((now.getTime() - new Date(lastTest.completedAt).getTime()) / DAY);
  if (days >= RETEST_DAYS) {
    return {
      kind: "test",
      to: "/tests",
      title: "Time to test again",
      sub: `${days} days since your ${lastTest.testName} (${lastTest.hits}/${lastTest.total}). See if you're tighter.`,
    };
  }
  return {
    kind: "practice",
    to: "/practice",
    title: "Today's practice",
    sub: lastTest.passed
      ? `You passed your last test with ${lastTest.hits}/${lastTest.total}. Keep it sharp with a range session.`
      : `A range session from your bag, then go beat your ${lastTest.hits}/${lastTest.total}.`,
  };
}
