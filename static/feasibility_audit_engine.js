/**
 * Live Mathematical Feasibility & Legitimacy Auditor (Lee 2010 Sec. 3.2-3.3 +
 * Chen 2026 Eq. 19 LB + Xu 2025 Safety Clearance & Crane Capacity).
 *
 * Shared pure UMD module executed both in Node unit tests (`tests/feasibility_audit.test.mjs`)
 * and live inside browser Tab 10 (`static/feasibility_workbench.js`) over real
 * `/api/bap/initial-state` schedules so every number is computed live, never hardcoded.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BAP_FEASIBILITY_ENGINE = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TOL = 1e-5;

  function roundTo(val, digits) {
    const p = Math.pow(10, digits);
    return Math.round((Number(val) + Number.EPSILON) * p) / p;
  }

  function effectiveHandlingTime(vessel, berthPos, instance) {
    const dev = Math.abs(berthPos - vessel.preferred_berth);
    const raw = vessel.handling_time * (1.0 + instance.berth_deviation_factor * dev);
    if (instance.time_step > 0) {
      return roundTo(
        Math.ceil(raw / instance.time_step - 1e-9) * instance.time_step,
        4
      );
    }
    return roundTo(raw, 4);
  }

  function spatialClearance(v1, v2, instance) {
    const ratio = Number(instance.safety_clearance_ratio || 0);
    if (ratio <= 0) return 0.0;
    const raw = ratio * Math.max(v1.length, v2.length);
    const step = Number(instance.berth_step || 5);
    return Math.ceil(raw / step - 1e-9) * step;
  }

  function computeVesselCost(vessel, berthPos, startTime, endTime, instance) {
    const wait = Math.max(0.0, startTime - vessel.arrival_time);
    const dur = Math.max(0.0, endTime - startTime);
    const dev = Math.abs(berthPos - vessel.preferred_berth);
    return roundTo(
      vessel.weight *
        (instance.alpha_wait * wait +
          instance.alpha_handle * dur +
          instance.beta_dev * dev),
      4
    );
  }

  /**
   * Computes vessel-by-vessel Analytical Lower Bound (Chen et al. 2026 Eq. 19)
   * AND pure Lee (2010) zero-wait turnaround LB (for exact delta transparency).
   */
  function auditAnalyticalLowerBound(instance) {
    const rows = [];
    let totalExtendedLb = 0.0;
    let totalLeePureLb = 0.0;

    (instance.vessels || []).forEach((v, idx) => {
      const isLocked =
        v.status === 0 && v.locked_berth !== null && v.locked_start !== null;
      let berth = v.preferred_berth;
      let start = v.arrival_time;
      let dur = v.handling_time;
      let dev = 0.0;
      let mode = "Ideal (zero wait, zero offset)";

      if (isLocked) {
        berth = v.locked_berth;
        start = v.locked_start;
        dev = Math.abs(berth - v.preferred_berth);
        dur = instance.use_crane_allocation
          ? Math.ceil(v.workload / v.q_max)
          : effectiveHandlingTime(v, berth, instance);
        mode = `Status-0 Locked at b0=${berth}m (dev=${dev}m)`;
      } else if (instance.use_crane_allocation) {
        dur = Math.ceil(v.workload / v.q_max);
        mode = `Ideal + Max Cranes (q_max=${v.q_max})`;
      }

      const lbCost = computeVesselCost(v, berth, start, start + dur, instance);
      const leePureCost = roundTo(v.weight * v.handling_time, 4);
      totalExtendedLb += lbCost;
      totalLeePureLb += leePureCost;

      rows.push({
        i: idx + 1,
        vessel_id: v.id,
        name: v.name,
        weight: v.weight,
        arrival_time: v.arrival_time,
        base_handling_time: v.handling_time,
        lb_duration: dur,
        lb_berth: berth,
        preferred_berth: v.preferred_berth,
        lb_deviation: dev,
        is_locked: isLocked,
        mode,
        lb_cost: lbCost,
        lee_pure_cost: leePureCost,
        delta_vs_lee: roundTo(lbCost - leePureCost, 4),
      });
    });

    return {
      rows,
      totalExtendedLb: roundTo(totalExtendedLb, 2),
      totalLeePureLb: roundTo(totalLeePureLb, 2),
      deltaExtendedVsLee: roundTo(totalExtendedLb - totalLeePureLb, 2),
    };
  }

  /**
   * Performs a complete mathematical audit of one solver schedule against:
   *  - Objective sum reconciliation: sum_i Z_i == reported total_objective
   *  - Lee et al. (2010) Sec. 3.2 continuous & binary variables (u_i, c_i, v_i, sigma_ij, delta_ij)
   *  - Lee et al. (2010) Sec. 3.3 Constraints Eq. (2), (3), (4), (5), (6), (8), (9)
   *  - Position-dependent handling time / BACAP crane workload & capacity + Status-0 locks
   */
  function auditMethodSchedule(instance, schedule, options) {
    const opts = options || {};
    const includePairs = opts.includePairs !== false;

    const vessels = instance.vessels || [];
    const vMap = {};
    vessels.forEach((v) => {
      vMap[v.id] = v;
    });

    const svList = (schedule.scheduled_vessels || [])
      .slice()
      .sort((a, b) => a.vessel_id - b.vessel_id);

    const violations = [];
    if (svList.length !== vessels.length) {
      violations.push(
        `Completeness failed: expected ${vessels.length} vessels, found ${svList.length}.`
      );
    }

    const S = Number(instance.quay_length);
    const maxEnd = svList.reduce((m, sv) => Math.max(m, Number(sv.end_time)), 0);
    const T = roundTo(Math.max(maxEnd + 1.0, 24.0), 2);
    const safetyTimeGap = Number(instance.safety_time_gap || 0);

    const vesselRows = [];
    let sumZ = 0.0;
    let sumWait = 0.0;
    let sumService = 0.0;
    let sumDev = 0.0;
    let sumLeeEq1 = 0.0;
    let eq8aMinMargin = Infinity;
    let eq8bMinMargin = Infinity;

    const seen = new Set();
    svList.forEach((sv) => {
      const v = vMap[sv.vessel_id];
      if (!v) {
        violations.push(`Unknown vessel_id ${sv.vessel_id}.`);
        return;
      }
      if (seen.has(sv.vessel_id)) {
        violations.push(`Duplicate vessel_id ${sv.vessel_id}.`);
      }
      seen.add(sv.vessel_id);

      const u = Number(sv.start_time);
      const c = Number(sv.end_time);
      const b = Number(sv.berth_pos);
      const dur = roundTo(c - u, 4);
      const wait = roundTo(Math.max(0, u - v.arrival_time), 4);
      const dev = roundTo(Math.abs(b - v.preferred_berth), 4);
      const recomputedZ = computeVesselCost(v, b, u, c, instance);
      const leeEq1 = roundTo(v.weight * (c - v.arrival_time), 4);

      const arrMargin = u - v.arrival_time;
      const horMargin = T - c;
      const leftMargin = b;
      const rightMargin = S - (b + v.length);
      eq8aMinMargin = Math.min(eq8aMinMargin, arrMargin, horMargin);
      eq8bMinMargin = Math.min(eq8bMinMargin, leftMargin, rightMargin);

      if (arrMargin < -TOL) {
        violations.push(`Eq(8a) Vessel ${v.name} starts at ${u} < arrival ${v.arrival_time}.`);
      }
      if (leftMargin < -TOL || rightMargin < -TOL) {
        violations.push(
          `Eq(8b) Vessel ${v.name} berth [${b}, ${b + v.length}] outside [0, ${S}].`
        );
      }

      let reqDur = v.handling_time;
      let durCheckOk = true;
      if (instance.use_crane_allocation) {
        const devMult = 1.0 + instance.berth_deviation_factor * dev;
        const reqWork = v.workload * devMult;
        const delivered = (sv.qc_profile || []).reduce((acc, q) => acc + Number(q), 0);
        if (delivered + 1e-4 < reqWork) {
          durCheckOk = false;
          violations.push(
            `QC workload shortfall on ${v.name}: delivered ${delivered} < required ${reqWork.toFixed(2)}.`
          );
        }
        (sv.qc_profile || []).forEach((q) => {
          if (q < v.q_min || q > v.q_max) {
            durCheckOk = false;
            violations.push(`QC count ${q} on ${v.name} outside [${v.q_min}, ${v.q_max}].`);
          }
        });
      } else {
        reqDur = effectiveHandlingTime(v, b, instance);
        if (dur + 1e-4 < reqDur) {
          durCheckOk = false;
          violations.push(`Handling duration on ${v.name}: ${dur} < required ${reqDur}.`);
        }
      }

      if (v.status === 0 && v.locked_berth !== null && v.locked_start !== null) {
        if (
          Math.abs(b - v.locked_berth) > 1e-4 ||
          Math.abs(u - v.locked_start) > 1e-4
        ) {
          violations.push(
            `Status-0 lock violated on ${v.name}: moved from (${v.locked_berth}, ${v.locked_start}) to (${b}, ${u}).`
          );
        }
      }

      sumZ += recomputedZ;
      sumWait += wait;
      sumService += dur;
      sumDev += dev;
      sumLeeEq1 += leeEq1;

      vesselRows.push({
        i: v.id + 1,
        vessel_id: v.id,
        name: v.name,
        status: v.status,
        length: v.length,
        weight: v.weight,
        arrival_time: v.arrival_time,
        base_handling_time: v.handling_time,
        effective_handling_time: instance.use_crane_allocation ? dur : reqDur,
        preferred_berth: v.preferred_berth,
        u_i: u,
        c_i: c,
        v_i: b,
        v_end: roundTo(b + v.length, 2),
        wait_i: wait,
        dev_i: dev,
        recomputed_z: recomputedZ,
        reported_z: roundTo(sv.weighted_cost, 4),
        lee_eq1_z: leeEq1,
        bounds_ok: arrMargin >= -TOL && leftMargin >= -TOL && rightMargin >= -TOL && durCheckOk,
      });
    });

    // Global hourly crane capacity audit for BACAP instances
    let cranePeak = 0;
    if (instance.use_crane_allocation) {
      const maxHour = Math.ceil(maxEnd) + 2;
      for (let tau = 0; tau < maxHour; tau += 1) {
        let used = 0;
        for (let k = 0; k < svList.length; k += 1) {
          const sv = svList[k];
          const t0 = Math.round(sv.start_time);
          const offset = tau - t0;
          const prof = sv.qc_profile || [];
          if (offset >= 0 && offset < prof.length) {
            used += Number(prof[offset]);
          }
        }
        if (used > cranePeak) cranePeak = used;
        if (used > instance.total_cranes) {
          violations.push(
            `Crane capacity exceeded at hour ${tau}: ${used} > ${instance.total_cranes}.`
          );
          break;
        }
      }
    }

    // All N*(N-1) ordered pairs (i, j) Lee et al. (2010) Sec. 3.3 audit
    const n = vesselRows.length;
    const totalOrderedPairs = n * Math.max(0, n - 1);
    const pairs = [];
    let pairViolations = 0;
    let activeSigmaCount = 0;
    let activeDeltaCount = 0;
    let eq2Min = Infinity;
    let eq3Min = Infinity;
    let eq4Min = Infinity;
    let eq5Max = -Infinity;
    let eq6Max = -Infinity;

    let bestSpaceProof = null;
    let bestTimeProof = null;

    for (let a = 0; a < n; a += 1) {
      const ri = vesselRows[a];
      const vi = vMap[ri.vessel_id];
      const durI = roundTo(ri.c_i - ri.u_i, 4);

      for (let b = 0; b < n; b += 1) {
        if (a === b) continue;
        const rj = vesselRows[b];
        const vj = vMap[rj.vessel_id];
        const clr = spatialClearance(vi, vj, instance);

        const sigIJ = ri.c_i + safetyTimeGap <= rj.u_i + TOL ? 1 : 0;
        const sigJI = rj.c_i + safetyTimeGap <= ri.u_i + TOL ? 1 : 0;
        const delIJ = ri.v_i + vi.length + clr <= rj.v_i + TOL ? 1 : 0;
        const delJI = rj.v_i + vj.length + clr <= ri.v_i + TOL ? 1 : 0;

        activeSigmaCount += sigIJ;
        activeDeltaCount += delIJ;

        const M_T = T + safetyTimeGap;
        const M_S = S + clr;
        const lhs2 = roundTo(
          rj.u_i - ri.u_i - durI - safetyTimeGap - (sigIJ - 1) * M_T,
          4
        );
        const lhs3 = roundTo(
          rj.v_i - ri.v_i - vi.length - clr - (delIJ - 1) * M_S,
          4
        );
        const lhs4 = sigIJ + sigJI + delIJ + delJI;
        const lhs5 = sigIJ + sigJI;
        const lhs6 = delIJ + delJI;

        eq2Min = Math.min(eq2Min, lhs2);
        eq3Min = Math.min(eq3Min, lhs3);
        eq4Min = Math.min(eq4Min, lhs4);
        eq5Max = Math.max(eq5Max, lhs5);
        eq6Max = Math.max(eq6Max, lhs6);

        const okPair =
          lhs2 >= -TOL && lhs3 >= -TOL && lhs4 >= 1 && lhs5 <= 1 && lhs6 <= 1;
        if (!okPair) {
          pairViolations += 1;
          violations.push(
            `Pair (${ri.i},${rj.i}) [${ri.name}, ${rj.name}] violated Sec. 3.3 (Eq2=${lhs2}, Eq3=${lhs3}, Eq4=${lhs4}).`
          );
        }

        // Capture tight hand-check proof examples:
        // 1. Space-separated concurrent pair (time overlaps => sigma_ij=sigma_ji=0, delta_ij=1)
        if (okPair && sigIJ === 0 && sigJI === 0 && delIJ === 1) {
          const slack = rj.v_i - (ri.v_i + vi.length + clr);
          if (!bestSpaceProof || slack < bestSpaceProof.slack) {
            bestSpaceProof = {
              kind: "space",
              i: ri.i,
              j: rj.i,
              ri,
              rj,
              clr,
              sigIJ,
              sigJI,
              delIJ,
              delJI,
              lhs2,
              lhs3,
              lhs4,
              slack: roundTo(slack, 2),
            };
          }
        }

        // 2. Time-separated co-located pair (space overlaps => delta_ij=delta_ji=0, sigma_ij=1)
        if (okPair && delIJ === 0 && delJI === 0 && sigIJ === 1) {
          const slack = rj.u_i - (ri.c_i + safetyTimeGap);
          if (!bestTimeProof || slack < bestTimeProof.slack) {
            bestTimeProof = {
              kind: "time",
              i: ri.i,
              j: rj.i,
              ri,
              rj,
              clr,
              sigIJ,
              sigJI,
              delIJ,
              delJI,
              lhs2,
              lhs3,
              lhs4,
              slack: roundTo(slack, 2),
            };
          }
        }

        if (includePairs) {
          pairs.push({
            i: ri.i,
            j: rj.i,
            i_name: ri.name,
            j_name: rj.name,
            sigma_ij: sigIJ,
            sigma_ji: sigJI,
            delta_ij: delIJ,
            delta_ji: delJI,
            clearance_m: clr,
            eq2_lhs: lhs2,
            eq3_lhs: lhs3,
            eq4_sum: lhs4,
            eq5_sum: lhs5,
            eq6_sum: lhs6,
            is_tight:
              (sigIJ === 1 && Math.abs(lhs2) <= 1e-3) ||
              (delIJ === 1 && Math.abs(lhs3) <= 1e-3),
            ok: okPair,
          });
        }
      }
    }

    const recomputedObjective = roundTo(sumZ, 2);
    const reportedObjective = roundTo(Number(schedule.total_objective), 2);
    const objectiveDiff = roundTo(Math.abs(recomputedObjective - reportedObjective), 4);
    const objectiveReconciled = objectiveDiff <= 0.05;
    if (!objectiveReconciled) {
      violations.push(
        `Objective mismatch: recomputed sum Z_i = ${recomputedObjective} != reported ${reportedObjective}.`
      );
    }

    return {
      instance_name: instance.name,
      solver_name: schedule.solver_name,
      feasible: violations.length === 0,
      violations,
      reported_objective: reportedObjective,
      recomputed_objective: recomputedObjective,
      objective_diff: objectiveDiff,
      objective_reconciled: objectiveReconciled,
      lee_eq1_objective: roundTo(sumLeeEq1, 2),
      total_wait_h: roundTo(sumWait, 2),
      total_service_h: roundTo(sumService, 2),
      total_dev_m: roundTo(sumDev, 1),
      makespan_h: roundTo(maxEnd, 2),
      horizon_T: T,
      quay_S: S,
      crane_peak: cranePeak,
      total_ordered_pairs: totalOrderedPairs,
      pair_violations: pairViolations,
      active_sigma: activeSigmaCount,
      active_delta: activeDeltaCount,
      margins: {
        eq2_min: eq2Min === Infinity ? 0 : eq2Min,
        eq3_min: eq3Min === Infinity ? 0 : eq3Min,
        eq4_min: eq4Min === Infinity ? 1 : eq4Min,
        eq5_max: eq5Max === -Infinity ? 0 : eq5Max,
        eq6_max: eq6Max === -Infinity ? 0 : eq6Max,
        eq8a_min: eq8aMinMargin === Infinity ? 0 : roundTo(eq8aMinMargin, 3),
        eq8b_min: eq8bMinMargin === Infinity ? 0 : roundTo(eq8bMinMargin, 3),
      },
      vessel_rows: vesselRows,
      pairs,
      hand_checks: [bestSpaceProof, bestTimeProof].filter(Boolean),
    };
  }

  /**
   * Computes single-vessel Analytical Lower Bound step-by-step algebra across all 3 regimes:
   *  - Pure Lee (2010) Eq. (1): w_i * p_i^0
   *  - Chen (2026) Eq. (19) Position-Dependent & Status-0 Lock
   *  - Xu (2025) Time-Variant BACAP Crane Floor: ceil(workload / q_max)
   */
  function computeSingleVesselLbBreakdown(params) {
    const p = params || {};
    const w = Math.max(0.1, Number(p.weight || 1.0));
    const p0 = Math.max(0.5, Number(p.base_handling_time || 4.0));
    const pref = Math.max(0, Number(p.preferred_berth || 0));
    const isLocked = Boolean(p.is_locked);
    const lockedBerth = isLocked ? Math.max(0, Number(p.locked_berth || 0)) : pref;
    const useCranes = Boolean(p.use_crane_allocation);
    const workload = Math.max(1, Number(p.workload || 20));
    const qMax = Math.max(1, Number(p.q_max || 4));
    const alphaWait = Number(p.alpha_wait !== undefined ? p.alpha_wait : 1.0);
    const alphaHandle = Number(p.alpha_handle !== undefined ? p.alpha_handle : 1.0);
    const betaDev = Number(p.beta_dev !== undefined ? p.beta_dev : 0.02);
    const devFactor = Number(
      p.berth_deviation_factor !== undefined ? p.berth_deviation_factor : 0.001
    );
    const timeStep = Number(p.time_step !== undefined ? p.time_step : 0.5);

    const dev = isLocked ? Math.abs(lockedBerth - pref) : 0.0;
    const wait = 0.0;
    let dur = p0;
    let regimeLabel = "Free Vessel (Ideal Berth & Zero Wait)";
    let durFormula = `h_i^min = p_i^0 = ${p0.toFixed(2)}h`;

    if (useCranes) {
      dur = Math.ceil(workload / qMax);
      regimeLabel = isLocked
        ? `BACAP + Status-0 Locked (q_max=${qMax}, dev=${dev.toFixed(0)}m)`
        : `BACAP Max-Crane Floor (q_max=${qMax}, zero offset)`;
      durFormula = `h_i^min = ceil(c_i / q_max) = ceil(${workload} / ${qMax}) = ${dur.toFixed(2)}h`;
    } else if (isLocked) {
      const raw = p0 * (1.0 + devFactor * dev);
      dur =
        timeStep > 0
          ? roundTo(Math.ceil(raw / timeStep - 1e-9) * timeStep, 4)
          : roundTo(raw, 4);
      regimeLabel = `Status-0 Locked CBAP (b0=${lockedBerth.toFixed(0)}m vs pref=${pref.toFixed(0)}m)`;
      durFormula = `h_i(b0) = ceil(${p0} × (1 + ${devFactor}×${dev.toFixed(0)}) / ${timeStep})×${timeStep} = ${dur.toFixed(2)}h`;
    }

    const handleTerm = roundTo(alphaHandle * dur, 4);
    const devTerm = roundTo(betaDev * dev, 4);
    const extendedLbCost = roundTo(w * (alphaWait * wait + handleTerm + devTerm), 4);
    const leePureCost = roundTo(w * p0, 4);
    const deltaVsLee = roundTo(extendedLbCost - leePureCost, 4);

    const formulaLines = [
      `Regime: ${regimeLabel}`,
      `1. Duration: ${durFormula}`,
      `2. Berth Offset: Dev_i = |${lockedBerth.toFixed(0)} - ${pref.toFixed(0)}| = ${dev.toFixed(0)} m`,
      `3. Extended LB_i = w_i × (α_wait·Wait_i + α_handle·h_i + β_dev·Dev_i)`,
      `                 = ${w.toFixed(2)} × (${alphaWait}×0 + ${alphaHandle}×${dur.toFixed(2)} + ${betaDev}×${dev.toFixed(0)})`,
      `                 = ${w.toFixed(2)} × (${handleTerm.toFixed(2)} + ${devTerm.toFixed(2)}) = ${extendedLbCost.toFixed(2)}`,
      `4. Pure Lee (2010) LB_i = w_i × p_i^0 = ${w.toFixed(2)} × ${p0.toFixed(2)} = ${leePureCost.toFixed(2)}   (Δ = ${deltaVsLee >= 0 ? "+" : ""}${deltaVsLee.toFixed(2)})`,
    ];

    return {
      dur,
      dev,
      wait,
      handleTerm,
      devTerm,
      extendedLbCost,
      leePureCost,
      deltaVsLee,
      regimeLabel,
      formulaText: formulaLines.join("\n"),
    };
  }

  /**
   * Computes live ReEvo-VRPAgent benchmark contribution metrics across all instances
   * directly from `/api/bap/initial-state` payloads (zero hardcoded numbers).
   */
  function summarizeReEvoContribution(instances, schedulesByInstance) {
    const litSolvers = [
      { key: "grasp_lee2010", label: "GRASP (Lee 10)" },
      { key: "hma_xu2025", label: "HMA (Xu 25)" },
      { key: "i2hcso_zou2025", label: "I2HCSO (Zou 25)" },
      { key: "alns_martin2024", label: "ALNS (Martin 24)" },
      { key: "reevo_ub_bb_chen2026", label: "UB-BB (Chen 26)" },
    ];
    const allSeven = ["fifp_greedy"]
      .concat(litSolvers.map((s) => s.key))
      .concat(["reevo_vrpagent_bap"]);

    const rows = [];
    const solverSums = {};
    allSeven.forEach((k) => {
      solverSums[k] = { obj: 0, dev: 0, wait: 0, count: 0 };
    });

    let winsCount = 0;
    let totalGainPct = 0;
    let allFeasible = true;

    (instances || []).forEach((inst) => {
      const smap = (schedulesByInstance && schedulesByInstance[inst.name]) || {};
      const fifp = smap.fifp_greedy;
      const reevo = smap.reevo_vrpagent_bap;
      if (!fifp || !reevo) return;

      const lbAudit = auditAnalyticalLowerBound(inst);

      allSeven.forEach((k) => {
        if (smap[k]) {
          solverSums[k].obj += Number(smap[k].total_objective);
          solverSums[k].dev += Number(smap[k].total_berth_deviation);
          solverSums[k].wait += Number(smap[k].total_waiting_time);
          solverSums[k].count += 1;
          if (!smap[k].feasible) allFeasible = false;
        }
      });

      let bestLit = null;
      litSolvers.forEach((ls) => {
        const sc = smap[ls.key];
        if (!sc) return;
        const val = Number(sc.total_objective);
        if (!bestLit || val < bestLit.obj) {
          bestLit = { key: ls.key, label: ls.label, obj: val };
        }
      });

      const allVals = allSeven
        .filter((k) => Boolean(smap[k]))
        .map((k) => Number(smap[k].total_objective))
        .sort((a, b) => a - b);
      const reevoObj = Number(reevo.total_objective);
      const fifpObj = Number(fifp.total_objective);
      const rank = allVals.findIndex((v) => Math.abs(v - reevoObj) < 1e-4) + 1;
      const isWin = rank === 1;
      if (isWin) winsCount += 1;

      const gainVsFifpPct =
        fifpObj > 0 ? roundTo(((fifpObj - reevoObj) / fifpObj) * 100.0, 2) : 0.0;
      totalGainPct += gainVsFifpPct;

      const deltaVsBestLitPct =
        bestLit && bestLit.obj > 0
          ? roundTo(((bestLit.obj - reevoObj) / bestLit.obj) * 100.0, 2)
          : 0.0;

      const fifpDev = Number(fifp.total_berth_deviation || 0);
      const reevoDev = Number(reevo.total_berth_deviation || 0);
      const offsetCutPct =
        fifpDev > 0 ? roundTo(((fifpDev - reevoDev) / fifpDev) * 100.0, 1) : 0.0;

      rows.push({
        instance_name: inst.name,
        paper_ref: inst.paper_ref || "",
        mode: inst.use_crane_allocation ? "C/T-V BACAP" : "Pos-Dep CBAP",
        num_vessels: inst.num_vessels,
        lb_extended: lbAudit.totalExtendedLb,
        lb_pure_lee: lbAudit.totalLeePureLb,
        fifp_obj: roundTo(fifpObj, 2),
        best_lit_label: bestLit ? bestLit.label : "—",
        best_lit_obj: bestLit ? roundTo(bestLit.obj, 2) : 0,
        reevo_obj: roundTo(reevoObj, 2),
        gain_vs_fifp_pct: gainVsFifpPct,
        delta_vs_best_lit_pct: deltaVsBestLitPct,
        fifp_dev_m: roundTo(fifpDev, 0),
        reevo_dev_m: roundTo(reevoDev, 0),
        offset_cut_pct: offsetCutPct,
        rank,
        is_win: isWin,
        lb_valid:
          reevoObj + 1e-4 >= lbAudit.totalExtendedLb &&
          fifpObj + 1e-4 >= lbAudit.totalExtendedLb,
      });
    });

    const nInst = Math.max(1, rows.length);
    const reevoMeanObj = roundTo(solverSums.reevo_vrpagent_bap.obj / nInst, 2);
    const fifpMeanObj = roundTo(solverSums.fifp_greedy.obj / nInst, 2);
    const reevoMeanDev = roundTo(solverSums.reevo_vrpagent_bap.dev / nInst, 1);
    const fifpMeanDev = roundTo(solverSums.fifp_greedy.dev / nInst, 1);
    const meanOffsetCutPct =
      fifpMeanDev > 0
        ? roundTo(((fifpMeanDev - reevoMeanDev) / fifpMeanDev) * 100.0, 1)
        : 0.0;

    let bestSingleLit = null;
    litSolvers.forEach((ls) => {
      const s = solverSums[ls.key];
      if (!s || s.count === 0) return;
      const meanVal = roundTo(s.obj / s.count, 2);
      if (!bestSingleLit || meanVal < bestSingleLit.meanObj) {
        bestSingleLit = { key: ls.key, label: ls.label, meanObj: meanVal };
      }
    });

    return {
      rows,
      totalInstances: rows.length,
      winsCount,
      allFeasible,
      reevoMeanObj,
      fifpMeanObj,
      bestSingleLit,
      meanGainVsFifpPct: roundTo(totalGainPct / nInst, 2),
      reevoMeanDev,
      fifpMeanDev,
      meanOffsetCutPct,
      isOverallNumberOne:
        bestSingleLit !== null && reevoMeanObj <= bestSingleLit.meanObj,
    };
  }

  return {
    effectiveHandlingTime,
    spatialClearance,
    computeVesselCost,
    auditAnalyticalLowerBound,
    auditMethodSchedule,
    computeSingleVesselLbBreakdown,
    summarizeReEvoContribution,
  };
});
