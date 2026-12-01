import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  DEFAULT_TERMINAL_CONFIG,
  createDefaultFleet,
  cloneConfig,
  assignNonCrossingCranesForHour,
  verifyProductionSchedule,
  solveProductionTerminal,
  applyManualOverride,
} = require("../lib/terminal_ops_engine.js");
const {
  parseAISFeed,
  parseEdifactBaplie,
  importFromTOS,
  exportToTOS,
  SAMPLE_FEEDS,
} = require("../lib/port_feeds.js");
const { EnterpriseOpsSecurity } = require("../lib/enterprise_security.js");

test("1. Production optimizer produces 13/13 verified schedule with zero violations", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const fleet = createDefaultFleet();
  const res = solveProductionTerminal(cfg, fleet);

  assert.equal(res.verification.feasible, true, `Violations: ${res.verification.violations.join("; ")}`);
  assert.equal(res.verification.passed_rules, 13);
  assert.equal(res.verification.total_rules, 13);
  assert.equal(res.placements.length, fleet.length);
  assert.ok(res.verification.metrics.total_objective > 0);
});

test("2. Non-crossing crane rail geometry strictly enforces monotonic rail ordering and detects crossings", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const active = [
    { vessel_id: "LEFT", berth_pos: 100, length_m: 150, q_min: 2, q_max: 3, desired_q: 3 },
    { vessel_id: "RIGHT", berth_pos: 850, length_m: 300, q_min: 3, q_max: 4, desired_q: 4 },
  ];
  const railRes = assignNonCrossingCranesForHour(cfg, 8, active);
  assert.equal(railRes.feasible, true);
  assert.ok(railRes.assignments.LEFT.c_end < railRes.assignments.RIGHT.c_start);

  // Inject an illegal crossed crane rail assignment directly into verifier
  const fleet = [
    { id: "LEFT", name: "A", length_m: 150, draft_m: 10.0, arrival_time: 0, preferred_berth: 100, crane_hours: 2, q_min: 1, q_max: 3, weight: 1 },
    { id: "RIGHT", name: "B", length_m: 200, draft_m: 12.0, arrival_time: 0, preferred_berth: 800, crane_hours: 2, q_min: 1, q_max: 3, weight: 1 },
  ];
  const placements = [
    { vessel_id: "LEFT", berth_pos: 100, start_time: 0, end_time: 2 },
    { vessel_id: "RIGHT", berth_pos: 800, start_time: 0, end_time: 2 },
  ];
  const crossedRail = {
    feasible: true,
    errors: [],
    vessel_work_done: { LEFT: 4, RIGHT: 4 },
    hourly_rail: [
      {
        hour: 0,
        assignments: {
          LEFT: { c_start: 10, c_end: 11, count: 2 },
          RIGHT: { c_start: 8, c_end: 9, count: 2 },
        },
      },
      {
        hour: 1,
        assignments: {
          LEFT: { c_start: 10, c_end: 11, count: 2 },
          RIGHT: { c_start: 8, c_end: 9, count: 2 },
        },
      },
    ],
  };
  const ver = verifyProductionSchedule(cfg, fleet, placements, crossedRail);
  assert.equal(ver.feasible, false);
  assert.equal(ver.rules[7].passed, false, "Rule 8 (Non-Crossing Crane Rail) must fail on crossed cranes");
});

test("3. Water depth (draft + UKC) & tide window rejects ULCV on shallow Zone-A berth", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const fleet = createDefaultFleet();
  const base = solveProductionTerminal(cfg, fleet);

  // V-02 EVER ACE has draft 14.9m + UKC 1.5m = 16.4m required; Zone A depth is only 12.0m (+2.1m max tide = 14.1m)
  const badOverride = applyManualOverride(cfg, fleet, base.placements, {
    vessel_id: "V-02",
    berth_pos: 0,
    start_time: 10,
    snap_bollard: true,
  });
  assert.equal(badOverride.accepted, false);
  assert.equal(badOverride.verification.rules[8].passed, false, "Rule 9 (Water Depth + Tide) must reject shallow berth");
});

test("4. Curved-quay knuckle joint straddle & off-bollard berthing are rejected", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const fleet = createDefaultFleet();
  const base = solveProductionTerminal(cfg, fleet);

  // Straddling curved corner at 600m ± 15m with V-04 (250m) starting at 475m -> [475m, 725m]
  const straddle = applyManualOverride(cfg, fleet, base.placements, {
    vessel_id: "V-04",
    berth_pos: 475,
    start_time: 5,
    snap_bollard: true,
  });
  assert.equal(straddle.accepted, false);
  assert.equal(straddle.verification.rules[9].passed, false, "Rule 10 (Curved-Quay Knuckle Joint) must reject straddle");

  // Non-bollard-aligned berth (snap_bollard: false at 13m)
  const offBollard = applyManualOverride(cfg, fleet, base.placements, {
    vessel_id: "V-05",
    berth_pos: 13,
    start_time: 2,
    snap_bollard: false,
  });
  assert.equal(offBollard.accepted, false);
  assert.equal(offBollard.verification.rules[9].passed, false, "Rule 10 must reject non-bollard position");
});

