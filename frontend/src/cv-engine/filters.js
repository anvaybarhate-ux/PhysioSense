/**
 * Low-pass / One-Euro smoothing filters for 2D/3D pose landmarks and scalar signals.
 * Default smoothing_mode remains 'ema' unless benchmarked One-Euro meets retention & noise criteria.
 */

function smoothingFactor(te, cutoff) {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

function exponentialSmoothing(a, x, xPrev) {
  return a * x + (1 - a) * xPrev;
}

export function createOneEuroFilter({ minCutoff = 1.5, beta = 5.0, dCutoff = 1.0 } = {}) {
  let xPrev = null;
  let dxPrev = 0;
  let tPrev = null;

  return {
    filter(x, tMs) {
      if (xPrev === null || tPrev === null) {
        xPrev = x;
        dxPrev = 0;
        tPrev = tMs;
        return x;
      }

      const te = Math.max(1e-4, (tMs - tPrev) / 1000);
      const aD = smoothingFactor(te, dCutoff);
      const dx = (x - xPrev) / te;
      const dxHat = exponentialSmoothing(aD, dx, dxPrev);

      const cutoff = minCutoff + beta * Math.abs(dxHat);
      const a = smoothingFactor(te, cutoff);
      const xHat = exponentialSmoothing(a, x, xPrev);

      xPrev = xHat;
      dxPrev = dxHat;
      tPrev = tMs;
      return xHat;
    },
    reset() {
      xPrev = null;
      dxPrev = 0;
      tPrev = null;
    }
  };
}

export function createLandmarkSmoother({
  mode = 'ema',
  emaAlpha = 0.4,
  minCutoff = 1.5,
  beta = 5.0,
  dCutoff = 1.0
} = {}) {
  let prevEma = [];
  let oneEuroFilters = new Map();

  function getAxisFilters(idx) {
    if (!oneEuroFilters.has(idx)) {
      oneEuroFilters.set(idx, {
        x: createOneEuroFilter({ minCutoff, beta, dCutoff }),
        y: createOneEuroFilter({ minCutoff, beta, dCutoff }),
        z: createOneEuroFilter({ minCutoff, beta, dCutoff })
      });
    }
    return oneEuroFilters.get(idx);
  }

  return {
    smooth(rawLandmarks, tMs = performance.now()) {
      if (!Array.isArray(rawLandmarks) || rawLandmarks.length === 0) {
        prevEma = [];
        oneEuroFilters.clear();
        return [];
      }

      if (mode === 'one_euro') {
        return rawLandmarks.map((lm, idx) => {
          const f = getAxisFilters(idx);
          return {
            x: f.x.filter(lm.x, tMs),
            y: f.y.filter(lm.y, tMs),
            z: f.z.filter(lm.z ?? 0, tMs),
            visibility: lm.visibility
          };
        });
      }

      // Default: EMA
      const smoothed = [];
      for (let i = 0; i < rawLandmarks.length; i++) {
        const current = rawLandmarks[i];
        const prev = prevEma[i];
        if (prev) {
          smoothed[i] = {
            x: prev.x + emaAlpha * (current.x - prev.x),
            y: prev.y + emaAlpha * (current.y - prev.y),
            z: prev.z + emaAlpha * ((current.z ?? 0) - prev.z),
            visibility: current.visibility
          };
        } else {
          smoothed[i] = {
            x: current.x,
            y: current.y,
            z: current.z ?? 0,
            visibility: current.visibility
          };
        }
      }
      prevEma = smoothed;
      return smoothed;
    },
    reset() {
      prevEma = [];
      oneEuroFilters.clear();
    }
  };
}
