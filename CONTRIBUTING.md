# Contributing

Start with the [local setup](README.md#run-locally) and use a disposable
database. The [schema guide](docs/database-schema.md) and
[account design](docs/decisions/0002-invite-only-accounts.md) explain the data
model and library isolation.

Keep changes focused and describe the behavior you verified. For fixes, include
a regression test where practical. Use synthetic URLs, article content, and
accounts in fixtures and reports.

Run `mise run check` and `mise run test`. Run `mise run build` for changes to
the production server or bundles and `mise run test:migrations` for database
migrations. The migration task uses the Apple-container development setup.

Report vulnerabilities through the [security policy](SECURITY.md).
