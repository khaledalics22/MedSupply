# MedSupply — Database Implementation Report

Implements the approved architecture (`database-architecture-proposal.md` plus the final decisions). Nothing was executed against the hosted Supabase project.

## Files created

| File | Purpose |
|---|---|
| `MedSupply/supabase/migrations/202612090001_preflight_enums_helpers.sql` | Preflight guards, enums, canonicalization and JSON helpers |
| `MedSupply/supabase/migrations/202612090002_geography_access.sql` | Geography read policies/grants, read helpers |
| `MedSupply/supabase/migrations/202612090003_identity.sql` | `profiles`, registration and email-sync triggers, account RPCs, storage bucket and policies |
| `MedSupply/supabase/migrations/202612090004_providers_and_coverage.sql` | `providers`, `provider_delivery_areas`, provider and coverage RPCs |
| `MedSupply/supabase/migrations/202612090005_catalog.sql` | `active_ingredients`, `products` |
| `MedSupply/supabase/migrations/202612090006_offers.sql` | `product_offers`, provider cascade, offer RPCs, eligible offers |
| `MedSupply/supabase/migrations/202612090007_orders.sql` | `orders`, `order_items`, order RPCs, Admin order views |
| `MedSupply/supabase/migrations/202612090008_privilege_verification.sql` | Self-checks that abort the deployment on any privilege anomaly |
| `MedSupply/supabase/operator/provision_first_admin.sql` | Operator-only first Admin procedure (outside the migration path) |

No `DROP`, no data changes, no application code changes.

## Key implementation decisions

- **Preflight (T4, T5, citext, geography).** Aborts if any new object exists, if the three geography tables lack text keys or a single-column PK, or if PostgreSQL < 15. citext is used from its installed schema (`search_path` is set from `pg_extension`); it is installed into `extensions` only if absent.
- **Geography (T10, decision 5).** Columns are verified at migration time. `is_active` is used only if it exists (policy and validation helpers are generated accordingly). Write-capable policies and client write grants on the three tables are removed; `anon` and `authenticated` get `SELECT` (active rows when `is_active` exists). Other pre-existing SELECT policies are left alone and reported with a `NOTICE`. Table definitions and data are untouched.
- **Profiles.** Admin `account_status` and all approval/rejection metadata are NULL (CHECK-enforced); Pharmacists require status, phone, pharmacy name/address, and area. Rejected is terminal; reactivation keeps the original approval metadata. Role is immutable except from an operator login (`session_user` of `postgres`/`supabase_admin`). Auth email changes are synced to `profiles.email` (direct edits are blocked).
- **Storage.** Private bucket, 5 MB, JPEG/PNG/WebP; insert/select/delete policies scoped to the owner folder (Admin can read). Profile image values are object paths that must sit in the owner's folder (max 10).
- **Providers.** `minimum_order_value NOT NULL DEFAULT 0` for both types; per-type unique canonical name among non-deleted providers. A trigger on `providers` makes offers unavailable on deactivation and, on soft delete, deletes unreferenced offers and keeps referenced ones unavailable. Provider deletion is never blocked by orders. Activation does not re-enable offers.
- **Coverage.** No `is_active`; replaced atomically by `replace_provider_delivery_areas` (empty allowed). A trigger validates hierarchy and active geography, and rejects overlap (governorate vs city vs area) under a per-provider advisory lock; `UNIQUE NULLS NOT DISTINCT` is the backstop. Updates are rejected.
- **Offers.** `is_available` is kept; it can be set true only while the provider is active and not deleted. `remove_offer` deletes unreferenced offers or retains referenced ones as unavailable (re-enableable). Price, discount, and stock stay editable for referenced offers; snapshots are unaffected. Stock edit is an absolute value.
- **Orders.** Lowercase statuses, `request_key` unique per Pharmacist for idempotent retries (same key and same items returns the existing order; different items raises). `confirmed_by_admin_id` and `rejected_by_admin_id` are recorded and preserved on completion; `rejection_reason` is mandatory for rejection. `orders` are immutable except for transition columns (trigger), `order_items` are fully immutable, subtotal equals the sum of items via deferred constraint triggers, and `total = subtotal`. The `stock_deducted_at = now()` heuristic was removed.
- **Locking order (deadlock avoidance).** `create_order`: providers `FOR SHARE` by id, then offers `FOR UPDATE` by (provider, product). Provider lifecycle: provider `FOR UPDATE`, then offers locked in the same order. Offer RPCs: provider `FOR SHARE`, then the offer. Rejection/cancellation: order row, then offers in the same order. The `order_items` foreign key to `product_offers` (RESTRICT) is the final guard against deleting referenced offers.
- **Stock restoration.** One shared routine for reject and cancel requires a locked `pending` order with `stock_deducted_at` set and `stock_restored_at` NULL, verifies the restored row count equals the item count, and sets the terminal status and `stock_restored_at` in the same transaction. It works for unavailable offers (referenced offers are never deleted).
- **Security.** All app writes are RPCs; `authenticated` has `SELECT` only (RLS: own/Admin for profiles and orders, Admin only for providers, offers, coverage, products, ingredients); `anon` has nothing on new objects. Every `SECURITY DEFINER` function has `search_path = ''`, schema-qualified names, derives the actor from `auth.uid()`, and checks role/status. Pharmacists read providers and offers only through `list_eligible_providers` and `list_eligible_offers` (exact stock, zero-stock hidden). Migration 8 verifies RLS, privileges, function grants, search paths, delete protection, no CASCADE FKs, and the order-item offer FK.

## Verification performed

All eight migrations were applied in order to an in-process PostgreSQL 17 (PGlite) with stubbed Supabase objects (`auth`, `storage`, roles), once with an `is_active` column on the geography tables and once without. About 80 behavioral checks passed, including: registration forcing pending Pharmacists, privilege denial for `anon`/`authenticated` writes, RLS visibility, account transitions, provider canonical uniqueness, all overlap and hierarchy cases, product canonical uniqueness, ingredient validation, price rounding, absolute stock, per-provider minimum order, multi-provider order creation with stock deduction, idempotent retry, exactly-once restoration on cancel and reject, immutability of orders and items, confirmation blocked for an inactive provider, offer retain/delete behavior, and provider soft delete and restore. Geography row counts were unchanged.

The test harness is in `/tmp/pgtest` (outside the repository); no test infrastructure was added to the project.

## Remaining limitations and blockers

1. **Not executed on Supabase.** Platform specifics (permission to create triggers on `auth.users`, exact `storage` schema, default privileges) were only emulated. Run the migrations on a disposable Supabase branch or local stack first.
2. **Concurrency was designed, not stress-tested.** PGlite is single-connection, so the lock ordering is reasoned, not exercised.
3. **Operator-role guard untested.** The role-immutability check relies on `session_user`; in PGlite every session is `postgres`, so the denial path for API sessions was not exercised.
4. **First Admin.** Creating the Auth user requires pharmacist registration metadata (placeholders are fine); `provision_first_admin.sql` then converts the profile. This follows from "registration always creates a pending Pharmacist".
5. **Catalog has no write path** besides the table owner or `service_role` until the import phase.
6. **Existing geography SELECT policies** (if any) are preserved and may be broader than the new one; the migration prints a notice.
7. **Application code still targets the previous schema** (old table and RPC names, profile fields, order statuses). No application changes were made, as instructed, so the app will not work against this schema until it is updated.
8. No stock ledger: absolute stock edits can overwrite concurrent effects and are untraceable; Admin order actions record only the acting Admin for confirm/reject.
