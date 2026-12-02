import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  CHEN26_TABLE10_VESSELS,
  CHEN26_TABLE10_QUAY_S,
  solveExactLee2010CBAP,
  verifyLee2010Solution,
} = require('../lib/exact_cbap_milp.js');

test('1. Exact Lee (2010) MILP on N=3 proves Z* = 25.0 with 6/6 verified ordered pairs', () => {
  const res = solveExactLee2010CBAP({ nVessels: 3, horizonT: 24, lockExisting: false });
  assert.equal(res.status, 'OPTIMAL');
  assert.equal(res.mip_gap_pct, 0);
  assert.equal(res.objective, 25.0);
  assert.equal(res.verified_objective, 25.0);
  assert.equal(res.feasible_eq2_to_9, true);
  assert.equal(res.violations.length, 0);
  assert.equal(res.ordered_pairs, 6);
  assert.equal(res.pairwise_audit.length, 6);
  assert.equal(res.num_vars, 21);
  assert.equal(res.num_bin_vars, 12);
  assert.equal(res.num_constrs, 33);
});

test('2. Exact Lee (2010) MILP on full N=10 chen26_table10 proves Z* = 130.90 (unlocked & locked)', () => {
  for (const lockExisting of [false, true]) {
    const res = solveExactLee2010CBAP({ nVessels: 10, horizonT: 48, lockExisting });
    assert.equal(res.status, 'OPTIMAL');
    assert.equal(res.mip_gap_pct, 0);
    assert.equal(res.objective, 130.9);
    assert.equal(res.verified_objective, 130.9);
    assert.equal(res.feasible_eq2_to_9, true);
    assert.equal(res.violations.length, 0);
    assert.equal(res.ordered_pairs, 90);
    assert.equal(res.pairwise_audit.length, 90);
    assert.equal(res.num_vars, 210);
    assert.equal(res.num_bin_vars, 180);
    if (lockExisting) {
      const v1 = res.vessels.find((r) => r.i === 1);
      const v2 = res.vessels.find((r) => r.i === 2);
      assert.equal(v1.v_i, 240);
      assert.equal(v1.u_i, 0);
      assert.equal(v2.v_i, 0);
      assert.equal(v2.u_i, 0);
    }
  }
});

test('3. Independent Eq. (2)-(9) verifier catches overlapping berth rectangles', () => {
  const vessels3 = CHEN26_TABLE10_VESSELS.slice(0, 3);
  const uMap = { 1: 0, 2: 0, 3: 6 };
  const vMap = { 1: 100, 2: 0, 3: 405 }; // V1 [100,240] collides with V2 [0,215] during [0,4]
  const cMap = { 1: 4, 2: 7.5, 3: 14 };
  const sigma = { '1,2': 0, '1,3': 1, '2,1': 0, '2,3': 0, '3,1': 0, '3,2': 0 };
  const delta = { '1,2': 0, '1,3': 1, '2,1': 0, '2,3': 1, '3,1': 0, '3,2': 0 };
  const audit = verifyLee2010Solution(vessels3, CHEN26_TABLE10_QUAY_S, 24, uMap, vMap, cMap, sigma, delta);
  assert.equal(audit.feasible, false);
  assert.ok(audit.violations.some((msg) => msg.includes('Eq(4)')));
});

test('4. Generated Gurobi/CPLEX .lp text contains Minimize, Subject To, Bounds, Binary, End', () => {
  const res = solveExactLee2010CBAP({ nVessels: 3, horizonT: 24, lockExisting: true });
  assert.ok(res.lp_text.includes('Minimize'));
  assert.ok(res.lp_text.includes('Subject To'));
  assert.ok(res.lp_text.includes('eq2_t_1_2:'));
  assert.ok(res.lp_text.includes('eq3_s_1_2:'));
  assert.ok(res.lp_text.includes('eq4_no_1_2:'));
  assert.ok(res.lp_text.includes('eq7_c_1:'));
  assert.ok(res.lp_text.includes('lock_v_1: v_1 = 240'));
  assert.ok(res.lp_text.includes('Binary'));
  assert.ok(res.lp_text.includes('End'));
});
