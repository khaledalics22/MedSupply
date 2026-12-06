# MedSupply Location-Based Delivery Filtering Investigation

## Scope

This report proposes the simplest Egyptian Governorate → City/District → Area/Neighborhood implementation for location-based delivery filtering. No implementation or database changes were made.

## 1. Proposed database tables and relationships

### Location hierarchy

```text
egypt_governorates
    1──∞ egypt_cities
              1──∞ egypt_areas
```

#### `egypt_governorates`

- `id uuid primary key`
- `code text unique`
- `name_ar text`
- `name_en text`
- `is_active boolean`

#### `egypt_cities`

- `id uuid primary key`
- `governorate_id uuid not null` → `egypt_governorates.id`
- `code text unique`
- `name_ar text`
- `name_en text`
- `is_active boolean`
- Unique constraint on `(governorate_id, code)`

#### `egypt_areas`

- `id uuid primary key`
- `city_id uuid not null` → `egypt_cities.id`
- `code text unique`
- `name_ar text`
- `name_en text`
- `is_active boolean`
- Unique constraint on `(city_id, code)`

### Pharmacist location

Add the following column to `profiles`:

- `area_id uuid` → `egypt_areas.id`

Each Pharmacist profile should have exactly one selected area. Existing role consistency can be extended so:

- Admin: `area_id is null`
- Pharmacist: `area_id is not null`

### Provider delivery areas

#### `store_delivery_areas`

- `store_id uuid` → `stores.id`
- `area_id uuid` → `egypt_areas.id`
- Composite primary key `(store_id, area_id)`

#### `manufacturer_delivery_areas`

- `manufacturer_id uuid` → `manufacturers.id`
- `area_id uuid` → `egypt_areas.id`
- Composite primary key `(manufacturer_id, area_id)`

A provider can serve multiple areas. Store and Manufacturer catalogs remain independent through their existing `store_id` and `manufacturer_id` ownership fields.

### Filtering relationship

```text
profiles.area_id
  → egypt_areas
  → store_delivery_areas.store_id
  → provider_products.store_id

profiles.area_id
  → egypt_areas
  → manufacturer_delivery_areas.manufacturer_id
  → provider_products.manufacturer_id
```

Existing free-text fields such as `stores.address`, `manufacturers.address`, `manufacturers.location`, and `profiles.pharmacy_address` should remain display fields and should not be used as location hierarchy identifiers.

## 2. Required model changes

### `auth.ts`

- Add `areaId?: string` to `User`.
- Add `areaId: string` to `RegistrationInput`.
- Add `areaId?: string` to `ProfileUpdateInput`.

### `auth_service.ts`

- Select `area_id` in profile queries.
- Map `area_id` into `User.areaId`.
- Include `area_id` when creating Pharmacist registrations.
- Include `area_id` in safe Pharmacist profile updates.

### `data_types.ts`

- Add `deliveryAreaIds: string[]` to the `Store` and `Factory`/Manufacturer models.
- Add `deliveryAreaIds: string[]` to `StoreInput` and `ManufacturerInput`.

### `supabase_database.ts`

- Map delivery area IDs for Stores and Manufacturers.
- Read and write the `store_delivery_areas` and `manufacturer_delivery_areas` join tables.
- Load the current Pharmacist area ID.
- Load matching Store and Manufacturer IDs for that area.
- Filter `provider_products` to matching `store_id` or `manufacturer_id` values.
- Apply filtering to available-product, specialty, and search/browse queries.

### `database.ts`

- Add an optional area ID parameter to product-browse operations that need location filtering.
- Keep existing Store and Manufacturer catalog methods separate.

### `ioc_container.ts`

- Forward area-aware database parameters only where product browsing signatures change.

## 3. Recommended Egyptian location data source

Use official Egyptian administrative hierarchy data from CAPMAS or Egypt’s official open-data portal as the primary source.

The seed dataset should contain:

- Governorate Arabic/English names
- City/district Arabic/English names
- Area/neighborhood Arabic/English names
- Stable source identifiers or controlled codes

Third-party datasets may be used only as supplemental sources, with names and hierarchy cross-checked against the official hierarchy.

No GPS coordinates or distance calculations are needed.

## 4. Files needing modification

### Database

- Add one migration under `MedSupply/supabase/migrations/` for the three location tables, `profiles.area_id`, provider delivery-area join tables, indexes, constraints, and RLS policies.

### Auth and profile models

- `src/app/models/auth.ts`
- `src/app/models/auth_service.ts`
- `src/app/state/auth_state.tsx` only if area state must remain immediately available in the app context
- `src/app/layouts/auth_layout/index.tsx`
- `src/app/layouts/profile_layout/index.tsx`

### Provider models and Admin forms

- `src/app/models/data_types.ts`
- `src/app/models/supabase_database.ts`
- `src/app/models/database.ts`
- `src/app/models/ioc_container.ts`
- `src/app/layouts/store_form_layout/index.tsx`
- `src/app/layouts/manufacturer_form_layout/index.tsx`

### Pharmacist product browsing

- `src/app/layouts/search_layout/index.tsx`
- `src/app/layouts/best_prices_layout/index.tsx`
- `src/app/layouts/beauty_products_layout/index.tsx`
- `src/app/layouts/specialty_detail_layout/index.tsx`
- Store and Manufacturer detail layouts only if they also need provider-area enforcement or location display changes

## Implementation status

- Migration: `supabase/migrations/202612060001_location_delivery_foundation.sql`
- Reproducible seed: `scripts/seed-egypt-location-data.js`
- Seed command: `npm run seed-egypt-locations`
- The seed requires `SUPABASE_SERVICE_ROLE_KEY` and uses `SUPABASE_URL` when provided.
- The seed downloads the actual Level 1, 2, and 3 JSON files from the Open Admin Data repository and validates record counts and parent relationships.
- Database seeding was not performed because no service-role credential was available in the implementation session.

## Minimal implementation notes

- Four production tables are needed: three hierarchy tables and one provider-area mechanism per provider type.
- Only `profiles.area_id` is needed for the one-area Pharmacist requirement.
- No changes are required to `provider_products`, Store/Manufacturer ownership, GPS fields, or catalog separation.
- Existing records may be replaced or left without locations; no migration-preservation logic is required.
- i18n, existing migrations, and unrelated UI behavior should remain unchanged until implementation approval.
