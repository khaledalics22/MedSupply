# Project Agent Guidance and Skills Report

## Summary

Created project-wide coding-agent instructions and reusable domain skills based on the inspected MedSupply source tree. The documentation is limited to repository guidance and does not change application behavior or database state.

## Created files

- `AGENTS.md`
  - Root, always-discoverable permanent instructions for project architecture, implementation rules, database safety, workflow, and localization.

- `.github/skills/react-native-expo-architecture/SKILL.md`
  - Expo Router, layouts, components, styling, state/lifecycle, UI/data separation, and validation guidance.

- `.github/skills/supabase-database-development/SKILL.md`
  - IoC/database boundaries, migrations, RPCs, RLS, schema snapshots, deployed-versus-source safety, and Supabase workflow.

- `.github/skills/medsupply-domain/SKILL.md`
  - Verified Admin/Pharmacist roles, registration, providers, catalog/offers, stock, pricing, orders, and product-image ownership.

- `.github/skills/search-catalog/SKILL.md`
  - PostgreSQL normalization, FTS, trigram, short-query behavior, ranking, RPC contracts, filtering, sorting, and pagination.

- `.github/skills/persistent-cache-sync/SKILL.md`
  - AsyncStorage/memory cache, scope, TTL, invalidation, inflight deduplication, stale-response protection, active layouts, foreground/reconnect revalidation, and offline limits.

- `.github/skills/shared-notifications/SKILL.md`
  - Shared role-neutral notification architecture, recipients, read state, cache, presentation/navigation, push devices, outbox, source/deployment status, and the prohibition against duplicate engines.

- `.github/skills/localization/SKILL.md`
  - English/Arabic conventions, RTL, existing key reuse, the `i18n.ts` editing restriction, and manual key reporting.

- `.github/skills/testing-validation/SKILL.md`
  - Existing static scripts/checks, database-contract validation, focused regressions, and runtime claim boundaries.

## Discovery convention

Used `.github/skills/<skill-name>/SKILL.md` because it matches the skill convention already supported by this repository and VS Code/Copilot, and the repository already contains `.github/skills/med-supply-development/SKILL.md`. No competing `.agents/skills` hierarchy was created.

## Project decisions documented

- React Native/Expo/TypeScript with Expo Router and Supabase.
- UI → state/cache → `Database`/IoC → Supabase boundaries.
- Admin and Pharmacist roles and approval status model.
- Unified `providers` model for stores/manufacturers.
- Central `products` catalog and provider-specific `product_offers`.
- `NULL`, zero, and positive stock semantics.
- Consumer price, discount, purchase-price calculations, and historical order snapshots.
- PostgreSQL search normalization, FTS/trigram behavior, broad-query guard, and RPC reuse.
- Account/role-scoped layout cache and foreground/connectivity revalidation.
- Shared notification event/recipient/device/outbox architecture without duplicated role engines.
- English/Arabic localization and manual translation-key additions.

## Notification status and unresolved items

- `202612200001_admin_notification_foundation.sql` is documented as source-only Admin foundation.
- `202612200002_shared_notification_architecture.sql` is documented as source-only shared architecture requiring the 001 foundation; it is not proof of deployment.
- App code contains shared RPC adapters, cache, read-state UI, and role presentation code.
- No active Realtime subscription or push-delivery worker/provider implementation was found in the inspected application source.
- Pharmacist event trigger coverage and delivered shared-object deployment are therefore marked unresolved until explicitly verified against the deployed database.

## Existing documentation retained

- Existing `.github/copilot-instructions.md` was retained.
- Existing `.github/skills/med-supply-development/SKILL.md` was retained.
- Existing application and database documentation/reports were not rewritten or consolidated.

## Validation

- Verified the root instruction file and all eight required skill directories/files.
- Verified skill frontmatter names against folder names through direct file inspection.
- Ran `./node_modules/.bin/tsc --noEmit` from `MedSupply/`.
- Validation found one existing source TypeScript error: `MockDatabase` does not implement the shared notification abstract methods `getNotificationsAsync`, `markNotificationReadAsync`, `registerPushDeviceAsync`, and `deactivatePushDeviceAsync` in `src/app/models/database.ts`.
- No Expo, Docker, EAS, remote Supabase, or application service was started.
- No remote database or migration validation was performed.

## Changes excluded

- No application source code modified.
- No database migration or SQL modified.
- No `database_schema.json` modified.
- No `src/app/i18n.ts` or translation entries modified.
- No dependencies, packages, or test files modified.

## Required translation keys

- None. This documentation task adds no user-facing text.
