# 🌊 Flood Mapping & Recovery Tracking: Feni District, Bangladesh

**Maps the August 2024 flood from space using Sentinel-1 radar, then follows how fast night-time lights came back, and which areas lagged, using Google Earth Engine.**

![Google Earth Engine](https://img.shields.io/badge/Google%20Earth%20Engine-JavaScript-4285F4)
![Sentinel-1 SAR](https://img.shields.io/badge/Sentinel--1-SAR-1f6feb)
![VIIRS NTL](https://img.shields.io/badge/VIIRS-Night%20Lights-f59e0b)
![Python 3.9+](https://img.shields.io/badge/python-3.9%2B-blue)
![License: All rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-red)

![Flood extent and NTL recovery map](assets/figures/hero_flood_and_recovery.png)

*Left: flooded area detected by Sentinel-1. Right: night-time-light recovery inside the flood mask (cyan = still below pre-flood level, red = above it).*

## What it does

1. **Detects floodwater** by comparing a July 2024 baseline with the August 2024 minimum backscatter from Sentinel-1 (VV, ascending), flagging pixels that darkened by more than 4.25 dB.
2. **Measures recovery** with a VIIRS night-time-lights index comparing pre-flood, just-after-flood and Jan–Jun 2025 brightness.
3. **Explains the pattern** by sampling recovery, population and Meta's Relative Wealth Index at 26 locations and fitting an OLS regression.

Everything runs in the Earth Engine Code Editor with no downloads. A small Python script adds the statistics that Earth Engine does not report.

## Results at a glance

| | |
|---|---|
| 🌊 **Flooded area** | **≈ 202 km²** inside Feni District |
| 💡 **Recovery** | Most flooded pixels back near pre-flood lighting by Jan–Jun 2025; some still below (down to −0.40), some above (up to +1.40) |
| 💰 **Wealth (β₂)** | **+0.318**: wealthier locations recovered more strongly |
| 👥 **Population density (β₁)** | **−0.0139**: small, negative |
| 📍 **Regression sample** | 26 of 189 RWI points fell inside the flood mask |

```text
NTL Recovery = 0.520 − 0.0139 × (Population Density) + 0.318 × (RWI)
```

<p>
<img src="assets/figures/population_density.png" alt="Population density in the flood mask" width="48%">
<img src="assets/figures/rwi_sample_points.png" alt="RWI regression sample points" width="48%">
</p>

*Left: WorldPop population inside the flood mask. Right: the 26 RWI points used in the regression.*

## Quick start

### 1. Run the Earth Engine workflow

1. Open the [Earth Engine Code Editor](https://code.earthengine.google.com) and paste in [`gee/feni_flood_recovery.js`](gee/feni_flood_recovery.js).
2. Get the **Relative Wealth Index** for Bangladesh from the [Humanitarian Data Exchange](https://data.humdata.org) and upload it via **Assets → New → Table upload**, using the latitude and longitude columns as geometry.
3. Set `CONFIG.rwi.asset` (and `CONFIG.rwi.property` if your column is not `rwi`) at the top of the script.
4. Press **Run**. The console prints the flooded area, the point counts and the three coefficients, and the map shows every layer.
5. To keep the sample table, set `exportToDrive: true` and run the export task.

### 2. Get standard errors and R²

```bash
pip install -r requirements.txt

# on your exported table
python analysis/ols_regression.py feni_regression_samples.csv --out results/regression_report.csv

# or check the code runs, using synthetic data (not study results)
python analysis/ols_regression.py --demo
```

The report adds standard errors, p-values, 95% confidence intervals, R² and **standardised betas**, which put population density and wealth on a comparable scale.

## Repository layout

```text
.
├── gee/
│   └── feni_flood_recovery.js     Earth Engine script: flood mask → NTL index → sampling → OLS
├── analysis/
│   └── ols_regression.py          OLS with standard errors, p-values, R², standardised betas
├── data/
│   ├── datasets.csv               Input datasets and Earth Engine IDs
│   ├── published_results.csv      Key published numbers
│   └── regression_coefficients.csv
├── assets/figures/                Maps, workflow diagram, study-area map
└── docs/
    ├── methodology.md             Parameters, equations, assumptions and known gaps
    └── references.md
```

## Data

| Dataset | Earth Engine ID | Resolution | Period | Used for |
|---|---|---|---|---|
| Sentinel-1 SAR GRD | `COPERNICUS/S1_GRD` | 10 m | Jul–Aug 2024 (VV, ascending) | Flood extent |
| VIIRS Black Marble | `NASA/VIIRS/002/VNP46A2` | ~500 m | Jan 2024 – Jun 2025 | NTL recovery index |
| WorldPop | `WorldPop/GP/100m/pop` | ~100 m | 2020 | Population density |
| Meta Relative Wealth Index | uploaded asset | 2.4 km points | static | Wealth |

Analysis scale is 100 m throughout. Full detail and the reasoning behind each step are in [`docs/methodology.md`](docs/methodology.md).

![Study area](assets/figures/study_area.png)

## Before you rely on it

- **The Earth Engine script has not been run end to end.** It was written from the published method (syntax-checked, but needs an Earth Engine account to execute). On your first run, check that the console shows ≈ 202 km² and 26 sample points; if not, revisit the three assumptions below.
- **Three inputs are assumptions** and flagged in the script: the boundary asset (FAO GAUL), your RWI asset path, and the 100 m focal-median kernel (read as a 100 m radius).
- **No accuracy assessment** of the flood map, and **no permanent-water or terrain mask**, so permanent water bodies can count as flooded.
- **Only 26 regression points**, and the paper reports no standard errors. The result is an association, not a causal effect. Run `ols_regression.py` before comparing the strength of wealth and population effects.
- **Mixed resolutions:** NTL ~500 m, population ~100 m, wealth 2.4 km.

## Cite

See [`CITATION.cff`](CITATION.cff) (GitHub shows a **Cite this repository** button). Reference list: [`docs/references.md`](docs/references.md).

## Authors

Ashik Abdullah Chowdhury · Md. Raihan Meajee · Md. Mahdi Islam · Md. Moktader Moula, University of Chittagong, Bangladesh.

## License

All rights reserved. © 2026 Ashik Abdullah Chowdhury, Md. Raihan Meajee, Md. Mahdi Islam and Md. Moktader Moula. No permission is granted to use, copy, modify or distribute any part of this repository without written permission. See [LICENSE](LICENSE).
