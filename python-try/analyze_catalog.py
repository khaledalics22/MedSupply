
import pandas as pd
import re
import json
import uuid
import unicodedata

from pathlib import Path
from datetime import datetime, timezone


# ============================================================
# CONFIGURATION
# ============================================================

CSV_FILE = "eg_drugs.csv"
OUTPUT_DIR = Path("catalog_import")

OUTPUT_DIR.mkdir(exist_ok=True)


# ============================================================
# GENERAL HELPERS
# ============================================================

def has_value(value):
    return (
        value is not None
        and not pd.isna(value)
        and str(value).strip() != ""
    )


def normalize(value):
    """
    General normalization for product identity and comparisons.
    """

    if not has_value(value):
        return ""

    value = str(value).strip().lower()
    return re.sub(r"\s+", " ", value)


def medsupply_canon(value):
    """
    Matches PostgreSQL:

    lower(
        btrim(
            regexp_replace(
                normalize(p_value, NFKC),
                '\\s+',
                ' ',
                'g'
            )
        )
    )
    """

    if not has_value(value):
        return ""

    value = unicodedata.normalize("NFKC", str(value))
    value = re.sub(r"\s+", " ", value)

    return value.strip().lower()


def clean_value(value):
    if not has_value(value):
        return None

    return str(value).strip()


def new_uuid():
    return str(uuid.uuid4())


# ============================================================
# REPRESENTATIVE RECORD SELECTION
# ============================================================

def representative_score(row):

    # 1. Prefer a valid barcode.
    valid_barcode = (
        has_value(row.get("barcode"))
        and str(row.get("barcode_valid", "")).strip() == "1"
    )

    # 2. Prefer more complete mapped fields.
    mapped_fields = [
        "name",
        "arabic",
        "active",
        "slug",
        "description",
        "uses",
        "extracted_strength",
        "extracted_package_size",
    ]

    completeness = sum(
        has_value(row.get(field))
        for field in mapped_fields
    )

    # 3. Prefer a cleaner slug.
    slug = str(row.get("slug") or "").strip()

    clean_slug = bool(
        slug
        and not slug.startswith("-")
        and not slug.endswith("-")
        and "--" not in slug
    )

    # 4. Lowest source ID wins.
    try:
        source_id = int(row["id"])
    except (ValueError, TypeError):
        source_id = float("inf")

    return (
        int(valid_barcode),
        completeness,
        int(clean_slug),
        -source_id,
    )


# ============================================================
# STRENGTH EXTRACTION
# ============================================================

def _find_strength_match(name):

    if not isinstance(name, str):
        return None

    patterns = [
        # Concentrations: 250mg/5ml, 1g/5ml, etc.
        r'\d+(?:[.,]\d+)?\s*(?:mg|mcg|μg|µg|g|iu|i\.u\.)'
        r'\s*/\s*\d+(?:[.,]\d+)?\s*(?:ml|l|g|mg)',

        # Simple strengths: 500mg, 2.5mg, 100iu, 5%.
        r'\d+(?:[.,]\d+)?\s*(?:mg|mcg|μg|µg|iu|i\.u\.|%)'
    ]

    for pattern in patterns:
        match = re.search(pattern, name, re.IGNORECASE)

        if match:
            return match

    return None


def extract_strength(name):

    match = _find_strength_match(name)

    if not match:
        return None

    return re.sub(
        r'\s+', '', match.group(0)
    ).replace(',', '.')


# ============================================================
# PACKAGE SIZE EXTRACTION
# ============================================================

def extract_package_size(name):

    if not isinstance(name, str):
        return None

    remaining = name

    strength_match = _find_strength_match(name)

    if strength_match:
        remaining = (
            name[:strength_match.start()]
            + " "
            + name[strength_match.end():]
        )

    patterns = [
        # Count + dosage form.
        r'\b\d+\s*'
        r'(?:(?:oral\s+dispersible)\s+)?'
        r'(?:(?:f\.?\s*c\.?)\s*)?'
        r'(?:(?:adult|infantile)\s+)?'
        r'(?:tabs?|tablets?|caps?|capsules?|sachets?|packets?|'
        r'amps?|ampoules?|vials?|films?|supp|suppositories?|'
        r'pcs|pieces|drops?)\b',

        # Package volume or weight.
        r'\b\d+(?:[.,]\d+)?\s*(?:ml|l|gm|g|kg)\b'
    ]

    for pattern in patterns:

        match = re.search(
            pattern,
            remaining,
            re.IGNORECASE
        )

        if match:
            return re.sub(
                r'\s+', ' ', match.group(0)
            ).strip().lower()

    return None


