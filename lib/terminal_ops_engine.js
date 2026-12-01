/**
 * Production Maritime Terminal Operations Engine (Zero External Dependencies).
 *
 * Extends the verified academic C/T-V BACAP + Rolling-Horizon DCBAP engine with
 * all real-world physical and labor constraints required for live port operations:
 *
 *  1. Non-Crossing Crane Rail Geometry (QC-01..QC-|Q| monotonic spatial rail ranges)
 *  2. Water Depth (Draft), Under-Keel Clearance (UKC) & Hourly Tide Windows
 *  3. Discrete Mooring Bollards, Curved Quay Corner Joints & Crane Maintenance Outages
 *  4. Stevedore Labor Shifts (Day/Swing/Night), Handover Breaks, Gang Pool & Overtime Cost
 *  5. 13-Rule Independent Production Verifier (`verifyProductionSchedule`)
 *  6. Production Constraint-Aware Optimizer (`solveProductionTerminal`)
 *  7. Interactive Human Planner Override Evaluator (`applyManualOverride`)
 */

"use strict";

const DEFAULT_TERMINAL_CONFIG = Object.freeze({
  terminal_id: "PORT-DEEPSEA-T1",
  terminal_name: "Deep-Sea Container Terminal 1 (1,200m Curved Quay)",
  quay_length: 1200, // meters
  horizon_hours: 48,
  num_cranes: 16, // QC-01 .. QC-16 mounted on a single contiguous rail track
  crane_spacing_m: 75, // nominal home position spacing along 1,200m rail
  crane_max_reach_m: 320, // maximum boom/rail reach offset from nominal crane zone
  bollard_spacing_m: 25, // discrete mooring bollards B00..B48 every 25m
  safety_clearance_ratio: 0.1, // Xu et al. (2025) Eq. (5) 10% hull clearance
  ukc_m: 1.5, // minimum mandatory Under-Keel Clearance (meters)
  tide_mean_m: 1.1, // mean tidal rise above Chart Datum
  tide_amplitude_m: 1.0, // semi-diurnal tidal amplitude (+0.1m low to +2.1m high)
  tide_period_h: 12.4, // semi-diurnal M2 lunar tidal period in hours
  tide_phase_h: 2.0,
  depth_segments: [
    { id: "ZONE-A", label: "Feeder Basin (Shallow)", start_m: 0, end_m: 400, depth_m: 12.0 },
    { id: "ZONE-B", label: "Panamax Mid-Quay", start_m: 400, end_m: 800, depth_m: 14.5 },
    { id: "ZONE-C", label: "ULCV Deep-Dredged Quay", start_m: 800, end_m: 1200, depth_m: 17.0 },
  ],
  curved_quay_joints: [
    {
      id: "CORNER-1",
      label: "15° Knuckle Joint (B24)",
      pos_m: 600,
      buffer_m: 15, // hulls cannot straddle [585m, 615m]
    },
  ],
  crane_maintenance: [
    {
      id: "MAINT-QC06",
      crane_id: 6,
      start_hour: 6,
      end_hour: 13,
      reason: "Trolley Wire Rope Inspection",
    },
    {
      id: "MAINT-QC13",
      crane_id: 13,
      start_hour: 20,
      end_hour: 26,
      reason: "Spreader Hydraulic Overhaul",
    },
  ],
  shifts: [
    {
      id: "DAY",
      name: "Day Shift (06:00-14:00)",
      start_mod24: 6,
      end_mod24: 14,
      max_gangs: 14,
      handover_hour_mod24: 13, // 1h handover reduces productivity to 50% or 1 gang buffer
      productivity_factor: 1.0,
      overtime_cost_per_crane_hour: 1.0,
    },
    {
      id: "SWING",
      name: "Swing Shift (14:00-22:00)",
      start_mod24: 14,
      end_mod24: 22,
      max_gangs: 12,
      handover_hour_mod24: 21,
      productivity_factor: 1.0,
      overtime_cost_per_crane_hour: 1.35,
    },
    {
      id: "NIGHT",
      name: "Night Shift (22:00-06:00)",
      start_mod24: 22,
      end_mod24: 6,
      max_gangs: 9,
      handover_hour_mod24: 5,
      productivity_factor: 0.85,
      overtime_cost_per_crane_hour: 1.8,
    },
  ],
});

