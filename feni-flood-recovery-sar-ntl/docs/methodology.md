# How the workflow works

A short technical reference for [`gee/feni_flood_recovery.js`](../gee/feni_flood_recovery.js) and [`analysis/ols_regression.py`](../analysis/ols_regression.py).

![Workflow](../assets/figures/workflow.png)

## 1. Flood mask (Sentinel-1)

| Step | What the script does |
|---|---|
| Scenes | `COPERNICUS/S1_GRD`, IW mode, VV polarisation, **ascending orbit only** (avoids the backscatter offset between viewing geometries) |
| Baseline | Pixel-wise **median** of all July 2024 scenes, a stable picture of normal backscatter |
| Post-flood | Pixel-wise **minimum** of all August 2024 scenes. Standing water scatters radar away from the sensor, so the minimum is the observation most likely to catch flooding |
| Speckle | Focal median, square kernel, 100 m, applied to both composites |
| Change | Backscatter is already in dB, so a difference equals a power ratio: |

$$\Delta\sigma^{\circ} = \sigma^{\circ}_{before} - \sigma^{\circ}_{after}$$

A pixel is **flooded** when Δσ° > **4.25 dB** (an empirical threshold). Flood area is the mask multiplied by per-pixel area, summed over the district at 100 m scale.

## 2. NTL recovery index (VIIRS Black Marble)

Band `Gap_Filled_DNB_BRDF-Corrected_NTL` from `NASA/VIIRS/002/VNP46A2`. Three mean composites:

| Composite | Window |
|---|---|
| pre-flood | 1 Jan – 30 Jun 2024 |
| immediate post-flood | 15 – 31 Aug 2024 |
| recovery | 1 Jan – 30 Jun 2025 |

$$\text{NTL Recovery} = \frac{NTL_{recovery} - NTL_{post}}{NTL_{pre} + 0.1}$$

The constant 0.1 avoids division by zero where baseline lighting is close to nil. The index is kept **only inside the flood mask**. Values near 0 mean lighting is back near its pre-flood level relative to the post-flood dip; negative values mean a persistent reduction; positive values mean overshoot.

## 3. Predictors and sampling

- **Population:** WorldPop 100 m, year 2020, masked to the flood mask.
- **Wealth:** Meta Relative Wealth Index, 2.4 km point locations.
- The recovery and population layers are stacked and **sampled at each RWI point** (`sampleRegions`, 100 m scale). Points with a masked or missing value are dropped. That leaves **26 of 189** points in the paper.

## 4. Regression

$$\text{NTL Recovery} = \beta_0 + \beta_1\,(\text{Population Density}) + \beta_2\,(\text{Wealth Index}) + \varepsilon$$

Fitted in Earth Engine with `ee.Reducer.linearRegression`. Published result:

$$\text{NTL Recovery} = 0.520 - 0.0139\,(\text{Population Density}) + 0.318\,(\text{RWI})$$

Earth Engine returns coefficients but no uncertainty. `analysis/ols_regression.py` refits the exported sample and adds standard errors, p-values, confidence intervals, R² and standardised betas.

## Settings you may need to change

| Setting | Where | Default | Why it may need changing |
|---|---|---|---|
| District boundary | `CONFIG.boundary` | FAO GAUL level 2, ADM2 = Feni | The paper names an ADM2 filter but not the asset, so GAUL is an assumption |
| RWI asset | `CONFIG.rwi.asset` | `users/YOUR_USERNAME/rwi_bangladesh` | RWI is not a built-in Earth Engine dataset; upload it as a table |
| Wealth column | `CONFIG.rwi.property` | `rwi` | Depends on your uploaded file's column name |
| Flood threshold | `CONFIG.s1.thresholdDb` | 4.25 dB | Empirical; re-tune for other events or regions |
| Date windows | `CONFIG.s1`, `CONFIG.ntl` | August 2024 flood | Change to study another event |
| Speckle kernel | `CONFIG.s1.speckleRadiusM` | 100 m | The paper says "100 m focal-median square kernel"; this is read as a 100 m radius |

## Known gaps

- **Not independently validated.** The paper reports no accuracy assessment against reference flood data, so 202 km² is an estimate from one threshold.
- **No permanent-water or terrain masking** is described, so rivers, ponds and shadow-prone areas are not excluded from the flood mask.
- **Resolution mismatch.** VIIRS is ~500 m natively and is analysed at 100 m scale, and RWI is 2.4 km, so each sampled point mixes several NTL and population pixels.
- **Population "density"** is WorldPop people per 100 m cell.
- **Small sample and no uncertainty reported.** With 26 points, coefficients are imprecise. The paper gives no standard errors, so the wealth and density coefficients, which are in different units, cannot be ranked by size alone. Use the standardised betas from `ols_regression.py` for a like-for-like comparison.
