/**
 * Flood inundation mapping and post-flood recovery assessment, Feni District, Bangladesh
 * ---------------------------------------------------------------------------------------
 * Sentinel-1 SAR change detection  ->  VIIRS night-time-lights recovery index
 * ->  sampling at Meta Relative Wealth Index points  ->  OLS regression.
 *
 * Paste this file into the Google Earth Engine Code Editor (https://code.earthengine.google.com)
 * and press Run. Everything a user is expected to change lives in CONFIG below.
 *
 * Before running, read the three "ASSUMPTION" notes: the paper names these inputs but not
 * the exact asset path / property names, so they are set to sensible defaults here.
 */

// =====================================================================================
// 0. CONFIG
// =====================================================================================
var CONFIG = {
  // ASSUMPTION 1: district boundary. The paper filters an administrative-boundary
  // collection on "ADM2 name = Feni"; FAO GAUL level 2 has exactly that property.
  boundary: {
    asset: 'FAO/GAUL/2015/level2',
    countryField: 'ADM0_NAME', country: 'Bangladesh',
    districtField: 'ADM2_NAME', district: 'Feni'
  },

  // Sentinel-1 windows (end date is exclusive in Earth Engine).
  s1: {
    before: ['2024-07-01', '2024-08-01'],   // July 2024   -> pixel-wise median
    after:  ['2024-08-01', '2024-09-01'],   // August 2024 -> pixel-wise minimum
    orbitPass: 'ASCENDING',
    polarisation: 'VV',
    speckleRadiusM: 100,                    // focal-median, square kernel
    thresholdDb: 4.25                       // flooded where (before - after) > threshold
  },

  // VIIRS Black Marble windows (end date is exclusive).
  ntl: {
    band: 'Gap_Filled_DNB_BRDF-Corrected_NTL',
    pre:      ['2024-01-01', '2024-07-01'], // Jan-Jun 2024
    post:     ['2024-08-15', '2024-09-01'], // 15-31 Aug 2024
    recovery: ['2025-01-01', '2025-07-01'], // Jan-Jun 2025
    epsilon: 0.1                            // keeps the denominator away from zero
  },

  populationYear: 2020,

  // ASSUMPTION 2: Meta Relative Wealth Index points. Download the Bangladesh CSV from
  // Humanitarian Data Exchange, upload it under Assets > New > Table upload (use the
  // latitude / longitude columns as geometry) and put the asset path here.
  rwi: {
    asset: 'users/YOUR_USERNAME/rwi_bangladesh',
    property: 'rwi'
  },

  // ASSUMPTION 3: analysis scale. The paper uses a nominal 100 m scale for area and sampling.
  scaleM: 100,

  exportToDrive: false                      // set true to export the table and flood mask
};

// =====================================================================================
// 1. STUDY AREA
// =====================================================================================
var roi = ee.FeatureCollection(CONFIG.boundary.asset)
  .filter(ee.Filter.eq(CONFIG.boundary.countryField, CONFIG.boundary.country))
  .filter(ee.Filter.eq(CONFIG.boundary.districtField, CONFIG.boundary.district))
  .geometry();

Map.centerObject(roi, 10);
Map.addLayer(roi, {color: 'black'}, 'Feni District', true, 0.6);

// =====================================================================================
// 2. FLOOD MAPPING: bi-temporal Sentinel-1 change detection
// =====================================================================================
var s1 = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(roi)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', CONFIG.s1.polarisation))
  .filter(ee.Filter.eq('orbitProperties_pass', CONFIG.s1.orbitPass))
  .select(CONFIG.s1.polarisation);

function despeckle(img) {
  return img.focalMedian(CONFIG.s1.speckleRadiusM, 'square', 'meters');
}

// Baseline: median of all July scenes = stable estimate of normal backscatter.
var before = despeckle(
  s1.filterDate(CONFIG.s1.before[0], CONFIG.s1.before[1]).median()
).clip(roi);

// Post-flood: minimum of all August scenes keeps the lowest (water-like) backscatter.
var after = despeckle(
  s1.filterDate(CONFIG.s1.after[0], CONFIG.s1.after[1]).min()
).clip(roi);

// Backscatter is already in dB, so a difference equals a linear-power ratio.
var deltaDb = before.subtract(after).rename('delta_db');

var floodBinary = deltaDb.gt(CONFIG.s1.thresholdDb).rename('flood');   // 0/1
var floodMask = floodBinary.selfMask();                                  // 1 where flooded

