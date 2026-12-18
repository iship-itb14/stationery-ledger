"""Can listing metadata flag a product that will be rated below 4.2?"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.inspection import permutation_importance
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

LOW_RATING = 4.2

FEATURE_NAMES = {
    "log_price": "price",
    "log_ratings": "number of ratings",
    "log_pack": "pack size",
    "log_brand_size": "brand catalogue size",
    "features_len": "feature-text length",
    "title_len": "title length",
    "type": "product type",
}


def features(products: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({
        "log_price": np.log(products["price"]),
        "log_ratings": np.log(products["rating_number"]),
        "log_pack": np.log(products["pack"]),
        "log_brand_size": np.log(products.groupby("brand")["brand"].transform("size")),
        "features_len": products["features"].fillna("").str.len(),
        "title_len": products["title"].str.len(),
        "type": products["type"].astype("category").cat.codes,
    })


def _classifier() -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(max_depth=4, learning_rate=0.06, max_iter=200,
                                          categorical_features=[6], random_state=0)


def low_rating_model(products: pd.DataFrame) -> dict:
    X = features(products)
    y = (products["average_rating"] < LOW_RATING).astype(int)

    cv = StratifiedKFold(5, shuffle=True, random_state=0)
    scores = cross_val_score(_classifier(), X, y, cv=cv, scoring="roc_auc")

    # Importance is measured on rows the model has not seen.
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=0)
    clf = _classifier().fit(X_tr, y_tr)
    pi = permutation_importance(clf, X_te, y_te, scoring="roc_auc", n_repeats=5, random_state=0)
    ranked = sorted(zip(X.columns, pi.importances_mean), key=lambda z: -z[1])

    return {"base_rate": round(y.mean(), 3),
            "auc": round(scores.mean(), 3),
            "auc_sd": round(scores.std(), 3),
            "importance": {FEATURE_NAMES[c]: round(v, 3) for c, v in ranked}}
