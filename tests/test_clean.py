import pandas as pd
import pytest

from ledger.clean import brand_key, classify, clean_brand, clean_products, parse_pack


@pytest.mark.parametrize("title, expected", [
    ("pilot g2 premium gel pen, 12 pack", "Gel pen"),
    ("leather pencil case for pens", "Accessory"),        # accessory rule beats "pencil"
    ("prismacolor premier colored pencils, 72 count", "Colored pencil"),
    ("pentel 0.5mm mechanical pencil", "Mechanical pencil"),
    ("lamy safari fountain pen", "Fountain pen"),
    ("noodler's bottled ink 3oz", "Ink"),
    ("moleskine classic notebook", "Notebook"),
    ("sakura pigma micron 01", "Fineliner"),
    ("rubber band assortment", "Other"),
])
def test_classify(title, expected):
    assert classify(title + " ") == expected


@pytest.mark.parametrize("title, expected", [
    ("bic round stic, 60-count", 60),
    ("sharpie markers 24 pack", 24),
    ("stabilo highlighters 6 pcs", 6),
    ("single pen", 1),
    ("500 count sticky notes", 1),       # over MAX_PACK: treat as unparsed
    ("0 pack", 1),
])
def test_parse_pack(title, expected):
    assert parse_pack(title) == expected


def test_clean_brand_strips_store_and_catalogue_noise():
    raw = pd.Series(["Visit the PILOT Store", "Brand: Lamy", "Inc. Peter Pauper Press (Author)", "Inc.", None])
    assert list(clean_brand(raw)) == ["PILOT", "Lamy", "Peter Pauper Press", "", ""]


def test_brand_key_merges_uniball_spellings():
    keys = brand_key(pd.Series(["Uni-ball", "uni ball", "uni", "Mitsubishi Pencil"]))
    assert set(keys) == {"uniball"}


def test_clean_products_filters_and_dedupes():
    meta = pd.DataFrame({
        "parent_asin": list("abcde"),
        "title": ["Pilot G2 gel pen 12 pack", "Pilot G2 gel pen 12 pack", "Pen case", "Gold fountain pen",
                  "Cheap gel pen"],
        "brand": ["Visit the PILOT Store", "Visit the PILOT Store", "X", "Brand: Lamy", "Y"],
        "price": [12.0, 12.0, 5.0, 300.0, 0.1],
        "average_rating": [4.7, 4.7, 4.0, 4.5, 3.0],
        "rating_number": [1000, 10, 50, 50, 50],
    })
    out = clean_products(meta)
    # duplicate keeps the most-rated row; accessory and out-of-range prices are dropped
    assert list(out["parent_asin"]) == ["a"]
    row = out.iloc[0]
    assert row["brand"] == "PILOT" and row["pack"] == 12 and row["unit_price"] == pytest.approx(1.0)