// Total flooded area in km2.
var floodAreaKm2 = ee.Number(
  floodBinary.multiply(ee.Image.pixelArea())
    .reduceRegion({
      reducer: ee.Reducer.sum(),
      geometry: roi,
      scale: CONFIG.scaleM,
      maxPixels: 1e13
    }).get('flood')
).divide(1e6);

print('Flooded area (km2):', floodAreaKm2);   // the paper reports about 202 km2

Map.addLayer(deltaDb, {min: 0, max: 8, palette: ['white', 'blue']}, 'Backscatter change (dB)', false);
Map.addLayer(floodMask, {palette: ['0000ff']}, 'Flood extent', true);

// =====================================================================================
// 3. NIGHT-TIME-LIGHTS RECOVERY INDEX (inside the flood mask)
// =====================================================================================
var viirs = ee.ImageCollection('NASA/VIIRS/002/VNP46A2').select(CONFIG.ntl.band);

function meanNtl(range) {
  return viirs.filterDate(range[0], range[1]).mean();
}

var ntlPre = meanNtl(CONFIG.ntl.pre);
var ntlPost = meanNtl(CONFIG.ntl.post);
var ntlRecovery = meanNtl(CONFIG.ntl.recovery);

// NTL recovery = (NTL_recovery - NTL_post) / (NTL_pre + 0.1)
var recoveryIndex = ntlRecovery.subtract(ntlPost)
  .divide(ntlPre.add(CONFIG.ntl.epsilon))
  .rename('ntl_recovery')
  .updateMask(floodMask)
  .clip(roi);

Map.addLayer(recoveryIndex, {min: -0.4, max: 1.4, palette: ['cyan', 'white', 'red']},
  'NTL recovery index (flood mask)', false);

// =====================================================================================
// 4. POPULATION DENSITY (WorldPop 100 m, inside the flood mask)
// =====================================================================================
var population = ee.ImageCollection('WorldPop/GP/100m/pop')
  .filter(ee.Filter.eq('country', 'BGD'))
  .filter(ee.Filter.eq('year', CONFIG.populationYear))
  .mosaic()
  .rename('pop_density')
  .updateMask(floodMask)
  .clip(roi);

Map.addLayer(population, {min: 0, max: 20, palette: ['lime', 'red']},
  'Population (flood mask)', false);

// =====================================================================================
// 5. SAMPLE AT RELATIVE WEALTH INDEX POINTS
// =====================================================================================
var rwiPoints = ee.FeatureCollection(CONFIG.rwi.asset).filterBounds(roi);
print('RWI points inside Feni (paper: 189):', rwiPoints.size());

var predictors = recoveryIndex.addBands(population);

var samples = predictors.sampleRegions({
  collection: rwiPoints,
  properties: [CONFIG.rwi.property],
  scale: CONFIG.scaleM,
  geometries: true
}).filter(ee.Filter.notNull(['ntl_recovery', 'pop_density', CONFIG.rwi.property]));

print('Points used in the regression (paper: 26):', samples.size());
Map.addLayer(samples, {color: 'blue'}, 'Regression points', true);

// =====================================================================================
// 6. OLS REGRESSION
//    NTL recovery = b0 + b1 * population density + b2 * RWI + error
// =====================================================================================
var withConstant = samples.map(function (f) { return f.set('constant', 1); });

var fit = withConstant.reduceColumns({
  reducer: ee.Reducer.linearRegression({numX: 3, numY: 1}),
  selectors: ['constant', 'pop_density', CONFIG.rwi.property, 'ntl_recovery']
});

var coefficients = ee.Array(fit.get('coefficients')).project([0]).toList();
print('b0 (intercept):', coefficients.get(0));          // paper: 0.520
print('b1 (population density):', coefficients.get(1)); // paper: -0.0139
print('b2 (wealth index):', coefficients.get(2));       // paper: 0.318
print('Residual RMSE:', ee.Array(fit.get('residuals')).get([0]));

// =====================================================================================
// 7. EXPORTS
//    Standard errors, p-values and R2 are not returned by linearRegression, so export
//    the sampled table and run analysis/ols_regression.py on it.
// =====================================================================================
if (CONFIG.exportToDrive) {
  Export.table.toDrive({
    collection: samples,
    description: 'feni_regression_samples',
    fileFormat: 'CSV',
    selectors: ['ntl_recovery', 'pop_density', CONFIG.rwi.property]
  });

  Export.image.toDrive({
    image: floodBinary.toByte(),
    description: 'feni_flood_mask_2024',
    region: roi,
    scale: CONFIG.scaleM,
    maxPixels: 1e13
  });
}
