# MedSupply — Database Architecture Proposal (Revision 2)

**Status:** Proposal only. No migration, application change, or SQL execution has been performed. This revision applies all decisions from your review. Section 11 lists the few points that your decisions left open or that conflict with each other; they need your answer before implementation.

## 1. Scope and ground rules

- Eight new tables: `profiles`, `providers`, `products`, `active_ingredients`, `provider_delivery_areas`, `product_offers`, `orders`, `order_items`.
- Preserved without change to definitions or data: `egypt_governorates`, `egypt_cities`, `egypt_areas`. All their ids (`id`, `governorate_id`, `city_id`) are `TEXT` (T1, confirmed).
- Clean database assumed (T5): the migrations contain **no `DROP`** and no legacy cleanup. Preflight guards abort (changing nothing) if a new object already exists, if the three geographic tables are absent, or if their id columns are not `text`.
- The migrations will not alter, insert into, update, or delete from the geographic tables. Per T10 they **will** reconcile access policies and grants on them (Section 7).
- Out of scope (not created): catalog import (roles, functions, scripts), stock ledger, account history, `product_ingredients`, order-provider groups, notifications, categories/specialties, expiry, GPS delivery, payments, product/ingredient/coverage/offer activation or restoration.

## 2. Entity-relationship diagram

```mermaid
erDiagram
    auth_users ||--|| profiles : "id"
    profiles ||--o{ profiles : "approved_by / rejected_by"
    egypt_governorates ||--o{ egypt_cities : "governorate_id"
    egypt_cities ||--o{ egypt_areas : "city_id"
    egypt_areas ||--o{ profiles : "area_id"
    profiles ||--o{ providers : "created_by / updated_by"
    providers ||--o{ provider_delivery_areas : "provider_id"
    egypt_governorates ||--o{ provider_delivery_areas : "governorate_id"
    egypt_cities ||--o{ provider_delivery_areas : "city_id"
    egypt_areas ||--o{ provider_delivery_areas : "area_id"
    providers ||--o{ product_offers : "provider_id"
    products ||--o{ product_offers : "product_id"
    active_ingredients }o..o{ products : "active_ingredient_ids (trigger-validated)"
    profiles ||--o{ orders : "pharmacist_id"
    orders ||--|{ order_items : "order_id"
    product_offers ||--o{ order_items : "(provider_id, product_id)"
```

## 3. Enumerations and helpers

| Type | Labels |
|---|---|
| `user_role` | `admin`, `pharmacist` |
| `account_status` | `pending`, `approved`, `rejected`, `inactive` |
| `provider_type` | `store`, `manufacturer` |
| `provider_status` | `active`, `inactive` |
| `order_status` | `pending`, `confirmed`, `completed`, `rejected`, `cancelled` (lowercase for consistency with the other enums; see Q12) |

Extension: `citext` (schema `extensions`).

Helper functions (no new tables):
- `set_updated_at()` trigger function.
- `medsupply_canon(text)`: immutable; `lower(btrim(regexp_replace(normalize(v, NFKC), '\s+', ' ', 'g')))`. Used for provider names, ingredient names, and the product identity index. Display values are never changed.
- `is_admin()`: `SECURITY DEFINER STABLE`, `search_path = ''`; true when `auth.uid()` has a profile with `role = 'admin'`. `is_approved_pharmacist()`: role `pharmacist`, status `approved`, `area_id` not null. Both granted to `authenticated` only (needed to evaluate RLS).

Global conventions: all FKs are `ON DELETE RESTRICT ON UPDATE RESTRICT` (no `CASCADE`); every table has RLS enabled; `updated_at` maintained by trigger; `TRUNCATE` revoked from application roles.

## 4. Table definitions

### 4.1 `profiles`

| Column | Type | Constraints |
|---|---|---|
| `id` | uuid | PK, FK -> `auth.users(id)` |
| `role` | user_role | NOT NULL |
| `full_name` | text | NOT NULL, nonblank |
| `email` | citext | NOT NULL, UNIQUE, nonblank |
| `phone` | text | NULL |
| `pharmacy_name` | text | NULL |
| `pharmacy_address` | text | NULL |
| `pharmacy_image_urls` | text[] | NOT NULL DEFAULT `'{}'`, no NULL elements |
| `area_id` | text | NULL, FK -> `egypt_areas(id)` |
| `account_status` | account_status | **NULL** (Admin) / required (Pharmacist) |
| `approved_by_admin_id` | uuid | NULL, FK -> `profiles(id)` |
| `approved_at` | timestamptz | NULL |
| `rejected_by_admin_id` | uuid | NULL, FK -> `profiles(id)` |
| `rejected_at` | timestamptz | NULL |
| `rejection_reason` | text | NULL |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

