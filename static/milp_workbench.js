(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VESSEL_COLORS = [
    '#2563eb',
    '#0d9488',
    '#7c3aed',
    '#d97706',
    '#dc2626',
    '#0284c7',
    '#16a34a',
    '#9333ea',
    '#ea580c',
    '#4f46e5',
  ];

  let milpLoadedOnce = false;
  let currentPairFilter = 'all';
  let latestMilpResult = null;

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'className') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => node.setAttribute(k, String(attrs[k])));
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function renderTimeSpaceSvg(result) {
    const svg = document.getElementById('milp-timespace-svg');
    if (!svg) return;
    clearNode(svg);

    const W = 940;
    const H = 430;
    const padL = 74;
    const padR = 32;
    const padT = 30;
    const padB = 52;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxTime = Math.max(result.makespan + 2, result.n_vessels <= 3 ? 24 : 38);
    const maxS = result.quay_s;

    const xOf = (t) => padL + (t / maxTime) * plotW;
    const yOf = (pos) => padT + plotH - (pos / maxS) * plotH;

    // Background frame
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#ffffff', rx: 6 }));
    svg.appendChild(
      svgEl('rect', {
        x: padL,
        y: padT,
        width: plotW,
        height: plotH,
        fill: '#f8fafc',
        stroke: '#cbd5e1',
        'stroke-width': 1,
      })
    );

    // Horizontal grid lines (Berth Position 0..1200m every 200m)
    for (let m = 0; m <= maxS; m += 200) {
      const y = yOf(m);
      svg.appendChild(
        svgEl('line', {
          x1: padL,
          y1: y,
          x2: padL + plotW,
          y2: y,
          stroke: '#e2e8f0',
          'stroke-dasharray': m === 0 || m === maxS ? '' : '4 4',
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x: padL - 10,
            y: y + 4,
            'text-anchor': 'end',
            'font-size': 11,
            fill: '#475569',
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          },
          `${m}m`
        )
      );
    }

    // Vertical grid lines (Time 0..maxTime)
    const tStep = maxTime <= 24 ? 2 : 4;
    for (let t = 0; t <= maxTime; t += tStep) {
      const x = xOf(t);
      svg.appendChild(
        svgEl('line', {
          x1: x,
          y1: padT,
          x2: x,
          y2: padT + plotH,
          stroke: '#e2e8f0',
          'stroke-dasharray': t === 0 ? '' : '4 4',
        })
      );
      svg.appendChild(
        svgEl(
          'text',
          {
            x,
            y: padT + plotH + 18,
            'text-anchor': 'middle',
            'font-size': 11,
            fill: '#475569',
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          },
          `${t}h`
        )
      );
    }

    // Axes lines
    svg.appendChild(
      svgEl('line', { x1: padL, y1: padT, x2: padL, y2: padT + plotH, stroke: '#0f172a', 'stroke-width': 1.5 })
    );
    svg.appendChild(
      svgEl('line', {
        x1: padL,
        y1: padT + plotH,
        x2: padL + plotW,
        y2: padT + plotH,
        stroke: '#0f172a',
        'stroke-width': 1.5,
      })
    );

    // Axis titles
    svg.appendChild(
      svgEl(
        'text',
        {
          x: padL + plotW / 2,
          y: H - 10,
          'text-anchor': 'middle',
          'font-size': 12,
          'font-weight': 700,
          fill: '#0f172a',
        },
        `Time (hours) — Makespan = ${result.makespan.toFixed(1)} h (Horizon T = ${result.horizon_t} h)`
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: 18,
          y: padT + plotH / 2,
          'text-anchor': 'middle',
          'font-size': 12,
          'font-weight': 700,
          fill: '#0f172a',
          transform: `rotate(-90 18 ${padT + plotH / 2})`,
        },
        `Berth Position v_i (meters, S = ${maxS} m)`
      )
    );

    const defs = svgEl('defs');
    svg.appendChild(defs);
    const waitOverlay = svgEl('g');

    // Draw vessel rectangles (Fig. 1 of Lee et al. 2010)
    result.vessels.forEach((row, idx) => {
      const rx = xOf(row.u_i);
      const rw = Math.max(4, xOf(row.c_i) - rx);
      const ryTop = yOf(row.v_end);
      const ryBot = yOf(row.v_i);
      const rh = Math.max(10, ryBot - ryTop);
      const color = VESSEL_COLORS[idx % VESSEL_COLORS.length];

      // Waiting indicator line from a_i to u_i when ship waited (drawn in top layer)
      if (row.wait_i > 0.001) {
        const ax = xOf(row.a_i);
        const midY = ryTop + rh / 2;
        waitOverlay.appendChild(
          svgEl('line', {
            x1: ax,
            y1: midY,
            x2: rx,
            y2: midY,
            stroke: '#dc2626',
            'stroke-width': 2.4,
            'stroke-dasharray': '5 3',
          })
        );
        waitOverlay.appendChild(
          svgEl('circle', {
            cx: ax,
            cy: midY,
            r: 4,
            fill: '#dc2626',
            stroke: '#ffffff',
            'stroke-width': 1.2,
          })
        );
      }

      const clipId = `milp-clip-${row.i}`;
      const clip = svgEl('clipPath', { id: clipId });
      clip.appendChild(svgEl('rect', { x: rx + 3, y: ryTop + 2, width: Math.max(0, rw - 6), height: Math.max(0, rh - 4) }));
      defs.appendChild(clip);

      const g = svgEl('g');
      const title = svgEl(
        'title',
        null,
        `Vessel i=${row.i} (${row.name})\ns_${row.i}=${row.s_i}m, a_${row.i}=${row.a_i}h, p_${row.i}=${row.p_i}h, w_${row.i}=${row.w_i}\nOptimal: u_${row.i}=${row.u_i}h, c_${row.i}=${row.c_i}h, v_${row.i}=${row.v_i}..${row.v_end}m\nWait=${row.wait_i}h, Cost=${row.turnaround_cost}`
      );
      g.appendChild(title);

      g.appendChild(
        svgEl('rect', {
          x: rx,
          y: ryTop,
          width: rw,
          height: rh,
          fill: color,
          'fill-opacity': 0.84,
          stroke: '#0f172a',
          'stroke-width': 1.4,
          rx: 3,
        })
      );

      const labelGroup = svgEl('g', { 'clip-path': `url(#${clipId})` });
      const cx = rx + rw / 2;
      const cy = ryTop + rh / 2;
      const shortName = row.name.replace(/-(EXISTING|PLANNED|DYNAMIC)-/, '-');
      const line1 = rw >= 95 ? `i=${row.i} · ${shortName}` : `i=${row.i}`;
      const showSub = rh >= 36 && rw >= 76;
      const subText = rw >= 155
        ? `[${row.u_i},${row.c_i}]h · [${row.v_i},${row.v_end}]m`
        : `[${row.u_i},${row.c_i}]h`;

      labelGroup.appendChild(
        svgEl(
          'text',
          {
            x: cx,
            y: showSub ? cy - 4 : cy + 4,
            'text-anchor': 'middle',
            'font-size': 11,
            'font-weight': 700,
            fill: '#ffffff',
          },
          line1
        )
      );
      if (showSub) {
        labelGroup.appendChild(
          svgEl(
            'text',
            {
              x: cx,
              y: cy + 11,
              'text-anchor': 'middle',
              'font-size': 10,
              fill: '#f1f5f9',
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
            },
            subText
          )
        );
      }
      g.appendChild(labelGroup);
      svg.appendChild(g);
    });

    svg.appendChild(waitOverlay);
  }

  function renderVesselTable(result) {
    const tbody = document.getElementById('milp-vessels-tbody');
    if (!tbody) return;
    clearNode(tbody);

    result.vessels.forEach((row) => {
      const tr = el('tr');
      tr.appendChild(el('td', { className: 'mono-strong' }, `i = ${row.i}`));
      tr.appendChild(el('td', null, `${row.name} (vid=${row.vid})`));
      tr.appendChild(el('td', { className: 'num' }, `${row.s_i.toFixed(1)} m`));
      tr.appendChild(el('td', { className: 'num' }, `${row.a_i.toFixed(1)} h`));
      tr.appendChild(el('td', { className: 'num' }, `${row.p_i.toFixed(1)} h`));
      tr.appendChild(el('td', { className: 'num' }, row.w_i.toFixed(1)));
      tr.appendChild(el('td', { className: 'num mono-strong' }, `${row.u_i.toFixed(1)} h`));
      tr.appendChild(el('td', { className: 'num mono-strong' }, `${row.c_i.toFixed(1)} h`));
      tr.appendChild(el('td', { className: 'num mono-strong' }, `${row.v_i.toFixed(1)} m`));
      tr.appendChild(el('td', { className: 'num' }, `${row.v_end.toFixed(1)} m`));
      const waitTd = el('td', { className: row.wait_i > 0 ? 'num milp-wait-cell' : 'num' }, `${row.wait_i.toFixed(1)} h`);
      tr.appendChild(waitTd);
      tr.appendChild(el('td', { className: 'num mono-strong' }, row.turnaround_cost.toFixed(2)));
      tbody.appendChild(tr);
    });
  }

  function renderPairwiseTable(result) {
    const tbody = document.getElementById('milp-pairs-tbody');
    const summaryEl = document.getElementById('milp-pairs-summary');
    if (!tbody) return;
    clearNode(tbody);

    const rows = result.pairwise_audit.filter((r) => {
      if (currentPairFilter === 'active') return r.sigma_ij === 1 || r.delta_ij === 1;
      return true;
    });

    if (summaryEl) {
      summaryEl.textContent = `Showing ${rows.length} / ${result.ordered_pairs} ordered pairs (N² − N = ${result.n_vessels}×${result.n_vessels} − ${result.n_vessels} = ${result.ordered_pairs})`;
    }

    rows.forEach((r) => {
      const tr = el('tr');
      tr.appendChild(el('td', { className: 'mono-strong' }, `(${r.i}, ${r.j})`));
      tr.appendChild(el('td', { className: r.sigma_ij === 1 ? 'num milp-bin-one' : 'num' }, r.sigma_ij));
      tr.appendChild(el('td', { className: r.delta_ij === 1 ? 'num milp-bin-one' : 'num' }, r.delta_ij));
      tr.appendChild(el('td', { className: 'num' }, `${r.eq2_lhs >= 0 ? '+' : ''}${r.eq2_lhs.toFixed(1)} ≥ 0`));
      tr.appendChild(el('td', { className: 'num' }, `${r.eq3_lhs >= 0 ? '+' : ''}${r.eq3_lhs.toFixed(1)} ≥ 0`));
      tr.appendChild(el('td', { className: 'num' }, `${r.eq4_sum} ≥ 1`));
      tr.appendChild(el('td', { className: 'num' }, `${r.eq5_sum} ≤ 1`));
      tr.appendChild(el('td', { className: 'num' }, `${r.eq6_sum} ≤ 1`));
      const badge = el('span', { className: r.ok ? 'status-badge verified' : 'status-badge danger' }, r.ok ? 'PASS' : 'FAIL');
      const statusTd = el('td');
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);
      tbody.appendChild(tr);
    });
  }

  function renderMilpResult(result) {
    latestMilpResult = result;

    const kpiObj = document.getElementById('milp-kpi-obj');
    const kpiObjSub = document.getElementById('milp-kpi-obj-sub');
    const kpiGap = document.getElementById('milp-kpi-gap');
    const kpiGapSub = document.getElementById('milp-kpi-gap-sub');
    const kpiSize = document.getElementById('milp-kpi-size');
    const kpiSizeSub = document.getElementById('milp-kpi-size-sub');
    const kpiAudit = document.getElementById('milp-kpi-audit');
    const kpiAuditSub = document.getElementById('milp-kpi-audit-sub');
    const engineBanner = document.getElementById('milp-engine-banner');
    const gurobiCmdEl = document.getElementById('milp-gurobi-cmd');
    const lpPre = document.getElementById('milp-lp-preview');
    const downloadLink = document.getElementById('milp-download-lp-btn');

    if (kpiObj) kpiObj.textContent = result.objective.toFixed(2);
    if (kpiObjSub) {
      kpiObjSub.textContent = `Zero-wait LB = ${result.theoretical_zero_wait_lb.toFixed(2)} · Wait = ${result.total_waiting_time.toFixed(1)} h`;
    }
    if (kpiGap) kpiGap.textContent = `${result.mip_gap_pct.toFixed(2)}%`;
    if (kpiGapSub) {
      kpiGapSub.textContent = `${result.status} · ${result.runtime_ms.toFixed(2)} ms · ${result.nodes_explored} B&B nodes`;
    }
    if (kpiSize) kpiSize.textContent = `${result.num_vars} vars / ${result.num_constrs} constrs`;
    if (kpiSizeSub) {
      kpiSizeSub.textContent = `${result.num_cont_vars} cont + ${result.num_bin_vars} binary (${result.ordered_pairs} pairs)`;
    }
    if (kpiAudit) {
      kpiAudit.textContent = result.feasible_eq2_to_9 ? '100% Verified' : 'Violations Found';
    }
    if (kpiAuditSub) {
      kpiAuditSub.textContent = `Eq. (2)–(9) audited across all ${result.ordered_pairs} pairs · ${result.violations.length} violations`;
    }
    if (engineBanner) {
      engineBanner.textContent = `Active Engine: ${result.solver_engine_label} | S = ${result.quay_s} m, T = ${result.horizon_t} h, Status-0 Lock = ${result.lock_existing ? 'ON' : 'OFF'}`;
    }
    if (gurobiCmdEl) {
      gurobiCmdEl.textContent = `pip install gurobipy && ${result.gurobi_cli_command}`;
    }
    if (lpPre) {
      lpPre.textContent = result.lp_text;
    }
    if (downloadLink) {
      downloadLink.setAttribute(
        'href',
        `/api/bap/exact-milp/lp?n=${result.n_vessels}&T=${result.horizon_t}&lock=${result.lock_existing ? 1 : 0}`
      );
      downloadLink.setAttribute('download', `cbap_chen26_n${result.n_vessels}.lp`);
    }

    renderTimeSpaceSvg(result);
    renderVesselTable(result);
    renderPairwiseTable(result);
  }

  async function runExactMilp(overrideOpts) {
    const nSelect = document.getElementById('milp-n-select');
    const tInput = document.getElementById('milp-t-input');
    const lockChk = document.getElementById('milp-lock-checkbox');
    const statusBadge = document.getElementById('milp-run-status');

    if (overrideOpts) {
      if (nSelect && overrideOpts.n !== undefined) nSelect.value = String(overrideOpts.n);
      if (tInput && overrideOpts.T !== undefined) tInput.value = String(overrideOpts.T);
      if (lockChk && overrideOpts.lock !== undefined) lockChk.checked = Boolean(overrideOpts.lock);
    }

    const nVal = Number(nSelect ? nSelect.value : 10);
    const tVal = Number(tInput ? tInput.value : nVal <= 3 ? 24 : 48);
    const lockVal = lockChk && lockChk.checked ? 1 : 0;

    if (statusBadge) {
      statusBadge.textContent = 'Solving Exact MILP...';
      statusBadge.className = 'status-badge neutral';
    }

    try {
      const resp = await fetch(`/api/bap/exact-milp?n=${encodeURIComponent(nVal)}&T=${encodeURIComponent(tVal)}&lock=${lockVal}`);
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      renderMilpResult(data);
      if (statusBadge) {
        statusBadge.textContent = `OPTIMAL Z* = ${data.objective.toFixed(2)} (0.00% Gap)`;
        statusBadge.className = 'status-badge verified';
      }
    } catch (err) {
      if (statusBadge) {
        statusBadge.textContent = `Error: ${err.message}`;
        statusBadge.className = 'status-badge danger';
      }
    }
  }

  function initMilpTab() {
    const solveBtn = document.getElementById('milp-solve-btn');
    const preset3Btn = document.getElementById('milp-preset-n3-btn');
    const preset10Btn = document.getElementById('milp-preset-n10-btn');
    const pairFilterBtns = document.querySelectorAll('[data-milp-pair-filter]');
    const milpTabBtn = document.querySelector('button[data-tab="bap-milp"]');

    if (solveBtn) {
      solveBtn.addEventListener('click', () => runExactMilp());
    }
    if (preset3Btn) {
      preset3Btn.addEventListener('click', () => runExactMilp({ n: 3, T: 24, lock: true }));
    }
    if (preset10Btn) {
      preset10Btn.addEventListener('click', () => runExactMilp({ n: 10, T: 48, lock: false }));
    }

    pairFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        pairFilterBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentPairFilter = btn.getAttribute('data-milp-pair-filter') || 'all';
        if (latestMilpResult) renderPairwiseTable(latestMilpResult);
      });
    });

    if (milpTabBtn) {
      milpTabBtn.addEventListener('click', () => {
        if (!milpLoadedOnce) {
          milpLoadedOnce = true;
          runExactMilp({ n: 10, T: 48, lock: false });
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', initMilpTab);
})();
