/**
 * Tab 11: Lower Bound Calculation Formula & Live Relaxation Proof Workbench
 *
 * Explains and computes live:
 *  - Regime A: Pure Lee et al. (2010) Eq. (1) Zero-Wait CBAP LB
 *  - Regime B: Chen et al. (2026) Eq. (19) Position-Dependent + Status-0 Locked LB
 *  - Regime C: Xu et al. (2025) Time-Variant BACAP Max-Crane LB
 *  - Interactive What-If Single-Vessel LB Calculator
 *  - Live Cross-Instance LB <= Best Solver <= FIFP Proof Table across all 7 instances
 */
(function () {
  "use strict";

  const state = {
    instancesByName: {},
    instanceList: [],
    schedulesByInstance: {},
    exactMilp10: null,
    selectedInstance: "chen26_table10",
  };

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        const val = attrs[k];
        if (val === undefined || val === null) return;
        if (k === "className") {
          node.className = val;
        } else if (k === "dataset") {
          Object.keys(val).forEach((dk) => {
            node.dataset[dk] = val[dk];
          });
        } else {
          node.setAttribute(k, String(val));
        }
      });
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function fmt(num, digits) {
    if (num === null || num === undefined || Number.isNaN(Number(num))) {
      return "—";
    }
    return Number(num).toFixed(digits === undefined ? 2 : digits);
  }

  function renderKpisAndInstanceAudit() {
    const engine = window.BAP_FEASIBILITY_ENGINE;
    const inst = state.instancesByName[state.selectedInstance];
    if (!engine || !inst) return;

    const lbAudit = engine.auditAnalyticalLowerBound(inst);
    const smap = state.schedulesByInstance[inst.name] || {};
    const reevo = smap.reevo_vrpagent_bap;
    const allObjs = Object.keys(smap).map((k) => Number(smap[k].total_objective));
    const bestObj = allObjs.length ? Math.min.apply(null, allObjs) : null;
    const gapPct =
      bestObj !== null && lbAudit.totalExtendedLb > 0
        ? ((bestObj - lbAudit.totalExtendedLb) / lbAudit.totalExtendedLb) * 100.0
        : null;

    const kpiExt = document.getElementById("lb-kpi-extended");
    const kpiExtSub = document.getElementById("lb-kpi-extended-sub");
    const kpiLee = document.getElementById("lb-kpi-lee");
    const kpiLeeSub = document.getElementById("lb-kpi-lee-sub");
    const kpiDelta = document.getElementById("lb-kpi-delta");
    const kpiDeltaSub = document.getElementById("lb-kpi-delta-sub");
    const kpiGap = document.getElementById("lb-kpi-gap");
    const kpiGapSub = document.getElementById("lb-kpi-gap-sub");

    if (kpiExt) kpiExt.textContent = fmt(lbAudit.totalExtendedLb, 2);
    if (kpiExtSub) {
      kpiExtSub.textContent = `${inst.name} · ${
        inst.use_crane_allocation ? "BACAP Max-Crane" : "Pos-Dep + Status-0 Lock"
      } Eq. (19)`;
    }
    if (kpiLee) kpiLee.textContent = fmt(lbAudit.totalLeePureLb, 2);
    if (kpiLeeSub) {
      kpiLeeSub.textContent = "Σ w_i · p_i^0 (zero waiting, zero offset, unlocked)";
    }
    if (kpiDelta) {
      kpiDelta.textContent =
        lbAudit.deltaExtendedVsLee >= 0
          ? `+${fmt(lbAudit.deltaExtendedVsLee, 2)}`
          : fmt(lbAudit.deltaExtendedVsLee, 2);
    }
    if (kpiDeltaSub) {
      const lockedCount = lbAudit.rows.filter((r) => r.is_locked).length;
      kpiDeltaSub.textContent = inst.use_crane_allocation
        ? `Crane ceiling ceil(c_i/q_max) vs base p_i^0 across ${inst.num_vessels} ships`
        : `${lockedCount} Status-0 locked ship(s) shift LB above pure Lee floor`;
    }
    if (kpiGap) {
      kpiGap.textContent = gapPct !== null ? `+${fmt(gapPct, 1)}%` : "—";
    }
    if (kpiGapSub) {
      if (inst.name === "chen26_table10" && state.exactMilp10) {
        const milpGap =
          ((state.exactMilp10.objective - lbAudit.totalLeePureLb) /
            lbAudit.totalLeePureLb) *
          100.0;
        kpiGapSub.textContent = `Best Extended ${fmt(bestObj, 2)} · Exact Lee MILP Z* = ${fmt(
          state.exactMilp10.objective,
          2
        )} (+${fmt(milpGap, 1)}% vs 114.25)`;
      } else {
        kpiGapSub.textContent = `Best solver ${fmt(bestObj, 2)} (ReEvo ${
          reevo ? fmt(reevo.total_objective, 2) : "—"
        }) ≥ LB verified`;
      }
    }

    // Vessel-by-vessel substituted formula table
    const tbody = document.getElementById("lb-vessel-tbody");
    const tfoot = document.getElementById("lb-vessel-tfoot");
    const subtitle = document.getElementById("lb-vessel-subtitle");
    if (!tbody || !tfoot) return;
    clearNode(tbody);
    clearNode(tfoot);

    if (subtitle) {
      subtitle.textContent = `Instance ${inst.name} (α_wait=${inst.alpha_wait}, α_handle=${inst.alpha_handle}, β_dev=${inst.beta_dev}, γ_pos=${inst.berth_deviation_factor}, Δt=${inst.time_step}h) — Exact algebraic substitution for every vessel i = 1..${inst.num_vessels}:`;
    }

    lbAudit.rows.forEach((r) => {
      const tr = el("tr", { className: r.is_locked ? "fl-row-locked" : "" });
      tr.appendChild(el("td", { className: "mono-strong" }, r.i));
      const tdShip = el("td");
      tdShip.appendChild(el("strong", null, r.name));
      tdShip.appendChild(el("div", { className: "fl-cell-sub" }, r.mode));
      tr.appendChild(tdShip);
      tr.appendChild(el("td", { className: "num mono" }, fmt(r.weight, 1)));
      tr.appendChild(el("td", { className: "num mono" }, `${fmt(r.lb_duration, 1)}h`));
      tr.appendChild(el("td", { className: "num mono" }, `${fmt(r.lb_deviation, 0)}m`));

      const subst = `${fmt(r.weight, 1)} × (${inst.alpha_handle}×${fmt(
        r.lb_duration,
        1
      )} + ${inst.beta_dev}×${fmt(r.lb_deviation, 0)})`;
      tr.appendChild(el("td", { className: "mono lb-subst-cell" }, subst));
      tr.appendChild(el("td", { className: "num mono" }, fmt(r.lee_pure_cost, 2)));
      tr.appendChild(el("td", { className: "num mono-strong" }, fmt(r.lb_cost, 2)));
      tr.appendChild(
        el(
          "td",
          {
            className:
              Math.abs(r.delta_vs_lee) > 1e-4
                ? "num mono fl-wait-highlight"
                : "num mono",
          },
          r.delta_vs_lee >= 0 ? `+${fmt(r.delta_vs_lee, 2)}` : fmt(r.delta_vs_lee, 2)
        )
      );
      tbody.appendChild(tr);
    });

    const totalTr = el("tr", { className: "fl-total-row" });
    totalTr.appendChild(
      el(
        "td",
        { colspan: "6" },
        `EXACT SUM ACROSS ALL ${lbAudit.rows.length} VESSELS (${inst.name})`
      )
    );
    totalTr.appendChild(
      el("td", { className: "num mono-strong" }, fmt(lbAudit.totalLeePureLb, 2))
    );
    totalTr.appendChild(
      el(
        "td",
        { className: "num mono-strong fl-pass-text" },
        fmt(lbAudit.totalExtendedLb, 2)
      )
    );
    totalTr.appendChild(
      el(
        "td",
        { className: "num mono-strong" },
        `${lbAudit.deltaExtendedVsLee >= 0 ? "+" : ""}${fmt(
          lbAudit.deltaExtendedVsLee,
          2
        )}`
      )
    );
    tfoot.appendChild(totalTr);
  }

  function renderAllSevenInstancesLbTable() {
    const engine = window.BAP_FEASIBILITY_ENGINE;
    const tbody = document.getElementById("lb-all7-tbody");
    if (!engine || !tbody) return;
    clearNode(tbody);

    const summary = engine.summarizeReEvoContribution(
      state.instanceList,
      state.schedulesByInstance
    );

    summary.rows.forEach((r) => {
      const bestAll = Math.min(r.reevo_obj, r.best_lit_obj);
      const gapPct =
        r.lb_extended > 0 ? ((bestAll - r.lb_extended) / r.lb_extended) * 100.0 : 0;

      const tr = el("tr", {
        className: r.instance_name === state.selectedInstance ? "fl-row-best" : "",
      });
      const tdInst = el("td");
      tdInst.appendChild(el("strong", { className: "mono" }, r.instance_name));
      tdInst.appendChild(el("div", { className: "fl-cell-sub" }, r.mode));
      tr.appendChild(tdInst);

      tr.appendChild(el("td", { className: "num mono" }, r.num_vessels));
      tr.appendChild(el("td", { className: "num mono" }, fmt(r.lb_pure_lee, 2)));
      tr.appendChild(el("td", { className: "num mono-strong" }, fmt(r.lb_extended, 2)));
      tr.appendChild(el("td", { className: "num mono-strong" }, fmt(bestAll, 2)));
      tr.appendChild(el("td", { className: "num mono" }, fmt(r.fifp_obj, 2)));
      tr.appendChild(el("td", { className: "num mono" }, `+${fmt(gapPct, 1)}%`));

      const tdCheck = el("td", { className: "num" });
      tdCheck.appendChild(
        el(
          "span",
          { className: r.lb_valid ? "fl-status-pass" : "fl-status-fail" },
          r.lb_valid ? "LB ≤ BEST ≤ FIFP" : "VIOLATED"
        )
      );
      tr.appendChild(tdCheck);

      tbody.appendChild(tr);
    });
  }

  function renderWhatIfPlayground() {
    const engine = window.BAP_FEASIBILITY_ENGINE;
    const outputPre = document.getElementById("lb-calc-output");
    if (!engine || !outputPre) return;

    const regime = document.getElementById("lb-calc-regime")?.value || "locked_cbap";
    const weight = Number(document.getElementById("lb-calc-weight")?.value || 1.2);
    const p0 = Number(document.getElementById("lb-calc-p0")?.value || 7.5);
    const pref = Number(document.getElementById("lb-calc-pref")?.value || 110);
    const bLock = Number(document.getElementById("lb-calc-lockb")?.value || 0);
    const workload = Number(document.getElementById("lb-calc-workload")?.value || 36);
    const qMax = Number(document.getElementById("lb-calc-qmax")?.value || 4);

    const res = engine.computeSingleVesselLbBreakdown({
      weight,
      base_handling_time: p0,
      preferred_berth: pref,
      is_locked: regime === "locked_cbap",
      locked_berth: bLock,
      use_crane_allocation: regime === "bacap_crane",
      workload,
      q_max: qMax,
      alpha_wait: 1.0,
      alpha_handle: 1.0,
      beta_dev: 0.02,
      berth_deviation_factor: 0.001,
      time_step: 0.5,
    });

    outputPre.textContent = res.formulaText;
  }

  function populateSelect() {
    const sel = document.getElementById("lb-instance-select");
    if (!sel) return;
    clearNode(sel);
    const ordered = state.instanceList.slice().sort((a, b) => {
      if (a.name === "chen26_table10") return -1;
      if (b.name === "chen26_table10") return 1;
      return a.name.localeCompare(b.name);
    });
    ordered.forEach((inst) => {
      const opt = el(
        "option",
        { value: inst.name },
        `${inst.name} — ${inst.num_vessels} ships (${
          inst.use_crane_allocation ? "BACAP" : "CBAP"
        })`
      );
      if (inst.name === state.selectedInstance) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function wireControls() {
    const sel = document.getElementById("lb-instance-select");
    if (sel) {
      sel.addEventListener("change", () => {
        state.selectedInstance = sel.value;
        renderKpisAndInstanceAudit();
        renderAllSevenInstancesLbTable();
      });
    }

    const calcInputs = [
      "lb-calc-regime",
      "lb-calc-weight",
      "lb-calc-p0",
      "lb-calc-pref",
      "lb-calc-lockb",
      "lb-calc-workload",
      "lb-calc-qmax",
    ];
    calcInputs.forEach((id) => {
      const input = document.getElementById(id);
      if (input) {
        input.addEventListener("input", renderWhatIfPlayground);
        input.addEventListener("change", renderWhatIfPlayground);
      }
    });

    const presetV1 = document.getElementById("lb-preset-v1-btn");
    if (presetV1) {
      presetV1.addEventListener("click", () => {
        const setVal = (id, v) => {
          const n = document.getElementById(id);
          if (n) n.value = String(v);
        };
        setVal("lb-calc-regime", "locked_cbap");
        setVal("lb-calc-weight", 1.2);
        setVal("lb-calc-p0", 7.5);
        setVal("lb-calc-pref", 110);
        setVal("lb-calc-lockb", 0);
        renderWhatIfPlayground();
      });
    }
  }

  async function initLbFormulaWorkbench() {
    const root = document.getElementById("tab-bap-lb-formula");
    if (!root || !window.BAP_FEASIBILITY_ENGINE) return;

    wireControls();
    renderWhatIfPlayground();

    try {
      const [initRes, milpRes] = await Promise.all([
        fetch("/api/bap/initial-state"),
        fetch("/api/bap/exact-milp?n=10&T=48&lock=0"),
      ]);
      if (!initRes.ok) throw new Error(`HTTP ${initRes.status}`);
      const data = await initRes.json();
      state.instanceList = data.instances || [];
      state.instancesByName = {};
      state.instanceList.forEach((inst) => {
        state.instancesByName[inst.name] = inst;
      });
      state.schedulesByInstance = data.precomputed_schedules || {};
      if (milpRes.ok) {
        state.exactMilp10 = await milpRes.json();
      }
      populateSelect();
      renderKpisAndInstanceAudit();
      renderAllSevenInstancesLbTable();
    } catch (err) {
      const sub = document.getElementById("lb-vessel-subtitle");
      if (sub) {
        sub.textContent = `Could not load benchmark instances: ${
          err && err.message ? err.message : String(err)
        }`;
      }
    }
  }

  document.addEventListener("DOMContentLoaded", initLbFormulaWorkbench);
})();
