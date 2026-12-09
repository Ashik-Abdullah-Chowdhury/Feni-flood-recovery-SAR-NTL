"""OLS regression of NTL recovery on population density and the Relative Wealth Index.

Earth Engine's linearRegression reducer returns coefficients only. This script takes the
sample table exported by gee/feni_flood_recovery.js and adds what the reducer leaves out:
standard errors, t and p values, confidence intervals, R-squared and standardised betas.

Usage
-----
    python analysis/ols_regression.py path/to/feni_regression_samples.csv
    python analysis/ols_regression.py samples.csv --rwi-col rwi --out results/regression_report.csv

    # Smoke test on SYNTHETIC data drawn around the published coefficients.
    # It checks that the code runs; it says nothing about the real study.
    python analysis/ols_regression.py --demo

Expected CSV columns: ntl_recovery, pop_density and the wealth column (default: rwi).
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

PUBLISHED = {"const": 0.520, "pop_density": -0.0139, "rwi": 0.318}   # paper, Table 2
N_PAPER = 26


def fit_ols(df: pd.DataFrame, y_col: str, x_cols: list[str]) -> dict:
    """Ordinary least squares with classical standard errors."""
    d = df[[y_col] + x_cols].dropna()
    n = len(d)
    y = d[y_col].to_numpy(float)
    X = np.column_stack([np.ones(n), d[x_cols].to_numpy(float)])
    k = X.shape[1]
    if n <= k:
        raise ValueError(f"Need more than {k} complete rows, got {n}.")

    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    dof = n - k
    sigma2 = resid @ resid / dof
    cov = sigma2 * np.linalg.inv(X.T @ X)
    se = np.sqrt(np.diag(cov))
    t = beta / se
    p = 2 * stats.t.sf(np.abs(t), dof)
    ci = stats.t.ppf(0.975, dof) * se

    ss_res = resid @ resid
    ss_tot = ((y - y.mean()) ** 2).sum()
    r2 = 1 - ss_res / ss_tot
    adj_r2 = 1 - (1 - r2) * (n - 1) / dof
    f_stat = (r2 / (k - 1)) / ((1 - r2) / dof)
    f_p = stats.f.sf(f_stat, k - 1, dof)

    # Standardised betas make predictors with different units comparable.
    sd_y = y.std(ddof=1)
    std_beta = [np.nan] + [b * d[c].std(ddof=1) / sd_y for b, c in zip(beta[1:], x_cols)]

    table = pd.DataFrame({
        "term": ["const"] + x_cols,
        "coef": beta, "std_err": se, "t": t, "p_value": p,
        "ci95_low": beta - ci, "ci95_high": beta + ci,
        "standardised_beta": std_beta,
    })
    fit = {"n": n, "dof": dof, "r2": r2, "adj_r2": adj_r2, "f": f_stat, "f_p": f_p,
           "rmse": float(np.sqrt(ss_res / n))}
    return {"table": table, "fit": fit}


def demo_data(seed: int = 42) -> pd.DataFrame:
    """Synthetic points around the published equation. NOT real data."""
    rng = np.random.default_rng(seed)
    pop = rng.uniform(9, 19, N_PAPER)
    rwi = rng.uniform(-0.6, 0.4, N_PAPER)
    noise = rng.normal(0, 0.15, N_PAPER)
    y = PUBLISHED["const"] + PUBLISHED["pop_density"] * pop + PUBLISHED["rwi"] * rwi + noise
    return pd.DataFrame({"ntl_recovery": y, "pop_density": pop, "rwi": rwi})


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", nargs="?", help="CSV exported from Earth Engine")
    ap.add_argument("--rwi-col", default="rwi", help="name of the wealth-index column (default: rwi)")
    ap.add_argument("--out", help="write the coefficient table to this CSV")
    ap.add_argument("--demo", action="store_true", help="run on synthetic data as a smoke test")
    args = ap.parse_args()

    if args.demo:
        df = demo_data()
        print("=" * 72)
        print("SYNTHETIC DATA: smoke test only. These numbers are not study results.")
        print("=" * 72)
    elif args.csv:
        df = pd.read_csv(args.csv)
    else:
        ap.error("give a CSV path or use --demo")

    needed = {"ntl_recovery", "pop_density", args.rwi_col}
    missing = needed - set(df.columns)
    if missing:
        sys.exit(f"Missing column(s) in CSV: {sorted(missing)}. Found: {list(df.columns)}")

    res = fit_ols(df, "ntl_recovery", ["pop_density", args.rwi_col])
    f = res["fit"]
    pd.options.display.float_format = "{:.4f}".format
    print(res["table"].to_string(index=False))
    print(f"\nn = {f['n']}  (paper: {N_PAPER})   R2 = {f['r2']:.3f}   adj. R2 = {f['adj_r2']:.3f}"
          f"   F = {f['f']:.2f} (p = {f['f_p']:.4f})   RMSE = {f['rmse']:.4f}")

    if args.out and not args.demo:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        res["table"].to_csv(args.out, index=False)
        print(f"Saved {args.out}")


if __name__ == "__main__":
    main()
