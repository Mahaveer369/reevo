# ReEvo-VRPAgent Berth Allocation, Quay Crane Scheduling & Production Terminal Operations Workbench

**A Verified Research-to-Production Maritime Optimization Platform combining LLM-Guided Hyper-Heuristics (`ReEvo` + `VRPAgent`), a 6-Paper Academic Benchmark Suite (`CBAP` / `C/T-V BACAP` / Event-Driven `DCBAP`), and a 13-Rule Real-World Container Terminal Operations Engine.**

---

## 1. Executive Summary & Research Pivot (`TSP-ACO` $\to$ Berth Allocation System)

This repository evolves the upstream **ReEvo** framework ([Ye et al., 2024](https://arxiv.org/abs/2402.01145)) and **VRPAgent** (*TMLR* 2026) from homogeneous Euclidean TSP-ACO to the **Berth Allocation & Quay Crane Assignment System (`CBAP` / `C/T-V BACAP` / `DCBAP`)** — and extends it all the way to a **production-ready 13-rule terminal operations control system**.

### Why TSP-ACO Hit an Algorithmic Ceiling vs. Why Berth Allocation Succeeds
1. **Why TSP-ACO Plateaued:**
   - **Single Homogeneous Edge Feature ($d_{ij}$):** Our algebraic audit of `problems/tsp_aco/test.ipynb` proved that the evolved `correlation_matrix[j][j]` diagonal is identically $1.0$ for all $j$, collapsing the learned prior to a static power-law of distance.
   - **2-Opt Basin Collapse:** Running 2-Opt after every ant tour projects different constructive tours into the exact same local minimum basin.
2. **Why Berth Allocation & Crane Scheduling Succeeds:**
   - **6 Coupled Spatiotemporal & Resource Dimensions:** Every vessel $i \in V$ couples arrival ETA $a_i$, hull length $L_i$ (+10% safety clearance), crane workload $c_i$, crane bounds $[q_i^{\min}, q_i^{\max}]$, preferred yard stack $b_i^0$, and priority weight $w_i$.
   - **Proved FIFP Suboptimality:** Strict First-In-First-Planning (`FIFP`) creates unusable quay slivers ($<110\text{ m}$) and forces excessive yard-truck travel (**5694.3 m** mean offset vs. **942.1 m** with our solver — an **83.5% reduction**).
   - **Decoupled Architecture:** Hard maritime physics stay exact inside our 3-Stage Quay Crane Decoder & independent verifier, while ReEvo/VRPAgent drives compact, interpretable spatiotemporal priority and corner-insertion scoring.

---

## 2. Synthesis of All 6 Peer-Reviewed Papers + ReEvo/VRPAgent

All 6 literature baselines were faithfully re-implemented from the mathematical formulations and pseudocode of the 6 peer-reviewed papers inside one unified `BerthInstance` schema and verified by the same independent `verify_schedule()` gate:

| # | Reference Paper | What We Incorporated | Exact Code Location | What Our Solver Adds Beyond It |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Guan & Cheung** (*OR Spectrum* 26, 2004) | 2D continuous rectangle non-overlap formulation, lower bound decomposition, and pairwise vessel swaps. | `problems/berth_allocation/model.py` (`rectangles_conflict` L169, `compute_analytical_lower_bound` L220) | Extends static CBAP to time-variant crane sharing, dynamic arrivals, and 13 production terminal constraints. |
| **2** | **Lee, Chen & Cao** (*Transp. Res. E* 46, 2010) | **Proposition 3.1** exact dominant berth corner coordinates (`0`, `L-l_i`, `b_i^0`, flush neighbor edges) + `GRASP_2`. | `problems/berth_allocation/solvers.py` (`generate_candidate_berth_positions` L333, `solve_grasp_lee2010` L735) | Replaces blind randomized construction with ReEvo spatiotemporal hole-avoidance scoring (`4554.16` $\to$ **`4400.26`**). |
| **3** | **Martin-Iradi, Pacino & Ropke** (*EJOR* 316, 2024) | Position-dependent handling time $h_i = (1+\beta|p_i-b_i^0|)h_i^0$ + **ALNS** (Shaw removal, Cost-Time removal, Regret-2 insertion). | `model.py` (`effective_handling_time` L144); `solvers.py` (`_shaw_relatedness` L1009, `_alns_destroy_and_repair` L1025, `solve_alns_martin2024` L1223) | Couples ALNS jam-unpacking with 3-Stage QC sharing, ReEvo warm-start, and UB-BB polishing (`4436.58` $\to$ **`4400.26`**, yard offset `1322.1m` $\to$ **`942.1m`**). |
| **4** | **Xu et al.** (*IEEE TITS* 26(3), 2025) | **10% hull clearance** (Eq. 5), **3-Stage Time-Variant QC Decoder** (Stage-3 horizontal yard sliding), and **TGLS** + `HMA`. | `model.py` (`spatial_clearance` L158); `solvers.py` (`_allocate_time_variant_cranes_and_start` L117, `rectify_berth_offset_stage3` L236, `target_guided_local_search` L576, `solve_hma_xu2025` L805) | Adds exact DP **non-crossing crane rail geometry** (`QC-01..QC-16`), maintenance outages, and lowers mean objective (`4486.08` $\to$ **`4400.26`**). |
| **5** | **Zou et al.** (*IEEE TETCI* 9(2), 2025) | Proof of FIFP congestion failure, releasing strict arrival order, and hierarchical swarm optimization (`I2HCSO`). | `solvers.py` (`reevo_priority_key` L1514, `solve_i2hcso_zou2025` L908) | Replaces opaque swarm particles with interpretable ReEvo priority scoring + exact B&B polish (`4506.70` $\to$ **`4400.26`**). |
| **6** | **Chen et al.** (*Ocean Eng.* 364, 2026) | **Table 10** dynamic port case, **Eq. (19)** analytical Lower Bound, 4-status locking (`Status 0` locked ships), **Event-Driven Rolling-Horizon**, and **UB-BB**. | `instances.py` (`build_chen26_table10` L53); `solvers.py` (`_branch_and_bound_window_polish` L1285, `solve_reevo_ub_bb_chen2026` L1440, `compare_rolling_horizon_strategies` L1767) | Wins Chen Table 10 (**`165.30`** vs `197.67`) and Chen `N=30` (**`2535.78`** vs `2593.64`), plus **+26.3%** dynamic rolling-horizon gain. |

---

## 3. Verified Academic Benchmark Results (7 Solvers $\times$ 7 Instances, 100% Stateless)

All metrics below are computed live via `python3 benchmarks/bap_benchmark.py` and independently validated across all 7 hard mathematical constraints by `verify_schedule()` (**61/61 static + dynamic schedules 100% feasible**, zero violations, every score strictly $\ge$ Chen Eq. 19 analytical Lower Bound):

### 3.1 Overall Cross-Benchmark Scoreboard

| Solver Method | Reference Paper | Algorithmic Family | Outright Wins | Mean Objective | Mean Imp. vs FIFP | Mean Wait (h) | Mean Berth Offset (m) | Mean Runtime (ms) | Feasibility |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `fifp_greedy` | Chen (2026) / Zou (2025) Baseline | Constructive Rule | 0 / 7 | 7873.18 | +0.00% | 621.07 h | 5694.3 m | 43.61 ms | **100% (7/7)** |
| `reevo_ub_bb_chen2026` | Chen et al. (*Ocean Eng.* 2026) | Hybrid Exact + Heuristic | 0 / 7 | 4721.20 | +31.38% | 569.64 h | 1229.3 m | 658.19 ms | **100% (7/7)** |
| `grasp_lee2010` | Lee, Chen & Cao (*TRE* 2010) | Multi-Start Metaheuristic | 0 / 7 | 4554.16 | +32.65% | 557.36 h | 1117.9 m | 659.38 ms | **100% (7/7)** |
| `i2hcso_zou2025` | Zou et al. (*IEEE TETCI* 2025) | Swarm Intelligence | 2 / 7 | 4506.70 | +33.76% | 547.29 h | 1255.7 m | 1143.72 ms | **100% (7/7)** |
| `hma_xu2025` | Xu et al. (*IEEE TITS* 2025) | Evolutionary Memetic | 1 / 7 | 4486.08 | +33.97% | 560.71 h | 1145.0 m | 871.25 ms | **100% (7/7)** |
| `alns_martin2024` | Martin-Iradi et al. (*EJOR* 2024) | Large Neighborhood Search | 1 / 7 | 4436.58 | +32.87% | **529.07 h** | 1322.1 m | 937.42 ms | **100% (7/7)** |
| **`reevo_vrpagent_bap` (Ours)** | **Proposed ReEvo + VRPAgent + 3-Stage QC + UB-BB** | **LLM-Guided Hyper-Heuristic** | **3 / 7** | **4400.26** | **+36.12%** | 538.64 h | **942.1 m** | 2568.33 ms | **100% (7/7)** |

### 3.2 Per-Instance Objective Breakdown

| Instance | Ships / Quay / Cranes | Analytical LB | FIFP Greedy | GRASP (Lee 10) | HMA (Xu 25) | I2HCSO (Zou 25) | ALNS (Martin 24) | UB-BB (Chen 26) | **ReEvo-VRPAgent (Ours)** | **Gain vs FIFP** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `chen26_table10` | 10 / 1200m / Pos-Dep | 118.09 | 226.89 | 191.69 | 166.65 | 188.95 | 197.67 | 197.67 | **165.30** | **+27.15%** |
| `chen26_n20` | 20 / 1200m / Pos-Dep | 380.99 | 1466.34 | 1104.36 | 1104.36 | **1097.81** | 1104.36 | 1103.49 | 1103.49 | +24.75% |
| `chen26_n30` | 30 / 1200m / Pos-Dep | 580.87 | 3361.28 | 2593.64 | 2683.79 | 2593.64 | 2581.77 | 2593.64 | **2535.78** | **+24.56%** |
| `xu25_bacap_20` | 20 / 1000m / 20 QCs | 366.20 | 6530.10 | 3437.70 | 3437.70 | 3437.70 | 3397.30 | 3437.70 | **3194.80** | **+51.08%** |
| `xu25_bacap_30` | 30 / 1200m / 24 QCs | 567.90 | 14378.00 | 8038.60 | 7898.10 | 7764.50 | **7438.80** | 8038.60 | 7764.50 | +46.00% |
| `xu25_bacap_40` | 40 / 1500m / 30 QCs | 800.80 | 25770.20 | 14108.00 | **13640.90** | 14213.90 | 13865.10 | 15200.50 | 13765.40 | +46.58% |
| `martin24_cbap_25` | 25 / 1000m / Pos-Dep | 510.52 | 3379.44 | 2405.14 | 2471.04 | **2250.43** | 2471.04 | 2476.79 | 2272.57 | +32.75% |

### 3.3 Event-Driven Rolling-Horizon Dynamic BAP (Chen et al. 2026 Section 4.3)

| Scenario | Strategy | Trigger | Stages | Total Objective | Waiting (h) | Berth Offset (m) | Avg Replan Shift (m) | Feasibility |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `chen26_table10` | `NR-FIFP` | Static Non-Rolling | 1 | 226.89 | 26.50 h | 1770.0 m | 0.0 m | **100%** |
| `chen26_table10` | `TDBB-6h` | Time-Driven (6h) | 3 | 170.93 | 28.50 h | 390.0 m | 0.0 m | **100%** |
| `chen26_table10` | **`ReEvo-ED-UB-BB`** | **Event-Driven + UB-BB** | 6 | **167.25** | **25.50 h** | **355.0 m** | 17.5 m | **100%** |
| `xu25_bacap_20` | `NR-FIFP` | Static Non-Rolling | 1 | 6530.10 | 178.00 h | 3490.0 m | 0.0 m | **100%** |
| `xu25_bacap_20` | `EDBB-Chen26` | Event-Driven + UB-BB | 6 | 3503.20 | 227.00 h | 330.0 m | 6.1 m | **100%** |
| `xu25_bacap_20` | **`ReEvo-ED-UB-BB`** | **Event-Driven + ReEvo** | 6 | **3267.70** | **212.00 h** | **150.0 m** | **0.3 m** | **100%** |

---

## 4. Real-World Production Maritime Terminal Engine (6 Enterprise Layers, 13-Rule Gate)

Beyond the 6 academic papers, this workbench includes a **zero-dependency Node.js Production Terminal Operations Engine** (`lib/terminal_ops_engine.js`, mirrored in Python at `problems/berth_allocation/terminal_ops.py`) enforcing **13 hard operational rules**:

1. **Non-Crossing Quay Crane Rail Geometry (`QC-01..QC-16`)**: Exact Dynamic Programming (`assignNonCrossingCranesForHour`) partitions rail cranes into strictly contiguous, monotonic non-crossing bands `[c_start, c_end]` (`c_end(left_ship) < c_start(right_ship)`) respecting physical boom reach.
2. **Water Depth (Draft), Under-Keel Clearance (`1.5m UKC`) & Semi-Diurnal Tide Windows**: Models 3 dredged quay depth zones (`12.0m` Shallow Feeder, `14.5m` Panamax, `17.0m` Deep ULCV) plus hourly M2 tidal wave (`+0.1m` to `+2.1m`), blocking deep-draft ULCVs from unsafe shallow zones or low-tide windows.
3. **Discrete Mooring Bollards, Curved-Quay Knuckle Joint & Crane Maintenance Outages**: Enforces `25m` mooring bollard snapping (`B00..B48`), blocks hulls from straddling the `600m ± 15m` 15° curved-quay knuckle joint, and strictly routes cranes around scheduled maintenance outages (e.g., `QC-06` offline `T+6..13h`).
4. **Stevedore Labor Shifts & Union Gang Rules**: Models Day (`06–14h`, max 14 gangs, `1.0x`), Swing (`14–22h`, max 12 gangs, `1.35x`), and Night (`22–06h`, max 9 gangs, `1.8x`) shifts with 75% changeover handover productivity and union overtime cost accounting.
5. **Live Port Data Feeds & TOS Connectors (`lib/port_feeds.js`)**:
   - **AIS Vessel GPS/SOG/ETA JSON** parser (computes ETA from distance-to-pilot-station & knots).
   - **UN/EDIFACT BAPLIE** container stowage parser (`UNH`, `TDT`, `DTM`, `LOC`, `EQD`, `MEA`) deriving crane workload & preferred yard bay.
   - Bidirectional **Navis N4**, **CyberLogitec OPUS**, and **Tideworks Mainsail** import/export adapters.
6. **Human Planner Override + Enterprise Ops (`lib/enterprise_security.js`)**:
   - Interactive drag-and-drop & precision manual override UI gated by live 13-rule dry-run and server-side safety verification (HTTP `422` block on unsafe moves).
   - Role-Based Access Control (`viewer`, `planner`, `admin`), first-run Admin password setup (`crypto.scryptSync` + `TERMINAL_ADMIN_PASSCODE` env override), HMAC-SHA256 in-memory `Authorization: Bearer` tokens, append-only audit log (`data/terminal_audit.jsonl`), and `/api/ready` + HA active/standby failover drill.

---

## 5. Interactive 7-Tab Research & Operations Web Workbench

| Tab | View | Purpose |
| :-: | :--- | :--- |
| **1** | **Berth Allocation Benchmarks** | Complete 7-solver $\times$ 7-instance comparative scoreboard & per-instance breakdown. |
| **2** | **2D Berth-Time & Crane Diagram** | Visual 2D spatiotemporal packing, yard-offset deviation vectors, hourly QC load chart, and 7-rule verifier checklist. |
| **3** | **Rolling Horizon & Live Heuristic Sandbox** | Chen et al. (2026) dynamic simulator + live Python `custom_bap_scorer` compiler & verifier. |
| **4** | **Proof of Legitimacy & Top 30 Defense Q&A** | 5-stamp zero-hardcoding proof, 6-paper takeaway map, and searchable Top 30 Professor/PhD defense Q&As. |
| **5** | **Prior JSSP & TSP-MMAS Audit Archive** | Preserved OR-Library JSSP results and dead-code algebraic proof from `problems/tsp_aco/test.ipynb`. |
| **6** | **Visual Story & Flow (5th-Grade Guide)** | Complete 9-section (`S0–S8`) SVG Visual Atlas of `proof.txt` with real-time uses & exact `file :: function [line]` paths. |
| **7** | **Live Terminal Ops & Enterprise Control** | Interactive 13-rule production berth-tide-bollard diagram, drag-and-drop overrides, non-crossing `QC-01..QC-16` matrix, AIS/BAPLIE/TOS feeds, RBAC, HA failover, and immutable audit trail. |

---

## 6. Repository Architecture Map

```text
├── server.js                                  # Zero-dependency Node.js HTTP server (port 3000, Cloud Run ready)
├── lib/
│   ├── terminal_ops_engine.js                 # 13-rule production berth + non-crossing QC rail + tide + shift solver
│   ├── port_feeds.js                          # AIS GPS/ETA, UN/EDIFACT BAPLIE, Navis N4 / OPUS / Tideworks adapters
│   └── enterprise_security.js                 # scrypt RBAC auth, HMAC Bearer tokens, JSONL audit log, HA failover
├── problems/berth_allocation/
│   ├── model.py                               # Unified CBAP/BACAP/DCBAP math model, Eq. (19) LB, 7-rule verifier
│   ├── instances.py                           # 7 benchmark datasets (Chen Table 10, Chen N20/30, Xu 20/30/40, Martin 25)
│   ├── solvers.py                             # All 7 solvers (6 literature baselines + solve_reevo_vrpagent_bap + rolling horizon)
│   ├── eval.py                                # Live custom Python BAP heuristic sandbox & VRPAgent evaluator
│   ├── terminal_ops.py                        # Python mirror of the 6 real-world physical terminal constraints
│   └── tests/test_bap_correctness.py          # 5-test Python academic correctness & feasibility suite
├── benchmarks/
│   ├── bap_benchmark.py                       # Standalone 7x7 + Rolling-Horizon benchmark runner
│   └── results/                               # Verified CSVs + UI snapshot JSON
├── tests/terminal_ops.test.mjs                # 8-test Node.js production terminal ops, feeds & RBAC security suite
├── static/                                    # 7-tab interactive frontend (index.html, app.js, terminal_ops.js, styles.css)
├── proof.txt                                  # Printable Technical Research Report & Legitimacy Proof Certificate
└── .env.example                               # Optional TERMINAL_ADMIN_PASSCODE secret placeholder
```

---

## 7. Quickstart, Live Verification & Cloud Run Deployment

```bash
# 1. Run all 8 Node.js Production Terminal Ops, Feed & RBAC Security tests
node --test tests/terminal_ops.test.mjs

# 2. Run all 5 Python Research Benchmark & Feasibility unit tests
python3 -m unittest discover -s problems/berth_allocation/tests -v

# 3. Syntax-check build & lint (zero npm dependencies required)
npm run build && npm run lint

# 4. Re-generate the full 7x7 + Rolling-Horizon academic benchmark from scratch
python3 benchmarks/bap_benchmark.py

# 5. Start the Web Workbench (runs natively on Node.js port 3000 — no Python required on Cloud Run)
npm start
```

### Deployment Checklist (Cloud Run / Shared URL)
- Runs natively via `npm start` (`node server.js` on `process.env.PORT || 3000`) with **zero external npm packages** and **no Python runtime dependency** in production containers.
- Before sharing the deployed URL, either configure **`TERMINAL_ADMIN_PASSCODE`** in your deployment environment secrets (see `.env.example`) or claim the one-time first-run Admin password directly inside **Tab 7**.
