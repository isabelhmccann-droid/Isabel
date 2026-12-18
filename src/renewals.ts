import { Data, Entry, dates, shift, sum, posted } from "./model";
import { daysIn, Plan } from "./planner";

const frequency: Record<string, number> = {
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
  yearly: 1,
};
export function annual(e: Entry) {
  return e.done ? 0 : e.amount * (frequency[e.repeat] ?? 0);
}
export function renewals(d: Data, today: string) {
  const all = d.entries
    .filter((e) => e.type === "bill" && e.subscription)
    .sort((a, b) => a.date.localeCompare(b.date));
  const active = all.filter((e) => !e.done);
  const yearly = sum(active.map(annual));
  const end = shift(today, 29);
  const upcoming = active
    .flatMap((e) =>
      dates(e, end)
        .filter((date) => date >= today)
        .map((date) => ({ e, date })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const cad = new Set(d.accounts.filter((a) => !a.usd).map((a) => a.id));
  const paid = d.tx.filter(
    (x) =>
      posted(x, today) &&
      x.date.startsWith(today.slice(0, 7)) &&
      x.amount < 0 &&
      cad.has(x.account) &&
      x.category !== "Transfer" &&
      (x.category === "Subscriptions" || x.settlement?.subscription),
  );
  return {
    active,
    inactive: all.filter((e) => e.done),
    yearly,
    monthly: Math.round(yearly / 12),
    upcoming,
    next30: sum(upcoming.map((x) => x.e.amount)),
    paid: -sum(paid.map((x) => x.amount)),
  };
}
export function notices(d: Data, today: string) {
  const end = shift(today, 30);
  const alerts = new Set<string>();
  for (const e of d.entries) {
    if (!e.subscription || e.done) continue;
    const advance = e.subscription.notice;
    if (!advance) continue;
    for (const date of dates(e, shift(end, advance))) {
      const at = shift(date, -advance);
      if (at >= today && at <= end) alerts.add(at);
    }
  }
  return alerts;
}
// Budget limits already include posted spending. Reserve pending debits and
// outstanding renewals once, including each recurrence in the chosen range.
export function budgetPace(plan: Plan, today: string) {
  const days = plan.closed
    ? 0
    : daysIn({
        start: today > plan.range.start ? today : plan.range.start,
        end: plan.range.end,
      });
  const groups = plan.groups
    .filter((g) => g.target !== undefined)
    .map((g) => {
      const left =
        g.target! -
        g.amount -
        (plan.closed
          ? 0
          : (g.pending || 0) +
            (g.category === "Subscriptions"
              ? sum(
                  plan.flows
                    .filter((x) => x.entry?.subscription)
                    .map((x) => x.amount),
                )
              : 0));
      return {
        ...g,
        left,
        perDay: days ? Math.floor(Math.max(0, left) / days) : 0,
      };
    });
  return {
    days,
    groups,
    left: sum(groups.map((g) => g.left)),
    uncapped: sum(
      plan.groups.filter((g) => g.target === undefined).map((g) => g.amount),
    ),
  };
}
