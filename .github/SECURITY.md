# Security policy

Please do not report suspected vulnerabilities in public issues. Send a private
report through GitHub's security advisory reporting flow, or contact the
repository owner directly through GitHub.

The project uses environment variables for server credentials. Never commit
Supabase service-role keys, banking credentials, signing keys, or personal
financial data.

As of December 2026, `npm audit --omit=dev` reports three moderate advisories
through Expo's transitive `minimatch` dependency. The available automatic fix
would make a breaking Expo downgrade, so the project intentionally does not
apply `npm audit fix --force`. Dependabot is enabled to surface a compatible
upstream remediation.
