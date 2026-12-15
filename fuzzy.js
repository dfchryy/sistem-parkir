"use strict";
/* Fuzzy Mamdani untuk tarif parkir dinamis.
   Input : okupansi area (0-100 %), durasi parkir (0-5 jam)
   Output: tarif per jam (0-10 ribu rupiah) */
const Fuzzy = (() => {
  // Fungsi keanggotaan trapesium (a <= b <= c <= d). Segitiga: b == c.
  const trap = (x, a, b, c, d) => {
    if (x < a || x > d) return 0;
    if (x >= b && x <= c) return 1;
    if (x < b) return (x - a) / (b - a);
    return (d - x) / (d - c);
  };

  const OCC = {
    Rendah: x => trap(x, 0, 0, 30, 50),
    Sedang: x => trap(x, 30, 50, 50, 70),
    Tinggi: x => trap(x, 50, 70, 100, 100)
  };
  const DUR = {
    Singkat: x => trap(x, 0, 0, 1, 3),
    Lama: x => trap(x, 1, 3, 5, 5)
  };
  const OUT = {
    Murah: z => trap(z, 0, 0, 2, 4),
    Sedang: z => trap(z, 2, 5, 5, 8),
    Mahal: z => trap(z, 6, 8, 10, 10)
  };

  // [okupansi, durasi, tarif]
  const RULES = [
    ["Sedang", "Singkat", "Murah"],
    ["Sedang", "Lama", "Sedang"],
    ["Tinggi", "Singkat", "Sedang"],
    ["Tinggi", "Lama", "Mahal"],
    ["Rendah", "Singkat", "Murah"],
    ["Rendah", "Lama", "Sedang"]
  ];

  const Z_POINTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // titik diskrit defuzzifikasi

  function compute(occ, dur) {
    occ = Math.min(100, Math.max(0, occ));
    dur = Math.min(5, Math.max(0, dur));

    // 1. Fuzzifikasi
    const fo = {}, fd = {};
    for (const k in OCC) fo[k] = OCC[k](occ);
    for (const k in DUR) fd[k] = DUR[k](dur);

    // 2. Inferensi: AND = min
    const rules = RULES.map(([o, d, t], i) => ({
      id: i + 1, occ: o, dur: d, out: t, alpha: Math.min(fo[o], fd[d])
    }));

    // 3. Agregasi: max per himpunan output
    const agg = { Murah: 0, Sedang: 0, Mahal: 0 };
    rules.forEach(r => { agg[r.out] = Math.max(agg[r.out], r.alpha); });

    // 4. Defuzzifikasi: centroid titik diskrit
    const aggMu = z => Math.max(...Object.keys(OUT).map(k => Math.min(agg[k], OUT[k](z))));
    const points = Z_POINTS.map(z => ({ z, mu: aggMu(z), zmu: z * aggMu(z) }));
    const sumMu = points.reduce((s, p) => s + p.mu, 0);
    const sumZMu = points.reduce((s, p) => s + p.zmu, 0);
    const z = sumMu > 0 ? sumZMu / sumMu : 0;

    return { occ, dur, fo, fd, rules, agg, points, sumMu, sumZMu, z, rate: z * 1000, aggMu };
  }

  return { compute, OCC, DUR, OUT, RULES };
})();

if (typeof module !== "undefined") module.exports = Fuzzy;