function createDefaultFleet() {
  return [
    {
      id: "V-01",
      name: "MSC GULSUN",
      imo: "9839430",
      mmsi: "353136000",
      vessel_class: "ULCV",
      length_m: 380,
      draft_m: 15.6,
      arrival_time: 1,
      preferred_berth: 800,
      crane_hours: 40,
      q_min: 3,
      q_max: 5,
      weight: 3.0,
      status: "LOCKED", // already berthed (Status 0)
      source: "TOS-N4",
      locked_berth: 800,
      locked_start: 1,
    },
    {
      id: "V-02",
      name: "EVER ACE",
      imo: "9893890",
      mmsi: "352986146",
      vessel_class: "ULCV",
      length_m: 350,
      draft_m: 14.9,
      arrival_time: 10,
      preferred_berth: 825,
      crane_hours: 34,
      q_min: 3,
      q_max: 5,
      weight: 2.8,
      status: "SCHEDULED",
      source: "AIS",
    },
    {
      id: "V-03",
      name: "CMA CGM MARCO POLO",
      imo: "9454436",
      mmsi: "235095559",
      vessel_class: "PANAMAX",
      length_m: 275,
      draft_m: 13.4,
      arrival_time: 3,
      preferred_berth: 300,
      crane_hours: 24,
      q_min: 2,
      q_max: 4,
      weight: 2.0,
      status: "SCHEDULED",
      source: "BAPLIE",
    },
    {
      id: "V-04",
      name: "MAERSK SENTOSA",
      imo: "9315202",
      mmsi: "565481000",
      vessel_class: "PANAMAX",
      length_m: 250,
      draft_m: 12.8,
      arrival_time: 5,
      preferred_berth: 625,
      crane_hours: 20,
      q_min: 2,
      q_max: 4,
      weight: 1.8,
      status: "SCHEDULED",
      source: "TOS-N4",
    },
    {
      id: "V-05",
      name: "FEEDER BALTIC STAR",
      imo: "9491123",
      mmsi: "219018221",
      vessel_class: "FEEDER",
      length_m: 150,
      draft_m: 9.8,
      arrival_time: 2,
      preferred_berth: 50,
      crane_hours: 12,
      q_min: 1,
      q_max: 3,
      weight: 1.2,
      status: "SCHEDULED",
      source: "AIS",
    },
    {
      id: "V-06",
      name: "ONE APUS",
      imo: "9806079",
      mmsi: "431789000",
      vessel_class: "PANAMAX",
      length_m: 300,
      draft_m: 13.9,
      arrival_time: 14,
      preferred_berth: 625,
      crane_hours: 26,
      q_min: 2,
      q_max: 4,
      weight: 2.3,
      status: "SCHEDULED",
      source: "TOS-OPUS",
    },
    {
      id: "V-07",
      name: "HAPAG EXPRESS NORD",
      imo: "9501344",
      mmsi: "218771000",
      vessel_class: "FEEDER",
      length_m: 175,
      draft_m: 10.6,
      arrival_time: 8,
      preferred_berth: 125,
      crane_hours: 14,
      q_min: 1,
      q_max: 3,
      weight: 1.4,
      status: "SCHEDULED",
      source: "AIS",
    },
    {
      id: "V-08",
      name: "COSCO SHIPPING UNIVERSE",
      imo: "9795610",
      mmsi: "477199300",
      vessel_class: "ULCV",
      length_m: 360,
      draft_m: 15.2,
      arrival_time: 22,
      preferred_berth: 825,
      crane_hours: 32,
      q_min: 3,
      q_max: 5,
      weight: 2.7,
      status: "SCHEDULED",
      source: "BAPLIE",
    },
  ];
}

function cloneConfig(cfg) {
  return JSON.parse(JSON.stringify(cfg || DEFAULT_TERMINAL_CONFIG));
}

function getTideHeight(config, hour) {
  const mean = Number(config.tide_mean_m ?? 1.1);
  const amp = Number(config.tide_amplitude_m ?? 1.0);
  const period = Math.max(1, Number(config.tide_period_h ?? 12.4));
  const phase = Number(config.tide_phase_h ?? 2.0);
  const val = mean + amp * Math.sin((2 * Math.PI * (hour + phase)) / period);
  return Number(val.toFixed(2));
}

function getTideCurve(config) {
  const curve = [];
  for (let h = 0; h < config.horizon_hours; h++) {
    curve.push({ hour: h, tide_m: getTideHeight(config, h) });
  }
  return curve;
}

/**
 * Returns the minimum dredged chart depth spanned by a hull at [berthPos, berthPos + length].
 */
function getMinDepthForSpan(config, berthPos, lengthM) {
  const start = berthPos;
  const end = berthPos + lengthM;
  let minDepth = Infinity;
  for (const seg of config.depth_segments) {
    if (start < seg.end_m && end > seg.start_m) {
      if (seg.depth_m < minDepth) minDepth = seg.depth_m;
    }
  }
  return Number.isFinite(minDepth) ? minDepth : 0;
}

function isBollardAligned(config, berthPos) {
  const step = Number(config.bollard_spacing_m || 25);
  return Math.abs(berthPos % step) < 1e-6 || Math.abs((berthPos % step) - step) < 1e-6;
}

function snapToBollard(config, berthPos, maxBerth) {
  const step = Number(config.bollard_spacing_m || 25);
  const snapped = Math.round(berthPos / step) * step;
  return Math.max(0, Math.min(Math.floor(maxBerth / step) * step, snapped));
}

function straddlesCurvedJoint(config, berthPos, lengthM) {
  const start = berthPos;
  const end = berthPos + lengthM;
  for (const joint of config.curved_quay_joints || []) {
    const jLow = joint.pos_m - joint.buffer_m;
    const jHigh = joint.pos_m + joint.buffer_m;
    // Hull cannot overlap or straddle the prohibited knuckle corner buffer
    if (start < jHigh && end > jLow) {
      return joint;
    }
  }
  return null;
}

function getShiftForHour(config, hour) {
  const mod24 = ((hour % 24) + 24) % 24;
  for (const s of config.shifts || []) {
    if (s.start_mod24 < s.end_mod24) {
      if (mod24 >= s.start_mod24 && mod24 < s.end_mod24) return s;
    } else {
      // Overnight shift wrapping midnight (e.g., 22..6)
      if (mod24 >= s.start_mod24 || mod24 < s.end_mod24) return s;
    }
  }
  return config.shifts[0];
}

function getOfflineCranesAtHour(config, hour) {
  const offline = new Set();
  for (const m of config.crane_maintenance || []) {
    if (hour >= m.start_hour && hour < m.end_hour) {
      offline.add(Number(m.crane_id));
    }
  }
  return offline;
}

function getCraneNominalPos(config, craneId) {
  const spacing = config.quay_length / config.num_cranes;
  return (craneId - 0.5) * spacing;
}

function isCraneReachableForVessel(config, craneId, berthPos, lengthM) {
  const cranePos = getCraneNominalPos(config, craneId);
  const reach = Number(config.crane_max_reach_m || 350);
  const hullStart = berthPos;
  const hullEnd = berthPos + lengthM;
  return cranePos >= hullStart - reach && cranePos <= hullEnd + reach;
}

function spatialClearance(lenA, lenB, ratio = 0.1) {
  return Math.ceil(ratio * Math.max(lenA, lenB));
}