# ============================================================
# ACTIVE INGREDIENTS
# ============================================================

def parse_ingredients(value):

    if not isinstance(value, str) or not value.strip():
        return []

    ingredients = []
    seen = set()

    for ingredient in value.split("+"):

        ingredient = ingredient.strip()

        if not ingredient:
            continue

        canonical = medsupply_canon(ingredient)

        if not canonical or canonical in seen:
            continue

        seen.add(canonical)
        ingredients.append(ingredient)

    return ingredients


# ============================================================
# PRODUCT IDENTITY AND DUPLICATE DETECTION
# ============================================================

def build_local_identity(row):

    name = normalize(row["name"])
    strength = normalize(row["extracted_strength"])
    package_size = normalize(row["extracted_package_size"])

    # Match the behavior of the current PostgreSQL unique index:
    # do not group records if any identity field is missing.
    if not name or not strength or not package_size:
        return ""

    return "|".join([
        name,
        strength,
        package_size
    ])


def build_conflict_signature(row):

    return tuple(
        normalize(row[column])
        for column in [
            "arabic",
            "parsed_ingredients",
            "description",
            "uses"
        ]
    )


# ============================================================
# INGREDIENT CSV GENERATION
# ============================================================

def build_ingredients(ready):

    print("Preparing active ingredients...")

    # Map canonical name -> preferred original display name.
    ingredient_names = {}

    for ingredients in ready["_ingredients"]:

        for ingredient in ingredients:

            canonical = medsupply_canon(ingredient)

            if not canonical:
                continue

            # Keep the first encountered spelling.
            ingredient_names.setdefault(
                canonical,
                ingredient.strip()
            )

    ingredient_ids = {}
    rows = []

    timestamp = datetime.now(timezone.utc).isoformat()

    for canonical in sorted(ingredient_names):

        original_name = ingredient_names[canonical]
        ingredient_id = new_uuid()

        ingredient_ids[canonical] = ingredient_id

        rows.append({
            "id": ingredient_id,
            "name": original_name,
            "created_at": timestamp,
            "updated_at": timestamp,
        })

    ingredients_df = pd.DataFrame(
        rows,
        columns=[
            "id",
            "name",
            "created_at",
            "updated_at"
        ]
    )

    # Validate canonical uniqueness before writing.
    canonical_names = ingredients_df["name"].apply(
        medsupply_canon
    )

    if canonical_names.duplicated().any():
        raise ValueError(
            "Duplicate canonical ingredient names detected."
        )

    ingredients_df.to_csv(
        OUTPUT_DIR / "active_ingredients_import.csv",
        index=False,
        encoding="utf-8-sig"
    )

    print(f"Unique active ingredients: {len(ingredient_ids)}")

    return ingredient_ids, len(ingredient_ids)


# ============================================================
# PRODUCT CSV GENERATION
# ============================================================

