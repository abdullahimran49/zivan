/**
 * Abandoned-bag reminders on WhatsApp (plan v1.1). Pure, so the timing and wording are tested on
 * their own; saving and sending live in abandoned-cart.ts.
 *
 * Only shoppers who tick "Remind me on WhatsApp" at checkout are saved (Meta requires opt-in for
 * business-started marketing messages). One reminder per checkout, never more than one a week per
 * number, never to a number that has ordered since, and nothing is kept after a week.
 */
export const ABANDON_RULES = {
  /** A checkout left this long is abandoned. */
  afterMinutes: 60,
  /** Older than this, a reminder is more nuisance than help: it is not sent. */
  withinHours: 24,
  /** At most one reminder per number in this many days. */
  perPhoneDays: 7,
  /** Rows are deleted this long after they were last changed, sent or not. */
  keepDays: 7,
  /** Sending is tried this many times (outages), then given up. */
  maxAttempts: 3,
} as const;

export const REMINDER_TEMPLATE = "bag_reminder";

const MINUTE = 60_000;

/** The window a checkout must have been left in to be reminded now: [oldest, newest] last-change times. */
export function reminderWindow(now: Date) {
  return {
    newest: new Date(now.getTime() - ABANDON_RULES.afterMinutes * MINUTE),
    oldest: new Date(now.getTime() - ABANDON_RULES.withinHours * 60 * MINUTE),
  };
}

const oneLine = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

/** "Zara Hoops", "Zara Hoops and Noor Ring", "Zara Hoops and 2 more pieces". */
export function piecesText(names: string[]) {
  const unique = [...new Set(names.map((n) => oneLine(n, 60)).filter(Boolean))];
  if (unique.length === 0) return "your pieces";
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique[0]} and ${unique.length - 1} more pieces`;
}

/** The bag_reminder template's {{1}} {{2}} {{3}}: first name, the pieces, the link that refills the bag. */
export function reminderValues(firstName: string, names: string[], link: string) {
  return [oneLine(firstName, 40) || "there", piecesText(names), link];
}

/** First name from what was typed in "Full name". */
export const firstNameOf = (full: string) => oneLine(full, 80).split(" ")[0] ?? "";