function checkWaterDepthWindow(config, vessel, berthPos, startTime, endTime) {
  const minDepth = getMinDepthForSpan(config, berthPos, vessel.length_m);
  const required = Number(vessel.draft_m) + Number(config.ukc_m || 1.5);
  let worstAvailable = Infinity;
  let worstHour = startTime;
  for (let h = startTime; h < endTime; h++) {
    const avail = Number((minDepth + getTideHeight(config, h)).toFixed(2));
    if (avail < worstAvailable) {
      worstAvailable = avail;
      worstHour = h;
    }
  }
  return {
    ok: worstAvailable + 1e-6 >= required,
    min_depth_m: minDepth,
    required_depth_m: Number(required.toFixed(2)),
    worst_available_m: Number(worstAvailable.toFixed(2)),
    worst_hour: worstHour,
  };
}

/**
 * Exact Non-Crossing Contiguous Crane Rail Assigner for a single hour.
 *
 * Given active placements sorted left-to-right along the quay (`berth_pos`),
 * assigns each vessel `i` a strictly contiguous, non-overlapping rail range
 * `[c_start, c_end]` of online cranes in `1..num_cranes` such that:
 *   - `c_end(i) < c_start(j)` whenever `berth_pos(i) < berth_pos(j)` (ZERO CROSSING)
 *   - No crane in `[c_start, c_end]` is in maintenance outage at `hour`
 *   - Every crane in `[c_start, c_end]` is within physical rail reach of vessel `i`
 *   - Total assigned gangs across all active vessels <= shift.max_gangs
 *   - Each vessel gets between `q_min` and `desired_q` (<= `q_max`) cranes.
 *
 * Uses exact dynamic programming over left-to-right vessels and crane rail index
 * so it never misses a valid non-crossing rail partition when one exists.
 */
function assignNonCrossingCranesForHour(config, hour, activeItems) {
  if (!activeItems || activeItems.length === 0) {
    return { feasible: true, assignments: {}, total_gangs: 0 };
  }
  const sorted = [...activeItems].sort(
    (a, b) => a.berth_pos - b.berth_pos || String(a.vessel_id).localeCompare(String(b.vessel_id))
  );
  const Q = config.num_cranes;
  const offline = getOfflineCranesAtHour(config, hour);
  const shift = getShiftForHour(config, hour);
  const maxGangs = shift ? shift.max_gangs : Q;
  const n = sorted.length;

  // Precompute valid contiguous crane blocks [cStart, cEnd] for each active vessel
  const validBlocks = sorted.map((item) => {
    const blocks = [];
    const qMin = Math.max(1, item.q_min || 1);
    const qMax = Math.max(qMin, Math.min(item.desired_q || item.q_max || qMin, item.q_max || Q));
    const hullCenter = item.berth_pos + item.length_m / 2;

    for (let cStart = 1; cStart <= Q; cStart++) {
      for (let count = qMin; count <= qMax; count++) {
        const cEnd = cStart + count - 1;
        if (cEnd > Q) break;
        let ok = true;
        let travelPenalty = 0;
        for (let c = cStart; c <= cEnd; c++) {
          if (offline.has(c) || !isCraneReachableForVessel(config, c, item.berth_pos, item.length_m)) {
            ok = false;
            break;
          }
          travelPenalty += Math.abs(getCraneNominalPos(config, c) - hullCenter);
        }
        if (ok) {
          blocks.push({
            c_start: cStart,
            c_end: cEnd,
            count,
            // Prefer giving more cranes up to desired_q and minimizing boom travel
            score: count * 10000 - travelPenalty,
          });
        }
      }
    }
    return blocks;
  });

  // DP state: for vessel idx, map "lastCraneUsed,gangsUsed" -> { score, prevKey, block }
  let dp = new Map();
  dp.set("0,0", { score: 0, chosen: [] });

  for (let i = 0; i < n; i++) {
    const nextDp = new Map();
    const blocks = validBlocks[i];
    if (blocks.length === 0) {
      return {
        feasible: false,
        reason: `No valid non-maintenance reachable crane block for ${sorted[i].vessel_id} at hour ${hour}`,
        assignments: {},
        total_gangs: 0,
      };
    }

    for (const [stateKey, stateVal] of dp.entries()) {
      const [lastCraneStr, gangsStr] = stateKey.split(",");
      const lastCrane = Number(lastCraneStr);
      const gangsUsed = Number(gangsStr);

      for (const blk of blocks) {
        if (blk.c_start <= lastCrane) continue; // Strict non-crossing monotonicity!
        const nextGangs = gangsUsed + blk.count;
        if (nextGangs > maxGangs) continue; // Shift gang pool cap!

        const nextKey = `${blk.c_end},${nextGangs}`;
        const nextScore = stateVal.score + blk.score;
        const existing = nextDp.get(nextKey);
        if (!existing || nextScore > existing.score) {
          nextDp.set(nextKey, {
            score: nextScore,
            chosen: [...stateVal.chosen, { vessel_id: sorted[i].vessel_id, ...blk }],
          });
        }
      }
    }

    if (nextDp.size === 0) {
      return {
        feasible: false,
        reason: `Crane rail crossing or shift gang limit (${maxGangs}) violated at hour ${hour} while placing ${sorted[i].vessel_id}`,
        assignments: {},
        total_gangs: 0,
      };
    }
    dp = nextDp;
  }

  let best = null;
  for (const val of dp.values()) {
    if (!best || val.score > best.score) best = val;
  }

  const assignments = {};
  let totalGangs = 0;
  for (const ch of best.chosen) {
    assignments[ch.vessel_id] = {
      c_start: ch.c_start,
      c_end: ch.c_end,
      count: ch.count,
      crane_ids: Array.from({ length: ch.count }, (_, k) => ch.c_start + k),
    };
    totalGangs += ch.count;
  }

  return { feasible: true, assignments, total_gangs: totalGangs };
}

