"""Run the full analysis and write data/results.json for the site.

Data: Amazon Reviews 2023 (McAuley Lab), Office Products + Arts, Crafts & Sewing
metadata and a 60k review sample. See scripts/README_data_prep.md.

    python analysis.py [--data-dir data] [--out data/results.json]
"""
from __future__ import annotations

import argparse
import logging
from pathlib import Path

from ledger import clean, export, model, reviews, stats

log = logging.getLogger("ledger")


def run(data_dir: Path) -> tuple[dict, "clean.pd.DataFrame"]:
    meta, raw_reviews = clean.load(data_dir)

    products = clean.clean_products(meta)
    products["bayes"] = clean.bayes_rating(products)
    log.info("products after cleaning: %d", len(products))
    log.info("by type:\n%s", products["type"].value_counts().to_string())

    results = stats.summary(products, n_reviews=len(raw_reviews))
    results.update(stats.price_vs_rating(products))
    results["pack_discount_per_doubling"] = stats.pack_discount(products)
    results["japan"] = stats.japanese_brands(products)
    results["brand_rows"] = stats.brand_rows(products)
    log.info("price/rating rho %s; Japanese brands %s", results["price_rating"]["rho"], results["japan"])

    v = reviews.prepare(raw_reviews, products)
    results["aspects"] = reviews.aspects(v)
    results["text_model"] = reviews.text_model(v)
    results["seasonality"] = reviews.seasonality(v)
    results["review_years"] = reviews.review_years(v)
    log.info("text model AUC %s", results["text_model"]["auc"])

    results["model"] = model.low_rating_model(products)
    log.info("low-rating model %s", results["model"])

    results["gems"] = export.hidden_gems(products)
    results["sample"] = export.explorer_sample(products)
    results["types"] = stats.type_summary(products)
    return results, products


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data-dir", type=Path, default=Path("data"))
    ap.add_argument("--out", type=Path, default=Path("data/results.json"))
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    results, products = run(args.data_dir)
    export.write_json(results, args.out)
    products.to_csv(args.data_dir / "clean_products.csv", index=False)
    log.info("wrote %s (%d KB)", args.out, args.out.stat().st_size // 1024)


if __name__ == "__main__":
    main()
