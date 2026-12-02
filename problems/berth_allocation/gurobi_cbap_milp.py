"""
Exact Gurobi MILP Formulation for Continuous Dynamic Berth Allocation (C-BAP)
=============================================================================
Implements Section 3.2 (Decision Variables) and Section 3.3 (Equations 1-9) of:
    D.-H. Lee, J. H. Chen, and J. X. Cao (2010),
    "The continuous berth allocation problem: A greedy randomized adaptive search
    solution", Transportation Research Part E, 46(6), 1017-1029 (p. 1019).

Evaluated on `chen26_table10` from:
    Chen et al. (2026), Ocean Engineering 364, 127072, Table 10 (p. 17).

Model Size Check (Gurobi pip Free Size-Limited License supports <= 2000 vars/constrs):
  - N = 3  :  21 variables (9 cont,  12 bin),  33 linear constraints -> Runs with `pip install gurobipy`!
  - N = 10 : 210 variables (30 cont, 180 bin), 460 linear constraints -> Runs with `pip install gurobipy`!

Usage:
    pip install gurobipy
    python3 problems/berth_allocation/gurobi_cbap_milp.py --n 3
    python3 problems/berth_allocation/gurobi_cbap_milp.py --n 10
    python3 problems/berth_allocation/gurobi_cbap_milp.py --n 10 --lock-existing --write-lp
    python3 problems/berth_allocation/gurobi_cbap_milp.py --n 10 --plot
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from problems.berth_allocation.instances import build_chen26_table10
from problems.berth_allocation.model import BerthInstance, Vessel


def load_cbap_subset(
    n_vessels: int = 10,
    horizon_t: float = 48.0,
) -> Tuple[BerthInstance, List[Vessel], float, float]:
    """Loads the first `n_vessels` from `chen26_table10` with quay S and horizon T."""
    inst = build_chen26_table10()
    if n_vessels < 2 or n_vessels > len(inst.vessels):
        raise ValueError(
            f"n_vessels must be between 2 and {len(inst.vessels)}, got {n_vessels}"
        )
    vessels = list(inst.vessels[:n_vessels])
    quay_s = float(inst.quay_length)  # S = 1200.0 m

    min_horizon = max(v.arrival_time + v.handling_time for v in vessels)
    if horizon_t < min_horizon:
        raise ValueError(
            f"Planning horizon T={horizon_t} is smaller than min completion time {min_horizon}"
        )
    return inst, vessels, quay_s, float(horizon_t)


def verify_lee2010_solution(
    vessels: List[Vessel],
    quay_s: float,
    horizon_t: float,
    u_val: Dict[int, float],
    v_val: Dict[int, float],
    c_val: Dict[int, float],
    sigma_val: Dict[Tuple[int, int], int],
    delta_val: Dict[Tuple[int, int], int],
    tol: float = 1e-5,
) -> Tuple[bool, List[str], float]:
    """
    Independently verifies Equations (1)-(9) from Lee et al. (2010) Sec. 3.3.
    Uses 1-based paper indexing i in {1, ..., N}.
    """
    n = len(vessels)
    vmap = {idx + 1: vessel for idx, vessel in enumerate(vessels)}
    violations: List[str] = []

    # Objective Eq. (1): sum_{i=1}^N w_i * (c_i - a_i)
    objective = 0.0
    for i in range(1, n + 1):
        vi = vmap[i]
        objective += vi.weight * (c_val[i] - vi.arrival_time)

        # Eq. (7): p_i + u_i = c_i
        if abs((vi.handling_time + u_val[i]) - c_val[i]) > tol:
            violations.append(
                f"Eq(7) i={i}: p_i + u_i = {vi.handling_time + u_val[i]:.4f} != c_i = {c_val[i]:.4f}"
            )

        # Eq. (8): a_i <= u_i <= T - p_i and 0 <= v_i <= S - s_i
        if u_val[i] < vi.arrival_time - tol or u_val[i] > (horizon_t - vi.handling_time) + tol:
            violations.append(
                f"Eq(8a) i={i}: u_i={u_val[i]:.4f} outside [{vi.arrival_time}, {horizon_t - vi.handling_time}]"
            )
        if v_val[i] < -tol or v_val[i] > (quay_s - vi.length) + tol:
            violations.append(
                f"Eq(8b) i={i}: v_i={v_val[i]:.4f} outside [0, {quay_s - vi.length}]"
            )

    # Pairwise Constraints Eq. (2)-(6) and Eq. (9) for all 1 <= i, j <= N, i != j
    for i in range(1, n + 1):
        vi = vmap[i]
        for j in range(1, n + 1):
            if i == j:
                continue
            s_ij = int(round(sigma_val[(i, j)]))
            s_ji = int(round(sigma_val[(j, i)]))
            d_ij = int(round(delta_val[(i, j)]))
            d_ji = int(round(delta_val[(j, i)]))

            # Eq. (9): binary check
            if s_ij not in (0, 1) or d_ij not in (0, 1):
                violations.append(f"Eq(9) ({i},{j}): non-binary sigma={s_ij}, delta={d_ij}")

            # Eq. (2): u_j - u_i - p_i - (sigma_ij - 1) * T >= 0
            lhs2 = u_val[j] - u_val[i] - vi.handling_time - (s_ij - 1) * horizon_t
            if lhs2 < -tol:
                violations.append(f"Eq(2) ({i},{j}): LHS = {lhs2:.4f} < 0")

            # Eq. (3): v_j - v_i - s_i - (delta_ij - 1) * S >= 0
            lhs3 = v_val[j] - v_val[i] - vi.length - (d_ij - 1) * quay_s
            if lhs3 < -tol:
                violations.append(f"Eq(3) ({i},{j}): LHS = {lhs3:.4f} < 0")

            # Eq. (4): sigma_ij + sigma_ji + delta_ij + delta_ji >= 1
            if s_ij + s_ji + d_ij + d_ji < 1:
                violations.append(f"Eq(4) ({i},{j}): overlap detected (sum={s_ij+s_ji+d_ij+d_ji})")

            # Eq. (5): sigma_ij + sigma_ji <= 1
            if s_ij + s_ji > 1:
                violations.append(f"Eq(5) ({i},{j}): sigma_ij + sigma_ji = {s_ij+s_ji} > 1")

            # Eq. (6): delta_ij + delta_ji <= 1
            if d_ij + d_ji > 1:
                violations.append(f"Eq(6) ({i},{j}): delta_ij + delta_ji = {d_ij+d_ji} > 1")

    return len(violations) == 0, violations, round(objective, 6)


def solve_cbap_with_gurobi(
    n_vessels: int = 10,
    horizon_t: float = 48.0,
    lock_existing: bool = False,
    time_limit_sec: float = 120.0,
    write_lp_path: Optional[str] = None,
    quiet: bool = False,
) -> Dict[str, Any]:
    """
    Builds and solves Lee et al. (2010) Equations (1)-(9) exactly using Gurobi (`gurobipy`).
    """
    try:
        import gurobipy as gp
        from gurobipy import GRB
    except ImportError as exc:
        raise RuntimeError(
            "gurobipy is not installed in this Python environment.\n"
            "Install it locally via:  pip install gurobipy\n"
            "(Gurobi's free pip size-limited license solves N=3 [21 vars] and N=10 [210 vars] directly!)"
        ) from exc

    _, vessels, quay_s, horizon_t = load_cbap_subset(n_vessels=n_vessels, horizon_t=horizon_t)
    n = len(vessels)
    indices = list(range(1, n + 1))  # 1-based indices matching Lee et al. (2010) Sec. 3.2-3.3
    vmap = {idx + 1: vessel for idx, vessel in enumerate(vessels)}
    pairs = [(i, j) for i in indices for j in indices if i != j]

    model = gp.Model(f"Lee2010_CBAP_Chen26_Table10_N{n}")
    if quiet:
        model.Params.OutputFlag = 0
    model.Params.TimeLimit = float(time_limit_sec)
    model.Params.MIPGap = 0.0  # Prove exact 0.00% global optimality

    # ------------------------------------------------------------------
    # Section 3.2: Decision Variables + Eq. (8) & Eq. (9) Domain Bounds
    # ------------------------------------------------------------------
    # u_i : mooring (berthing start) time of Vessel i, a_i <= u_i <= T - p_i
    u = {
        i: model.addVar(
            lb=vmap[i].arrival_time,
            ub=horizon_t - vmap[i].handling_time,
            vtype=GRB.CONTINUOUS,
            name=f"u_{i}",
        )
        for i in indices
    }

    # v_i : starting berth position of Vessel i, 0 <= v_i <= S - s_i
    v = {
        i: model.addVar(
            lb=0.0,
            ub=quay_s - vmap[i].length,
            vtype=GRB.CONTINUOUS,
            name=f"v_{i}",
        )
        for i in indices
    }

    # c_i : departure (completion) time of Vessel i
    c = {
        i: model.addVar(
            lb=vmap[i].arrival_time + vmap[i].handling_time,
            ub=horizon_t,
            vtype=GRB.CONTINUOUS,
            name=f"c_{i}",
        )
        for i in indices
    }

    # sigma_ij : 1 if Vessel i is completely on the left of Vessel j in Time-Space diagram
    sigma = {
        (i, j): model.addVar(vtype=GRB.BINARY, name=f"sigma_{i}_{j}")
        for (i, j) in pairs
    }

    # delta_ij : 1 if Vessel i is completely below Vessel j in Time-Space diagram
    delta = {
        (i, j): model.addVar(vtype=GRB.BINARY, name=f"delta_{i}_{j}")
        for (i, j) in pairs
    }

    # ------------------------------------------------------------------
    # Section 3.3 Eq. (1): Objective Function
    #   min  sum_{i=1}^N w_i * (c_i - a_i)
    # ------------------------------------------------------------------
    model.setObjective(
        gp.quicksum(vmap[i].weight * (c[i] - vmap[i].arrival_time) for i in indices),
        GRB.MINIMIZE,
    )

    # ------------------------------------------------------------------
    # Section 3.3 Eq. (2) - Eq. (7): Constraints
    # ------------------------------------------------------------------
    for i, j in pairs:
        # Eq. (2): u_j - u_i - p_i - (sigma_ij - 1) * T >= 0
        model.addConstr(
            u[j] - u[i] - vmap[i].handling_time - (sigma[(i, j)] - 1) * horizon_t >= 0.0,
            name=f"eq2_time_sep_{i}_{j}",
        )

        # Eq. (3): v_j - v_i - s_i - (delta_ij - 1) * S >= 0
        model.addConstr(
            v[j] - v[i] - vmap[i].length - (delta[(i, j)] - 1) * quay_s >= 0.0,
            name=f"eq3_space_sep_{i}_{j}",
        )

        # Eq. (4): sigma_ij + sigma_ji + delta_ij + delta_ji >= 1
        model.addConstr(
            sigma[(i, j)] + sigma[(j, i)] + delta[(i, j)] + delta[(j, i)] >= 1,
            name=f"eq4_non_overlap_{i}_{j}",
        )

        # Eq. (5): sigma_ij + sigma_ji <= 1
        model.addConstr(
            sigma[(i, j)] + sigma[(j, i)] <= 1,
            name=f"eq5_time_excl_{i}_{j}",
        )

        # Eq. (6): delta_ij + delta_ji <= 1
        model.addConstr(
            delta[(i, j)] + delta[(j, i)] <= 1,
            name=f"eq6_space_excl_{i}_{j}",
        )

    for i in indices:
        # Eq. (7): p_i + u_i = c_i
        model.addConstr(
            vmap[i].handling_time + u[i] == c[i],
            name=f"eq7_completion_{i}",
        )

        # Optional Chen et al. (2026) Status-0 lock for already-berthed vessels
        if lock_existing and vmap[i].status == 0:
            if vmap[i].locked_start is not None:
                model.addConstr(u[i] == vmap[i].locked_start, name=f"lock_start_{i}")
            if vmap[i].locked_berth is not None:
                model.addConstr(v[i] == vmap[i].locked_berth, name=f"lock_berth_{i}")

    if write_lp_path:
        model.write(write_lp_path)

    model.optimize()

    if model.Status not in (GRB.OPTIMAL, GRB.TIME_LIMIT) or model.SolCount == 0:
        raise RuntimeError(f"Gurobi failed to find a feasible solution (status={model.Status}).")

    u_val = {i: round(float(u[i].X), 4) for i in indices}
    v_val = {i: round(float(v[i].X), 4) for i in indices}
    c_val = {i: round(float(c[i].X), 4) for i in indices}
    sigma_val = {(i, j): int(round(sigma[(i, j)].X)) for (i, j) in pairs}
    delta_val = {(i, j): int(round(delta[(i, j)].X)) for (i, j) in pairs}

    ok, violations, verified_obj = verify_lee2010_solution(
        vessels=vessels,
        quay_s=quay_s,
        horizon_t=horizon_t,
        u_val=u_val,
        v_val=v_val,
        c_val=c_val,
        sigma_val=sigma_val,
        delta_val=delta_val,
    )

    return {
        "n_vessels": n,
        "quay_s": quay_s,
        "horizon_t": horizon_t,
        "lock_existing": lock_existing,
        "status": "OPTIMAL" if model.Status == GRB.OPTIMAL else f"STATUS_{model.Status}",
        "objective": round(float(model.ObjVal), 6),
        "verified_objective": verified_obj,
        "mip_gap_pct": round(float(model.MIPGap) * 100.0, 4),
        "runtime_sec": round(float(model.Runtime), 4),
        "num_vars": int(model.NumVars),
        "num_bin_vars": int(model.NumBinVars),
        "num_constrs": int(model.NumConstrs),
        "feasible_eq2_to_9": ok,
        "violations": violations,
        "vessels": [
            {
                "i": i,
                "vid": vmap[i].id,
                "name": vmap[i].name,
                "s_i": vmap[i].length,
                "a_i": vmap[i].arrival_time,
                "p_i": vmap[i].handling_time,
                "w_i": vmap[i].weight,
                "u_i": u_val[i],
                "c_i": c_val[i],
                "v_i": v_val[i],
                "v_end": round(v_val[i] + vmap[i].length, 4),
                "wait_i": round(u_val[i] - vmap[i].arrival_time, 4),
                "turnaround_cost": round(vmap[i].weight * (c_val[i] - vmap[i].arrival_time), 4),
            }
            for i in indices
        ],
        "sigma": sigma_val,
        "delta": delta_val,
    }


def print_solution_report(result: Dict[str, Any]) -> None:
    """Prints a clean, academic-ready summary of the Gurobi MILP solution."""
    n = result["n_vessels"]
    print("=" * 88)
    print(f"GUROBI EXACT MILP SOLUTION — Lee et al. (2010) Eq. (1)-(9) on chen26_table10 (N={n})")
    print("=" * 88)
    print(
        f"Status        : {result['status']}  |  MIP Gap: {result['mip_gap_pct']:.4f}%  |  "
        f"Runtime: {result['runtime_sec']:.4f} s"
    )
    print(
        f"Model Size    : {result['num_vars']} vars ({result['num_bin_vars']} binary), "
        f"{result['num_constrs']} linear constraints  |  S = {result['quay_s']} m, T = {result['horizon_t']} h"
    )
    print(
        f"Objective (1) : Z* = {result['objective']:.4f}  |  "
        f"Independent Eq.(2)-(9) Audit: {'100% VERIFIED (0 violations)' if result['feasible_eq2_to_9'] else 'FAILED'}"
    )
    print("-" * 88)
    print(
        f"{'i':>2} | {'Ship':<14} | {'s_i':>5} | {'a_i':>4} | {'p_i':>4} | {'w_i':>4} | "
        f"{'u_i':>5} | {'c_i':>5} | {'v_i':>6} | {'v_i+s_i':>7} | {'Wait':>4} | {'w*(c-a)':>7}"
    )
    print("-" * 88)
    for row in result["vessels"]:
        print(
            f"{row['i']:>2} | {row['name']:<14} | {row['s_i']:>5.1f} | {row['a_i']:>4.1f} | "
            f"{row['p_i']:>4.1f} | {row['w_i']:>4.1f} | {row['u_i']:>5.1f} | {row['c_i']:>5.1f} | "
            f"{row['v_i']:>6.1f} | {row['v_end']:>7.1f} | {row['wait_i']:>4.1f} | {row['turnaround_cost']:>7.2f}"
        )
    print("-" * 88)

    # Print active binary variables (sigma_ij = 1 or delta_ij = 1)
    sigma_ones = [f"sigma_{i},{j}=1" for (i, j), val in sorted(result["sigma"].items()) if val == 1]
    delta_ones = [f"delta_{i},{j}=1" for (i, j), val in sorted(result["delta"].items()) if val == 1]
    print(f"Active Time Ordering  (sigma_ij = 1, count={len(sigma_ones)}): " + ", ".join(sigma_ones[:18]) + (" ..." if len(sigma_ones) > 18 else ""))
    print(f"Active Space Ordering (delta_ij = 1, count={len(delta_ones)}): " + ", ".join(delta_ones[:18]) + (" ..." if len(delta_ones) > 18 else ""))
    if result["violations"]:
        print("VIOLATIONS:", result["violations"])


def plot_time_space_diagram(result: Dict[str, Any], out_path: str) -> None:
    """Plots the Fig. 1 Time-Space rectangle diagram using matplotlib (optional)."""
    try:
        import matplotlib.pyplot as plt
        import matplotlib.patches as patches
    except ImportError:
        print("Skipping PNG plot: matplotlib is not installed (run `pip install matplotlib` to enable --plot).")
        return

    fig, ax = plt.subplots(figsize=(10, 6))
    colors = plt.cm.tab10.colors
    for idx, row in enumerate(result["vessels"]):
        rect = patches.Rectangle(
            (row["u_i"], row["v_i"]),
            row["p_i"],
            row["s_i"],
            linewidth=1.5,
            edgecolor="#0f172a",
            facecolor=colors[idx % len(colors)],
            alpha=0.72,
        )
        ax.add_patch(rect)
        ax.text(
            row["u_i"] + row["p_i"] / 2.0,
            row["v_i"] + row["s_i"] / 2.0,
            f"V{row['i']} ({row['name']})\n[{row['u_i']:.1f},{row['c_i']:.1f}]h",
            ha="center",
            va="center",
            fontsize=8,
            fontweight="bold",
            color="#0f172a",
        )

    max_c = max(r["c_i"] for r in result["vessels"])
    ax.set_xlim(0, max(max_c + 2.0, 24.0))
    ax.set_ylim(0, result["quay_s"])
    ax.set_xlabel("Time (hours)")
    ax.set_ylabel("Berth Position (meters)")
    ax.set_title(
        f"Gurobi Exact C-BAP Solution (Lee 2010 Eq. 1-9) — chen26_table10 (N={result['n_vessels']}, Z*={result['objective']:.2f})"
    )
    ax.grid(True, linestyle="--", alpha=0.35)
    plt.tight_layout()
    plt.savefig(out_path, dpi=180)
    print(f"Saved Time-Space diagram to: {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Exact Gurobi MILP for Lee et al. (2010) C-BAP Eq. (1)-(9) on chen26_table10."
    )
    parser.add_argument("--n", type=int, default=10, help="Number of vessels from chen26_table10 (2..10, default: 10)")
    parser.add_argument("--T", type=float, default=48.0, help="Planning horizon T in hours (default: 48.0)")
    parser.add_argument("--lock-existing", action="store_true", help="Lock Status-0 existing vessels (V0, V1) to initial berth/start")
    parser.add_argument("--time-limit", type=float, default=120.0, help="Gurobi time limit in seconds (default: 120.0)")
    parser.add_argument("--write-lp", action="store_true", help="Export exact MILP model to an .lp file for inspection")
    parser.add_argument("--plot", action="store_true", help="Save Fig. 1 Time-Space rectangle diagram PNG (requires matplotlib)")
    parser.add_argument("--quiet", action="store_true", help="Suppress Gurobi solver log")
    args = parser.parse_args()

    lp_file = f"cbap_chen26_n{args.n}.lp" if args.write_lp else None
    result = solve_cbap_with_gurobi(
        n_vessels=args.n,
        horizon_t=args.T,
        lock_existing=args.lock_existing,
        time_limit_sec=args.time_limit,
        write_lp_path=lp_file,
        quiet=args.quiet,
    )
    print_solution_report(result)
    if lp_file:
        print(f"Exported exact LP formulation to: {lp_file}")
    if args.plot:
        plot_time_space_diagram(result, f"cbap_chen26_n{args.n}_timespace.png")


if __name__ == "__main__":
    main()
