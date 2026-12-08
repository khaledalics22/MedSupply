
import csv
from pathlib import Path

source = Path("catalog_import/products_import_fixed.csv")
output = Path("catalog_import/products_import_final.csv")

with source.open("r", encoding="utf-8-sig", newline="") as f:
    reader = csv.DictReader(f)
    fieldnames = reader.fieldnames
    rows = list(reader)

converted = 0

for row in rows:
    value = row["active_ingredient_ids"].strip()

    if value == "{}":
        continue

    if value.startswith("{") and value.endswith("}"):
        ingredients = value[1:-1].split(",")

        # Quote every UUID inside the PostgreSQL array
        row["active_ingredient_ids"] = (
            "{" + ",".join(
                f'"{ingredient.strip()}"'
                for ingredient in ingredients
            ) + "}"
        )

        converted += 1

with output.open("w", encoding="utf-8", newline="") as f:
    writer = csv.DictWriter(
        f,
        fieldnames=fieldnames,
        quoting=csv.QUOTE_ALL,
        lineterminator="\n"
    )

    writer.writeheader()
    writer.writerows(rows)

print("Products:", len(rows))
print("Converted non-empty arrays:", converted)
print("Output:", output)
