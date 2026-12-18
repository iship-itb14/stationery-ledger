# The Stationery Ledger

Data science on real Amazon stationery listings and reviews (Amazon Reviews 2023, McAuley Lab), published as a static site.

**Live:** https://iship-itb14.github.io/stationery-ledger/

## Run it

```bash
pip install -r requirements-dev.txt
python analysis.py      # data/*.csv -> data/results.json  (~15 s)
python build_site.py    # site/ + data/results.json -> docs/
python -m pytest        # unit tests for cleaning and the build
```

Preview locally with `python -m http.server -d docs` and open http://localhost:8000.

## Layout

| Path | What it is |
|---|---|
| `ledger/clean.py` | Product-type rules, pack-size parsing, brand normalisation |
| `ledger/stats.py` | Summary numbers, Spearman correlations, pack-discount regression, Japanese-brand test |
| `ledger/reviews.py` | Aspect mining, TF-IDF + logistic regression, review seasonality |
| `ledger/model.py` | Gradient boosting model for listings rated under 4.2 |
| `ledger/export.py` | Hidden gems, explorer sample, JSON writer |
| `site/` | Page source: `index.html` template, `styles.css`, `app.js`, `theme.js`, vendored Chart.js 4.4.1 |
| `docs/` | Built site served by GitHub Pages. Generated: edit `site/` instead |

## Site

Five views of one page, switched by URL hash: Overview (filterable dashboard), Findings (six results with an evidence rating), Reviews (complaints vs praise, key terms), Explorer (search, sort, paginate listings, with links to Amazon), Methods & data.

The analysis results are embedded as a `<script type="application/json">` block. All scripts are local files, so the page runs under a strict Content Security Policy (`script-src 'self'`, no inline script, no third-party requests). Light and dark themes follow the system setting, and a switch overrides it. Motion is turned off for users who prefer reduced motion.

## Methods

Keyword product-type classifier, pack-size parsing, Spearman correlations, log-log pack-discount regression, Mann-Whitney U (Japanese brands, type-adjusted), TF-IDF + logistic regression on review text (vectoriser fitted inside CV folds), aspect mining by regex, review-date seasonality, gradient boosting (5-fold CV AUC, permutation importance on a held-out 20%), hidden-gem ranking.

## Limitations

Product types come from title keywords. Reviews are the first 60k in the source file, not a random sample. Review dates are not sales. Amazon only. Ratings bunch at 4 to 5 stars. Everything here is correlation, not cause. See `scripts/README_data_prep.md` for how the CSVs were made.
