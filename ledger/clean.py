"""Load the raw CSVs, assign product types, parse pack sizes and normalise brands."""
from __future__ import annotations

import re
from pathlib import Path

import pandas as pd

# Order matters: the first matching rule wins, so accessories are caught before
# the pen/pencil rules and specific pen types before the generic "Pen (other)".
TYPE_RULES: list[tuple[str, str]] = [
    ("Accessory", r"pencil case|pen case|pouch|holder|grips?\b|sharpener|cover|stand\b|organizer"
                  r"|refill pack for|stamp|stencil|bag\b|box\b"),
    ("Ink", r"bottled ink|ink bottle|ink set|calligraphy ink|drawing ink|fountain pen ink|india ink|ink cartridge"),
    ("Highlighter", r"highlighter"),
    ("Washi tape", r"washi"),
    ("Sticky notes", r"sticky note|post-it|memo pad|index tab"),
    ("Eraser", r"eraser"),
    ("Mechanical pencil", r"mechanical pencil|lead pencil"),
    ("Colored pencil", r"colou?red pencil|pencils? set"),
    ("Pencil", r"pencil"),
    ("Brush pen", r"brush pen|brush marker"),
    ("Gel pen", r"\bgel\b"),
    ("Ballpoint", r"ballpoint|ball point|ball pen"),
    ("Fountain pen", r"fountain"),
    ("Marker", r"marker"),
    ("Fineliner", r"fine ?liner|felt tip|micron|drawing pen|technical pen"),
    ("Sketchbook", r"sketch ?book|sketch pad|drawing pad"),
    ("Planner", r"planner|calendar|agenda"),
    ("Notebook", r"notebook|journal|composition|diary|notepad|note pad"),
    ("Pen (other)", r"\bpens?\b"),
]
_COMPILED_RULES = [(name, re.compile(pattern)) for name, pattern in TYPE_RULES]
EXCLUDED_TYPES = {"Other", "Accessory"}

_PACK_RE = re.compile(
    r"(\d{1,3})\s*[- ]?(?:pack|pcs|pc|pieces|count|ct|pens|pencils|markers|highlighters|erasers"
    r"|colors|colours|books|notebooks|journals)\b"
)
MAX_PACK = 300

PRICE_MIN, PRICE_MAX = 0.5, 200.0

# Brand keys (lowercase, alphanumerics only) that refer to the same maker.
BRAND_ALIASES = {"uni": "uniball", "mitsubishipencil": "uniball", "mitsubishi": "uniball"}


def classify(title: str) -> str:
    """Return the product type for a lowercased title, or "Other"."""
    for name, pattern in _COMPILED_RULES:
        if pattern.search(title):
            return name
    return "Other"


def parse_pack(title: str) -> int:
    """Pack size from a lowercased title such as "12 pack" or "24-count"; 1 when absent or implausible."""
    match = _PACK_RE.search(title)
    if not match:
        return 1
    size = int(match.group(1))
    return size if 1 <= size <= MAX_PACK else 1


def clean_brand(brand: pd.Series) -> pd.Series:
    """Strip storefront and book-catalogue noise: "Visit the X Store", "Brand: X", "Inc. X (Author)"."""
    return (brand.fillna("")
            .str.replace(r"^(Visit the |Brand: )|( Store)$", "", regex=True)
            .str.replace(r"\s*\((Author|Illustrator|Editor|Contributor)\)$", "", regex=True)
            .str.replace(r"^Inc\.\s*", "", regex=True)
            .str.strip())


def brand_key(brand: pd.Series) -> pd.Series:
    """Collapse spelling variants ("Uni-ball", "uni ball") into one key."""
    key = brand.str.lower().str.replace(r"[^a-z0-9]", "", regex=True)
    return key.replace(BRAND_ALIASES)


def load(data_dir: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    meta = pd.read_csv(data_dir / "stationery_meta_small.csv")
    reviews = pd.read_csv(data_dir / "stationery_reviews_small.csv")
    return meta, reviews


def clean_products(meta: pd.DataFrame) -> pd.DataFrame:
    """Typed, de-duplicated listings with pack size, unit price and a display brand."""
    m = meta.copy()
    m["brand"] = clean_brand(m["brand"])
    title = m["title"].fillna("").str.lower() + " "
    m["type"] = title.map(classify)
    m = m[~m["type"].isin(EXCLUDED_TYPES)].copy()
    m["pack"] = title.loc[m.index].map(parse_pack)

    m = m[m["price"].between(PRICE_MIN, PRICE_MAX)]
    # Keep the most-rated copy when a listing appears under both categories.
    m = m.sort_values("rating_number", ascending=False).drop_duplicates(["title", "brand"])
    m["unit_price"] = m["price"] / m["pack"]

    key = brand_key(m["brand"])
    display = m.groupby(key)["brand"].agg(lambda s: s.value_counts().index[0])
    m["bkey"] = key
    m["brand"] = key.map(display)
    m = m[m["brand"] != ""].copy()
    return m


def bayes_rating(products: pd.DataFrame, prior_weight: int = 50) -> pd.Series:
    """Rating shrunk toward the catalogue mean, so 5.0 from 30 ratings doesn't beat 4.8 from 3,000."""
    prior = products["average_rating"].mean()
    n = products["rating_number"]
    return (n * products["average_rating"] + prior_weight * prior) / (n + prior_weight)
