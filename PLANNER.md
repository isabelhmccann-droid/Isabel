# Isabel's family financial planner

The Today and Money Overview screens share an interactive financial period: calendar week (Monday–Sunday), two consecutive weeks beginning with the current Monday, half-month (1–15 or 16–end), calendar month, two consecutive calendar months, or calendar year. Previous/next changes the date range. These are calendar views, not custom pay-cycle anchors.

## Financial interpretation

- Recorded net = posted CAD income minus posted CAD expenses within the selected period. Transfers/card payments marked Transfer and pending transactions are excluded from recorded amounts; archived account history remains part of historical activity.
- Projected surplus for an open period = recorded net + unmatched scheduled income dated today or later − unpaid bills within the period − pending expenses within the period. Pending income is not assumed to be available. Past periods show posted activity only. Match bank transactions to bills/paydays so already settled occurrences are not counted again.
- Cash cushion is a separate, conservative estimate from today's current cash and savings through the selected future end date, reserving current card debt, goal contributions, unpaid bills and pending expenses and adding expected income. It is not a guaranteed bank balance. Card payment schedules and card debt reserves can overlap; reconcile them. USD amounts are excluded, not silently converted.
- Monthly category budgets are prorated by calendar days for weekly, half-month, two-month and yearly targets. All amounts use integer cents.
- The what-if tool changes the displayed period surplus only. It never edits the ledger, bank links or budget.

Tap timeline buckets or spending categories to open filtered transactions. Search names, dates and accounts, filter categories and transaction types, and clear filters. The family agenda shows local tasks, events, bills and paydays for today, seven days or thirty days, with per-person/type filters and selectable dates. Tap the next active occurrence for actions; future recurring occurrences open the calendar rather than marking the wrong instance complete. Existing Google calendar, manual import, encrypted storage and banking features remain intact.

The updated interface uses no fake finance data. Visual and physical-device acceptance still require checking the app on a real phone. Automated tests cover forecast date boundaries, reconciliation, pending transactions, period targets and navigation.