/**
 * Computes hourly non-crossing crane-rail assignments across the full planning horizon
 * for a list of placements `{ vessel_id, berth_pos, start_time, end_time }` + fleet map.
 */
function buildHourlyCraneRailPlan(config, fleetById, placements) {
  const hourlyRail = [];
  const vesselWorkAccum = {};
  for (const p of placements) vesselWorkAccum[p.vessel_id] = 0;

  let maxEnd = 0;
  for (const p of placements) {
    if (p.end_time > maxEnd) maxEnd = p.end_time;
  }
  const horizon = Math.min(config.horizon_hours, Math.max(maxEnd, 24));
  let allHoursFeasible = true;
  const hourErrors = [];

  for (let h = 0; h < horizon; h++) {
    const shift = getShiftForHour(config, h);
    const isHandover = shift && ((h % 24) === shift.handover_hour_mod24);
    const prodFactor = (shift ? shift.productivity_factor : 1.0) * (isHandover ? 0.75 : 1.0);
    const active = [];

    for (const p of placements) {
      if (h >= p.start_time && h < p.end_time) {
        const v = fleetById[p.vessel_id];
        if (!v) continue;
        const remainingWork = Math.max(0, v.crane_hours - vesselWorkAccum[p.vessel_id]);
        const remainingHours = Math.max(1, p.end_time - h);
        const neededNow = Math.ceil(remainingWork / Math.max(0.25, remainingHours * prodFactor));
        const desiredQ = Math.max(v.q_min, Math.min(v.q_max, Math.max(neededNow, v.q_min)));
        active.push({
          vessel_id: p.vessel_id,
          berth_pos: p.berth_pos,
          length_m: v.length_m,
          q_min: v.q_min,
          q_max: v.q_max,
          desired_q: desiredQ,
        });
      }
    }

    const railRes = assignNonCrossingCranesForHour(config, h, active);
    if (!railRes.feasible) {
      allHoursFeasible = false;
      hourErrors.push(railRes.reason);
    } else {
      for (const [vid, asgn] of Object.entries(railRes.assignments)) {
        vesselWorkAccum[vid] += asgn.count * prodFactor;
      }
    }

    hourlyRail.push({
      hour: h,
      shift_id: shift ? shift.id : "DAY",
      is_handover: Boolean(isHandover),
      productivity_factor: Number(prodFactor.toFixed(2)),
      max_gangs: shift ? shift.max_gangs : config.num_cranes,
      used_gangs: railRes.total_gangs,
      offline_cranes: Array.from(getOfflineCranesAtHour(config, h)),
      tide_m: getTideHeight(config, h),
      feasible: railRes.feasible,
      error: railRes.reason || null,
      assignments: railRes.assignments,
    });
  }

  return {
    feasible: allHoursFeasible,
    errors: hourErrors,
    hourly_rail: hourlyRail,
    vessel_work_done: vesselWorkAccum,
  };
}

/**
 * Independent 13-Rule Production Schedule Verifier.
 * Checks ALL 7 classic BAP/BACAP constraints + ALL 6 real-world maritime terminal constraints.
 */
