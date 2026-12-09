# Known Limitations

1. **Benchmark vs. Live Utility Data:** BattLeDIM L-Town is a synthetic benchmark; no live SCADA feed is connected.
2. **Continuous Background Leaks in 2019:** Four 2018 incipient leaks (`p257`, `p427`, `p810`, `p654`) persist throughout 2019, so binary "any leak" is always `1` in `test_2019`. Models therefore target elevated leakage (`>= 30 m³/h`) and continuous leak flow (`m³/h`).
3. **Tree Extrapolation Ceiling:** Tree-based regressors cannot extrapolate above the 2018 max (`80.04 m³/h`) onto 2019 peaks (`141.38 m³/h`), motivating linear `Ridge` severity estimation.
4. **Sensor Sparsity & PRV Damping:** Only 33 of 782 junctions have pressure sensors, and PRVs/tank stabilize head during small leaks (`0.019 m` drop in WNTR PDD runs), limiting single-pipe localization precision.
5. **Water Temperature:** Out of scope for v1.
