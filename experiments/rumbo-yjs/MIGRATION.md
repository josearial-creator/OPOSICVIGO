# Rumbo: migration gates

Validated baseline: commit f49891d39efaf9d60894480dfd6f673e730d7d57, Actions run 47228497308. 49 unit/integration tests and Chromium synthetic browser check passed. No production deployment.

## Required inventory
- rumbo-asistente-v1: tasks, sessions, priorityIds, energy, event, active timer.
- rumbo-organizacion-v1: projects/history, reviews, weekly plans, parked activities.
- rumbo-evolucion-v1: real entries, sessions, goals, unfinished draft.
- rumbo-rutinas-hoy-v1; rumbo-mi-camino-v1.
- rumbo-historial-importado-v1: all imported reflections, situations and quick notes.
- rumbo-replica-v1: personal notes and favorites, separate from public feed.
- Mi espacio: server notes and encrypted local drafts.
- Observatorio: encrypted entries, questionnaires, hypotheses, outcomes, references. Never migrate remembered keys or device markers as records.
- Inventory other practice, training, study and remote-only stores before claiming completeness.

## Release gates
1. Freeze dependencies with reviewed committed lockfile; include compiler in audit and archive.
2. Remove full-state transport size bottleneck (currently 256 KiB), verify large-history incremental uploads and recovery. No claims of arbitrary-size storage.
3. Build read-only migration preview with counts and stable hashes; preserve original exports and all conflicts. Initial import must have one explicit authority; do not import on each device.
4. Provide separate synthetic deployment with no production credentials or data. The current experimental Worker outer fetch returns 503 deliberately; do not expose until authentication, origin checks, key verification, quotas and retry behavior are tested.
5. Verify real-device browsers, including WebKit; offline startup, abrupt closure, multi-tab behavior and independent backup restoration.
6. Connect actual module UI and verify each record type before cutover. Retain old data and rollback path.
7. Audit Vercel usage and retire only after verified migration and independent restore.

## Known semantics
Same-field Yjs updates can resolve deterministically rather than ask a user. Notes retain revision history even after logical deletion; permanent deletion requires a separate retention/compaction policy. Current local persistence stores full encrypted snapshots and acknowledges only completed transactions. Browser test uses synthetic credentials and local SQLite, not actual Cloudflare Durable Objects. The mobile browser is emulated Chromium, not physical hardware or Safari.