def build_products(ready, ingredient_ids):

    print("Preparing products...")

    timestamp = datetime.now(timezone.utc).isoformat()

    rows = []

    for _, row in ready.iterrows():

        ingredients = row["_ingredients"]

        active_ids = []

        for ingredient in ingredients:

            canonical = medsupply_canon(ingredient)

            if canonical in ingredient_ids:
                active_ids.append(ingredient_ids[canonical])

        # PostgreSQL UUID[] CSV representation.
        # Example: {uuid1,uuid2}
        active_ids_array = (
            "{"
            + ",".join(active_ids)
            + "}"
        )

        product = {
            "id": new_uuid(),

            "name": clean_value(row["name"]),

            "strength": clean_value(
                row["extracted_strength"]
            ),

            "package_size": clean_value(
                row["extracted_package_size"]
            ),

            "arabic_name": clean_value(row["arabic"]),

            # Source description is a category, not a description.
            "description": None,

            "dosage": None,

            "uses": clean_value(row["uses"]),

            "barcode": clean_value(row["barcode"]),

            "source_id": clean_value(row["id"]),

            "source_slug": clean_value(row["slug"]),

            "certification": None,

            "active_ingredient_ids": active_ids_array,

            "created_at": timestamp,

            "updated_at": timestamp,

            "category": clean_value(row["description"]),
        }

        rows.append(product)

    products_df = pd.DataFrame(
        rows,
        columns=[
            "id",
            "name",
            "strength",
            "package_size",
            "arabic_name",
            "description",
            "dosage",
            "uses",
            "barcode",
            "source_id",
            "source_slug",
            "certification",
            "active_ingredient_ids",
            "created_at",
            "updated_at",
            "category",
        ]
    )

    products_df.to_csv(
        OUTPUT_DIR / "products_import.csv",
        index=False,
        encoding="utf-8-sig"
    )

    return products_df


# ============================================================
# MAIN
# ============================================================

