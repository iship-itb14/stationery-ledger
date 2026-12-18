"""Descriptive statistics and hypothesis tests on the cleaned listings."""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

MIN_TYPE_N_CORR = 200      # listings needed to report a per-type price/rating correlation
MIN_TYPE_N_PACK = 150      # multipack listings needed to fit a per-type discount slope
MIN_BRAND_LISTINGS = 3     # listings needed for a brand to appear in brand_rows
MIN_JP_BRAND_N = 30        # listings needed for a Japanese brand to get its own bar

JAPANESE_BRANDS = {"pilot", "uniball", "zebra", "pentel", "sakura", "tombow", "sailor", "platinum",
                   "kuretake", "muji", "kokuyo", "pigma", "yasutomo"}


def summary(products: pd.DataFrame, n_reviews: int) -> dict:
    return {
        "n_products": len(products),
        "n_brands": int(products["brand"].nunique()),
        "n_reviews": n_reviews,
        "median_price": round(products["price"].median(), 2),
        "mean_rating": round(products["average_rating"].mean(), 2),
        "share_4plus": round((products["average_rating"] >= 4).mean(), 3),
        # Ratings are ceiling-bound; this shows how little spread there is.
        "rating_dist": products["average_rating"].round().value_counts().sort_index().to_dict(),
    }


def price_vs_rating(products: pd.DataFrame) -> dict:
    rho, p = stats.spearmanr(products["price"], products["average_rating"])
    by_type = {}
    for t, g in products.groupby("type"):
        if len(g) >= MIN_TYPE_N_CORR:
            r, _ = stats.spearmanr(g["price"], g["average_rating"])
            by_type[t] = round(r, 3)
    return {"price_rating": {"rho": round(rho, 3), "p": float(p)}, "price_rating_by_type": by_type}


def pack_discount(products: pd.DataFrame) -> dict[str, float]:
    """% change in unit price when pack size doubles, from log(unit price) ~ log(pack) per type."""
    out = {}
    for t, g in products.groupby("type"):
        g = g[g["pack"] > 1]
        if len(g) >= MIN_TYPE_N_PACK:
            fit = stats.linregress(np.log(g["pack"]), np.log(g["unit_price"]))
            out[t] = round((2 ** fit.slope - 1) * 100, 1)
    return out


def japanese_brands(products: pd.DataFrame) -> dict:
    """Mann-Whitney on ratings after subtracting each product type's mean."""
    is_jp = products["bkey"].isin(JAPANESE_BRANDS)
    resid = products["average_rating"] - products.groupby("type")["average_rating"].transform("mean")
    jp, other = resid[is_jp], resid[~is_jp]
    _, p = stats.mannwhitneyu(jp, other)
    # Per-brand gap against the non-Japanese average, so the chart shows the
    # spread behind the single headline number.
    per_brand = (resid[is_jp].groupby(products.loc[is_jp, "brand"])
                 .agg(["size", "mean"]))
    per_brand = per_brand[per_brand["size"] >= MIN_JP_BRAND_N]
    by_brand = [[b, int(r["size"]), round(r["mean"] - other.mean(), 3)]
                for b, r in per_brand.sort_values("mean", ascending=False).iterrows()]
    return {"n_jp": int(is_jp.sum()), "diff": round(jp.mean() - other.mean(), 3), "p": float(p),
            "by_brand": by_brand}


def brand_rows(products: pd.DataFrame) -> list[list]:
    """[type, brand, n listings, rating weighted by rating count, median price, total ratings]."""
    rows = []
    for (t, brand), g in products.groupby(["type", "brand"]):
        if len(g) >= MIN_BRAND_LISTINGS:
            rows.append([t, brand, len(g),
                         round(np.average(g["average_rating"], weights=g["rating_number"]), 3),
                         round(g["price"].median(), 2), int(g["rating_number"].sum())])
    return rows


def type_summary(products: pd.DataFrame) -> dict[str, dict]:
    return {t: {"n": int(len(g)),
                "median_price": round(g["price"].median(), 2),
                "mean_rating": round(g["average_rating"].mean(), 2),
                "ratings": int(g["rating_number"].sum()),
                "median_unit": round(g["unit_price"].median(), 2)}
            for t, g in products.groupby("type")}