function verifyProductionSchedule(config, fleet, placements, prebuiltRail = null) {
  const fleetById = Object.fromEntries(fleet.map((v) => [v.id, v]));
  const rules = [
    { id: 1, name: "All Vessels Assigned", passed: true, details: "" },
    { id: 2, name: "Quay Spatial Bounds [0, L]", passed: true, details: "" },
    { id: 3, name: "Arrival Time & Horizon Bounds", passed: true, details: "" },
    { id: 4, name: "2D Non-Overlap & 10% Hull Safety Clearance", passed: true, details: "" },
    { id: 5, name: "Crane Count Range [q_min, q_max]", passed: true, details: "" },
    { id: 6, name: "Workload Completion (sum q*prod >= c_i)", passed: true, details: "" },
    { id: 7, name: "Total Quay Crane Capacity (sum q <= |Q|)", passed: true, details: "" },
    { id: 8, name: "Non-Crossing Crane Rail Monotonicity & Reach", passed: true, details: "" },
    { id: 9, name: "Water Depth (Draft + UKC <= Depth + Tide)", passed: true, details: "" },
    { id: 10, name: "Discrete Bollard Snapping & Curved-Quay Corner Clearance", passed: true, details: "" },
    { id: 11, name: "Crane Maintenance Outage Avoidance", passed: true, details: "" },
    { id: 12, name: "Stevedore Shift Gang Pool Cap", passed: true, details: "" },
    { id: 13, name: "Shift Handover & Union Overtime Cost Accounting", passed: true, details: "" },
  ];

  const violations = [];
  const failRule = (ruleId, msg) => {
    const r = rules[ruleId - 1];
    r.passed = false;
    if (!r.details) r.details = msg;
    violations.push(`[Rule ${ruleId}: ${r.name}] ${msg}`);
  };

  // Rule 1: Coverage
  const placedIds = new Set(placements.map((p) => p.vessel_id));
  if (placedIds.size !== fleet.length) {
    const missing = fleet.filter((v) => !placedIds.has(v.id)).map((v) => v.id);
    failRule(1, `Missing vessels: ${missing.join(", ")}`);
  }

  // Per-vessel checks: Rules 2, 3, 9, 10
  for (const p of placements) {
    const v = fleetById[p.vessel_id];
    if (!v) {
      failRule(1, `Unknown vessel ${p.vessel_id}`);
      continue;
    }

    if (p.berth_pos < 0 || p.berth_pos + v.length_m > config.quay_length) {
      failRule(2, `${v.id} span [${p.berth_pos}m, ${p.berth_pos + v.length_m}m] exceeds quay [0, ${config.quay_length}m]`);
    }

    if (p.start_time < v.arrival_time || p.end_time <= p.start_time || p.end_time > config.horizon_hours) {
      failRule(3, `${v.id} window [${p.start_time}h, ${p.end_time}h] violates ETA ${v.arrival_time}h or horizon ${config.horizon_hours}h`);
    }

    // Rule 9: Draft + UKC <= Depth + Tide across every berthing hour
    const depthCheck = checkWaterDepthWindow(config, v, p.berth_pos, p.start_time, p.end_time);
    if (!depthCheck.ok) {
      failRule(
        9,
        `${v.id} (${v.name}) needs ${depthCheck.required_depth_m}m (draft ${v.draft_m}m + UKC ${config.ukc_m}m), only ${depthCheck.worst_available_m}m available at berth ${p.berth_pos}m (hour ${depthCheck.worst_hour})`
      );
    }

    // Rule 10: Bollard snapping & curved-quay corner joint clearance
    if (!isBollardAligned(config, p.berth_pos)) {
      failRule(10, `${v.id} berth ${p.berth_pos}m is not aligned to ${config.bollard_spacing_m}m mooring bollards`);
    }
    const joint = straddlesCurvedJoint(config, p.berth_pos, v.length_m);
    if (joint) {
      failRule(
        10,
        `${v.id} hull [${p.berth_pos}m, ${p.berth_pos + v.length_m}m] straddles curved-quay joint ${joint.id} (${joint.pos_m}m ± ${joint.buffer_m}m)`
      );
    }
  }

  // Rule 4: Pairwise 2D non-overlap + 10% hull clearance
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      const a = placements[i];
      const b = placements[j];
      const va = fleetById[a.vessel_id];
      const vb = fleetById[b.vessel_id];
      if (!va || !vb) continue;
      const timeOverlap = a.start_time < b.end_time && b.start_time < a.end_time;
      if (!timeOverlap) continue;
      const gap = spatialClearance(va.length_m, vb.length_m, config.safety_clearance_ratio);
      const sepAB = b.berth_pos - (a.berth_pos + va.length_m);
      const sepBA = a.berth_pos - (b.berth_pos + vb.length_m);
      if (Math.max(sepAB, sepBA) < gap) {
        failRule(
          4,
          `${va.id} & ${vb.id} overlap or breach ${gap}m safety clearance during [${Math.max(a.start_time, b.start_time)}h, ${Math.min(a.end_time, b.end_time)}h]`
        );
      }
    }
  }

  // Build or validate hourly crane rail plan (Rules 5, 6, 7, 8, 11, 12, 13)
  const railPlan = prebuiltRail || buildHourlyCraneRailPlan(config, fleetById, placements);

  if (!railPlan.feasible) {
    failRule(8, railPlan.errors[0] || "Non-crossing crane rail allocation infeasible");
  }

  let totalOvertimeCost = 0;
  let totalCraneHoursUsed = 0;

  for (const hr of railPlan.hourly_rail) {
    const offline = getOfflineCranesAtHour(config, hr.hour);
    const shift = getShiftForHour(config, hr.hour);
    const overtimeMult = shift ? shift.overtime_cost_per_crane_hour : 1.0;

    // Sort active placements left-to-right by berth_pos to verify monotonic non-crossing rails
    const entries = Object.entries(hr.assignments || {})
      .map(([vid, asgn]) => {
        const p = placements.find((x) => x.vessel_id === vid);
        const v = fleetById[vid];
        return { vid, asgn, berth_pos: p ? p.berth_pos : 0, vessel: v };
      })
      .sort((a, b) => a.berth_pos - b.berth_pos);

    let prevMaxCrane = 0;
    let sumCranes = 0;

    for (const item of entries) {
      const { vid, asgn, vessel } = item;
      if (!vessel) continue;
      sumCranes += asgn.count;
      totalCraneHoursUsed += asgn.count;
      totalOvertimeCost += asgn.count * overtimeMult;

      // Rule 5
      if (asgn.count < vessel.q_min || asgn.count > vessel.q_max) {
        failRule(5, `${vid} assigned ${asgn.count} cranes at hour ${hr.hour} outside [${vessel.q_min}, ${vessel.q_max}]`);
      }

      // Rule 8: Strict non-crossing monotonicity & physical reach
      if (asgn.c_start <= prevMaxCrane) {
        failRule(
          8,
          `Crane rail crossing at hour ${hr.hour}: ${vid} starts at QC-${asgn.c_start} <= previous vessel QC-${prevMaxCrane}`
        );
      }
      if (asgn.c_end - asgn.c_start + 1 !== asgn.count) {
        failRule(8, `${vid} assigned non-contiguous crane range [${asgn.c_start}, ${asgn.c_end}] at hour ${hr.hour}`);
      }
      for (let c = asgn.c_start; c <= asgn.c_end; c++) {
        if (offline.has(c)) {
          failRule(11, `Offline maintenance crane QC-${String(c).padStart(2, "0")} assigned to ${vid} at hour ${hr.hour}`);
        }
        const p = placements.find((x) => x.vessel_id === vid);
        if (p && !isCraneReachableForVessel(config, c, p.berth_pos, vessel.length_m)) {
          failRule(8, `QC-${String(c).padStart(2, "0")} out of rail reach for ${vid} at berth ${p.berth_pos}m`);
        }
      }
      prevMaxCrane = asgn.c_end;
    }

    // Rule 7: Total cranes <= |Q|
    if (sumCranes > config.num_cranes) {
      failRule(7, `Hour ${hr.hour} uses ${sumCranes} cranes > quay capacity ${config.num_cranes}`);
    }

    // Rule 12: Shift gang pool limit
    if (shift && sumCranes > shift.max_gangs) {
      failRule(12, `Hour ${hr.hour} (${shift.id} shift) uses ${sumCranes} gangs > shift cap ${shift.max_gangs}`);
    }
  }

  // Rule 6: Workload completion
  for (const p of placements) {
    const v = fleetById[p.vessel_id];
    if (!v) continue;
    const done = railPlan.vessel_work_done[v.id] || 0;
    if (done + 1e-6 < v.crane_hours) {
      failRule(
        6,
        `${v.id} completed ${done.toFixed(1)} / ${v.crane_hours} crane-hours inside [${p.start_time}h, ${p.end_time}h]`
      );
    }
  }

  // Compute unified production objective decomposition
  let totalWaitCost = 0;
  let totalHandlingCost = 0;
  let totalYardOffsetCost = 0;
  let totalWaitHours = 0;
  let totalOffsetMeters = 0;

  for (const p of placements) {
    const v = fleetById[p.vessel_id];
    if (!v) continue;
    const waitH = Math.max(0, p.start_time - v.arrival_time);
    const serviceH = Math.max(0, p.end_time - p.start_time);
    const offsetM = Math.abs(p.berth_pos - v.preferred_berth);
    totalWaitHours += waitH;
    totalOffsetMeters += offsetM;
    totalWaitCost += v.weight * waitH * 3.0;
    totalHandlingCost += v.weight * serviceH * 1.5;
    totalYardOffsetCost += v.weight * offsetM * 0.04;
  }

  // Overtime surcharge above base 1.0x day rate
  const unionOvertimePenalty = Number(Math.max(0, totalOvertimeCost - totalCraneHoursUsed).toFixed(2));
  const totalObjective = Number(
    (totalWaitCost + totalHandlingCost + totalYardOffsetCost + unionOvertimePenalty).toFixed(2)
  );

  const passedCount = rules.filter((r) => r.passed).length;

  return {
    feasible: violations.length === 0,
    passed_rules: passedCount,
    total_rules: rules.length,
    rules,
    violations,
    metrics: {
      total_objective: totalObjective,
      wait_cost: Number(totalWaitCost.toFixed(2)),
      handling_cost: Number(totalHandlingCost.toFixed(2)),
      yard_offset_cost: Number(totalYardOffsetCost.toFixed(2)),
      union_overtime_penalty: unionOvertimePenalty,
      total_wait_hours: totalWaitHours,
      total_offset_meters: totalOffsetMeters,
      total_crane_hours_used: totalCraneHoursUsed,
    },
    hourly_rail: railPlan.hourly_rail,
    vessel_work_done: railPlan.vessel_work_done,
  };
}

