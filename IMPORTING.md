# Import bank files without Plaid

In Money → Accounts, create a manual account for each RBC, PC Financial or Capital One account/card. Enter the opening balance immediately **before** the earliest transaction you intend to import; credit-card balances are liabilities. Choose Import transactions or statement. No bank password, Plaid key or backend is required for this workflow.

## Transaction exports (preferred)

Import CSV, OFX, QFX or QBO files. The parser supports common date/description/amount columns, RBC-style Description 1/2 and CAD$/USD$ fields, and separate debit/credit or deposit/withdrawal fields. Export one account and currency at a time. For ambiguous dates pick the actual export's date order. For a signed amount choose whether spending is negative or positive; debit/credit columns already determine direction. Check the count, date range, new inflows/outflows, net and preview against the bank before confirming.

- Capital One Canada online banking supports downloadable CSV, QFX and OFX: https://support.capitalone.ca/transactions-and-statements/how-to-view-transaction-history-and-past-statements
- PC Financial provides downloadable statements in Accounts & Cards: https://www.pcfinancial.ca/en/learning-hub/faqs/manage-profile-and-alerts/how-do-i-access-my-statements/
- For RBC, use the transaction export available in your online account, if available for your account type. Otherwise download a statement.

## PDF statement candidates (Android 15+)

The app uses Android's native PDF text API, not cloud conversion. Select a text-based, unlocked PDF up to 10 MB / 50 pages. Scanned statements and complex layouts may not parse. Enter the closing date if transactions omit a year; choose the date order, sign convention and whether a running-balance column exists. The parser proposes only simple, date-prefixed rows with one explicit amount or an explicitly selected amount-plus-balance layout. It does not infer debit/credit placement in complex statements or guarantee complete coverage. Compare every candidate with the original statement; candidates default to Skip until explicitly confirmed. Check the final account balance.

Files open in app-private cache and the temporary copy is removed on normal completion. Only approved transaction records are stored in the app's encrypted local database. Originals are not stored in the app or sent to Supabase. A crash during import may leave a temporary cache copy until cleared by Android. Statement layouts vary; tests use synthetic fixtures, not real statements.

Identical file transaction IDs are deduplicated; overlapping exports in different formats can produce different IDs. Review before importing and reconcile card payments as transfers rather than spending again.

A new Android build is required for the native PDF extraction module. CSV/OFX/QFX/QBO import remains available without the module. Physical-device testing with redacted sample statements is required before relying on PDF extraction.
