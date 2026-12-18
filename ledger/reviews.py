"""Review text: aspect mining, a complaint classifier, and review-date seasonality."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline

ASPECTS = {
    "Ink bleeds or ghosts": r"bleed|ghost|show.?through|see.?through",
    "Smudges": r"smudg|smear",
    "Dries out / dies fast": r"dried? out|dry out|stopped working|ran out|died|dead",
    "Leaks": r"leak",
    "Breaks": r"broke|broken|snap|crack|fell apart",
    "Scratchy or skips": r"scratch|skip|gritty|rough",
    "Smooth writing": r"smooth|glide|effortless",
    "Cheap or flimsy": r"cheap|flimsy|thin|poor quality",
}
MIN_TYPE_REVIEWS_ASPECTS = 800
MIN_TYPE_REVIEWS_SEASON = 1500
SEASON_YEARS = (2013, 2022)   # full calendar years well covered by the sample
TEXT_SAMPLE = 40_000
N_TERMS = 18


def prepare(reviews: pd.DataFrame, products: pd.DataFrame) -> pd.DataFrame:
    v = reviews.merge(products[["parent_asin", "type"]], on="parent_asin")
    v["text"] = (v["title"].fillna("") + ". " + v["text"].fillna("")).str.lower()
    dt = pd.to_datetime(v["timestamp"], unit="ms")
    v["month"], v["year"] = dt.dt.month, dt.dt.year
    return v


def aspects(v: pd.DataFrame) -> dict:
    """Share (%) of negative (<=2) and positive (>=4) reviews mentioning each aspect, per type."""
    out = {}
    for t, g in v.groupby("type"):
        if len(g) < MIN_TYPE_REVIEWS_ASPECTS:
            continue
        neg, pos = g[g["rating"] <= 2], g[g["rating"] >= 4]
        share = lambda d, rx: round(d["text"].str.contains(rx).mean() * 100, 1)
        out[t] = {"n": len(g), "neg_n": len(neg),
                  "neg": {k: share(neg, rx) for k, rx in ASPECTS.items()},
                  "pos": {k: share(pos, rx) for k, rx in ASPECTS.items()}}
    return out


def text_model(v: pd.DataFrame) -> dict:
    """TF-IDF + logistic regression separating 1-2 star from 4-5 star reviews.

    The vectoriser sits inside the CV pipeline so its vocabulary is learnt from
    training folds only.
    """
    d = v[v["rating"] != 3]
    d = d.sample(min(TEXT_SAMPLE, len(d)), random_state=0)
    y = (d["rating"] <= 2).astype(int)
    pipe = make_pipeline(
        TfidfVectorizer(min_df=15, ngram_range=(1, 2), stop_words="english", max_features=20_000),
        LogisticRegression(C=1, max_iter=300, class_weight="balanced"),
    )
    cv = StratifiedKFold(3, shuffle=True, random_state=0)
    auc = cross_val_score(pipe, d["text"], y, cv=cv, scoring="roc_auc").mean()

    pipe.fit(d["text"], y)
    terms = pipe[0].get_feature_names_out()
    order = np.argsort(pipe[1].coef_[0])
    return {"auc": round(auc, 3),
            "complaint_terms": terms[order[::-1][:N_TERMS]].tolist(),
            "praise_terms": terms[order[:N_TERMS]].tolist()}


def _index(counts: pd.Series) -> list[float]:
    s = counts.reindex(range(1, 13), fill_value=0)
    return (s / s.mean()).round(2).tolist()


def seasonality(v: pd.DataFrame) -> dict[str, list[float]]:
    """Reviews per month relative to the average month (1.0)."""
    lo, hi = SEASON_YEARS
    w = v[v["year"].between(lo, hi)]
    out = {t: _index(g.groupby("month").size())
           for t, g in w.groupby("type") if len(g) >= MIN_TYPE_REVIEWS_SEASON}
    out["All"] = _index(w.groupby("month").size())
    return out


def review_years(v: pd.DataFrame) -> dict[int, int]:
    return v["year"].value_counts().sort_index().to_dict()
