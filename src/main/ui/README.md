# PitchRoom UI source

This is the browser client of the root Spring Boot application, not a separately deployed service. See the [root README](../../../README.md) and [application setup](../../../docs/server.md). For HMR, run `demo.ps1 -DevUi` at the repository root.

Checks from this directory: `pnpm test`, `pnpm typecheck`, `pnpm build`. The root packaging script uses `pnpm build:bundle` to publish the generated assets into Maven's build directory. The historical prototype documentation is retained in [docs/frontend](../../../docs/frontend/).