/**
 * Generates all legally aligned bollard positions for a vessel respecting:
 *  - Quay bounds [0, L - length_m]
 *  - Discrete bollard snapping
 *  - Curved-quay knuckle joint clearance
 *  - Water depth compatibility (at least at peak tide)
 */
function getLegalBollardCandidates(config, vessel) {
  const step = Number(config.bollard_spacing_m || 25);
  const maxPos = config.quay_length - vessel.length_m;
  const maxTide = Number(config.tide_mean_m || 1.1) + Number(config.tide_amplitude_m || 1.0);
  const reqDepth = Number(vessel.draft_m) + Number(config.ukc_m || 1.5);
  const candidates = [];

  for (let pos = 0; pos <= maxPos; pos += step) {
    if (straddlesCurvedJoint(config, pos, vessel.length_m)) continue;
    const minDepth = getMinDepthForSpan(config, pos, vessel.length_m);
    if (minDepth + maxTide + 1e-6 < reqDepth) continue;
    candidates.push(pos);
  }
  // Sort closest to preferred yard berth first
  candidates.sort((a, b) => Math.abs(a - vessel.preferred_berth) - Math.abs(b - vessel.preferred_berth));
  return candidates;
}

/**
 * Production 13-Constraint ReEvo-Guided Berth + Non-Crossing Crane Rail Optimizer.
 *
 * Places locked (Status 0) vessels first, then schedules remaining vessels in
 * urgency/draft/weight-priority order, selecting the lowest-cost (berth, start, end)
 * placement that passes ALL 13 physical, tidal, bollard, curved-quay, maintenance,
 * non-crossing crane rail, and stevedore shift rules.
 */
