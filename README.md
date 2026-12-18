# Isabel

BreadWinner is an Android household organizer. One verified email and password opens a shared family account. Each account has a separate local ledger in SQLCipher. Google Calendar, Canadian banking and encrypted family copies are optional.

### Family sign-in and moving between phones

Choose **Create family account** and use a password of at least 12 characters. In the verification email, long-press the button to copy its link, then paste it into **Confirm email**. You can also enter an emailed code. If you already opened the confirmation link, try signing in. For a password reset, copy the unused reset link into the app. Resetting the login cannot recover a vault passphrase.

On upgrade, verify the device credential to move the old local planner into the intended family. A fresh sign-in on another phone starts with a separate local plan. To share, use **Settings → Save to family vault** and then **Load family vault** on the second phone with the same family login and separate vault passphrase. This manually replaces a complete plan, including financial history. Export a local encrypted backup before replacing edits. Load the newest version before making changes on the second device. A stale upload is refused. Bank links, device credentials and calendar connections are excluded. Linked accounts become archived. The encrypted payload limit is 16 MB.

### Renewals and budgets

**Money → Subscriptions** tracks recurring charges and trials in CAD. Enter the first paid date, then match or record each charge to advance it. Overdue charges stay reserved until resolved. Pause, cancel and skip affect the planner only. Reminders require notification permission and the agenda reminder setting. Reopen monthly to refresh the schedule. Annual estimates use 52 weekly or 26 biweekly payments. The next 30 days uses actual scheduled dates, including today.

**Money → Plan** sets monthly category limits. The overview period controls proration. The remaining amount includes pending debits and scheduled subscriptions for open periods. Daily category limits are separate from cash availability. Check the lowest projected cash cushion for a potential shortfall before payday.

## Run the app

Use Node 24 with npm, Java 21 and an Android SDK compatible with React Native 0.89.1. Install the dependencies and build a custom development client.

```sh
npm ci
npm run android
```

For later sessions use `npx expo start --dev-client`. Expo Go lacks SQLCipher and Plaid Link. Regenerate the ignored Android project with `npx expo prebuild --clean -p android` after changing native dependencies or app configuration.

### First use

1. Open Settings to choose English or Canadian French, a province or territory, appearance, reminders and device authentication. Ontario is the initial region. Anyone with the unlocked app can see both profiles and finances. The eye icon masks displayed amounts only.
2. Add the people in your household. Set a temporary whereabouts status or assign locations to activities. No GPS tracking. In Calendar choose an Android calendar already shared through Google. The Android event editor controls write access and recurrence. Google sync timing depends on Android. Family assignments remain local and apply to a whole event series.
3. Open Money → Accounts. Update the CAD wallet opening balance or create accounts. Use positive opening amounts for debts. With statement imports use a balance from **before** the imported period. A file must belong to one account and currency. CSV requires Date (YYYY-MM-DD), Description and signed Amount. Include ID for overlapping files. OFX and QFX imports read STMTTRN records. Review imports carefully. Purchases have negative amounts.
4. Use Money → Plan for recurring income, bills, goals and monthly spending caps. Reserve goal money only when it is included in Canadian cash. Mark bills paid or deposits received by matching an existing posted transaction or adding a manual one. Review possible subscriptions and transfers under Activity. Do not create duplicate manual entries for linked transactions. Confirm a possible duplicate only if it represents a separate payment. Connect a joint account once.
5. Enable benefit amounts under Money → Canada. Expected amounts are user-supplied. They do not imply eligibility. Match deposits from the calendar. Shopping checkout works the same way. Item prices are total line estimates for the specified quantity.
6. Save encrypted backups from Settings. Use a unique passphrase of 12 or more characters. Keep it separately. A lost passphrase cannot be recovered. The statement import size limit does not apply to backups. Restore retains device lock if enabled on either side and verifies the device credential before replacing protected data. Restoring replaces local data and requires reconnecting calendars and banks. Archived bank snapshots retain history and are excluded from available cash and net worth. Purge an archive before reimporting its history.

