import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../static/feasibility_audit_engine.js");

const CACHE_PATH = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
  "benchmarks",
  "results",
  "bap_initial_state_cache.json"
);

const cache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf-8"));
const instMap = Object.fromEntries(cache.instances.map((x) => [x.name, x]));

test("All 7 solvers on chen26_table10 pass 100% of 90-pair Sec. 3.3 checks and exact sum Z_i reconciliation", () => {
  const inst = instMap["chen26_table10"];
  const schedules = cache.precomputed_schedules["chen26_table10"];
  const expectedObjs = {
    fifp_greedy: 226.89,
    grasp_lee2010: 191.69,
    hma_xu2025: 166.65,
    i2hcso_zou2025: 188.95,
    alns_martin2024: 197.67,
    reevo_ub_bb_chen2026: 197.67,
    reevo_vrpagent_bap: 165.3,
  };

  let totalPairsChecked = 0;
  for (const [solverName, expectedObj] of Object.entries(expectedObjs)) {
    const audit = engine.auditMethodSchedule(inst, schedules[solverName], {
      includePairs: true,
    });
    assert.equal(audit.feasible, true, `${solverName} violations: ${audit.violations.join("; ")}`);
    assert.equal(audit.pair_violations, 0);
    assert.equal(audit.total_ordered_pairs, 90);
    assert.equal(audit.pairs.length, 90);
    assert.equal(audit.objective_reconciled, true);
    assert.equal(audit.recomputed_objective, expectedObj);
    assert.ok(audit.margins.eq2_min >= 0);
    assert.ok(audit.margins.eq3_min >= 0);
    assert.ok(audit.margins.eq4_min >= 1);
    assert.ok(audit.margins.eq5_max <= 1);
    assert.ok(audit.margins.eq6_max <= 1);
    assert.equal(audit.hand_checks.length, 2, `${solverName} should produce both space & time hand proofs`);
    totalPairsChecked += audit.total_ordered_pairs;
  }
  assert.equal(totalPairsChecked, 630);
});

test("Analytical LB derivation on chen26_table10 sums to exact 118.09 vs 114.25 pure Lee 2010 (+3.84 locked V1)", () => {
  const inst = instMap["chen26_table10"];
  const lb = engine.auditAnalyticalLowerBound(inst);
  assert.equal(lb.totalExtendedLb, 118.09);
  assert.equal(lb.totalLeePureLb, 114.25);
  assert.equal(lb.deltaExtendedVsLee, 3.84);
  const v1 = lb.rows.find((r) => r.vessel_id === 1);
  assert.equal(v1.lb_cost, 12.84);
  assert.equal(v1.lee_pure_cost, 9.0);
  assert.equal(v1.delta_vs_lee, 3.84);
});

test("All 49 precomputed schedules across all 7 instances pass live mathematical feasibility audit", () => {
  let runs = 0;
  for (const inst of cache.instances) {
    const solverMap = cache.precomputed_schedules[inst.name];
    for (const [solverName, sched] of Object.entries(solverMap)) {
      const audit = engine.auditMethodSchedule(inst, sched, { includePairs: false });
      assert.equal(
        audit.feasible,
        true,
        `${inst.name}/${solverName} failed: ${audit.violations.join("; ")}`
      );
      assert.equal(audit.pair_violations, 0);
      assert.equal(audit.objective_reconciled, true);
      runs += 1;
    }
  }
  assert.equal(runs, 49);
});

test("Audit engine catches synthetic 2D overlap and rejects infeasible schedule", () => {
  const inst = instMap["chen26_table10"];
  const validSched = cache.precomputed_schedules["chen26_table10"]["reevo_vrpagent_bap"];
  const broken = structuredClone(validSched);
  // Force V2 (id=2) to overlap directly on top of V6 (id=6) at berth=260, time=6..14
  const v2 = broken.scheduled_vessels.find((sv) => sv.vessel_id === 2);
  v2.berth_pos = 260;
  v2.start_time = 6;
  v2.end_time = 14;

  const audit = engine.auditMethodSchedule(inst, broken, { includePairs: true });
  assert.equal(audit.feasible, false);
  assert.ok(audit.pair_violations >= 2, "Expected symmetric overlap pair violations");
  assert.equal(audit.margins.eq4_min, 0);
});

test("Single-vessel LB breakdown calculator reproduces exact V1-EXISTING-B (12.84 vs 9.00) and BACAP crane floor", () => {
  const v1 = engine.computeSingleVesselLbBreakdown({
    weight: 1.2,
    base_handling_time: 7.5,
    preferred_berth: 110,
    is_locked: true,
    locked_berth: 0,
    use_crane_allocation: false,
    alpha_wait: 1.0,
    alpha_handle: 1.0,
    beta_dev: 0.02,
    berth_deviation_factor: 0.001,
    time_step: 0.5,
  });
  assert.equal(v1.dur, 8.5);
  assert.equal(v1.dev, 110);
  assert.equal(v1.extendedLbCost, 12.84);
  assert.equal(v1.leePureCost, 9.0);
  assert.equal(v1.deltaVsLee, 3.84);

  const bacap = engine.computeSingleVesselLbBreakdown({
    weight: 1.5,
    base_handling_time: 10.0,
    preferred_berth: 400,
    is_locked: false,
    use_crane_allocation: true,
    workload: 36,
    q_max: 4,
    alpha_handle: 1.0,
    beta_dev: 0.02,
  });
  assert.equal(bacap.dur, 9);
  assert.equal(bacap.extendedLbCost, 13.5);
});

test("Live ReEvo-VRPAgent contribution summary confirms #1 mean objective, 3/7 wins, and 7/7 LB validity", () => {
  const summary = engine.summarizeReEvoContribution(
    cache.instances,
    cache.precomputed_schedules
  );
  assert.equal(summary.totalInstances, 7);
  assert.equal(summary.allFeasible, true);
  assert.equal(summary.isOverallNumberOne, true);
  assert.equal(summary.winsCount, 3);
  assert.ok(summary.reevoMeanObj < summary.bestSingleLit.meanObj);
  assert.ok(summary.meanGainVsFifpPct > 30);
  assert.ok(summary.meanOffsetCutPct > 80);
  for (const row of summary.rows) {
    assert.equal(row.lb_valid, true, `${row.instance_name} failed LB <= solver check`);
  }
});
