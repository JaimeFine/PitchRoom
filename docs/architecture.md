# Architecture

`demo.ps1` owns process startup and shutdown. It creates or starts a local PostgreSQL cluster, builds current Java sources with the Maven-resolved dependency set, builds Vue, and starts Spring on loopback. In default mode Spring serves both the website and the API. In hot-reload mode Vite proxies the API.

Java packages under `edu.matchroom` are organized by controller, service, repository, model, bootstrap, and web concerns. The primary Vue experience enters through `src/main/ui/src/main.ts` and `App.vue`, then `matchday/`; the older workbench modules are kept where still referenced by the UI or covered by verification. The stylesheet cascade is intentionally unchanged for visual parity. Python exports frozen model outputs to `prediction/artifacts/`; Spring reads those privately, not from the static webroot.