## How estimates work

Safe to spend uses CAD cash accounts minus outstanding card debt, remaining and overdue bills through month-end and reserved savings, plus pending debit reserves. It excludes unused credit and forecast pay. Linked accounts use provider current balances, which can lag pending transactions. Check bank balances directly before committing funds. The daily allowance divides by remaining calendar days including today. The month-end estimate adds scheduled remaining income and opted-in benefits. Bill and income matches require a posted CAD transaction of the exact amount and direction. Change the planned amount first if the bill changed. Under Activity, tap a matched transaction and choose Undo match to keep the payment and reopen that occurrence. An older recurring payment reopens as a one-time entry if the series has since advanced. Mark transfers on both sides to exclude them from spending and income reports.

USD is displayed separately with the rate and date you enter. Tax-year totals are ledger summaries, not tax returns. Sales tax assumes an ordinary fully taxable purchase at the standard combined rate. Exemptions, special rates, refunds and tax filing adjustments require independent review. Canadian mortgage estimates assume nominal interest compounded semi-annually. Debt payoff estimates use monthly interest, fixed payments and no new charges. Contribution limits and deposits are personal inputs. Registered accounts, mortgages and other loans are tracked manually.

Payment dates were taken from the [federal benefits calendar](https://www.canada.ca/en/services/benefits/calendar.html) for 2026–27. Refresh src/benefits.json when new dates are published. Public holidays for 2026–31 come from date-holidays via `node scripts/holidays.cjs` and may differ from employer rules. Review [CRA tax rates](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate.html) before updating src/model.ts. Local reminders are generic 9 am summaries scheduled for the next 30 days whenever the app opens or the agenda changes.

## Optional Canadian banking

The online preview connects to the Isabel Canada function independently of the optional banking endpoint. Plaid is paused in this build. See [bank setup and privacy](BANKING.md) for deploying a dedicated Supabase function and enabling Plaid Sandbox. Never put bank credentials, Plaid keys or an activation secret in the client or in Git. No payments or money movement are supported.

## Verification and distribution

```sh
npm run typecheck
npm test
npm run check:bank
npm run test:bank
npx expo-doctor
npx expo export --platform android
```

The test renderer stubs native services. The Deno handler test uses simulated Plaid and PostgREST requests. Plaid Link 13 explicitly supports Expo Modules and the New Architecture. Its stale React Native Directory entry is excluded from that one Doctor check. Verify Link on a physical device before enabling real connections.

The Project checks workflow builds a standalone online ARM64 test APK with a fresh temporary signing key. Download the Isabel-online-preview artifact from a successful run. Test only with sample data on a separate device. A different signing key cannot update an existing installation. Uninstalling erases local data. For regular use, the Build Android APK workflow uses EAS with the repository EXPO_TOKEN and a consistent signing identity. Preserve the com.isabel.app package and linked EAS project. Use a production AAB for Play distribution.

Before release, verify installation, offline restart, lock/unlock, notification delivery, backup and restore, Android calendar permissions and editing, large text, both themes, French layouts and bank consent/disconnect on hardware.


## Online Canadian updates

The online preview installs as Isabel P0 (com.isabel.app.online.p0), separate from both previous preview installations. Export an encrypted backup there and restore it in the new installation to move data. Check the restored balances before removing anything.

Tap the status on Today or go to Money → Canada to refresh. While unlocked, the app periodically downloads public federal benefit dates and a dated Bank of Canada FXUSDCAD reference rate through the Isabel Canada function. The app sends a GET request with a public application key. No household data or device credential is sent with that request. The host can see normal connection metadata including the IP address. The latest validated values are saved locally for offline use. A positive manual exchange rate in Settings takes precedence. Set it to zero for automatic quotes.

The public reference function uses the project publishable key and never reads database records. Deploy with supabase functions deploy canada using the supplied function configuration. The function validates the publishable key itself. The public key identifies the application and does not grant private data access.