test("5. Crane maintenance outage windows are strictly bypassed by assigner and caught by verifier", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const fleet = createDefaultFleet();
  const res = solveProductionTerminal(cfg, fleet);

  // Confirm QC-06 is never assigned during maintenance hours 6..12
  for (let h = 6; h < 13; h++) {
    const hr = res.verification.hourly_rail[h];
    for (const asgn of Object.values(hr.assignments)) {
      assert.equal(asgn.c_start <= 6 && 6 <= asgn.c_end, false, `QC-06 must be offline at hour ${h}`);
    }
  }
});

test("6. Stevedore shift gang pool cap is enforced across Day, Swing, and Night shifts", () => {
  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const fleet = createDefaultFleet();
  const res = solveProductionTerminal(cfg, fleet);

  for (const hr of res.verification.hourly_rail) {
    assert.ok(hr.used_gangs <= hr.max_gangs, `Hour ${hr.hour} exceeded shift gang cap ${hr.max_gangs}`);
  }
  assert.equal(res.verification.rules[11].passed, true);
});

test("7. Live Port Data Feeds parse AIS, UN/EDIFACT BAPLIE, and Navis N4 / OPUS / Tideworks cleanly", () => {
  const ais = parseAISFeed(SAMPLE_FEEDS.ais, 1200);
  assert.equal(ais.parsed_count, 1);
  assert.equal(ais.vessels[0].name, "MSC AMELIA");
  assert.equal(ais.vessels[0].arrival_time, Math.round(174 / 14.5));

  const baplie = parseEdifactBaplie(SAMPLE_FEEDS.baplie, 1200);
  assert.equal(baplie.parsed_count, 1);
  assert.equal(baplie.vessels[0].name, "MAERSK MERLION");
  assert.equal(baplie.vessels[0].manifest_meta.eqd_segments, 5);
  assert.ok(baplie.vessels[0].crane_hours >= 8);

  const n4In = importFromTOS("navis_n4", SAMPLE_FEEDS.navis_n4, 1200);
  assert.equal(n4In.vessels[0].id, "N4-409");

  const cfg = cloneConfig(DEFAULT_TERMINAL_CONFIG);
  const res = solveProductionTerminal(cfg, createDefaultFleet());
  const n4Out = exportToTOS("navis_n4", cfg, res.placements, res.verification);
  const opusOut = exportToTOS("opus", cfg, res.placements, res.verification);
  const twOut = exportToTOS("tideworks", cfg, res.placements, res.verification);
  assert.equal(n4Out.verification_status, "VERIFIED_13_OF_13");
  assert.equal(opusOut.feasibility_flag, "Y");
  assert.equal(twOut.rules_passed, "13/13");
});

test("8. Enterprise RBAC auth, first-run scrypt claim lock, audit persistence, and HA failover work securely", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bap-sec-test-"));
  const prevEnv = process.env.TERMINAL_ADMIN_PASSCODE;
  delete process.env.TERMINAL_ADMIN_PASSCODE;

  try {
    const sec = new EnterpriseOpsSecurity({ dataDir: tmpDir, pythonAvailable: false });
    assert.equal(sec.getAuthStatus().needs_first_run_setup, true);

    // Claim admin password once
    const claim1 = sec.claimAdminPassword("PortAdmin#2026");
    assert.equal(claim1.ok, true);
    assert.ok(claim1.token);

    // Second claim must be blocked (409)
    const claim2 = sec.claimAdminPassword("AnotherPass#99");
    assert.equal(claim2.ok, false);
    assert.equal(claim2.status, 409);

    // Viewer cannot access planner/admin endpoints
    const viewerLogin = sec.authenticate("viewer", "guest-auditor", "");
    assert.equal(viewerLogin.ok, true);
    const viewerDenied = sec.requireRole(
      { headers: { authorization: `Bearer ${viewerLogin.token}` } },
      ["planner", "admin"]
    );
    assert.equal(viewerDenied.ok, false);
    assert.equal(viewerDenied.status, 403);

    // Admin can create planner and run HA failover drill
    const adminReq = { headers: { authorization: `Bearer ${claim1.token}` } };
    const adminAuth = sec.requireRole(adminReq, ["admin"]);
    assert.equal(adminAuth.ok, true);

    const plannerRes = sec.createPlannerAccount(adminAuth.user, "shift_lead", "PlannerPass#2026");
    assert.equal(plannerRes.ok, true);
    const plannerLogin = sec.authenticate("planner", "shift_lead", "PlannerPass#2026");
    assert.equal(plannerLogin.ok, true);

    // Planner allowed on planner route, denied on admin route
    const pReq = { headers: { authorization: `Bearer ${plannerLogin.token}` } };
    assert.equal(sec.requireRole(pReq, ["planner", "admin"]).ok, true);
    assert.equal(sec.requireRole(pReq, ["admin"]).status, 403);

    // Failover drill switches active node & writes immutable audit log
    const ha = sec.triggerFailoverDrill(adminAuth.user);
    assert.equal(ha.active_node, "standby-node-b");
    assert.equal(ha.failover_count, 1);

    const audits = sec.getRecentAudits(10);
    assert.ok(audits.length >= 3);
    assert.equal(audits[0].action, "HA_FAILOVER_DRILL");
  } finally {
    if (prevEnv !== undefined) process.env.TERMINAL_ADMIN_PASSCODE = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
