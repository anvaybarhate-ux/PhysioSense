# Ground-Truth Annotation & Evaluation Protocol

## 1. Manual Rep Counts (`R_man`) and Labels
- **Manual rep count (`R_man`):** For each Research Recording JSON or local evaluation video clip (`[clip_start_s, clip_end_s]`), the researcher counts completed repetitions directly from the recording / video playback according to the exercise's movement cycle (extension -> flexion past target phase -> return to extension) without relying on the system's automated counter.
- **Intended label:** Each recording is tagged prior to capture with `intended_label` (`correct`, `insufficient_rom`, `excessive_rom`, `wrong_alignment`, `too_fast`, `incomplete_rep`, or `compensation`) to provide ground truth for classification metrics (`accuracy`, `precision`, `recall`, `F1`).
- **Rep-count accuracy & error:**
  - `rep_count_accuracy = (1 - |R_sys - R_man| / R_man) * 100`
  - `MAE = mean(|R_sys - R_man|)`
  - `robustness_drop = metric_in_condition - metric_baseline`

## 2. Single-Subject & Monocular Limitations
- **Single-subject limitation:** Pilot recordings collected with a single subject (`S01`) cannot establish population-level generalization across diverse body proportions, clothing, skin tones, camera hardware, or clinical mobility impairments. All single-subject findings must be reported as pilot/feasibility observations rather than clinical validation.
- **Monocular 3D world-landmark caveat:** MediaPipe `world_landmarks_3d` inferred from a single RGB camera are **model estimates**, not physically measured depth. Experiment V (`run_experiment_V.js`) compares 2D vs. 3D peak-angle spread across viewpoints (`front`, `side`, `45deg`) without assuming 3D outperforms 2D.
- **Synthetic test data:** Sequences from `research/tests/synthetic_reps.js` are strictly for unit-testing the rep counter and hysteresis and are excluded from all reported evidence tables and CSV exports.

## 3. Reproducibility & No Hand-Copied Numbers
- **Never copy numbers into any document by hand.**
- Run experiments via:
  - `node research/eval/run_experiment_A.js`
  - `node research/eval/run_experiment_D.js`
  - `node research/eval/run_experiment_V.js`
- Each run writes timestamped CSVs, SVG figures, and `metadata.json` (with `config`, `seed`, and `commit_hash`) under `research/results/<experiment>/<timestamp>/`.
- Regenerate all Markdown and LaTeX tables directly from CSVs via:
  - `node research/eval/make_tables.js`