CHECK constraints:
1. `profiles_role_status`: `(role='admin' AND account_status IS NULL) OR (role='pharmacist' AND account_status IS NOT NULL)`.
2. `profiles_admin_clean`: for Admin, `area_id`, `pharmacy_name`, `pharmacy_address` are NULL, `pharmacy_image_urls = '{}'`, and all approval/rejection columns are NULL (P-A7).
3. `profiles_pharmacist_required`: for Pharmacist, `phone`, `pharmacy_name`, `pharmacy_address` are nonblank and `area_id` is NOT NULL (P-A5).
4. `profiles_status_metadata` (Pharmacist):

| Status | `approved_by/at` | `rejected_by/at` | `rejection_reason` |
|---|---|---|---|
| `pending` | NULL | NULL | NULL |
| `approved` | required | NULL | NULL |
| `inactive` | required (inactive is reachable only from approved) | NULL | NULL |
| `rejected` | NULL | required | required, nonblank |

5. `approved_by_admin_id <> id` and `rejected_by_admin_id <> id`; a trigger verifies both reference a profile with `role = 'admin'`.

Triggers:
- `BEFORE UPDATE` guard: `id`, `email`, `created_at` are immutable; `role` is immutable (P-A4) except for an operator session (see 10); pharmacist status transitions limited to `pending->approved`, `pending->rejected`, `approved->inactive`, `inactive->approved`. `rejected` is terminal (P-A8).
- `BEFORE DELETE` and `BEFORE TRUNCATE`: always raise.

Indexes: unique `email`; `(role, account_status)`; `(area_id)`; `(approved_by_admin_id)`; `(rejected_by_admin_id)`.

### 4.2 `providers`

