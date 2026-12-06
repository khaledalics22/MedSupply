const { createClient } = require('@supabase/supabase-js');

const BASE_URL = 'https://raw.githubusercontent.com/open-admin-data/egypt-administrative-divisions/master/data';
const SOURCE_URL = 'https://github.com/open-admin-data/egypt-administrative-divisions';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://hrebuxetwdknhvbrohla.supabase.co';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function sourceRecord(record) {
  return {
    id: record.id,
    name_ar: record.name?.local ?? '',
    name_en: record.name?.en ?? '',
    name_slug: record.name?.slug ?? '',
  };
}

async function fetchJson(fileName) {
  const response = await fetch(`${BASE_URL}/${fileName}`);
  if (!response.ok) {
    throw new Error(`Unable to download ${fileName}: HTTP ${response.status}`);
  }
  return response.json();
}

async function upsertBatch(client, table, records, batchSize = 500) {
  for (let index = 0; index < records.length; index += batchSize) {
    const batch = records.slice(index, index + batchSize);
    const { error } = await client.from(table).upsert(batch, { onConflict: 'id' });
    if (error) throw new Error(`${table} upsert failed: ${error.message}`);
  }
}

async function main() {
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for reproducible location seeding. It is never embedded in app client code.');
  }

  const [governorates, cities, areas] = await Promise.all([
    fetchJson('all-governorate.json'),
    fetchJson('all-district.json'),
    fetchJson('all-shiyakha.json'),
  ]);

  if (governorates.length !== 27) throw new Error(`Expected 27 governorates, received ${governorates.length}`);
  if (cities.length !== 365) throw new Error(`Expected 365 districts/cities, received ${cities.length}`);
  if (areas.length !== 5716) throw new Error(`Expected 5716 shiyakhas/areas, received ${areas.length}`);

  const governorateRows = governorates.map((record) => {
    if (record.level !== 1 || record.parent !== null) throw new Error(`Invalid governorate record: ${record.id}`);
    return { ...sourceRecord(record), source_url: SOURCE_URL, license_name: 'CC-BY-4.0', is_active: true };
  });

  const cityRows = cities.map((record) => {
    const governorateId = record.parent?.id;
    if (record.level !== 2 || !governorateId) throw new Error(`Invalid district/city record: ${record.id}`);
    return {
      ...sourceRecord(record),
      governorate_id: governorateId,
      source_url: SOURCE_URL,
      license_name: 'CC-BY-4.0',
      is_active: true,
    };
  });

  const areaRows = areas.map((record) => {
    const cityId = record.parent?.id;
    if (record.level !== 3 || !cityId) throw new Error(`Invalid shiyakha/area record: ${record.id}`);
    return {
      ...sourceRecord(record),
      city_id: cityId,
      source_url: SOURCE_URL,
      license_name: 'CC-BY-4.0',
      is_active: true,
    };
  });

  const governorateIds = new Set(governorateRows.map((row) => row.id));
  for (const row of cityRows) {
    if (!governorateIds.has(row.governorate_id)) throw new Error(`City ${row.id} references missing governorate ${row.governorate_id}`);
  }
  const cityIds = new Set(cityRows.map((row) => row.id));
  for (const row of areaRows) {
    if (!cityIds.has(row.city_id)) throw new Error(`Area ${row.id} references missing city/district ${row.city_id}`);
  }

  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await upsertBatch(client, 'egypt_governorates', governorateRows);
  await upsertBatch(client, 'egypt_cities', cityRows);
  await upsertBatch(client, 'egypt_areas', areaRows);

  console.log(`Imported ${governorateRows.length} governorates, ${cityRows.length} cities/districts, and ${areaRows.length} areas/shiyakhas.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