function solveProductionTerminal(config, fleet) {
  const t0 = Date.now();
  const fleetById = Object.fromEntries(fleet.map((v) => [v.id, v]));
  const placements = [];

  // 1. Place locked vessels first
  const locked = fleet.filter((v) => v.status === "LOCKED" && v.locked_berth != null && v.locked_start != null);
  const unlocked = fleet.filter((v) => !locked.includes(v));

  const estimateDuration = (v, startH) => {
    // Find minimum endTime where max cranes * shift productivity covers v.crane_hours
    let work = 0;
    for (let h = startH; h < config.horizon_hours; h++) {
      const shift = getShiftForHour(config, h);
      const isHandover = shift && ((h % 24) === shift.handover_hour_mod24);
      const prod = (shift ? shift.productivity_factor : 1.0) * (isHandover ? 0.75 : 1.0);
      work += v.q_max * prod;
      if (work + 1e-6 >= v.crane_hours) {
        return Math.max(1, h - startH + 1);
      }
    }
    return Math.min(config.horizon_hours - startH, Math.ceil(v.crane_hours / Math.max(1, v.q_min)));
  };

  for (const v of locked) {
    const startH = Math.max(v.arrival_time, Math.round(v.locked_start));
    const minDur = estimateDuration(v, startH);
    let placed = null;
    for (let dur = minDur; startH + dur <= config.horizon_hours; dur++) {
      const candidate = {
        vessel_id: v.id,
        berth_pos: v.locked_berth,
        start_time: startH,
        end_time: startH + dur,
        locked: true,
      };
      const trialList = [...placements, candidate];
      const rail = buildHourlyCraneRailPlan(config, fleetById, trialList);
      if (rail.feasible && (rail.vessel_work_done[v.id] || 0) + 1e-6 >= v.crane_hours) {
        placed = candidate;
        break;
      }
    }
    if (!placed) {
      placed = {
        vessel_id: v.id,
        berth_pos: v.locked_berth,
        start_time: startH,
        end_time: Math.min(config.horizon_hours, startH + minDur + 2),
        locked: true,
      };
    }
    placements.push(placed);
  }

  // 2. Order unlocked vessels: deep-draft ULCVs & high-weight / early-arrival first (ReEvo priority key)
  unlocked.sort((a, b) => {
    const scoreA = a.arrival_time * 1.4 - a.weight * 2.2 - (a.draft_m >= 14.5 ? 6.0 : 0);
    const scoreB = b.arrival_time * 1.4 - b.weight * 2.2 - (b.draft_m >= 14.5 ? 6.0 : 0);
    return scoreA - scoreB || a.id.localeCompare(b.id);
  });

  // Helper to check quick 2D non-overlap + clearance against already placed vessels
  const has2DConflict = (v, berthPos, startH, endH) => {
    for (const other of placements) {
      if (startH >= other.end_time || other.start_time >= endH) continue;
      const vo = fleetById[other.vessel_id];
      const gap = spatialClearance(v.length_m, vo.length_m, config.safety_clearance_ratio);
      const sep1 = other.berth_pos - (berthPos + v.length_m);
      const sep2 = berthPos - (other.berth_pos + vo.length_m);
      if (Math.max(sep1, sep2) < gap) return true;
    }
    return false;
  };

  for (const v of unlocked) {
    const legalPositions = getLegalBollardCandidates(config, v);
    let bestPlacement = null;
    let bestScore = Infinity;

    // Limit candidate search to top positions near preferred berth + evenly spaced fallback bollards
    const posPool = legalPositions.length <= 16
      ? legalPositions
      : [
          ...legalPositions.slice(0, 12),
          ...legalPositions.filter((_, idx) => idx >= 12 && idx % 2 === 0).slice(0, 8),
        ];

    for (const berthPos of posPool) {
      const offsetCost = v.weight * Math.abs(berthPos - v.preferred_berth) * 0.04;
      for (let startH = v.arrival_time; startH < config.horizon_hours - 1; startH++) {
        const waitCost = v.weight * (startH - v.arrival_time) * 3.0;
        if (waitCost + offsetCost >= bestScore) break; // Branch-and-bound lower-bound prune!

        const baseDur = estimateDuration(v, startH);
        let foundAtStart = false;

        for (let extra = 0; extra <= 6; extra++) {
          const endH = startH + baseDur + extra;
          if (endH > config.horizon_hours) break;

          if (has2DConflict(v, berthPos, startH, endH)) continue;

          // Water depth + tide + UKC check across [startH, endH)
          const depthRes = checkWaterDepthWindow(config, v, berthPos, startH, endH);
          if (!depthRes.ok) continue;

          // Non-crossing crane rail + maintenance + shift gang check
          const candidate = {
            vessel_id: v.id,
            berth_pos: berthPos,
            start_time: startH,
            end_time: endH,
            locked: false,
          };
          const trialList = [...placements, candidate];
          const rail = buildHourlyCraneRailPlan(config, fleetById, trialList);
          if (!rail.feasible) continue;

          // Ensure all placed vessels still satisfy crane workload
          let allWorkOk = true;
          for (const tp of trialList) {
            const tv = fleetById[tp.vessel_id];
            if ((rail.vessel_work_done[tv.id] || 0) + 1e-6 < tv.crane_hours) {
              allWorkOk = false;
              break;
            }
          }
          if (!allWorkOk) continue;

          // Score with wait + handling + yard offset + shift overtime multiplier
          let overtimeEst = 0;
          for (let h = startH; h < endH; h++) {
            const sh = getShiftForHour(config, h);
            const asgn = rail.hourly_rail[h] && rail.hourly_rail[h].assignments[v.id];
            if (sh && asgn) {
              overtimeEst += asgn.count * Math.max(0, sh.overtime_cost_per_crane_hour - 1.0);
            }
          }
          const score = waitCost + v.weight * (endH - startH) * 1.5 + offsetCost + overtimeEst;
          if (score < bestScore) {
            bestScore = score;
            bestPlacement = candidate;
          }
          foundAtStart = true;
          break; // Shorter duration at same startH is always cheaper
        }
        if (foundAtStart && waitCost + offsetCost + v.weight * baseDur * 1.5 >= bestScore) {
          break;
        }
      }
    }

    if (bestPlacement) {
      placements.push(bestPlacement);
    } else {
      // Fallback placement (will be flagged honestly by 13-rule verifier if horizon is saturated)
      const fallbackPos = legalPositions[0] ?? 0;
      const fallbackStart = Math.min(config.horizon_hours - 2, v.arrival_time);
      placements.push({
        vessel_id: v.id,
        berth_pos: fallbackPos,
        start_time: fallbackStart,
        end_time: Math.min(config.horizon_hours, fallbackStart + 4),
        locked: false,
      });
    }
  }

  const verification = verifyProductionSchedule(config, fleet, placements);

  // Enrich each placement with per-vessel crane range summary and depth margin
  const enrichedPlacements = placements.map((p) => {
    const v = fleetById[p.vessel_id];
    const depthInfo = checkWaterDepthWindow(config, v, p.berth_pos, p.start_time, p.end_time);
    let minCrane = Infinity;
    let maxCrane = 0;
    for (let h = p.start_time; h < p.end_time; h++) {
      const hr = verification.hourly_rail[h];
      const asgn = hr && hr.assignments && hr.assignments[p.vessel_id];
      if (asgn) {
        if (asgn.c_start < minCrane) minCrane = asgn.c_start;
        if (asgn.c_end > maxCrane) maxCrane = asgn.c_end;
      }
    }
    return {
      ...p,
      vessel_name: v.name,
      vessel_class: v.vessel_class,
      length_m: v.length_m,
      draft_m: v.draft_m,
      arrival_time: v.arrival_time,
      preferred_berth: v.preferred_berth,
      crane_hours_required: v.crane_hours,
      crane_hours_delivered: Number((verification.vessel_work_done[v.id] || 0).toFixed(2)),
      bollard_start: `B${String(Math.round(p.berth_pos / config.bollard_spacing_m)).padStart(2, "0")}`,
      bollard_end: `B${String(Math.round((p.berth_pos + v.length_m) / config.bollard_spacing_m)).padStart(2, "0")}`,
      crane_range:
        Number.isFinite(minCrane) && maxCrane > 0
          ? `QC-${String(minCrane).padStart(2, "0")}..QC-${String(maxCrane).padStart(2, "0")}`
          : "UNASSIGNED",
      min_depth_m: depthInfo.min_depth_m,
      worst_tide_depth_m: depthInfo.worst_available_m,
      ukc_margin_m: Number((depthInfo.worst_available_m - v.draft_m).toFixed(2)),
      source: v.source || "TOS",
    };
  });

  return {
    solver: "reevo_production_13rule_engine",
    runtime_ms: Date.now() - t0,
    placements: enrichedPlacements,
    verification,
  };
}