| Column | Type | Constraints |
|---|---|---|
| `id` | uuid | PK, DEFAULT `gen_random_uuid()` |
| `provider_type` | provider_type | NOT NULL |
| `name` | text | NOT NULL, nonblank |
| `normalized_name` | text | GENERATED ALWAYS AS `medsupply_canon(name)` STORED |
| `description`, `image_url`, `contact_person` | text | NULL |
| `phone` | text | NOT NULL, nonblank |
| `email` | citext | NULL |
| `rating` | numeric(2,1) | NULL, Store only, `0 <= rating <= 5` |
| `minimum_order_value` | numeric(12,2) | NOT NULL DEFAULT 0, `>= 0`, both types |
| `certification` | text | NULL, Manufacturer only |
| `status` | provider_status | NOT NULL DEFAULT `active` |
| `deleted_at` | timestamptz | NULL |
| `created_by`, `updated_by` | uuid | NULL, FK -> `profiles(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

Constraints:
- `provider_store_fields`: `provider_type = 'store' OR rating IS NULL`.
- `provider_manufacturer_fields`: `provider_type = 'manufacturer' OR certification IS NULL`.
- `provider_deleted_inactive`: `deleted_at IS NULL OR status = 'inactive'`.
- Unique partial index `(provider_type, normalized_name) WHERE deleted_at IS NULL` (P-B6).
- Triggers: `AFTER UPDATE OF status, deleted_at` offer cascade (Section 6); `BEFORE UPDATE` forbids changing `id`, `provider_type`, `created_at`, `created_by`; delete/truncate blocked.

Indexes: the unique index above; `(provider_type, status) WHERE deleted_at IS NULL`; `(created_by)`, `(updated_by)`.

### 4.3 `products`

| Column | Type | Constraints |
|---|---|---|
| `id` | uuid | PK |
| `name`, `strength`, `package_size` | text | NOT NULL, nonblank |
| `arabic_name`, `description`, `dosage`, `uses`, `barcode`, `source_id`, `source_slug`, `certification` | text | NULL |
| `active_ingredient_ids` | uuid[] | NOT NULL DEFAULT `'{}'` |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

- **No `is_active` column.**
- Unique expression index `products_identity_canonical_idx` on `(medsupply_canon(name), medsupply_canon(strength), medsupply_canon(package_size))` (T3). The raw-column `UNIQUE` is replaced by this index; stored values are unchanged.
- `BEFORE INSERT OR UPDATE OF active_ingredient_ids` trigger: the array may not contain NULLs or duplicates, and every element must exist in `active_ingredients`. It takes `FOR KEY SHARE` locks on the referenced rows so a referenced ingredient cannot be deleted mid-transaction.
- Delete/truncate blocked by trigger; no DELETE privilege.
- Indexes: the canonical unique index; GIN on `active_ingredient_ids`.
- Not decided yet and deferred to the import phase: uniqueness of `source_id`/`source_slug`/`barcode`.

### 4.4 `active_ingredients`

| Column | Type | Constraints |
|---|---|---|
| `id` | uuid | PK |
| `name` | text | NOT NULL, nonblank |
| `normalized_name` | text | NOT NULL, UNIQUE, GENERATED ALWAYS AS `medsupply_canon(name)` STORED |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

- **No `is_active` column.** `id` immutable (trigger). Delete/truncate blocked by trigger (and a reference check as a second barrier: delete raises if any product's array contains the id, using the GIN index).

### 4.5 `provider_delivery_areas`

| Column | Type | Constraints |
|---|---|---|
| `provider_id` | uuid | NOT NULL, FK -> `providers(id)` |
| `governorate_id` | text | NOT NULL, FK -> `egypt_governorates(id)` |
| `city_id` | text | NULL, FK -> `egypt_cities(id)` |
| `area_id` | text | NULL, FK -> `egypt_areas(id)` |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

- **No `is_active`, no surrogate id.**
- `CHECK (city_id IS NOT NULL OR area_id IS NULL)`.
- Uniqueness (T4): `UNIQUE NULLS NOT DISTINCT (provider_id, governorate_id, city_id, area_id)`. This needs PostgreSQL 15+. I cannot query the hosted server version; the migration begins with a guard that aborts if `server_version_num < 150000`. If the project is older, the equivalent is a unique index on `(provider_id, governorate_id, coalesce(city_id, ''), coalesce(area_id, ''))`, which I will use instead (see Q14).
- **Validation trigger** `BEFORE INSERT` (updates are rejected entirely; changes are delete + recreate, P-D4):
  1. City belongs to governorate (`egypt_cities.governorate_id = NEW.governorate_id`); area belongs to city (`egypt_areas.city_id = NEW.city_id`); referenced geography rows are active (T2; read by a definer function, geography tables are not touched).
  2. Takes `pg_advisory_xact_lock` keyed on `provider_id`, so concurrent inserts for one provider serialize even without the RPC's provider row lock.
  3. Non-overlap (P-D5), evaluated against existing rows of the same provider:

| New row level | Rejected when an existing row has |
|---|---|
| Governorate | the same governorate (any level) |
| City | the same governorate at governorate level, or the same city (city level or any area inside it) |
| Area | the same governorate at governorate level, or the same city at city level, or the same area |

  Order of insertion in a bulk replacement does not matter, because every insertion is checked against all existing rows (governorate inserted after an area in it is rejected by the first row).
- Provider must exist and not be deleted at insert time (P-D3).
- Indexes: the unique index (prefix `provider_id`); `(governorate_id, city_id, area_id)` for eligibility lookup; FK support on `city_id` and `area_id`.
- Delete privilege is **not** granted to application roles; deletion happens only inside `replace_provider_delivery_areas` (definer). There is no delete-blocking trigger on this table.

### 4.6 `product_offers`

| Column | Type | Constraints |
|---|---|---|
| `provider_id` | uuid | PK part, FK -> `providers(id)` |
| `product_id` | uuid | PK part, FK -> `products(id)` |
| `consumer_price` | numeric(12,2) | NOT NULL, `>= 0` |
| `discount_percentage` | numeric(5,2) | NOT NULL, `0..100` |
| `pharmacist_price` | numeric(12,2) | GENERATED ALWAYS AS `round(consumer_price * (100 - discount_percentage) / 100, 2)` STORED |
| `stock_quantity` | integer | NOT NULL DEFAULT 0, `>= 0` |
| `is_available` | boolean | NOT NULL DEFAULT true (see Q2) |
| `deleted_at` | timestamptz | NULL |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

- No offer activation-status column and no independent id. PK `(provider_id, product_id)`.
- `CHECK (deleted_at IS NULL OR is_available = false)`.
- Rounding: exact `numeric` arithmetic; `round(numeric, 2)` is half-up for these non-negative values.
- Trigger `BEFORE INSERT OR UPDATE`:
  - `is_available = true` requires the provider to be `active` and not deleted. This is what guarantees an offer is never exposed while its provider is inactive or deleted.
  - `deleted_at` is one-way: once set, it cannot be cleared (no restoration, P-E5). A removed offer may only have `stock_quantity` and `updated_at` changed (needed so stock restoration still works for removed offers); price, discount, and availability are frozen.
  - Setting `deleted_at` is rejected while any `order_items` row for this offer belongs to an order in `pending` or `confirmed` status (P-E6).
- Delete/truncate blocked by trigger and by the composite FK from `order_items`.
- Indexes: PK; `(product_id)`; partial `(provider_id) WHERE deleted_at IS NULL AND is_available`.

### 4.7 `orders`

| Column | Type | Constraints |
|---|---|---|
| `id` | uuid | PK |
| `pharmacist_id` | uuid | NOT NULL, FK -> `profiles(id)` |
| `status` | order_status | NOT NULL DEFAULT `pending` |
| `subtotal` | numeric(12,2) | NOT NULL, `>= 0` |
| `total` | numeric(12,2) | NOT NULL, `CHECK (total = subtotal)` (T6) |
| `notes` | text | NULL |
| `rejection_reason` | text | NULL |
| `stock_deducted_at` | timestamptz | NOT NULL |
| `stock_restored_at` | timestamptz | NULL |
| `confirmed_at`, `rejected_at`, `cancelled_at`, `completed_at` | timestamptz | NULL |
| `created_at`, `updated_at` | timestamptz | NOT NULL DEFAULT `now()` |

Status/metadata CHECK:

| Status | Required timestamps | Must be NULL |
|---|---|---|
| `pending` | none | `confirmed_at`, `rejected_at`, `cancelled_at`, `completed_at`, `stock_restored_at`, `rejection_reason` |
| `confirmed` | `confirmed_at` | `rejected_at`, `cancelled_at`, `completed_at`, `stock_restored_at`, `rejection_reason` |
| `completed` | `confirmed_at`, `completed_at` | `rejected_at`, `cancelled_at`, `stock_restored_at`, `rejection_reason` |
| `rejected` | `rejected_at`, `stock_restored_at`, nonblank `rejection_reason` | `confirmed_at`, `cancelled_at`, `completed_at` |
| `cancelled` | `cancelled_at`, `stock_restored_at` | `confirmed_at`, `rejected_at`, `completed_at`, `rejection_reason` |

Triggers:
- **Immutability + transition guard** (`BEFORE UPDATE`, applies to every role, including definer RPCs): `pharmacist_id`, `subtotal`, `total`, `notes`, `stock_deducted_at`, `created_at` can never change. `status` may change only along `pending->confirmed`, `pending->rejected`, `pending->cancelled`, `confirmed->completed`. `stock_restored_at` may only change from NULL to non-NULL, and only together with a transition to `rejected` or `cancelled`. `rejection_reason`, the transition timestamps, and `updated_at` may only be set as part of their transition. A rejection with a NULL or blank reason is rejected both by CHECK and by this trigger.
- **Deferred constraint trigger** (T7): `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` on `orders` (insert) and on `order_items` (insert): at commit, `subtotal = (SELECT sum(line_total) FROM order_items WHERE order_id = ...)` and at least one item exists.
- Delete/truncate blocked.

Indexes: `(pharmacist_id, created_at DESC)`; `(status, created_at DESC)`.

### 4.8 `order_items`

| Column | Type | Constraints |
|---|---|---|
| `order_id` | uuid | PK part, FK -> `orders(id)` |
| `provider_id`, `product_id` | uuid | PK parts |
| `quantity` | integer | NOT NULL, `> 0` |
| `product_name_snapshot`, `provider_name_snapshot` | text | NOT NULL |
| `strength_snapshot`, `dosage_snapshot`, `package_size_snapshot` | text | NULL |
| `consumer_price_snapshot` | numeric(12,2) | NOT NULL, `>= 0` |
| `discount_percentage_snapshot` | numeric(5,2) | NOT NULL, `0..100` |
| `pharmacist_price_snapshot` | numeric(12,2) | NOT NULL, `>= 0` |
| `line_total` | numeric(12,2) | NOT NULL |
| `created_at` | timestamptz | NOT NULL DEFAULT `now()` |

- PK `(order_id, provider_id, product_id)`; composite FK `(provider_id, product_id) -> product_offers(provider_id, product_id)` with `RESTRICT`/`RESTRICT`.
- CHECKs: `pharmacist_price_snapshot = round(consumer_price_snapshot * (100 - discount_percentage_snapshot) / 100, 2)`; `line_total = quantity * pharmacist_price_snapshot`.
- Immutable: `BEFORE UPDATE`/`DELETE`/`TRUNCATE` always raise. Rows are only inserted inside `create_order`, and inserts are accepted only while the parent order is `pending` and was created in the same transaction (`orders.stock_deducted_at = now()`, since `now()` is constant within a transaction).
- Indexes: PK; `(provider_id, product_id)` (composite FK and provider grouping).
- Provider grouping is derived by `GROUP BY provider_id`; there is no group table.

## 5. Deletion and lifecycle matrix

| Entity | Lifecycle | Physical delete |
|---|---|---|
| Pharmacist profile | `pending -> approved/rejected`, `approved <-> inactive`; `rejected` terminal | blocked (trigger; no privilege) |
| Admin profile | operator-managed, `account_status` NULL | blocked |
| Provider | active <-> inactive; soft-delete (`deleted_at`) and restore (stays inactive) | blocked |
| Product, Ingredient | no status, no application writes | blocked |
| Coverage | delete + recreate, only via `replace_provider_delivery_areas` | only by that RPC |
| Offer | create, edit, remove (`deleted_at`, one-way) | blocked (trigger + order-item FK) |
| Order | status transitions only | blocked |
| Order item | immutable | blocked |

## 6. Provider/offer consistency design

| Provider event | Effect on offers | Enforced by |
|---|---|---|
| Deactivate (`active -> inactive`) | every non-removed offer gets `is_available = false` in the same transaction | `AFTER UPDATE OF status, deleted_at` trigger on `providers` (so it also holds if the table is ever written directly) |
| Activate (`inactive -> active`, not deleted) | offers are **not** automatically re-enabled (no stored memory of prior state); Admin re-enables explicitly (Q3) | offers trigger forbids `is_available = true` while the provider is inactive |
| Soft-delete | status becomes `inactive`, `deleted_at` set, every non-removed offer gets `deleted_at = now()`, `is_available = false`. Blocked if any such offer is referenced by a `pending` or `confirmed` order (Q4) | same provider trigger + the offer-removal trigger |
| Restore | `deleted_at` cleared; provider remains `inactive`; offers stay removed | `restore_provider` RPC; fails if the name collides with an existing non-deleted provider of the same type |

Result: an offer is visible to a Pharmacist only if the offer is `is_available`, not removed, its provider is `active`, not deleted, covers the Pharmacist's area, and the product exists. Two independent layers enforce it: the data triggers and the read RPC predicates.

## 7. Row-level security, grants, and geographic policies

Global: `anon` has no privileges on any new table or function. `authenticated` has **no** `INSERT`, `UPDATE`, `DELETE`, or `TRUNCATE` on any new table. All writes go through RPCs.

| Table | `authenticated` privilege | RLS policy |
|---|---|---|
| `profiles` | SELECT | own row (`id = auth.uid()`) or `is_admin()` |
| `providers`, `product_offers`, `provider_delivery_areas`, `products`, `active_ingredients` | SELECT | `is_admin()` only (Pharmacists see these only via RPCs) |
| `orders` | SELECT | `pharmacist_id = auth.uid()` or `is_admin()` |
| `order_items` | SELECT | parent order owned by caller, or `is_admin()` |

No INSERT/UPDATE/DELETE policies exist anywhere.

**Geographic tables (T10).** For each of the three tables the migration: enables RLS if not already enabled (a table flag, not a definition change); drops every existing policy on it via `pg_policies`; revokes `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` (and `REFERENCES` from the application roles); and creates one SELECT policy for active rows only. Writes remain possible for the server-only service role (the seed script). Which roles get SELECT, in particular `anon`, needs your answer (Q5). The migration also verifies the `is_active` column exists, because I cannot re-inspect the live table.

**Storage (T8).** The migration idempotently creates the private bucket `pharmacy-registration-images` (limits per Q10) and three `storage.objects` policies for `authenticated`, scoped by `bucket_id` and by the first folder segment being the caller's uuid: INSERT own folder, SELECT own folder or `is_admin()`, DELETE own folder. No UPDATE policy (uploads do not use upsert). Policies for other buckets are never touched.

## 8. RPCs (all `SECURITY DEFINER`, `search_path = ''`, schema-qualified, actor from `auth.uid()`, `REVOKE ALL` from `PUBLIC`/`anon`, `EXECUTE` to `authenticated`, role and status re-validated inside)

| RPC | Caller | Checks and behavior |
|---|---|---|
| Registration trigger on `auth.users` (not callable) | Auth service | Always creates `role = pharmacist`, `status = pending`. Requires `full_name`, `phone`, `pharmacy_name`, `pharmacy_address`, and an active `area_id` in `raw_user_meta_data`; ignores any role/status in metadata; execute only for `supabase_auth_admin`. Failure rolls the signup back. |
| `update_my_profile(jsonb)` | Pharmacist (pending or approved, Q7) | Whitelist `full_name`, `phone`, `pharmacy_name`, `pharmacy_address`, `pharmacy_image_urls`, `area_id`; unknown keys rejected; required fields stay nonblank; `area_id` must be an active area. No Admin review (P-A2). |
| `admin_update_pharmacist_profile(uuid, jsonb)` | Admin | Same whitelist on a Pharmacist target; cannot change role, email, status. |
| `approve_pharmacist(uuid)`, `reject_pharmacist(uuid, text)`, `deactivate_pharmacist(uuid)`, `reactivate_pharmacist(uuid)` | Admin | Target is a Pharmacist, row locked, legal transition only; rejection reason required; actor/time recorded (Q8). |
| `create_provider(jsonb)`, `update_provider(uuid, jsonb)` | Admin | Strict key whitelist, type-specific fields, `minimum_order_value >= 0`; stamps `created_by`/`updated_by`; deleted providers not editable. |
| `activate_provider(uuid)`, `deactivate_provider(uuid)`, `soft_delete_provider(uuid)`, `restore_provider(uuid)` | Admin | Lock provider row; behavior per Section 6. |
| `replace_provider_delivery_areas(uuid, jsonb)` | Admin | Locks provider; not allowed when deleted; deletes all current rows and inserts the new set; the validation trigger enforces hierarchy and non-overlap; any failure rolls back the whole replacement. An empty array clears coverage (Q16). |
| `create_offer(jsonb)`, `update_offer_pricing(uuid, uuid, numeric, numeric)`, `set_offer_stock(uuid, uuid, int)`, `set_offer_availability(uuid, uuid, bool)`, `remove_offer(uuid, uuid)` | Admin | Lock the offer; product must exist; provider not deleted; `set_offer_stock` sets the **absolute** quantity (P-E4) and rejects negatives; removed offers cannot be edited; `remove_offer` blocked by pending/confirmed orders. Re-creating a removed offer is Q1. |
| `create_order(jsonb)` | approved Pharmacist with area | One transaction. (1) Verify caller and area. (2) Parse items; merge duplicate (provider, product) lines; quantities positive integers. (3) `SELECT ... FOR UPDATE` offers ordered by `(provider_id, product_id)`. (4) For each: offer exists, not removed, `is_available`, provider active and not deleted, provider covers the Pharmacist's area/city/governorate, product exists, stock sufficient. (5) Deduct stock. (6) Check per-provider subtotal against that provider's `minimum_order_value` (0 = no restriction, P-E7). (7) Insert order (`pending`, `stock_deducted_at = now()`) and items with snapshots, compute `subtotal = total`. Any failure rolls everything back. |
| `confirm_order(uuid)`, `complete_order(uuid)` | Admin | Lock order; legal transition only; no stock change. |
| `reject_order(uuid, text)` | Admin | Lock order; require `pending`, `stock_deducted_at` set, `stock_restored_at` NULL, nonblank reason; restore each item's quantity to its offer row (works for removed offers); set `stock_restored_at`, `rejected_at`, reason, status. |
| `cancel_order(uuid)` | Owning Pharmacist (approved, Q13) | Same restoration path; status `cancelled`. |
| `list_eligible_providers()`, `list_eligible_offers(...)` | approved Pharmacist | Return only safe columns (no `created_by`, no coverage). Predicates as in Section 6, using the caller's `area_id` (P-B1, P-B2, P-D6, P-E1, P-E2). Catalog data reaches Pharmacists only through the offers result. |
| `admin_list_orders_by_provider(...)`, `admin_list_orders_by_pharmacist(...)` | Admin | Two read-only groupings of the same `orders`/`order_items` rows (an order with several providers appears under each provider; this is presentation only). Provider grouping uses `order_items.provider_id`; each group shows its provider-level subtotal (sum of `line_total`). Status changes apply to the whole order through the RPCs above. |

**Exactly-once stock restoration.** The only code that adds stock back is the shared restoration routine called by `reject_order` and `cancel_order`. It requires the order row locked, `status = pending`, `stock_deducted_at IS NOT NULL`, and `stock_restored_at IS NULL`, and it sets `stock_restored_at` and the terminal status in the same transaction. A retry or concurrent call blocks on the lock and then fails the `pending` check. The order trigger additionally forbids resetting `stock_restored_at` or leaving a terminal status, so no path can restore twice.

## 9. Migration layout (after approval)

1. `..._preflight_enums_helpers.sql`: preflight guards (PG version, geographic tables and `text` ids, absence of new objects), `citext`, enums, helper and guard functions.
2. `..._geography_access.sql`: geographic policies and grants only (T10).
3. `..._identity.sql`: `profiles`, registration trigger, profile RPCs, storage bucket and policies.
4. `..._providers_and_coverage.sql`: `providers`, `provider_delivery_areas`, validation triggers, provider RPCs.
5. `..._catalog.sql`: `active_ingredients`, `products`, validation triggers (no import objects).
6. `..._offers.sql`: `product_offers`, offer triggers, offer RPCs.
7. `..._orders.sql`: `orders`, `order_items`, triggers, order RPCs, admin read RPCs.
8. `..._privileges_and_verification.sql`: RLS enable, grants, final self-checks that abort on any anomaly.

No `DROP`, no data load, and no hosted execution.

## 10. First Admin provisioning

1. Apply the approved migrations and run the geography seeder if the data is not already present.
2. Create the Auth user in the Dashboard or with the server-side Auth Admin API. The registration trigger creates a `pending` Pharmacist profile because the role never comes from client data.
3. From an operator SQL session (login role `postgres`), promote that exact uuid in a single statement setting `role = 'admin'`, `account_status = NULL`, and clearing `area_id`, `pharmacy_*`, and approval/rejection columns (the `profiles_admin_clean` check enforces this).
4. The role-immutability guard allows a role change only when `session_user` is an operator login (`postgres`/`supabase_admin`). Calls through the API run as `authenticator` (even inside definer functions, since `session_user` is the login role), so no client request or RPC can change a role.
5. Admin registration is never exposed through public signup. See Q6.

## 11. Open questions (please reply with an id and choice, or "accept all recommendations")

Items 1-4 are conflicts between your decisions that must be resolved.

| Id | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | **Removed offer vs primary key.** The offer PK is `(provider_id, product_id)`, a removed offer keeps its row, and removed offers can never be restored. Can the same provider ever list the same product again? | (A) Never (permanent); (B) `create_offer` on a removed row reuses that row with fresh price/stock and clears `deleted_at` (effectively a restore, and breaks "permanently unavailable"); (C) add a surrogate offer id (you excluded this) | **A** is literal compliance, but it also means a soft-deleted provider's products can never be re-listed after restoring that provider; confirm you accept that. If not, B is the least invasive. |
| Q2 | Offers have "no activation-status column", but provider deactivation must make offers "unavailable", and the original specification has `is_available`. | (A) Keep `is_available` as the availability flag (not a lifecycle status); (B) no column; unavailability only derived from provider state | **A** (needed to make deactivation "automatic" and to let Admin pause one offer) |
| Q3 | When a deactivated provider is activated again: | (A) offers stay unavailable until Admin enables each; (B) bulk re-enable all non-removed offers (cannot know which were off before) | **A** |
| Q4 | Provider soft-delete removes all its offers, but removing an offer is blocked while pending/confirmed orders reference it. | (A) Block provider soft-delete until those orders finish; (B) allow it despite the rule | **A** |
| Q5 | Registration needs the area picker **before** login. Who may read active geography? Also confirm enabling RLS on those tables is acceptable. | (A) `anon` and `authenticated`, active rows only; (B) `authenticated` only (registration screen would then need another source) | **A**, since geography is public reference data and anon is only denied on the new tables |
| Q6 | First Admin mechanism. | (A) Operator SQL promotion as in Section 10; (B) Auth Admin API with server-controlled `app_metadata`; (C) one-time operator-only function | **A** |
| Q7 | Which Pharmacist statuses may edit their own profile? | (A) pending and approved; (B) all; (C) approved only | **A** |
| Q8 | On reactivation: | (A) keep the original approval metadata unchanged; (B) overwrite `approved_by/at` with the reactivating Admin | **A** (reactivation and deactivation actors are then not recorded, same as other accepted audit gaps) |
| Q9 | `profiles.email` is a copy of the Auth email. Sync when the Auth email changes? | (A) `AFTER UPDATE OF email ON auth.users` sync trigger; (B) no sync (can drift) | **A** |
| Q10 | Storage bucket settings. | Private, 5 MB per file, `image/jpeg`, `image/png`, `image/webp`; owner may delete own objects | Accept |
| Q11 | Pharmacist offer results: expose exact `stock_quantity`? Show offers with stock 0? | exact stock / capped flag; hide / show zero stock | Exact stock; hide zero-stock offers |
| Q12 | Enum labels: lowercase (`pending`, `confirmed`, ...) vs uppercase as written in your list. | lowercase / uppercase | lowercase |
| Q13 | Inactive or rejected Pharmacists: read their own order history? Cancel their own pending orders? | read: yes/no; cancel: approved only / any | read yes; cancel approved only (Admin can reject otherwise) |
| Q14 | PostgreSQL version of the hosted project (I cannot query it). Run `show server_version_num;`. | >= 150000: `NULLS NOT DISTINCT`; otherwise coalesce-based unique index | Confirm the value |
| Q15 | Minimum order value is compared with the sum of that provider's `line_total` (pharmacist prices) inside the order. | confirm / consumer price | confirm |
| Q16 | May Admin set a provider's coverage to empty, and may an active provider have no coverage (serves nobody)? | yes / no | yes |
| Q17 | Double-submit protection (idempotency key) is not in the schema; two identical submissions create two orders and deduct twice. | defer / add a client request key column | defer |

## 12. Consistency review

| # | Requirement | Result |
|---|---|---|
| 1 | Provider deactivation/deletion and offer availability consistent | Cascade lives in a table trigger on `providers`; offers trigger forbids availability under an inactive/deleted provider; read RPCs re-check. Open: Q3, Q4. |
| 2 | Offers have no activation status; no restoration | No lifecycle status; `deleted_at` is one-way by trigger; `is_available` is an availability flag (Q2). Open: Q1. |
| 3 | No active status on products/ingredients | No `is_active` columns; no RPC exists to change them. |
| 4 | Coverage has no active status; no overlap | No `is_active`; overlap trigger with provider-scoped locking; `NULLS NOT DISTINCT` uniqueness as backstop. |
| 5 | Area change needs no review | `update_my_profile` updates `area_id` directly; no status change. |
| 6 | Absolute stock | `set_offer_stock(provider, product, quantity)` assigns the value. |
| 7 | Exactly-once restoration | `stock_restored_at` + `pending` check + row lock + terminal statuses + trigger. |
| 8 | Orders/items immutable | Column-level guard on `orders`, always-reject triggers on `order_items`, deferred subtotal check. |
| 9 | Mandatory rejection reason | CHECK, order trigger, and RPC validation. |
| 10 | Admin grouping without model change | Two read RPCs over the same tables; no group table. |
| 11 | Admin has no status | `account_status` NULL and approval/rejection columns NULL by CHECK. |
| 12 | Geography untouched | No DDL on tables, no DML; only policies/grants/RLS flag (T10, Q5). |

## 13. Remaining limitations

- Neither the live PostgreSQL version nor the live policies/grants on the geographic tables can be verified from the repository; the migrations contain guards instead of assumptions.
- No catalog write path exists after this phase: `products` and `active_ingredients` can be filled only by the table owner or the service role until the import phase is designed.
- Absolute stock updates can overwrite the effect of concurrent orders (last write wins, taken under the offer row lock). There is no stock ledger, so manual changes are untraceable.
- No audit trail for reactivations, deactivations, or Admin order decisions beyond timestamps and the rejection metadata you specified (order confirmations and rejections do not record the acting Admin).
- A table owner or superuser session can bypass triggers and privileges; the protections target application roles.

**No migration will be written until you answer Section 11 and approve this revision.**
