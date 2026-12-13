# Database

The classroom launcher starts an embedded PostgreSQL server bound to `127.0.0.1` and initializes the schema in `src/main/resources/db/migration/`. The normal run persists the local cluster under `.runtime/pg-replay-demo`; `-Isolated` uses a new disposable cluster for verification. These are never distributed. Clean personal-history seed fixtures are created by the application; no personal wallet or session state is transferred. The loopback demo trust-auth database is not a production deployment configuration.

For manual development use, see [server documentation](server.md) and `.env.example`. Never use `MATCHROOM_DB_INIT_MODE=always` against a shared or valuable database.