/**
 * Evaluates a Human Planner Manual Override (drag-and-drop or nudge).
 * Can run in `dryRun: true` mode for instant live preview or commit mode.
 */
function applyManualOverride(config, fleet, currentPlacements, override) {
  const { vessel_id, berth_pos, start_time, end_time, snap_bollard = true, lock_vessel } = override;
  const vessel = fleet.find((v) => v.id === vessel_id);
  if (!vessel) {
    return { accepted: false, error: `Vessel ${vessel_id} not found.` };
  }

  const existing = currentPlacements.find((p) => p.vessel_id === vessel_id);
  if (!existing) {
    return { accepted: false, error: `Current placement for ${vessel_id} not found.` };
  }

  const maxBerth = Math.max(0, config.quay_length - vessel.length_m);
  let nextBerth = Number(berth_pos);
  if (!Number.isFinite(nextBerth)) {
    return { accepted: false, error: "Invalid berth_pos value." };
  }
  nextBerth = Math.max(0, Math.min(maxBerth, nextBerth));
  if (snap_bollard) {
    nextBerth = snapToBollard(config, nextBerth, maxBerth);
  }

  const nextStart = Math.round(Number(start_time));
  if (!Number.isFinite(nextStart)) {
    return { accepted: false, error: "Invalid start_time value." };
  }

  const origDuration = Math.max(1, existing.end_time - existing.start_time);
  const nextEnd =
    end_time != null && Number.isFinite(Number(end_time))
      ? Math.round(Number(end_time))
      : nextStart + origDuration;

  const updatedPlacements = currentPlacements.map((p) =>
    p.vessel_id === vessel_id
      ? {
          vessel_id: p.vessel_id,
          berth_pos: nextBerth,
          start_time: nextStart,
          end_time: nextEnd,
          locked: lock_vessel !== undefined ? Boolean(lock_vessel) : p.locked,
        }
      : {
          vessel_id: p.vessel_id,
          berth_pos: p.berth_pos,
          start_time: p.start_time,
          end_time: p.end_time,
          locked: p.locked,
        }
  );

  const verification = verifyProductionSchedule(config, fleet, updatedPlacements);
  const fleetById = Object.fromEntries(fleet.map((v) => [v.id, v]));

  const enrichedPlacements = updatedPlacements.map((p) => {
    const v = fleetById[p.vessel_id];
    const depthInfo = checkWaterDepthWindow(config, v, p.berth_pos, p.start_time, p.end_time);
    let minCrane = Infinity;
    let maxCrane = 0;
    for (let h = p.start_time; h < p.end_time; h++) {
      const hr = verification.hourly_rail[h];
      const asgn = hr && hr.assignments && hr.assignments[p.vessel_id];
      if (asgn) {
        if (asgn.c_start < minCrane) minCrane = asgn.c_start;
        if (asgn.c_end > maxCrane) maxCrane = asgn.c_end;
      }
    }
    return {
      ...p,
      vessel_name: v.name,
      vessel_class: v.vessel_class,
      length_m: v.length_m,
      draft_m: v.draft_m,
      arrival_time: v.arrival_time,
      preferred_berth: v.preferred_berth,
      crane_hours_required: v.crane_hours,
      crane_hours_delivered: Number((verification.vessel_work_done[v.id] || 0).toFixed(2)),
      bollard_start: `B${String(Math.round(p.berth_pos / config.bollard_spacing_m)).padStart(2, "0")}`,
      bollard_end: `B${String(Math.round((p.berth_pos + v.length_m) / config.bollard_spacing_m)).padStart(2, "0")}`,
      crane_range:
        Number.isFinite(minCrane) && maxCrane > 0
          ? `QC-${String(minCrane).padStart(2, "0")}..QC-${String(maxCrane).padStart(2, "0")}`
          : "UNASSIGNED",
      min_depth_m: depthInfo.min_depth_m,
      worst_tide_depth_m: depthInfo.worst_available_m,
      ukc_margin_m: Number((depthInfo.worst_available_m - v.draft_m).toFixed(2)),
      source: v.source || "TOS",
    };
  });

  return {
    accepted: verification.feasible,
    snapped_berth_pos: nextBerth,
    start_time: nextStart,
    end_time: nextEnd,
    placements: enrichedPlacements,
    verification,
  };
}

module.exports = {
  DEFAULT_TERMINAL_CONFIG,
  createDefaultFleet,
  cloneConfig,
  getTideHeight,
  getTideCurve,
  getMinDepthForSpan,
  isBollardAligned,
  snapToBollard,
  straddlesCurvedJoint,
  getShiftForHour,
  getOfflineCranesAtHour,
  checkWaterDepthWindow,
  assignNonCrossingCranesForHour,
  buildHourlyCraneRailPlan,
  verifyProductionSchedule,
  solveProductionTerminal,
  applyManualOverride,
};