def main():

    print("Reading source CSV...")

    df = pd.read_csv(
        CSV_FILE,
        dtype=str,
        keep_default_na=False,
        encoding="utf-8-sig"
    )

    required_columns = {
        "id", "name", "arabic", "active", "company",
        "price", "oldprice", "barcode", "barcode_valid",
        "slug", "units", "description", "uses"
    }

    missing = required_columns - set(df.columns)

    if missing:
        raise ValueError(
            f"Missing required columns: {missing}"
        )

    print(f"Source records: {len(df)}")

    # --------------------------------------------------------
    # 1. Extract fields
    # --------------------------------------------------------

    print("Extracting strength and package size...")

    df["extracted_strength"] = df["name"].apply(
        extract_strength
    )

    df["extracted_package_size"] = df["name"].apply(
        extract_package_size
    )

    df["_ingredients"] = df["active"].apply(
        parse_ingredients
    )

    df["parsed_ingredients"] = df["_ingredients"].apply(
        lambda values: json.dumps(
            values,
            ensure_ascii=False
        )
    )

    # --------------------------------------------------------
    # 2. Build identity
    # --------------------------------------------------------

    print("Building product identities...")

    df["local_identity"] = df.apply(
        build_local_identity,
        axis=1
    )

    df["duplicate_type"] = ""

    # --------------------------------------------------------
    # 3. Detect exact and conflicting duplicates
    # --------------------------------------------------------

    exact_groups = []
    conflicting_indices = set()

    duplicate_groups_count = 0

    duplicate_identity_rows = df[
        df["local_identity"] != ""
    ]

    for identity, group in duplicate_identity_rows.groupby(
        "local_identity",
        sort=False
    ):

        if len(group) < 2:
            continue

        duplicate_groups_count += 1

        signatures = group.apply(
            build_conflict_signature,
            axis=1
        )

        if len(set(signatures.tolist())) == 1:

            exact_groups.append(group.index.tolist())

            df.loc[
                group.index,
                "duplicate_type"
            ] = "exact_duplicate"

        else:

            conflicting_indices.update(group.index)

            df.loc[
                group.index,
                "duplicate_type"
            ] = "conflicting_duplicate"

    # --------------------------------------------------------
    # 4. Exclude missing names and conflicting groups
    # --------------------------------------------------------

    missing_name_indices = set(
        df.index[
            df["name"].apply(
                lambda value: not normalize(value)
            )
        ]
    )

    manual_review_indices = (
        conflicting_indices
        | missing_name_indices
    )

    manual_review = df.loc[
        sorted(manual_review_indices)
    ].copy()

    # --------------------------------------------------------
    # 5. Select the best representative for exact groups
    # --------------------------------------------------------

    print("Selecting duplicate representatives...")

    selected_exact_indices = set()

    for group_indices in exact_groups:

        group = df.loc[group_indices]

        selected_index = max(
            group_indices,
            key=lambda index: representative_score(
                df.loc[index]
            )
        )

        selected_exact_indices.add(selected_index)

    # All rows belonging to exact groups are removed first.
    # Only the selected representative is added back.
    exact_duplicate_all_indices = {
        index
        for group in exact_groups
        for index in group
    }

    excluded_indices = (
        conflicting_indices
        | missing_name_indices
        | exact_duplicate_all_indices
    )

    ready_indices = (
        set(df.index) - excluded_indices
    ) | selected_exact_indices

    ready = df.loc[
        sorted(ready_indices)
    ].copy()

    # --------------------------------------------------------
    # 6. Save manual review file
    # --------------------------------------------------------

    manual_review.to_csv(
        OUTPUT_DIR / "manual_review.csv",
        index=False,
        encoding="utf-8-sig"
    )

    # --------------------------------------------------------
    # 7. Build ingredient CSV
    # --------------------------------------------------------

    ingredient_ids, ingredient_count = build_ingredients(
        ready
    )

    # --------------------------------------------------------
    # 8. Build product CSV
    # --------------------------------------------------------

    products_df = build_products(
        ready,
        ingredient_ids
    )

    # --------------------------------------------------------
    # 9. Duplicate source IDs
    # --------------------------------------------------------

    duplicate_ids = df[
        (df["id"] != "")
        & df["id"].duplicated(keep=False)
    ].copy()

    duplicate_ids.to_csv(
        OUTPUT_DIR / "duplicate_source_ids.csv",
        index=False,
        encoding="utf-8-sig"
    )

    # --------------------------------------------------------
    # 10. Validate generated data
    # --------------------------------------------------------

    print("Validating generated files...")

    if products_df["id"].duplicated().any():
        raise ValueError("Duplicate generated product UUIDs.")

    if products_df["source_id"].duplicated().any():
        raise ValueError(
            "Duplicate source IDs found in products CSV."
        )

    generated_ingredient_ids = set(
        ingredient_ids.values()
    )

    for value in products_df["active_ingredient_ids"]:

        if not isinstance(value, str):
            raise ValueError("Invalid ingredient UUID array.")

        if value == "{}":
            continue

        ids = value.strip("{}").split(",")

        if not set(ids).issubset(generated_ingredient_ids):
            raise ValueError(
                "Product references an unknown ingredient UUID."
            )

    if len(products_df) != len(ready):
        raise ValueError(
            "Product output count does not match candidate count."
        )

    # --------------------------------------------------------
    # 11. Summary
    # --------------------------------------------------------

    summary = {
        "total_source_products": len(df),

        "products_ready_for_import": len(products_df),

        "products_requiring_manual_review": len(manual_review),

        "unique_active_ingredients": ingredient_count,

        "products_without_active_ingredients": sum(
            1 for values in ready["_ingredients"]
            if not values
        ),

        "products_without_strength": int(
            ready["extracted_strength"].isna().sum()
        ),

        "products_without_package_size": int(
            ready["extracted_package_size"].isna().sum()
        ),

        "exact_duplicate_groups": len(exact_groups),

        "exact_duplicate_rows_removed": (
            len(exact_duplicate_all_indices)
            - len(selected_exact_indices)
        ),

        "conflicting_duplicate_groups": sum(
            1 for group in df[
                df["duplicate_type"] == "conflicting_duplicate"
            ]["local_identity"].unique()
        ),

        "conflicting_duplicate_rows": len(conflicting_indices),

        "duplicate_source_id_rows": len(duplicate_ids),

        "generated_product_uuids": len(products_df),

        "generated_ingredient_uuids": len(ingredient_ids),

        "validation": "passed"
    }

    with open(
        OUTPUT_DIR / "import_summary.json",
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            summary,
            file,
            ensure_ascii=False,
            indent=4
        )

    # --------------------------------------------------------
    # 12. Print results
    # --------------------------------------------------------

    print("\n========== IMPORT PREPARATION SUMMARY ==========")

    for key, value in summary.items():
        print(f"{key}: {value}")

    print("\nGenerated files:")

    for file in sorted(OUTPUT_DIR.iterdir()):
        print(f"- {file.name}")

    print("\nPreparation completed successfully.")
    print("No database connection was made.")
    print("No database data was modified.")


if __name__ == "__main__":
    main()
