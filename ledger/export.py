"""Shape the listings the site shows directly: hidden gems and the explorer sample."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

MIN_TYPE_N = 150            # types smaller than this are left out of gems and the sample
GEM_RATINGS = (25, 400)     # enough ratings to trust, few enough to be overlooked
GEM_MIN_RATING = 4.6
GEMS_PER_TYPE = 4
SAMPLE_PER_TYPE = 220
TITLE_CHARS = 90


def hidden_gems(products: pd.DataFrame) -> list[list]:
    """[type, title, brand, price, rating, n ratings, asin], best Bayesian rating first within each type."""
    rows = []
    for t, g in products.groupby("type"):
        if len(g) < MIN_TYPE_N:
            continue
        lo, hi = GEM_RATINGS
        picks = g[g["rating_number"].between(lo, hi)
                  & (g["price"] <= g["price"].median())
                  & (g["average_rating"] >= GEM_MIN_RATING)]
        for r in picks.sort_values("bayes", ascending=False).head(GEMS_PER_TYPE).itertuples():
            rows.append([t, r.title[:TITLE_CHARS], r.brand, round(r.price, 2),
                         r.average_rating, int(r.rating_number), r.parent_asin])
    return rows


def explorer_sample(products: pd.DataFrame) -> list[list]:
    """[type, brand, price, rating, n ratings, title, asin] for up to SAMPLE_PER_TYPE listings per type."""
    counts = products["type"].map(products["type"].value_counts())
    s = products[counts >= MIN_TYPE_N].sample(frac=1, random_state=1).groupby("type").head(SAMPLE_PER_TYPE)
    return [[r.type, r.brand, round(r.price, 2), r.average_rating, int(r.rating_number), r.title[:TITLE_CHARS],
             r.parent_asin] for r in s.itertuples()]


def _jsonable(o):
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.floating):
        return float(o)
    raise TypeError(f"not JSON serialisable: {type(o).__name__}")


def write_json(results: dict, path: Path) -> None:
    path.write_text(json.dumps(results, default=_jsonable, separators=(",", ":"), ensure_ascii=False),
                    encoding="utf-8")
