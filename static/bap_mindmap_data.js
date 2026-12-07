/**
 * AST-Verified BAP Codebase Mindmap, Call-Graph & Proof-of-Work Terminology Data.
 *
 * Shared pure module (UMD) used by both:
 *  - Browser UI (`static/mindmap_workbench.js` in Session 9)
 *  - Deterministic Node unit tests (`tests/bap_mindmap.test.mjs`), which verify
 *    that every `.py` file and every function listed here exists on disk and
 *    every call edge / terminology link resolves cleanly.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BAP_MINDMAP_DATA = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PROVENANCE_META = {
    paper: {
      id: "paper",
      label: "Paper-Extracted",
      color: "#1d4ed8",
      bg: "#eff6ff",
      border: "#bfdbfe",
      description: "Implemented directly from published mathematical equations or pseudocode.",
    },
    reevo: {
      id: "reevo",
      label: "Proposed ReEvo / VRPAgent (Ours)",
      color: "#047857",
      bg: "#ecfdf5",
      border: "#a7f3d0",
      description: "Original hyper-heuristic scoring, synthesis, or live evolutionary sandbox added by us.",
    },
    exact_audit: {
      id: "exact_audit",
      label: "Exact MILP & Audit / Ops Infrastructure",
      color: "#6d28d9",
      bg: "#f5f3ff",
      border: "#ddd6fe",
      description: "Exact Lee (2010) Gurobi MILP formulation, 7-rule verifier, physical port safety, or benchmark harness.",
    },
  };

  const FILES = [
    {
      id: "file_model",
      path: "problems/berth_allocation/model.py",
      shortName: "model.py",
      role: "Core Physics, Objective, Analytical LB & 7-Rule Verifier",
      provenance: "exact_audit",
      accent: "#6d28d9",
      summary:
        "Defines the 4 data contracts (Vessel, ScheduledVessel, BerthInstance, BerthSchedule), position-dependent handling time, 10% hull clearance, 2D rectangle collision math, unified weighted cost, Analytical LB Eq. (19), and the independent 7-constraint feasibility referee.",
      papers: [
        "Guan & Cheung (OR Spectrum 2004)",
        "Lee, Chen & Cao (TRE 2010)",
        "Martin-Iradi et al. (EJOR 2024)",
        "Xu et al. (IEEE TITS 2025)",
        "Zou et al. (IEEE TETCI 2025)",
        "Chen et al. (Ocean Eng. 2026)",
      ],
    },
    {
      id: "file_instances",
      path: "problems/berth_allocation/instances.py",
      shortName: "instances.py",
      role: "7 Benchmark Port Instances (CBAP, C/T-V BACAP, DCBAP)",
      provenance: "paper",
      accent: "#1d4ed8",
      summary:
        "Encodes exact published vessel tables (Chen et al. 2026 Table 10, N=10) and seeded real-ship generators for Chen (2026) N=20/30, Xu & Zou (2025) BACAP N=20/30/40, and Martin-Iradi (2024) position-dependent CBAP N=25.",
      papers: [
        "Chen et al. (2026) Table 10 & Alg. 2",
        "Xu et al. (2025) Sec. V-A",
        "Zou et al. (2025)",
        "Martin-Iradi et al. (2024)",
      ],
    },
    {
      id: "file_solvers",
      path: "problems/berth_allocation/solvers.py",
      shortName: "solvers.py",
      role: "3-Stage Decoder, 6 Paper Baselines, ReEvo-VRPAgent & Rolling Horizon",
      provenance: "reevo",
      accent: "#047857",
      summary:
        "Houses shared 2D spatiotemporal & time-variant QC decoding primitives, 6 isolated literature solvers (FIFP, GRASP_2, HMA, I2HCSO, ALNS, UB-BB), our proposed 4-phase ReEvo-VRPAgent solver, and the Chen (2026) event-driven rolling-horizon comparator.",
      papers: [
        "All 6 Reference Papers",
        "ReEvo (Ye et al. NeurIPS 2024)",
        "VRPAgent Destroy/Repair Synthesis",
      ],
    },
    {
      id: "file_gurobi",
      path: "problems/berth_allocation/gurobi_cbap_milp.py",
      shortName: "gurobi_cbap_milp.py",
      role: "Exact Gurobi MILP (Lee et al. 2010 Sec. 3.2-3.3 Eq. 1-9)",
      provenance: "exact_audit",
      accent: "#0f766e",
      summary:
        "Models Lee, Chen & Cao (2010) Eq. (1)-(9) verbatim in gurobipy for chen26_table10 (N=2..10), proves 0.00% global optimality (Z*=25.00 for N=3; Z*=130.90 for N=10), exports .lp files, and independently audits all N(N-1) ordered pairs.",
      papers: [
        "Lee, Chen & Cao (TRE 2010) Sec. 3.2-3.3 Eq. (1)-(9)",
        "Chen et al. (2026) Table 10",
      ],
    },
    {
      id: "file_eval",
      path: "problems/berth_allocation/eval.py",
      shortName: "eval.py",
      role: "ReEvo Live Custom Heuristic Sandbox & Restricted Evaluator",
      provenance: "reevo",
      accent: "#059669",
      summary:
        "Compiles candidate LLM-evolved or user-written custom_bap_scorer() functions inside a safe restricted namespace and evaluates them head-to-head against FIFP and ReEvo-VRPAgent with 100% mathematical verification.",
      papers: ["ReEvo (Ye et al. NeurIPS 2024) Fitness Evaluator Pattern"],
    },
    {
      id: "file_terminal_ops",
      path: "problems/berth_allocation/terminal_ops.py",
      shortName: "terminal_ops.py",
      role: "Real-World Port Physics (Tide/Draft, Bollards, Non-Crossing Rails)",
      provenance: "exact_audit",
      accent: "#b45309",
      summary:
        "Extends academic BAP with industrial Terminal Operating System (TOS) safety checks: sinusoidal tidal under-keel clearance, curved quay joint/bollard forbidden zones, stevedore shift rosters, and non-crossing QC rail monotonicity.",
      papers: ["Industrial Port TOS Safety Extension (Tab 7)"],
    },
    {
      id: "file_benchmark",
      path: "benchmarks/bap_benchmark.py",
      shortName: "bap_benchmark.py",
      role: "Reproducible 7x7 Static + 12 Dynamic Benchmark Evidence Runner",
      provenance: "exact_audit",
      accent: "#334155",
      summary:
        "Executes all 7 solvers across all 7 instances (49 static runs) plus 12 rolling-horizon runs (61 total), fails hard if verify_schedule() finds any violation, and writes detailed CSV, summary CSV, and UI JSON cache.",
      papers: ["Reproducible Experimental Protocol (All 6 Papers)"],
    },
  ];

  const FUNCTIONS = [
    // =========================================================================
    // 1. problems/berth_allocation/model.py
    // =========================================================================
    {
      id: "effective_handling_time",
      name: "effective_handling_time",
      fileId: "file_model",
      lines: "L144-155",
      provenance: "paper",
      sourceLabel: "Martin-Iradi, Pacino & Ropke (EJOR 2024) Eq. (26)",
      formula: "h_i(b_i) = ceil_dt( h_i^0 * (1 + beta_pos * |b_i - b_i^0|) )",
      whyNeeded:
        "Models yard-truck travel slowdown: mooring a ship far from its preferred container stack increases handling duration linearly with berth deviation.",
      howExtracted:
        "Translated directly from Martin-Iradi et al. (2024) Eq. (26) position-dependent handling time, snapped upward to instance.time_step (0.5 h) to maintain time-grid consistency.",
      calls: [],
    },
    {
      id: "spatial_clearance",
      name: "spatial_clearance",
      fileId: "file_model",
      lines: "L158-166",
      provenance: "paper",
      sourceLabel: "Xu et al. (IEEE TITS 2025) Eq. (5) & Zou et al. (2025)",
      formula: "clr(i, j) = ceil_step( rho_safe * max(L_i, L_j) ),  rho_safe = 0.10 for BACAP",
      whyNeeded:
        "Enforces real-world mooring rope and tugboat safety buffers between adjacent vessels docked simultaneously so giant hulls cannot collide.",
      howExtracted:
        "Extracted from Xu et al. (2025) Eq. (5) 10% hull safety clearance rule (0% on pure CBAP instances like chen26_table10, 10% on xu25_bacap_20/30/40).",
      calls: [],
    },
    {
      id: "rectangles_conflict",
      name: "rectangles_conflict",
      fileId: "file_model",
      lines: "L169-191",
      provenance: "paper",
      sourceLabel: "Guan & Cheung (OR Spectrum 2004) & Lee et al. (TRE 2010)",
      formula:
        "Conflict(i,j) <=> NOT(e_i + g_t <= s_j OR e_j + g_t <= s_i) AND NOT(b_i + L_i + clr <= b_j OR b_j + L_j + clr <= b_i)",
      whyNeeded:
        "Geometric core of 2D Berth x Time packing: guarantees two vessels never occupy overlapping shoreline coordinates during overlapping hours.",
      howExtracted:
        "Standard 2D non-overlapping rectangle predicate from Guan & Cheung (2004) Relative Position Formulation, augmented with Xu (2025) spatial_clearance() and safety_time_gap.",
      calls: ["spatial_clearance"],
    },
    {
      id: "compute_vessel_cost",
      name: "compute_vessel_cost",
      fileId: "file_model",
      lines: "L194-217",
      provenance: "paper",
      sourceLabel: "Unified Eq. (1): Chen (2026), Xu (2025) & Martin-Iradi (2024)",
      formula:
        "Z_i = w_i * [ alpha_wait * (t_s,i - a_i) + alpha_handle * (t_e,i - t_s,i) + beta_dev * |b_i - b_i^0| ]",
      whyNeeded:
        "Single universal objective evaluator used identically by all 7 solvers so every comparison is 100% apples-to-apples with zero scoring bias.",
      howExtracted:
        "Synthesized Eq. (1) of Chen et al. (2026), Eq. (1) of Xu et al. (2025), and Eq. (2) of Martin-Iradi (2024) by parameterizing alpha_wait, alpha_handle, and beta_dev per instance.",
      calls: [],
    },
    {
      id: "compute_analytical_lower_bound",
      name: "compute_analytical_lower_bound",
      fileId: "file_model",
      lines: "L220-246",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) Eq. (19) & Guan & Cheung (2004)",
      formula:
        "LB = sum_{i in Locked} Z_i(b_0, t_0, h_i(b_0)) + sum_{i unlocked} w_i * alpha_handle * h_i^min",
      whyNeeded:
        "Provides an instance-level mathematical floor (e.g. LB = 118.09 on chen26_table10) to measure optimality gap and prune suboptimal branches in UB-BB.",
      howExtracted:
        "Extracted from Chen et al. (2026) Eq. (19) conflict-free relaxation: unlocked vessels get zero wait, zero berth deviation, and max cranes q_max; Status-0 locked vessels stay fixed at (b_0, t_0).",
      calls: ["compute_vessel_cost", "effective_handling_time"],
    },
    {
      id: "verify_schedule",
      name: "verify_schedule",
      fileId: "file_model",
      lines: "L249-363",
      provenance: "exact_audit",
      sourceLabel: "Independent 7-Constraint Mathematical Verifier (All 6 Papers)",
      formula:
        "Checks: (1) |S|=N unique, (2) u_i >= a_i, (3) 0 <= b_i <= S-L_i, (4) dur/QC work >= req, (5) Status-0 lock, (6) 0 pairwise overlaps, (7) sum_i q_{i,t} <= |Q|",
      whyNeeded:
        "Acts as an incorruptible mathematical referee proving every published solver result (49/49 static + 12/12 rolling runs) obeys every physical and operational constraint.",
      howExtracted:
        "Built from the union of all hard constraints across Guan (2004), Lee (2010), Martin-Iradi (2024), Xu (2025), Zou (2025), and Chen (2026); invoked inside _finalize_schedule() AND bap_benchmark.py.",
      calls: ["effective_handling_time", "rectangles_conflict"],
    },

    // =========================================================================
    // 2. problems/berth_allocation/instances.py
    // =========================================================================
    {
      id: "build_chen26_table10",
      name: "build_chen26_table10",
      fileId: "file_instances",
      lines: "L53-118",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) Table 10 (p. 17)",
      formula: "N = 10 vessels (Status 0: V0-V1, Status 2: V2-V4, Status 3: V5-V9), D = 1200 m, step = 5 m",
      whyNeeded:
        "Provides the exact published 10-vessel dynamic benchmark used for both our exact Gurobi MILP check (Tab 8) and event-driven rolling-horizon study (Tab 3).",
      howExtracted:
        "Transcribed exact lengths, ETAs, handling times, and initial berths from Table 10 (p. 17) of Chen et al. (2026), with yard-aligned preferred berths and priority weights.",
      calls: [],
    },
    {
      id: "_generate_chen26_instance",
      name: "_generate_chen26_instance",
      fileId: "file_instances",
      lines: "L121-190",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) Algorithm 2 & Table 2",
      formula: "Real ship catalog (110m-385m, 5m grid), D = 1200 m, bursty arrivals, N in {20, 30}",
      whyNeeded:
        "Generates medium and large DCBAP traffic waves (`chen26_n20`, `chen26_n30`) where multi-vessel queuing tests non-FIFP priority and 2D packing.",
      howExtracted:
        "Follows Chen et al. (2026) Algorithm 2 & Table 2 real container ship dimensions (rounded to 5 m) with deterministic seeds for 100% reproducibility.",
      calls: [],
    },
    {
      id: "_generate_xu25_bacap_instance",
      name: "_generate_xu25_bacap_instance",
      fileId: "file_instances",
      lines: "L193-286",
      provenance: "paper",
      sourceLabel: "Xu et al. (IEEE TITS 2025) Sec. V-A & Zou et al. (IEEE TETCI 2025)",
      formula: "use_crane_allocation=True, rho_safe=0.10, (N, L, |Q|) in {(20,1000,20), (30,1200,24), (40,1500,30)}",
      whyNeeded:
        "Creates coupled Continuous Berth + Time-Variant Quay Crane instances (`xu25_bacap_20/30/40`) with heavy waiting cost (alpha_wait=10) and 10% hull clearance.",
      howExtracted:
        "Implements the exact parameter regimes from Xu et al. (2025) Sec. V-A and Zou et al. (2025) with crane bounds [q_min, q_max] and crane-hour workloads.",
      calls: [],
    },
    {
      id: "_generate_martin24_cbap_instance",
      name: "_generate_martin24_cbap_instance",
      fileId: "file_instances",
      lines: "L289-346",
      provenance: "paper",
      sourceLabel: "Martin-Iradi et al. (EJOR 2024) & Lee et al. (TRE 2010)",
      formula: "N = 25, L = 1000 m, beta_pos = 0.0025 (strong position-dependent handling slowdown)",
      whyNeeded:
        "Stress-tests yard-alignment optimization where parking a ship 300 m away from its yard stack increases handling time by +75%.",
      howExtracted:
        "Modeled after Martin-Iradi et al. (2024) position-dependent CBAP benchmark family with deterministic seed for reproducible comparisons.",
      calls: [],
    },
    {
      id: "get_all_bap_instances",
      name: "get_all_bap_instances",
      fileId: "file_instances",
      lines: "L352-362",
      provenance: "exact_audit",
      sourceLabel: "Unified 7-Instance Benchmark Registry",
      formula: "Returns ordered dict of 7 instances (165 total vessels across CBAP, BACAP, DCBAP)",
      whyNeeded:
        "Single source of truth ensuring the benchmark CLI, web UI, and custom heuristic evaluator test the exact same 7 instances.",
      howExtracted:
        "Aggregates build_chen26_table10(), _generate_chen26_instance(20/30), _generate_xu25_bacap_instance(20/30/40), and _generate_martin24_cbap_instance(25).",
      calls: [
        "build_chen26_table10",
        "_generate_chen26_instance",
        "_generate_xu25_bacap_instance",
        "_generate_martin24_cbap_instance",
      ],
    },
    {
      id: "get_bap_instance",
      name: "get_bap_instance",
      fileId: "file_instances",
      lines: "L365-369",
      provenance: "exact_audit",
      sourceLabel: "Instance Lookup Helper",
      formula: "lookup(name) -> BerthInstance (raises KeyError on unknown name)",
      whyNeeded:
        "Clean validated lookup by instance key for CLI scripts, API endpoints, and live ReEvo sandbox runs.",
      howExtracted:
        "Reads from get_all_bap_instances() and fails fast on invalid instance names.",
      calls: ["get_all_bap_instances"],
    },

    // =========================================================================
    // 3. problems/berth_allocation/solvers.py
    // =========================================================================
    {
      id: "_earliest_feasible_start_at_berth",
      name: "_earliest_feasible_start_at_berth",
      fileId: "file_solvers",
      lines: "L57-101",
      provenance: "paper",
      sourceLabel: "Lee et al. (TRE 2010) Prop. 3.1 & Xu et al. (2025) Alg. 2",
      formula: "t_s = min { t >= a_i : [b_i, b_i+L_i+clr] x [t, t+h_i] disjoint from placed }",
      whyNeeded:
        "Finds the earliest collision-free berthing time for a vessel at a candidate shoreline coordinate without scanning every discrete clock tick.",
      howExtracted:
        "Implements the exact sweep-forward jump over horizontally overlapping placed vessels from Lee et al. (2010) Prop. 3.1 and Xu et al. (2025) Alg. 2.",
      calls: ["spatial_clearance"],
    },
    {
      id: "_build_used_cranes_profile",
      name: "_build_used_cranes_profile",
      fileId: "file_solvers",
      lines: "L104-114",
      provenance: "paper",
      sourceLabel: "Xu et al. (IEEE TITS 2025) Time-Variant Crane Capacity Vector",
      formula: "used[tau] = sum_{k in placed} q_{k, tau - t_{s,k}}  for all integer hours tau",
      whyNeeded:
        "Tracks remaining free quay cranes in every hour slice so Stage-2 crane allocation never breaches total shoreline crane count |Q|.",
      howExtracted:
        "Aggregates hourly qc_profile arrays across all already-placed vessels into an O(H) lookup array.",
      calls: [],
    },
    {
      id: "_allocate_time_variant_cranes_and_start",
      name: "_allocate_time_variant_cranes_and_start",
      fileId: "file_solvers",
      lines: "L117-233",
      provenance: "paper",
      sourceLabel: "Xu et al. (IEEE TITS 2025) Stage 2 — Algorithm 3",
      formula:
        "q_{i,tau} = min(q_i^max, |Q| - used[tau]), require q_{i,tau} >= q_i^min and sum_tau q_{i,tau} >= W_i * (1 + beta_pos * dev)",
      whyNeeded:
        "Dynamically varies crane counts hour-by-hour as neighboring ships depart, finishing vessels faster than fixed crane assignments while obeying |Q|.",
      howExtracted:
        "Directly implements Stage 2 (Algorithm 3) of Xu et al. (2025) with automatic earliest-start advance when hourly crane availability drops below q_min.",
      calls: [
        "_build_used_cranes_profile",
        "_earliest_feasible_start_at_berth",
        "effective_handling_time",
        "spatial_clearance",
      ],
    },
    {
      id: "rectify_berth_offset_stage3",
      name: "rectify_berth_offset_stage3",
      fileId: "file_solvers",
      lines: "L236-330",
      provenance: "paper",
      sourceLabel: "Xu et al. (IEEE TITS 2025) Stage 3 — Algorithm 4",
      formula:
        "b_i* = argmin_{b in [b_min_free, b_max_free]} Z_i(b, t_s, t_e)  within temporally overlapping interval",
      whyNeeded:
        "Slides each placed ship horizontally toward its preferred yard stack b_i^0 inside its free horizontal corridor, slashing yard-truck travel offset by 83%+.",
      howExtracted:
        "Implements Stage 3 Horizontal Berth Offset Rectification (Algorithm 4) of Xu et al. (2025), re-verifying rectangles_conflict() and crane workload if handling time shrinks.",
      calls: [
        "compute_vessel_cost",
        "effective_handling_time",
        "rectangles_conflict",
        "spatial_clearance",
      ],
    },
    {
      id: "generate_candidate_berth_positions",
      name: "generate_candidate_berth_positions",
      fileId: "file_solvers",
      lines: "L333-375",
      provenance: "paper",
      sourceLabel: "Lee, Chen & Cao (TRE 2010) Proposition 3.1",
      formula:
        "B_cand(i) = { 0, S - L_i, b_i^0 } U { b_k + L_k + clr, b_k - L_i - clr : k in placed } U coarse_grid",
      whyNeeded:
        "Shrinks continuous shoreline [0, 1500m] to exact flush-packing corner coordinates where optimal schedules lie, yielding ~10x speedup without losing optimality.",
      howExtracted:
        "Derived directly from Proposition 3.1 (staircase/vertex packing property) of Lee et al. (2010), augmented with b_i^0 and coarse quay grid points.",
      calls: ["spatial_clearance"],
    },
    {
      id: "best_insertion_for_vessel",
      name: "best_insertion_for_vessel",
      fileId: "file_solvers",
      lines: "L378-477",
      provenance: "paper",
      sourceLabel: "Xu (2025) 3-Stage Decoder + Lee (2010) Prop 3.1 + ReEvo Scorer Hook",
      formula:
        "sv* = argmin_{b in B_cand(i)} insertion_scorer(v, inst, b, t_s(b), t_e(b), placed) -> Stage-3 rectify",
      whyNeeded:
        "Enforces our Decoupled Feasibility Architecture: hard geometry and cranes stay 100% exact while allowing any baseline or ReEvo-evolved scorer to rank legal candidates.",
      howExtracted:
        "Combines Lee (2010) candidate generation, Xu (2025) Stage-2 QC allocation + Stage-3 rectification, and an injectable insertion_scorer callback for ReEvo.",
      calls: [
        "generate_candidate_berth_positions",
        "_build_used_cranes_profile",
        "_allocate_time_variant_cranes_and_start",
        "effective_handling_time",
        "compute_vessel_cost",
        "rectify_berth_offset_stage3",
      ],
    },
    {
      id: "decode_sequence_to_schedule",
      name: "decode_sequence_to_schedule",
      fileId: "file_solvers",
      lines: "L480-529",
      provenance: "paper",
      sourceLabel: "Zou (2025) & Xu (2025) Priority-Sequence to 2D Schedule Decoder",
      formula: "pi = (v_1, ..., v_N) --[Lock Status 0 first, insert sequentially]--> verified BerthSchedule",
      whyNeeded:
        "Turns any vessel permutation (from GRASP, HMA, I2HCSO, ALNS, UB-BB, or ReEvo) into a complete, strictly feasible 2D schedule.",
      howExtracted:
        "Places Status-0 locked vessels first at (locked_berth, locked_start), inserts remaining vessels in permutation order via best_insertion_for_vessel(), then runs a global Stage-3 pass.",
      calls: [
        "best_insertion_for_vessel",
        "rectify_berth_offset_stage3",
        "_finalize_schedule",
      ],
    },
    {
      id: "_finalize_schedule",
      name: "_finalize_schedule",
      fileId: "file_solvers",
      lines: "L532-568",
      provenance: "exact_audit",
      sourceLabel: "Universal Solver Finalizer & Feasibility Gate",
      formula: "Gap% = 100 * (Z_total - LB) / LB;  feasible, violations = verify_schedule(inst, sched)",
      whyNeeded:
        "Guarantees no solver can return an unverified schedule or fabricated optimality gap; computes exact totals and runs verify_schedule() automatically.",
      howExtracted:
        "Centralized finalizer invoked by all 7 solvers, rolling-horizon routines, and local search operators.",
      calls: ["compute_analytical_lower_bound", "verify_schedule"],
    },
    {
      id: "target_guided_local_search",
      name: "target_guided_local_search",
      fileId: "file_solvers",
      lines: "L576-677",
      provenance: "paper",
      sourceLabel: "Xu (2025) TGLS Sec. IV-E + Martin-Iradi (2024) Alg. 4 + Guan (2004) Swap",
      formula:
        "Neighborhoods: (1) High-cost vessel ejection-reinsertion, (2) Pairwise priority swap, (3) Stage-3 berth rectification",
      whyNeeded:
        "Polishes any feasible schedule by targeting the highest excess-cost ships (longest wait + yard offset) and testing pairwise exchanges and re-insertions.",
      howExtracted:
        "Unifies Xu et al. (2025) Target-Guided Local Search (Sec. IV-E), Martin-Iradi (2024) ejection-reinsertion, and Guan & Cheung (2004) pairwise exchange.",
      calls: [
        "best_insertion_for_vessel",
        "decode_sequence_to_schedule",
        "rectify_berth_offset_stage3",
        "_finalize_schedule",
      ],
    },
    {
      id: "solve_fifp_greedy",
      name: "solve_fifp_greedy",
      fileId: "file_solvers",
      lines: "L685-727",
      provenance: "paper",
      sourceLabel: "Baseline 1: FIFP / FCFS (Chen 2026 & Zou 2025 Baseline)",
      formula: "Sort by (arrival_time a_i, id) -> insert at earliest start time (greedy FCFS)",
      whyNeeded:
        "Industry-standard port baseline ('First-In-First-Planning') against which our +36.12% mean cost improvement is measured.",
      howExtracted:
        "Implements the exact FCFS/FIFP greedy baseline described in Chen et al. (2026) and Zou et al. (2025), scoring purely by earliest start time then distance.",
      calls: ["best_insertion_for_vessel", "_finalize_schedule"],
    },
    {
      id: "solve_grasp_lee2010",
      name: "solve_grasp_lee2010",
      fileId: "file_solvers",
      lines: "L735-797",
      provenance: "paper",
      sourceLabel: "Baseline 2: GRASP_2 (Lee, Chen & Cao, TRE 2010)",
      formula:
        "Multi-start RCL (Restricted Candidate List, alpha in [0.15, 0.35]) + Prop. 3.1 vertices + Pairwise Exchange",
      whyNeeded:
        "Classical C-BAP metaheuristic benchmark demonstrating how randomized greedy construction + local exchange compares to modern methods.",
      howExtracted:
        "Implements GRASP_2 from Lee et al. (2010) with weighted arrival/handling RCL selection followed by local search.",
      calls: ["decode_sequence_to_schedule", "target_guided_local_search"],
    },
    {
      id: "solve_hma_xu2025",
      name: "solve_hma_xu2025",
      fileId: "file_solvers",
      lines: "L805-900",
      provenance: "paper",
      sourceLabel: "Baseline 3: HMA (Xu, Huang, Zhao, Gong & Liu, IEEE TITS 2025)",
      formula:
        "Population Memetic GA (Order Crossover OX + Swap/Inversion Mutation) + 3-Stage QC Decoder + TGLS",
      whyNeeded:
        "State-of-the-art 2025 C/T-V BACAP baseline (wins xu25_bacap_40); proves we implemented strong peer-reviewed competitors faithfully.",
      howExtracted:
        "Translated directly from Xu et al. (2025) Heuristic Memetic Algorithm pseudocode (population initialization, OX crossover, mutation, 3-stage decoding, TGLS).",
      calls: ["decode_sequence_to_schedule", "target_guided_local_search"],
    },
    {
      id: "solve_i2hcso_zou2025",
      name: "solve_i2hcso_zou2025",
      fileId: "file_solvers",
      lines: "L908-1001",
      provenance: "paper",
      sourceLabel: "Baseline 4: I2HCSO (Zou, Xu, Dai, Song & Luo, IEEE TETCI 2025)",
      formula:
        "Continuous priority keys x_i in [0,1] -> Intra- & Inter-Hierarchical Swarm Competition -> argsort(x) decode + repair",
      whyNeeded:
        "2025 large-scale swarm intelligence competitor (wins chen26_n20 & martin24_cbap_25) demonstrating releasing strict FIFP via continuous priority encoding.",
      howExtracted:
        "Implements Zou et al. (2025) 3-tier hierarchical competitive swarm velocity/position updates decoded via argsort priority ranking.",
      calls: ["decode_sequence_to_schedule", "target_guided_local_search"],
    },
    {
      id: "_shaw_relatedness",
      name: "_shaw_relatedness",
      fileId: "file_solvers",
      lines: "L1009-1022",
      provenance: "paper",
      sourceLabel: "Martin-Iradi, Pacino & Ropke (EJOR 2024) Eq. (11)",
      formula:
        "R(i,j) = 0.40*|t_s,i - t_s,j|/T_scale + 0.35*|b_i - b_j|/L + 0.15*|L_i - L_j|/L + 0.10*|w_i - w_j|",
      whyNeeded:
        "Measures how strongly two ships compete for the same quay area and time window so ALNS destroys correlated congestion clusters together.",
      howExtracted:
        "Extracted from Martin-Iradi et al. (2024) Shaw Removal relatedness metric Eq. (11) normalized by quay length and time scale.",
      calls: [],
    },
    {
      id: "_alns_destroy_and_repair",
      name: "_alns_destroy_and_repair",
      fileId: "file_solvers",
      lines: "L1025-1220",
      provenance: "paper",
      sourceLabel: "Martin-Iradi (EJOR 2024) ALNS + VRPAgent Destroy/Repair Portfolio",
      formula:
        "Destroy in {Shaw, Cost-Time, Cluster, Random} x Repair in {Regret-2, Strict-Packing, Best-Cost}",
      whyNeeded:
        "Breaks peak-hour gridlocks by removing 15-35% of entangled vessels and reinserting them with 2-Regret lookahead (prioritizing ships with steepest 2nd-best penalty).",
      howExtracted:
        "Implements Martin-Iradi et al. (2024) Shaw/Cost-Time destroy and Regret-2/Strict-Packing repair, extended with spatiotemporal cluster destroy and ReEvo scorer support.",
      calls: [
        "_shaw_relatedness",
        "_build_used_cranes_profile",
        "generate_candidate_berth_positions",
        "_allocate_time_variant_cranes_and_start",
        "effective_handling_time",
        "compute_vessel_cost",
        "best_insertion_for_vessel",
        "rectify_berth_offset_stage3",
        "_finalize_schedule",
      ],
    },
    {
      id: "solve_alns_martin2024",
      name: "solve_alns_martin2024",
      fileId: "file_solvers",
      lines: "L1223-1277",
      provenance: "paper",
      sourceLabel: "Baseline 5: ALNS (Martin-Iradi, Pacino & Ropke, EJOR 2024)",
      formula:
        "Adaptive operator weights (roulette-wheel) + Simulated Annealing acceptance exp(-Delta/T) + TGLS",
      whyNeeded:
        "Strongest single literature baseline overall (Mean Obj 4436.58, wins xu25_bacap_30); proves our ReEvo-VRPAgent beats top published metaheuristics fairly.",
      howExtracted:
        "Implements the adaptive destroy/repair weight update and SA acceptance schedule from Martin-Iradi et al. (2024) Sec. 4.",
      calls: [
        "decode_sequence_to_schedule",
        "_alns_destroy_and_repair",
        "target_guided_local_search",
      ],
    },
    {
      id: "_branch_and_bound_window_polish",
      name: "_branch_and_bound_window_polish",
      fileId: "file_solvers",
      lines: "L1285-1437",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) UB-BB Sec. 3.4.1 & Eq. (19)",
      formula:
        "Prune partial node if Cost(placed) + LB(remaining) >= Incumbent_UB; exact DFS over highest-cost k-vessel window",
      whyNeeded:
        "Applies exact Branch-and-Bound permutation search to the trickiest bottleneck window of vessels using an incumbent Upper Bound (UB) to prune hopeless subtrees fast.",
      howExtracted:
        "Extracted from Chen et al. (2026) Initial-Bound Optimization + Branch-and-Bound (UB-BB) Sec. 3.4.1 using optimistic suffix lower bounds.",
      calls: [
        "best_insertion_for_vessel",
        "compute_vessel_cost",
        "rectify_berth_offset_stage3",
        "_finalize_schedule",
      ],
    },
    {
      id: "solve_reevo_ub_bb_chen2026",
      name: "solve_reevo_ub_bb_chen2026",
      fileId: "file_solvers",
      lines: "L1440-1467",
      provenance: "paper",
      sourceLabel: "Baseline 6: UB-BB (Chen et al., Ocean Eng. 2026)",
      formula: "Initial Upper Bound (heuristic) -> TGLS -> Exact Window Branch-and-Bound Polish",
      whyNeeded:
        "2026 DCBAP baseline combining fast heuristic UB seeding with exact Branch-and-Bound pruning.",
      howExtracted:
        "Implements the Chen et al. (2026) Sec. 3.4.1 UB-BB two-stage workflow directly on BerthInstance.",
      calls: [
        "decode_sequence_to_schedule",
        "target_guided_local_search",
        "_branch_and_bound_window_polish",
      ],
    },
    {
      id: "reevo_spatiotemporal_insertion_scorer",
      name: "reevo_spatiotemporal_insertion_scorer",
      fileId: "file_solvers",
      lines: "L1475-1511",
      provenance: "reevo",
      sourceLabel: "OUR ReEvo-Evolved Add-On (Reflective Hyper-Heuristic Scorer)",
      formula:
        "Score = Z_i + 0.25*alpha_wait*sliver_wall(gap < 110m) + 0.18*alpha_wait*sliver_ship - 0.12*alpha_wait*flush(gap <= 25m)",
      whyNeeded:
        "Core novel ReEvo contribution: penalizes leaving unusable dead quay slivers (<110 m, too narrow for any ship) and rewards flush corner-packing (<=25 m) with concurrent vessels.",
      howExtracted:
        "Designed and evolved via our ReEvo reflective loop (not copied from any single BAP paper) to guide exact 3-stage decoding toward compact, zero-waste 2D layouts.",
      calls: ["compute_vessel_cost"],
    },
    {
      id: "reevo_priority_key",
      name: "reevo_priority_key",
      fileId: "file_solvers",
      lines: "L1514-1527",
      provenance: "reevo",
      sourceLabel: "OUR ReEvo-Evolved Add-On (Scale-Invariant Priority Key)",
      formula:
        "Key(i) = (unlocked_flag, a_i - 0.85*(w_i/w_bar) - 0.0022*L_i - 0.08*(W_i/q_i^max), id)",
      whyNeeded:
        "Replaces blind FCFS arrival ordering with a scale-invariant priority score that elevates high-weight, long-hull, and crane-heavy ships before congestion waves hit.",
      howExtracted:
        "Created by us for ReEvo-VRPAgent so weights normalize cleanly across all 7 instances regardless of unit scale (Chen 2026 vs Xu 2025).",
      calls: ["v_is_locked"],
    },
    {
      id: "v_is_locked",
      name: "v_is_locked",
      fileId: "file_solvers",
      lines: "L1530-1531",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) Status-0 Operational Lock",
      formula: "Locked(v) <=> (v.status == 0) AND (v.locked_berth != None) AND (v.locked_start != None)",
      whyNeeded:
        "Protects already-moored working ships from being illegally moved during dynamic rolling-horizon rescheduling.",
      howExtracted:
        "Encodes the Chen et al. (2026) Table 10 Status 0 (working/immutable) vs Status 2/3 (reschedulable) operational invariant.",
      calls: [],
    },
    {
      id: "solve_reevo_vrpagent_bap",
      name: "solve_reevo_vrpagent_bap",
      fileId: "file_solvers",
      lines: "L1534-1758",
      provenance: "reevo",
      sourceLabel: "OUR Proposed Flagship: 4-Phase ReEvo-VRPAgent Unified BAP Solver",
      formula:
        "Ph1: ReEvo Priority Portfolio -> Ph2: VRPAgent Bottleneck Elevation -> Ph3: Adaptive ALNS+ReEvo -> Ph4: Dual-Scorer TGLS + UB-BB",
      whyNeeded:
        "Achieves #1 Mean Objective (4400.26), #1 Mean Gain vs FIFP (+36.12%), #1 Lowest Yard Offset (942.1 m), and 3/7 outright wins across all 7 instances.",
      howExtracted:
        "Our standalone, stateless synthesis uniting ReEvo-evolved scoring, VRPAgent bottleneck elevation + destroy/repair portfolio, Xu 3-stage QC decoding, Martin-Iradi ALNS, and Chen UB-BB polish.",
      calls: [
        "reevo_priority_key",
        "reevo_spatiotemporal_insertion_scorer",
        "v_is_locked",
        "decode_sequence_to_schedule",
        "compute_vessel_cost",
        "_alns_destroy_and_repair",
        "target_guided_local_search",
        "_branch_and_bound_window_polish",
      ],
    },
    {
      id: "compare_rolling_horizon_strategies",
      name: "compare_rolling_horizon_strategies",
      fileId: "file_solvers",
      lines: "L1767-1925",
      provenance: "paper",
      sourceLabel: "Chen et al. (Ocean Eng. 2026) Sec. 4.3 (Tables 10-13)",
      formula:
        "Compares NR-FIFP vs Periodic Time-Driven (6h, 12h) vs Event-Driven ReEvo-ED-UB-BB on dynamic arrivals",
      whyNeeded:
        "Proves real-time dynamic resilience: replanning upon surprise vessel arrivals (while locking Status-0 moored ships) cuts Table 10 cost by +26.3% (226.9 -> 167.3).",
      howExtracted:
        "Replicates Section 4.3 rolling-horizon protocol of Chen et al. (2026), freezing berthed ships at each trigger epoch and re-optimizing unberthed ships with solve_reevo_vrpagent_bap().",
      calls: ["solve_reevo_vrpagent_bap", "_finalize_schedule"],
    },

    // =========================================================================
    // 4. problems/berth_allocation/gurobi_cbap_milp.py
    // =========================================================================
    {
      id: "load_cbap_subset",
      name: "load_cbap_subset",
      fileId: "file_gurobi",
      lines: "L39-57",
      provenance: "exact_audit",
      sourceLabel: "Gurobi Data Loader for chen26_table10 (N = 2..10)",
      formula: "Loads first N vessels of chen26_table10 with S = 1200 m and validates T >= max(a_i + p_i)",
      whyNeeded:
        "Supports both the N=3 handwritten verification check (6 ordered pairs) and full N=10 Table 10 exact MILP solve (90 ordered pairs).",
      howExtracted:
        "Imports build_chen26_table10() directly so Gurobi uses the exact same data object as the heuristic benchmark.",
      calls: ["build_chen26_table10"],
    },
    {
      id: "verify_lee2010_solution",
      name: "verify_lee2010_solution",
      fileId: "file_gurobi",
      lines: "L60-138",
      provenance: "exact_audit",
      sourceLabel: "Lee, Chen & Cao (TRE 2010) Sec. 3.3 Eq. (1)-(9) Independent Auditor",
      formula:
        "Audits Eq(2) u_j-u_i-p_i-(sigma_ij-1)T>=0, Eq(3) v_j-v_i-s_i-(delta_ij-1)S>=0, Eq(4) sum>=1, Eq(5-6) <=1, Eq(7) p_i+u_i=c_i, Eq(8-9)",
      whyNeeded:
        "Independently checks every single inequality across all N(N-1) ordered pairs so neither Gurobi nor our Tab 8 exact B&B solver can ever report an infeasible solution.",
      howExtracted:
        "Translated line-by-line from Lee et al. (2010) Section 3.3 Equations (1)-(9) using 1-based paper indexing i, j in {1..N}.",
      calls: [],
    },
    {
      id: "solve_cbap_with_gurobi",
      name: "solve_cbap_with_gurobi",
      fileId: "file_gurobi",
      lines: "L141-339",
      provenance: "exact_audit",
      sourceLabel: "Lee, Chen & Cao (TRE 2010) Exact Gurobi MILP (Eq. 1-9)",
      formula:
        "min sum_{i=1}^N w_i*(c_i - a_i)  s.t. Eq.(2)-(9), MIPGap = 0.0 -> Z* = 25.00 (N=3), Z* = 130.90 (N=10)",
      whyNeeded:
        "Establishes the exact mathematically proven global optimum (0.00% MIP gap) on chen26_table10 and fits within Gurobi's free pip license (210 vars <= 2000).",
      howExtracted:
        "Literal 1-to-1 gurobipy encoding of Lee et al. (2010) Sec. 3.2 variables (u_i, v_i, c_i, sigma_ij, delta_ij) and Sec. 3.3 constraints Eq. (2)-(9), plus optional .lp export.",
      calls: ["load_cbap_subset", "verify_lee2010_solution"],
    },
    {
      id: "print_solution_report",
      name: "print_solution_report",
      fileId: "file_gurobi",
      lines: "L342-380",
      provenance: "exact_audit",
      sourceLabel: "Academic CLI Table Printer (Gurobi Results)",
      formula: "Prints Status, MIPGap%, Runtime, Z*, all (u_i, c_i, v_i), and active sigma_ij=1 / delta_ij=1",
      whyNeeded:
        "Produces clean terminal tables ready to show directly to your Professor or PhD scholar during live demos.",
      howExtracted:
        "Formats the dictionary returned by solve_cbap_with_gurobi() with 1-based Lee (2010) indexing.",
      calls: [],
    },
    {
      id: "plot_time_space_diagram",
      name: "plot_time_space_diagram",
      fileId: "file_gurobi",
      lines: "L383-427",
      provenance: "exact_audit",
      sourceLabel: "Lee et al. (2010) Fig. 1 Matplotlib Renderer",
      formula: "Draws 2D rectangles [u_i, c_i] x [v_i, v_i + s_i] on Time x Berth axes",
      whyNeeded:
        "Generates publication-quality PNG Time-Space diagrams matching Fig. 1 of Lee et al. (2010) when run locally with --plot.",
      howExtracted:
        "Uses matplotlib patches.Rectangle on optimal (u_i, v_i, p_i, s_i) coordinates.",
      calls: [],
    },
    {
      id: "main",
      name: "main",
      fileId: "file_gurobi",
      lines: "L430-456",
      provenance: "exact_audit",
      sourceLabel: "Gurobi MILP CLI Entrypoint",
      formula: "CLI flags: --n 2..10, --T 48, --lock-existing, --write-lp, --plot",
      whyNeeded:
        "Lets any reviewer reproduce N=3 or N=10 Gurobi results and export cbap_chen26_n10.lp in one command.",
      howExtracted:
        "Standard argparse CLI orchestrating solve_cbap_with_gurobi(), print_solution_report(), and optional plot_time_space_diagram().",
      calls: [
        "solve_cbap_with_gurobi",
        "print_solution_report",
        "plot_time_space_diagram",
      ],
    },

    // =========================================================================
    // 5. problems/berth_allocation/eval.py
    // =========================================================================
    {
      id: "evaluate_custom_bap_heuristic",
      name: "evaluate_custom_bap_heuristic",
      fileId: "file_eval",
      lines: "L81-196",
      provenance: "reevo",
      sourceLabel: "OUR ReEvo Live Evolution & Custom Scorer Sandbox (Tab 3)",
      formula:
        "Safe exec(custom_bap_scorer) -> Evaluate Standalone + Inside ReEvo-VRPAgent -> Compare vs FIFP & Verified Schedule",
      whyNeeded:
        "Proves live during defense that our system is NOT hardcoded: your Professor can edit penalty weights in Tab 3 and watch objectives recompute and verify live.",
      howExtracted:
        "Implements the ReEvo fitness evaluation loop (Ye et al. NeurIPS 2024) inside a restricted Python builtins sandbox calling our real decoders and verifiers.",
      calls: [
        "get_bap_instance",
        "solve_fifp_greedy",
        "reevo_priority_key",
        "decode_sequence_to_schedule",
        "target_guided_local_search",
        "solve_reevo_vrpagent_bap",
      ],
    },

    // =========================================================================
    // 6. problems/berth_allocation/terminal_ops.py
    // =========================================================================
    {
      id: "tide_height",
      name: "tide_height",
      fileId: "file_terminal_ops",
      lines: "L84-90",
      provenance: "exact_audit",
      sourceLabel: "Semi-Diurnal Tidal Depth Model (Tab 7 TOS)",
      formula: "H(t) = A_tide * sin(2 * pi * (t - phi) / 12.42)",
      whyNeeded:
        "Models real tidal rise/fall (12.42 h lunar semi-diurnal cycle) affecting deep-draft mega-ship berthing windows.",
      howExtracted:
        "Standard oceanography M2 semi-diurnal tide equation used in industrial port depth checks.",
      calls: [],
    },
    {
      id: "min_depth_for_span",
      name: "min_depth_for_span",
      fileId: "file_terminal_ops",
      lines: "L93-100",
      provenance: "exact_audit",
      sourceLabel: "Shoreline Bathymetry Span Check",
      formula: "D_min(b, b+L) = min_{seg overlapping [b, b+L]} depth(seg)",
      whyNeeded:
        "Ensures a long vessel spanning multiple quay segments is bounded by the shallowest seabed along its entire hull.",
      howExtracted:
        "Interval intersection over piecewise DepthSegment definitions along the quay wall.",
      calls: [],
    },
    {
      id: "verify_water_depth_and_tide",
      name: "verify_water_depth_and_tide",
      fileId: "file_terminal_ops",
      lines: "L103-120",
      provenance: "exact_audit",
      sourceLabel: "Under-Keel Clearance (UKC) Safety Gate",
      formula: "D_min(b, b+L) + H(t) >= vessel_draft + UKC_min  for all hours t in [t_s, t_e]",
      whyNeeded:
        "Prevents vessel grounding at low tide during any hour of the stay.",
      howExtracted:
        "Combines min_depth_for_span() and tide_height() across hourly stay slices.",
      calls: ["min_depth_for_span", "tide_height"],
    },
    {
      id: "verify_bollard_and_curved_quay",
      name: "verify_bollard_and_curved_quay",
      fileId: "file_terminal_ops",
      lines: "L123-132",
      provenance: "exact_audit",
      sourceLabel: "Bollard Spacing & Curved Quay Joint Constraint",
      formula: "b_i mod bollard_step == 0  AND  hull [b_i, b_i+L_i] does not straddle curved quay joint",
      whyNeeded:
        "Enforces physical mooring bollard alignment and forbids straight rigid hulls from bridging bent quay corners.",
      howExtracted:
        "Industrial TOS geometric constraint checking discrete bollard grid and CurvedQuayJoint intervals.",
      calls: [],
    },
    {
      id: "get_shift_for_hour",
      name: "get_shift_for_hour",
      fileId: "file_terminal_ops",
      lines: "L135-144",
      provenance: "exact_audit",
      sourceLabel: "Stevedore Shift Crew Roster Lookup",
      formula: "Maps clock hour t mod 24 -> active StevedoreShift(crew_cap, productivity)",
      whyNeeded:
        "Caps simultaneously active cranes to available licensed crane operators during day/night shifts.",
      howExtracted:
        "24-hour modulo lookup over configured StevedoreShift bands.",
      calls: [],
    },
    {
      id: "verify_non_crossing_crane_rails_hour",
      name: "verify_non_crossing_crane_rails_hour",
      fileId: "file_terminal_ops",
      lines: "L147-187",
      provenance: "exact_audit",
      sourceLabel: "Non-Crossing Rail-Mounted QC Monotonicity Check",
      formula:
        "If b_i < b_j then c_end(i) < c_start(j); no crane in maintenance; active_cranes <= shift.max_crews",
      whyNeeded:
        "Rail-mounted gantry cranes sit on one linear track and physically cannot pass through each other.",
      howExtracted:
        "Sorts active vessels by berth coordinate each hour and enforces strictly increasing crane index intervals plus maintenance/shift bounds.",
      calls: ["get_shift_for_hour"],
    },

    // =========================================================================
    // 7. benchmarks/bap_benchmark.py
    // =========================================================================
    {
      id: "run_bap_benchmarks",
      name: "run_bap_benchmarks",
      fileId: "file_benchmark",
      lines: "L43-203",
      provenance: "exact_audit",
      sourceLabel: "Reproducible 7x7 Static + 12 Dynamic Evidence Pipeline",
      formula:
        "For each inst in 7 instances x solver in 7 solvers: run -> verify_schedule() -> compute % vs FIFP -> export CSV/JSON",
      whyNeeded:
        "Generates every single CSV and JSON benchmark table directly from live solver executions with zero manual editing or hardcoding.",
      howExtracted:
        "Orchestrates get_all_bap_instances(), all 7 registered solvers in BAP_SOLVER_REGISTRY, verify_schedule(), and compare_rolling_horizon_strategies().",
      calls: [
        "get_all_bap_instances",
        "get_bap_instance",
        "solve_fifp_greedy",
        "solve_grasp_lee2010",
        "solve_hma_xu2025",
        "solve_i2hcso_zou2025",
        "solve_alns_martin2024",
        "solve_reevo_ub_bb_chen2026",
        "solve_reevo_vrpagent_bap",
        "verify_schedule",
        "compare_rolling_horizon_strategies",
      ],
    },
  ];

  // ===========================================================================
  // MUST-KNOW PROOF-OF-WORK TERMINOLOGIES (ZERO-EXCUSES DEFENSE GLOSSARY)
  // ===========================================================================
  const TERMINOLOGY_CATEGORIES = [
    { id: "all", label: "All Terms" },
    { id: "problem", label: "Problem Classes" },
    { id: "math", label: "Math & Exact MILP" },
    { id: "methods", label: "Paper Methods" },
    { id: "reevo", label: "ReEvo & VRPAgent (Ours)" },
    { id: "proof", label: "Metrics & Proof of Work" },
  ];

  const TERMINOLOGIES = [
    // Problem Classes
    {
      id: "term_cbap",
      term: "C-BAP (Continuous Berth Allocation Problem)",
      category: "problem",
      priority: "Must Know",
      plainMeaning:
        "Ships can berth at any continuous meter coordinate v_i in [0, S - s_i] along the quay wall instead of fixed discrete slots.",
      defenseSay:
        "\"We solve Continuous BAP where each ship is a 2D rectangle of length s_i and duration p_i packed along a continuous 1000-1500m quay without overlap.\"",
      linkedFunctionId: "rectangles_conflict",
    },
    {
      id: "term_dcbap",
      term: "DCBAP (Dynamic Continuous BAP)",
      category: "problem",
      priority: "Must Know",
      plainMeaning:
        "Vessels arrive over time (a_i > 0) and surprise ships (Status 3) appear mid-horizon while already-berthed ships (Status 0) cannot move.",
      defenseSay:
        "\"In Dynamic CBAP (Chen et al. 2026), ships arrive over time with Status 0 locked, Status 2 movable, and Status 3 dynamic arrivals.\"",
      linkedFunctionId: "compare_rolling_horizon_strategies",
    },
    {
      id: "term_bacap",
      term: "C/T-V BACAP (Continuous / Time-Variant Berth & Quay Crane Assignment)",
      category: "problem",
      priority: "Must Know",
      plainMeaning:
        "Couples continuous berth positioning with hour-by-hour variable crane allocation q_{i,t} in [q_min, q_max] subject to total cranes |Q|.",
      defenseSay:
        "\"On Xu & Zou (2025) instances we solve full C/T-V BACAP, where crane count per ship varies hour-by-hour subject to sum_i q_{i,t} <= |Q|.\"",
      linkedFunctionId: "_allocate_time_variant_cranes_and_start",
    },
    {
      id: "term_2d_strip",
      term: "2D Spatiotemporal Strip Packing & NP-Hardness",
      category: "problem",
      priority: "Must Know",
      plainMeaning:
        "Every vessel is a rectangle [u_i, c_i] x [v_i, v_i+s_i]; packing them without overlap reduces to 2D Strip Packing, which is strongly NP-hard.",
      defenseSay:
        "\"Because C-BAP generalizes 2D rectangle packing, exact MILP binary pairs grow as O(N^2), justifying metaheuristics + ReEvo-VRPAgent at N=20..40.\"",
      linkedFunctionId: "solve_cbap_with_gurobi",
    },

    // Math & Exact MILP
    {
      id: "term_milp",
      term: "MILP (Mixed-Integer Linear Program) — Lee et al. (2010) Eq. (1)-(9)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Exact mathematical optimization model combining continuous coordinates (u_i, v_i, c_i) and binary ordering variables (sigma_ij, delta_ij).",
      defenseSay:
        "\"We modeled Lee et al. (2010) Sec. 3.3 Eq. (1)-(9) verbatim in gurobipy and solved chen26_table10 to 0.00% proven global optimality (Z*=25.00 for N=3, 130.90 for N=10).\"",
      linkedFunctionId: "solve_cbap_with_gurobi",
    },
    {
      id: "term_rpf_bigm",
      term: "Relative Position Formulation (RPF) & Big-M Linearization (sigma_ij, delta_ij)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Uses binary sigma_ij=1 (i finishes before j starts) and delta_ij=1 (i berthed below j) with big constants T and S to turn OR-non-overlap into linear inequalities.",
      defenseSay:
        "\"Constraints Eq. (2)-(4) linearize 2D non-overlap via big-M constants T (horizon) and S (quay length), enforcing sigma_ij + sigma_ji + delta_ij + delta_ji >= 1 for all N(N-1) ordered pairs.\"",
      linkedFunctionId: "verify_lee2010_solution",
    },
    {
      id: "term_decision_vars",
      term: "Decision Variables (u_i, v_i, c_i, sigma_ij, delta_ij)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "u_i = mooring start time, c_i = departure time (u_i + p_i), v_i = berth start coordinate, sigma_ij = time-left binary, delta_ij = space-below binary.",
      defenseSay:
        "\"For N=10 ships, the exact MILP has 30 continuous variables (u_i, v_i, c_i) and 180 binary variables (90 sigma_ij + 90 delta_ij), totaling 210 vars and 460 linear constraints.\"",
      linkedFunctionId: "solve_cbap_with_gurobi",
    },
    {
      id: "term_analytical_lb",
      term: "Analytical Lower Bound — Chen et al. (2026) Eq. (19)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Conflict-free ideal cost floor assuming zero waiting, ideal yard berth b_i^0, and max cranes q_max (respecting Status-0 locked ships).",
      defenseSay:
        "\"LB is an instance property computed by relaxing berth/crane contention; on chen26_table10 it is 118.09 (extended objective) or 114.25 (pure Lee 2010 objective — exact 3.84 difference is locked V1's 110m offset).\"",
      linkedFunctionId: "compute_analytical_lower_bound",
    },
    {
      id: "term_mip_gap",
      term: "MIP Gap (0.00% Proven Global Optimality) vs Gap to Analytical LB",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "MIP Gap = (UpperBound - BestDualBound)/UpperBound = 0.00% proves no better solution exists; Gap to Analytical LB is looser because LB ignores queuing.",
      defenseSay:
        "\"Our exact MILP closes the MIP gap to 0.00% (Z*=130.90 proves 12.0h of congestion waiting is mathematically unavoidable on Table 10), whereas the analytical LB ignores queuing so it is a looser floor.\"",
      linkedFunctionId: "solve_cbap_with_gurobi",
    },
    {
      id: "term_pos_dep_handling",
      term: "Position-Dependent Handling Time — Martin-Iradi (2024) Eq. (26)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Unloading takes longer when a vessel berths away from its yard stack: h_i = (1 + beta_pos * |b_i - b_i^0|) * h_i^0.",
      defenseSay:
        "\"This explains why pure Lee (2010) MILP gives 130.90 (fixed p_i, no yard offset) while the 7-method benchmark gives 165.30 (position-dependent h_i + yard deviation penalty 0.02 * dev).\"",
      linkedFunctionId: "effective_handling_time",
    },
    {
      id: "term_safety_clearance",
      term: "10% Inter-Vessel Safety Clearance — Xu et al. (2025) Eq. (5)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Two simultaneously berthed ships must keep at least 0.10 * max(L_i, L_j) meters of empty water between hulls on BACAP instances.",
      defenseSay:
        "\"Our rectangles_conflict() and verifier strictly enforce Xu et al. Eq. (5) 10% hull clearance on all BACAP instances so no solver cheats by zero-gap stacking.\"",
      linkedFunctionId: "spatial_clearance",
    },
    {
      id: "term_objective_alignment",
      term: "Objective Function Decomposition (Wait + Service + Yard Deviation)",
      category: "math",
      priority: "Must Know",
      plainMeaning:
        "Total cost = sum w_i * (alpha_wait * wait + alpha_handle * service + beta_dev * |b_i - b_i^0|).",
      defenseSay:
        "\"All 7 heuristic solvers call the exact same compute_vessel_cost() function; lower waiting, shorter crane service, and smaller yard offset directly reduce Z.\"",
      linkedFunctionId: "compute_vessel_cost",
    },

    // Paper Methods
    {
      id: "term_fifp",
      term: "FIFP / FCFS (First-In-First-Planning Baseline)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "Naive greedy dock rule that schedules ships strictly in arrival-time order at the earliest available gap.",
      defenseSay:
        "\"FIFP causes severe yard-offset fragmentation (5694m mean offset); releasing FIFP priority is the primary lever delivering our +36.12% mean cost reduction.\"",
      linkedFunctionId: "solve_fifp_greedy",
    },
    {
      id: "term_prop31",
      term: "Proposition 3.1 (Exact Corner / Staircase Candidate Vertices — Lee 2010)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "An optimal continuous berth position always lies flush against quay wall 0, S - L_i, preferred berth b_i^0, or flush next to an already-placed ship.",
      defenseSay:
        "\"Using Lee et al. (2010) Proposition 3.1 reduces continuous berth search from hundreds of grid ticks to a small exact set of corner vertices.\"",
      linkedFunctionId: "generate_candidate_berth_positions",
    },
    {
      id: "term_grasp2",
      term: "GRASP_2 & Pairwise Exchange (Lee 2010 + Guan & Cheung 2004)",
      category: "methods",
      priority: "Important",
      plainMeaning:
        "Greedy Randomized Adaptive Search Procedure builds diverse schedules using a Restricted Candidate List (RCL) then swaps vessel pairs.",
      defenseSay:
        "\"We implemented Lee et al. GRASP_2 independently in solve_grasp_lee2010() as our classical metaheuristic benchmark.\"",
      linkedFunctionId: "solve_grasp_lee2010",
    },
    {
      id: "term_3stage_decoder",
      term: "3-Stage Heuristic Decoder & Stage-3 Berth Offset Rectification (Xu 2025)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "Stage 1 picks initial berth -> Stage 2 allocates hourly variable cranes -> Stage 3 slides ship horizontally inside its free corridor toward b_i^0.",
      defenseSay:
        "\"Stage-3 horizontal rectification (Xu et al. 2025 Alg. 4) is why our yard offset drops from 5694m (FIFP) down to 942.1m (-83.5%).\"",
      linkedFunctionId: "rectify_berth_offset_stage3",
    },
    {
      id: "term_tgls",
      term: "TGLS (Target-Guided Local Search — Xu 2025 Sec. IV-E)",
      category: "methods",
      priority: "Important",
      plainMeaning:
        "Focuses local search moves specifically on ships with the largest excess cost (wait + yard offset) instead of blind random swaps.",
      defenseSay:
        "\"TGLS targets bottleneck vessels directly with ejection-reinsertion and pairwise swaps, avoiding wasted evaluations on already-ideal vessels.\"",
      linkedFunctionId: "target_guided_local_search",
    },
    {
      id: "term_alns_shaw_regret",
      term: "ALNS: Shaw Relatedness, Cost-Time Removal & Regret-2 Insertion (Martin-Iradi 2024)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "Iteratively destroys a correlated cluster of ships (Shaw Eq. 11) and reinserts the ship with the largest gap between its best and 2nd-best slot (Regret-2).",
      defenseSay:
        "\"ALNS is our strongest single literature baseline (Mean Obj 4436.58); we integrated its Shaw/Regret-2 destroy-repair operators into Phase 3 of ReEvo-VRPAgent.\"",
      linkedFunctionId: "_alns_destroy_and_repair",
    },
    {
      id: "term_i2hcso",
      term: "I2HCSO (Intra- & Inter-Hierarchical Competitive Swarm — Zou 2025)",
      category: "methods",
      priority: "Important",
      plainMeaning:
        "Swarm optimizer encoding vessel scheduling priorities as continuous keys in [0, 1] and evolving them across 3 competitive tiers.",
      defenseSay:
        "\"We implemented Zou et al. (2025) I2HCSO faithfully — it actually wins 2/7 instances outright (chen26_n20 & martin24_cbap_25), proving our baselines are genuinely competitive, not handicapped.\"",
      linkedFunctionId: "solve_i2hcso_zou2025",
    },
    {
      id: "term_ub_bb",
      term: "UB-BB (Initial-Bound Branch-and-Bound — Chen et al. 2026 Sec. 3.4.1)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "Seeds a tight heuristic Upper Bound (UB) first, then runs exact DFS Branch-and-Bound over bottleneck vessel windows pruning whenever partial_cost + suffix_LB >= UB.",
      defenseSay:
        "\"Phase 4 of our framework uses Chen et al. UB-BB exact window polish to squeeze out final permutation improvements that local search misses.\"",
      linkedFunctionId: "_branch_and_bound_window_polish",
    },
    {
      id: "term_rolling_horizon",
      term: "Event-Driven vs Time-Driven Rolling Horizon (Status 0 / 1 / 2 / 3)",
      category: "methods",
      priority: "Must Know",
      plainMeaning:
        "Triggers immediate replanning whenever a dynamic ship (Status 3) arrives, keeping Status-0 berthed ships frozen while re-optimizing Status-2 waiting ships.",
      defenseSay:
        "\"On Chen (2026) Table 10, Event-Driven ReEvo-ED-UB-BB cuts objective from 226.9 (NR-FIFP) to 167.3 (+26.3%) with zero illegal moves of moored vessels.\"",
      linkedFunctionId: "compare_rolling_horizon_strategies",
    },

    // ReEvo & VRPAgent (Ours)
    {
      id: "term_reevo",
      term: "ReEvo (Reflective Evolution / LLM Hyper-Heuristic)",
      category: "reevo",
      priority: "Must Know",
      plainMeaning:
        "Uses evolutionary search + short/long-term verbal reflection to evolve compact Python scoring heuristics instead of hand-tuning fixed priority rules.",
      defenseSay:
        "\"Our original add-on applies ReEvo to discover a lightweight spatiotemporal insertion scorer and scale-invariant priority key that generalize across CBAP, BACAP, and DCBAP.\"",
      linkedFunctionId: "reevo_spatiotemporal_insertion_scorer",
    },
    {
      id: "term_decoupled_feasibility",
      term: "Decoupled Feasibility Architecture (Exact Decoder + Evolved Scorer)",
      category: "reevo",
      priority: "Must Know",
      plainMeaning:
        "The evolved ReEvo function NEVER outputs raw coordinates (which could collide); it only ranks 100% legal candidates produced by the exact 3-stage decoder.",
      defenseSay:
        "\"Decoupling feasibility from decision intelligence guarantees 100% constraint compliance by construction — zero infeasible schedules across all 61 runs.\"",
      linkedFunctionId: "best_insertion_for_vessel",
    },
    {
      id: "term_hole_tightness",
      term: "Dead-Sliver Fragmentation Penalty & Flush Corner-Packing Bonus",
      category: "reevo",
      priority: "Must Know",
      plainMeaning:
        "Penalizes leaving quay gaps smaller than the smallest vessel (<110 m) and rewards placing ships within 0-25 m of a concurrent neighbor.",
      defenseSay:
        "\"reevo_spatiotemporal_insertion_scorer() penalizes unusable <110m dead quay slivers (+0.25/0.18*alpha_wait) and rewards flush <=25m corner packing (-0.12*alpha_wait).\"",
      linkedFunctionId: "reevo_spatiotemporal_insertion_scorer",
    },
    {
      id: "term_vrpagent",
      term: "VRPAgent Synthesis (Bottleneck Priority Elevation + Destroy/Repair Portfolio)",
      category: "reevo",
      priority: "Must Know",
      plainMeaning:
        "Pairs targeted bottleneck-vessel promotion (Phase 2) with multi-operator destroy/repair selection (Phase 3) and dual-scorer local search (Phase 4).",
      defenseSay:
        "\"We adapted VRPAgent's destroy/repair portfolio paradigm to 2D berth-time-crane packing in solve_reevo_vrpagent_bap(), running completely stateless without calling any baseline solver.\"",
      linkedFunctionId: "solve_reevo_vrpagent_bap",
    },

    // Proof of Work & Verification Metrics
    {
      id: "term_independent_verifier",
      term: "Independent 7-Constraint Mathematical Verifier (verify_schedule)",
      category: "proof",
      priority: "Must Know",
      plainMeaning:
        "External audit function checking all 7 operational & geometric laws after every solve; benchmark aborts with RuntimeError on any violation.",
      defenseSay:
        "\"Every number we report passed verify_schedule() twice (inside the solver and inside bap_benchmark.py) — 49/49 static runs and 12/12 dynamic runs = 100% verified.\"",
      linkedFunctionId: "verify_schedule",
    },
    {
      id: "term_mean_obj_and_gain",
      term: "Lowest Mean Objective (4400.26) & Mean Improvement vs FIFP (+36.12%)",
      category: "proof",
      priority: "Must Know",
      plainMeaning:
        "Average total cost across all 7 instances and average percentage cost savings relative to the FIFP greedy baseline on each instance.",
      defenseSay:
        "\"Across all 7 heterogeneous instances, ReEvo-VRPAgent ranks #1 in Mean Objective (4400.26 vs 4436.58 ALNS and 7873.18 FIFP), #1 Mean Improvement (+36.12%), and #1 Lowest Yard Offset (942.1m).\"",
      linkedFunctionId: "run_bap_benchmarks",
    },
    {
      id: "term_wins_3_7",
      term: "Outright Win Definition (3/7 Wins & No-Free-Lunch Legitimacy)",
      category: "proof",
      priority: "Must Know",
      plainMeaning:
        "A solver earns a win when its verified objective is within 1e-4 of the minimum across all 7 solvers on that instance. Winning 3/7 while staying #1 overall proves fair baselines.",
      defenseSay:
        "\"ReEvo-VRPAgent wins 3/7 outright (chen26_table10, chen26_n30, xu25_bacap_20), while I2HCSO wins 2/7, ALNS 1/7, and HMA 1/7 — proving baselines are genuinely strong and nothing is rigged.\"",
      linkedFunctionId: "run_bap_benchmarks",
    },
  ];

  // ===========================================================================
  // PURE GRAPH QUERIES & CONNECTIVITY UTILITIES
  // ===========================================================================

  function buildIndex() {
    const fileById = {};
    const funcById = {};
    const funcsByFile = {};
    const callersByFunc = {};

    FILES.forEach((f) => {
      fileById[f.id] = f;
      funcsByFile[f.id] = [];
    });

    FUNCTIONS.forEach((fn) => {
      funcById[fn.id] = fn;
      callersByFunc[fn.id] = [];
      if (funcsByFile[fn.fileId]) {
        funcsByFile[fn.fileId].push(fn);
      }
    });

    FUNCTIONS.forEach((fn) => {
      (fn.calls || []).forEach((calleeId) => {
        if (callersByFunc[calleeId] && !callersByFunc[calleeId].includes(fn.id)) {
          callersByFunc[calleeId].push(fn.id);
        }
      });
    });

    return { fileById, funcById, funcsByFile, callersByFunc };
  }

  function getConnectivity(funcId) {
    const idx = buildIndex();
    const fn = idx.funcById[funcId];
    if (!fn) {
      return { func: null, file: null, calls: [], calledBy: [], crossFileEdges: 0 };
    }
    const calls = (fn.calls || [])
      .map((id) => idx.funcById[id])
      .filter(Boolean);
    const calledBy = (idx.callersByFunc[funcId] || [])
      .map((id) => idx.funcById[id])
      .filter(Boolean);
    const crossFileEdges =
      calls.filter((c) => c.fileId !== fn.fileId).length +
      calledBy.filter((c) => c.fileId !== fn.fileId).length;
    return {
      func: fn,
      file: idx.fileById[fn.fileId] || null,
      calls,
      calledBy,
      crossFileEdges,
    };
  }

  function filterFunctions(options) {
    const opts = options || {};
    const prov = opts.provenance || "all";
    const query = (opts.query || "").trim().toLowerCase();
    const idx = buildIndex();

    return FUNCTIONS.filter((fn) => {
      if (prov !== "all" && fn.provenance !== prov) return false;
      if (!query) return true;
      const file = idx.fileById[fn.fileId];
      const hay = [
        fn.name,
        fn.sourceLabel,
        fn.formula,
        fn.whyNeeded,
        fn.howExtracted,
        file ? file.shortName : "",
        file ? file.path : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });
  }

  function filterTerminologies(options) {
    const opts = options || {};
    const category = opts.category || "all";
    const query = (opts.query || "").trim().toLowerCase();

    return TERMINOLOGIES.filter((t) => {
      if (category !== "all" && t.category !== category) return false;
      if (!query) return true;
      const hay = [t.term, t.plainMeaning, t.defenseSay, t.category]
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });
  }

  function getSummaryStats() {
    let totalEdges = 0;
    let reevoCount = 0;
    let paperCount = 0;
    let auditCount = 0;
    FUNCTIONS.forEach((fn) => {
      totalEdges += (fn.calls || []).length;
      if (fn.provenance === "reevo") reevoCount += 1;
      else if (fn.provenance === "paper") paperCount += 1;
      else auditCount += 1;
    });
    return {
      fileCount: FILES.length,
      functionCount: FUNCTIONS.length,
      totalEdges,
      reevoCount,
      paperCount,
      auditCount,
      termCount: TERMINOLOGIES.length,
    };
  }

  return {
    PROVENANCE_META,
    FILES,
    FUNCTIONS,
    TERMINOLOGY_CATEGORIES,
    TERMINOLOGIES,
    buildIndex,
    getConnectivity,
    filterFunctions,
    filterTerminologies,
    getSummaryStats,
  };
});
