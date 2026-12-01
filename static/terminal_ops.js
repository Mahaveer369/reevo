/**
 * Tab 7: Live Production Terminal Operations & Enterprise Control UI.
 *
 * Security & Rendering Discipline:
 *  - Authorization Bearer token is held strictly in JS closure memory
 *    (never written to localStorage or sessionStorage).
 *  - All untrusted/dynamic text (vessel names, AIS/BAPLIE/TOS data, audit entries,
 *    constraint violations) is rendered exclusively via textContent / createElement
 *    and createElementNS — zero innerHTML sinks for untrusted input.
 */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  // In-memory auth session (never persisted to localStorage/sessionStorage)
  let authToken = null;
  let currentUser = null; // { username, role }
  let opsState = null;
  let selectedVesselId = null;
  let dragState = null;

  const VESSEL_COLORS = [
    "#1d4ed8",
    "#0f766e",
    "#b45309",
    "#7c3aed",
    "#be123c",
    "#0369a1",
    "#15803d",
    "#a16207",
    "#4338ca",
    "#0e7490",
    "#9333ea",
    "#c2410c",
  ];

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === "className") node.className = v;
        else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function colorForVessel(vesselId) {
    if (!opsState || !opsState.fleet) return VESSEL_COLORS[0];
    const idx = opsState.fleet.findIndex((v) => v.id === vesselId);
    return VESSEL_COLORS[(idx >= 0 ? idx : 0) % VESSEL_COLORS.length];
  }

  async function apiFetch(url, options) {
    const opts = options ? { ...options } : {};
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }
    opts.headers = headers;
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data };
  }

  function setStatusBanner(id, message, tone) {
    const box = document.getElementById(id);
    if (!box) return;
    box.textContent = message || "";
    box.className = `ops-feedback-banner ${tone || "neutral"}${message ? "" : " hidden"}`;
  }

  function hasRole(roles) {
    return Boolean(currentUser && roles.includes(currentUser.role));
  }

  function updateAuthUI() {
    const status = (opsState && opsState.auth_status) || {
      needs_first_run_setup: false,
      admin_source: "unclaimed",
      planner_accounts: [],
    };
    const claimBox = document.getElementById("ops-claim-admin-box");
    const loginBox = document.getElementById("ops-login-box");
    const sessionBox = document.getElementById("ops-session-box");
    const roleBadge = document.getElementById("ops-role-badge");
    const userLabel = document.getElementById("ops-user-label");
    const plannerMgmt = document.getElementById("ops-admin-controls");

    if (currentUser) {
      if (claimBox) claimBox.classList.add("hidden");
      if (loginBox) loginBox.classList.add("hidden");
      if (sessionBox) sessionBox.classList.remove("hidden");
      if (roleBadge) {
        roleBadge.textContent = currentUser.role.toUpperCase();
        roleBadge.className = `ops-role-pill role-${currentUser.role}`;
      }
      if (userLabel) userLabel.textContent = currentUser.username;
    } else {
      if (sessionBox) sessionBox.classList.add("hidden");
      if (status.needs_first_run_setup) {
        if (claimBox) claimBox.classList.remove("hidden");
        if (loginBox) loginBox.classList.remove("hidden");
      } else {
        if (claimBox) claimBox.classList.add("hidden");
        if (loginBox) loginBox.classList.remove("hidden");
      }
    }

    // Enable/disable privileged buttons cleanly while keeping viewer read-only transparency
    const canPlan = hasRole(["planner", "admin"]);
    const isAdmin = hasRole(["admin"]);

    document.querySelectorAll("[data-requires-role='planner']").forEach((btn) => {
      btn.disabled = !canPlan;
    });
    document.querySelectorAll("[data-requires-role='admin']").forEach((btn) => {
      btn.disabled = !isAdmin;
    });
    if (plannerMgmt) {
      plannerMgmt.classList.toggle("ops-locked-section", !isAdmin);
    }
  }

  function renderKpiAndHa() {
    if (!opsState) return;
    const ver = opsState.verification;
    const ha = opsState.ha_status;

    const rulesEl = document.getElementById("ops-kpi-rules");
    const rulesSub = document.getElementById("ops-kpi-rules-sub");
    if (rulesEl) {
      rulesEl.textContent = `${ver.passed_rules} / ${ver.total_rules} PASS`;
      rulesEl.className = `kpi-value ${ver.feasible ? "ops-text-ok" : "ops-text-err"}`;
    }
    if (rulesSub) {
      rulesSub.textContent = ver.feasible
        ? "Zero crane crossings, zero draft/tide/corner violations"
        : `${ver.violations.length} active violation(s) flagged`;
    }

    const objEl = document.getElementById("ops-kpi-obj");
    const objSub = document.getElementById("ops-kpi-obj-sub");
    if (objEl) objEl.textContent = String(ver.metrics.total_objective);
    if (objSub) {
      objSub.textContent = `Wait: ${ver.metrics.total_wait_hours}h · Offset: ${ver.metrics.total_offset_meters}m · Overtime: +${ver.metrics.union_overtime_penalty}`;
    }

    const haNodeEl = document.getElementById("ops-kpi-ha-node");
    const haSubEl = document.getElementById("ops-kpi-ha-sub");
    if (haNodeEl) haNodeEl.textContent = ha.active_node;
    if (haSubEl) {
      haSubEl.textContent = `Standby: ${ha.standby_node} · Failovers: ${ha.failover_count} · Breaker: ${ha.circuit_breaker_state}`;
    }

    const fleetEl = document.getElementById("ops-kpi-fleet");
    const fleetSub = document.getElementById("ops-kpi-fleet-sub");
    if (fleetEl) fleetEl.textContent = `${opsState.fleet.length} Vessels`;
    if (fleetSub) {
      fleetSub.textContent = `${opsState.config.num_cranes} Rail Cranes · ${opsState.config.crane_maintenance.length} Active Outages · ${opsState.runtime_ms}ms solve`;
    }

    // 13-Rule checklist grid
    const rulesList = document.getElementById("ops-rules-grid");
    if (rulesList) {
      clearNode(rulesList);
      for (const r of ver.rules) {
        const chip = el("div", {
          className: `ops-rule-item ${r.passed ? "pass" : "fail"}`,
        });
        chip.appendChild(el("span", { className: "ops-rule-num" }, `R${r.id}`));
        chip.appendChild(el("span", { className: "ops-rule-name" }, r.name));
        chip.appendChild(
          el("span", { className: "ops-rule-state" }, r.passed ? "OK" : "FAIL")
        );
        if (!r.passed && r.details) {
          chip.setAttribute("title", r.details);
        }
        rulesList.appendChild(chip);
      }
    }
  }

  /**
   * Renders the Interactive 2D Production Berth-Time Diagram:
   *  - 3 Water Depth Zones (12.0m Shallow / 14.5m Panamax / 17.0m ULCV Deep)
   *  - Discrete Mooring Bollards (B00..B48 every 25m)
   *  - Curved-Quay Knuckle Joint prohibited straddle zone (600m ± 15m)
   *  - Hourly Semi-Diurnal Tide Wave curve along the top strip
   *  - Interactive draggable / clickable vessel rectangles showing draft, UKC margin, and QC rail range
   */
  function renderProductionBerthSvg() {
    const container = document.getElementById("ops-berth-svg-container");
    if (!container || !opsState) return;
    clearNode(container);

    const cfg = opsState.config;
    const placements = opsState.placements;
    const tideCurve = opsState.tide_curve || [];

    const W = 1040;
    const H = 520;
    const margin = { top: 82, right: 24, bottom: 42, left: 78 };
    const plotW = W - margin.left - margin.right;
    const plotH = H - margin.top - margin.bottom;

    const maxHour = Math.min(cfg.horizon_hours, 40);
    const xOfHour = (h) => margin.left + (h / maxHour) * plotW;
    const yOfBerth = (m) => margin.top + plotH - (m / cfg.quay_length) * plotH;
    const hourOfX = (x) => Math.max(0, Math.min(maxHour - 1, Math.round(((x - margin.left) / plotW) * maxHour)));
    const berthOfY = (y) => {
      const raw = ((margin.top + plotH - y) / plotH) * cfg.quay_length;
      return Math.max(0, Math.min(cfg.quay_length, raw));
    };

    const svg = svgEl("svg", {
      viewBox: `0 0 ${W} ${H}`,
      class: "ops-berth-svg",
      role: "img",
      "aria-label": "Interactive 2D Production Berth Allocation, Depth Zones, Bollards, Curved Quay, and Tide Diagram",
      "data-testid": "ops-berth-svg",
    });

    // Diagonal hatch pattern for curved-quay prohibited knuckle joint
    const defs = svgEl("defs");
    const pat = svgEl("pattern", {
      id: "knuckle-hatch",
      width: "8",
      height: "8",
      patternUnits: "userSpaceOnUse",
      patternTransform: "rotate(45)",
    });
    pat.appendChild(svgEl("rect", { width: "8", height: "8", fill: "#fee2e2" }));
    pat.appendChild(svgEl("line", { x1: "0", y1: "0", x2: "0", y2: "8", stroke: "#ef4444", "stroke-width": "2" }));
    defs.appendChild(pat);
    svg.appendChild(defs);

    // Top Tide Wave Strip (y = 12..64)
    svg.appendChild(
      svgEl("rect", {
        x: margin.left,
        y: 12,
        width: plotW,
        height: 54,
        rx: 5,
        fill: "#f0f9ff",
        stroke: "#bae6fd",
      })
    );
    svg.appendChild(
      svgEl(
        "text",
        { x: margin.left + 8, y: 26, "font-size": "10", "font-weight": "700", fill: "#0369a1" },
        "TIDE WINDOW (+0.1m to +2.1m M2 Semi-Diurnal Tide · Mandatory UKC = 1.5m)"
      )
    );
    if (tideCurve.length > 1) {
      const pts = tideCurve
        .filter((pt) => pt.hour <= maxHour)
        .map((pt) => {
          const tx = xOfHour(pt.hour);
          const ty = 60 - (pt.tide_m / 2.4) * 28;
          return `${tx.toFixed(1)},${ty.toFixed(1)}`;
        })
        .join(" ");
      svg.appendChild(
        svgEl("polyline", {
          points: pts,
          fill: "none",
          stroke: "#0284c7",
          "stroke-width": "2.2",
        })
      );
    }

    // Shift shading bands across time axis (Night shift subtly tinted)
    for (let h = 0; h < maxHour; h++) {
      const m24 = h % 24;
      const isNight = m24 >= 22 || m24 < 6;
      const isSwing = m24 >= 14 && m24 < 22;
      if (isNight || isSwing) {
        svg.appendChild(
          svgEl("rect", {
            x: xOfHour(h),
            y: margin.top,
            width: xOfHour(h + 1) - xOfHour(h),
            height: plotH,
            fill: isNight ? "rgba(30, 41, 59, 0.06)" : "rgba(217, 119, 6, 0.03)",
          })
        );
      }
    }

    // Depth zone background bands along quay (y-axis)
    const zoneColors = {
      "ZONE-A": { fill: "#fefce8", label: "#854d0e" },
      "ZONE-B": { fill: "#eff6ff", label: "#1e40af" },
      "ZONE-C": { fill: "#ecfeff", label: "#155e75" },
    };
    for (const seg of cfg.depth_segments) {
      const yTop = yOfBerth(seg.end_m);
      const yBot = yOfBerth(seg.start_m);
      const zc = zoneColors[seg.id] || { fill: "#f8fafc", label: "#334155" };
      svg.appendChild(
        svgEl("rect", {
          x: margin.left,
          y: yTop,
          width: plotW,
          height: yBot - yTop,
          fill: zc.fill,
          "fill-opacity": "0.55",
          stroke: "#cbd5e1",
          "stroke-width": "0.8",
        })
      );
      svg.appendChild(
        svgEl(
          "text",
          {
            x: margin.left + plotW - 8,
            y: yTop + 14,
            "text-anchor": "end",
            "font-size": "10",
            "font-weight": "700",
            fill: zc.label,
          },
          `${seg.id}: ${seg.label} (${seg.depth_m.toFixed(1)}m CD)`
        )
      );
    }

    // Curved-Quay Prohibited Knuckle Joint band
    for (const joint of cfg.curved_quay_joints || []) {
      const yTop = yOfBerth(joint.pos_m + joint.buffer_m);
      const yBot = yOfBerth(joint.pos_m - joint.buffer_m);
      svg.appendChild(
        svgEl("rect", {
          x: margin.left,
          y: yTop,
          width: plotW,
          height: Math.max(8, yBot - yTop),
          fill: "url(#knuckle-hatch)",
          stroke: "#dc2626",
          "stroke-width": "1.2",
        })
      );
      svg.appendChild(
        svgEl(
          "text",
          {
            x: margin.left + 8,
            y: (yTop + yBot) / 2 + 3.5,
            "font-size": "9.5",
            "font-weight": "800",
            fill: "#991b1b",
          },
          `NO-STRADDLE ${joint.label} (${joint.pos_m}m ± ${joint.buffer_m}m)`
        )
      );
    }

    // Discrete Bollard Tick Marks & Horizontal Grid (every 100m labeled, 25m tick)
    for (let m = 0; m <= cfg.quay_length; m += cfg.bollard_spacing_m) {
      const y = yOfBerth(m);
      const isMajor = m % 100 === 0;
      svg.appendChild(
        svgEl("line", {
          x1: isMajor ? margin.left - 6 : margin.left - 3,
          y1: y,
          x2: margin.left,
          y2: y,
          stroke: isMajor ? "#334155" : "#94a3b8",
          "stroke-width": isMajor ? "1.3" : "0.8",
        })
      );
      if (isMajor) {
        const bIdx = Math.round(m / cfg.bollard_spacing_m);
        svg.appendChild(
          svgEl(
            "text",
            {
              x: margin.left - 10,
              y: y + 3.5,
              "text-anchor": "end",
              "font-size": "10",
              "font-family": "monospace",
              fill: "#334155",
            },
            `B${String(bIdx).padStart(2, "0")} ${m}m`
          )
        );
      }
    }

    // Vertical Time Grid (every 4 hours)
    for (let h = 0; h <= maxHour; h += 4) {
      const x = xOfHour(h);
      svg.appendChild(
        svgEl("line", {
          x1: x,
          y1: margin.top,
          x2: x,
          y2: margin.top + plotH,
          stroke: "#cbd5e1",
          "stroke-dasharray": "3,3",
          "stroke-width": "0.8",
        })
      );
      svg.appendChild(
        svgEl(
          "text",
          {
            x,
            y: margin.top + plotH + 18,
            "text-anchor": "middle",
            "font-size": "10",
            "font-family": "monospace",
            fill: "#334155",
          },
          `T+${h}h`
        )
      );
    }

    svg.appendChild(
      svgEl(
        "text",
        {
          x: margin.left + plotW / 2,
          y: H - 6,
          "text-anchor": "middle",
          "font-size": "11",
          "font-weight": "700",
          fill: "#334155",
        },
        "Planning Horizon (Hours) — Drag Any Unlocked Ship or Click to Override Berth / Time"
      )
    );

    // Outer plot border
    svg.appendChild(
      svgEl("rect", {
        x: margin.left,
        y: margin.top,
        width: plotW,
        height: plotH,
        fill: "none",
        stroke: "#475569",
        "stroke-width": "1.2",
      })
    );

    // Ghost preview rectangle during drag
    const ghostRect = svgEl("rect", {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rx: 4,
      fill: "rgba(37, 99, 235, 0.22)",
      stroke: "#1d4ed8",
      "stroke-width": "2",
      "stroke-dasharray": "5,3",
      visibility: "hidden",
    });
    svg.appendChild(ghostRect);

    // Vessel placement rectangles
    for (const p of placements) {
      const x1 = xOfHour(Math.min(maxHour, p.start_time));
      const x2 = xOfHour(Math.min(maxHour, p.end_time));
      const yTop = yOfBerth(p.berth_pos + p.length_m);
      const yBot = yOfBerth(p.berth_pos);
      const rw = Math.max(18, x2 - x1);
      const rh = Math.max(18, yBot - yTop);
      const isSelected = selectedVesselId === p.vessel_id;
      const fillCol = colorForVessel(p.vessel_id);

      const g = svgEl("g", {
        class: `ops-vessel-block${p.locked ? " locked" : ""}${isSelected ? " selected" : ""}`,
        "data-vessel-id": p.vessel_id,
        style: p.locked ? "cursor: pointer;" : "cursor: grab;",
      });

      const clipId = `clip-ops-${p.vessel_id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
      const cp = svgEl("clipPath", { id: clipId });
      cp.appendChild(svgEl("rect", { x: x1 + 2, y: yTop + 1, width: Math.max(12, rw - 4), height: Math.max(14, rh - 2), rx: 4 }));
      defs.appendChild(cp);

      g.appendChild(
        svgEl("rect", {
          x: x1,
          y: yTop,
          width: rw,
          height: rh,
          rx: 5,
          fill: fillCol,
          "fill-opacity": p.locked ? "0.94" : "0.86",
          stroke: isSelected ? "#facc15" : "#0f172a",
          "stroke-width": isSelected ? "3" : "1.3",
        })
      );

      const textGroup = svgEl("g", { "clip-path": `url(#${clipId})` });
      const titleLabel =
        rw < 115
          ? `${p.vessel_id}${p.locked ? " [L]" : ""}`
          : `${p.vessel_id} ${p.vessel_name.slice(0, 14)}${p.locked ? " [LOCK]" : ""}`;

      textGroup.appendChild(
        svgEl(
          "text",
          {
            x: x1 + 6,
            y: yTop + 14,
            "font-size": "10.5",
            "font-weight": "800",
            fill: "#ffffff",
          },
          titleLabel
        )
      );
      if (rh >= 32) {
        const subLabel =
          rw < 135
            ? `${p.bollard_start}-${p.bollard_end} · D:${p.draft_m}m`
            : `${p.bollard_start}-${p.bollard_end} · ${p.crane_range} · D:${p.draft_m}m`;
        textGroup.appendChild(
          svgEl(
            "text",
            {
              x: x1 + 6,
              y: yTop + 28,
              "font-size": "9.5",
              "font-family": "monospace",
              fill: "#e0f2fe",
            },
            subLabel
          )
        );
      }
      if (rh >= 46 && rw >= 110) {
        textGroup.appendChild(
          svgEl(
            "text",
            {
              x: x1 + 6,
              y: yTop + 42,
              "font-size": "9",
              "font-family": "monospace",
              fill: "#fef3c7",
            },
            `T+${p.start_time}..${p.end_time}h · UKC +${p.ukc_margin_m}m`
          )
        );
      }
      g.appendChild(textGroup);

      // Click to select + Drag-and-drop override support
      g.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        selectVesselForOverride(p.vessel_id);
        if (p.locked || !hasRole(["planner", "admin"])) return;
        const rect = svg.getBoundingClientRect();
        const scaleX = W / rect.width;
        const scaleY = H / rect.height;
        dragState = {
          vessel: p,
          origX: (ev.clientX - rect.left) * scaleX,
          origY: (ev.clientY - rect.top) * scaleY,
          rect,
          scaleX,
          scaleY,
          moved: false,
          nextBerth: p.berth_pos,
          nextStart: p.start_time,
        };
        ghostRect.setAttribute("x", String(x1));
        ghostRect.setAttribute("y", String(yTop));
        ghostRect.setAttribute("width", String(rw));
        ghostRect.setAttribute("height", String(rh));
      });

      svg.appendChild(g);
    }

    const onPointerMove = (ev) => {
      if (!dragState) return;
      const cx = (ev.clientX - dragState.rect.left) * dragState.scaleX;
      const cy = (ev.clientY - dragState.rect.top) * dragState.scaleY;
      if (Math.abs(cx - dragState.origX) > 4 || Math.abs(cy - dragState.origY) > 4) {
        dragState.moved = true;
      }
      if (!dragState.moved) return;
      const dx = cx - dragState.origX;
      const dy = cy - dragState.origY;
      const p = dragState.vessel;
      const origX1 = xOfHour(p.start_time);
      const origYBot = yOfBerth(p.berth_pos);
      const candidateStart = Math.max(p.arrival_time, hourOfX(origX1 + dx));
      const rawBerth = berthOfY(origYBot + dy);
      const maxB = cfg.quay_length - p.length_m;
      const snappedBerth = Math.max(
        0,
        Math.min(maxB, Math.round(rawBerth / cfg.bollard_spacing_m) * cfg.bollard_spacing_m)
      );
      dragState.nextBerth = snappedBerth;
      dragState.nextStart = candidateStart;

      const gx = xOfHour(candidateStart);
      const gy = yOfBerth(snappedBerth + p.length_m);
      ghostRect.setAttribute("x", String(gx));
      ghostRect.setAttribute("y", String(gy));
      ghostRect.setAttribute("visibility", "visible");

      const berthInput = document.getElementById("ops-override-berth");
      const startInput = document.getElementById("ops-override-start");
      if (berthInput) berthInput.value = String(snappedBerth);
      if (startInput) startInput.value = String(candidateStart);
    };

    const onPointerUp = async () => {
      if (!dragState) return;
      const finished = dragState;
      dragState = null;
      ghostRect.setAttribute("visibility", "hidden");
      if (finished.moved) {
        await previewOverride(finished.vessel.vessel_id, finished.nextBerth, finished.nextStart);
      }
    };

    svg.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp, { once: false });

    container.appendChild(svg);
  }

  /**
   * Renders the Non-Crossing Crane Rail Track Matrix (QC-01..QC-16 x Hours).
   * Visually proves spatial rail ordering (QC-01 bottom -> QC-16 top, zero crossing)
   * and clearly marks scheduled maintenance outage blocks in crimson.
   */
  function renderCraneRailMatrix() {
    const container = document.getElementById("ops-crane-rail-container");
    if (!container || !opsState) return;
    clearNode(container);

    const cfg = opsState.config;
    const hourly = opsState.verification.hourly_rail || [];
    const maxHours = Math.min(hourly.length, 32);

    const table = el("table", { className: "ops-rail-table", "data-testid": "ops-crane-rail-table" });
    const thead = el("thead");
    const headRow = el("tr");
    headRow.appendChild(el("th", {}, "Crane Rail"));
    for (let h = 0; h < maxHours; h++) {
      const hr = hourly[h];
      const th = el("th", { className: `shift-${(hr.shift_id || "DAY").toLowerCase()}` }, `H${h}`);
      th.setAttribute("title", `Hour ${h} (${hr.shift_id} shift, max ${hr.max_gangs} gangs, tide +${hr.tide_m}m)`);
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    // Render QC-16 down to QC-01 so top-to-bottom matches high-meter ULCV quay down to 0m feeder quay!
    for (let c = cfg.num_cranes; c >= 1; c--) {
      const tr = el("tr");
      tr.appendChild(
        el("td", { className: "ops-rail-label" }, `QC-${String(c).padStart(2, "0")}`)
      );
      for (let h = 0; h < maxHours; h++) {
        const hr = hourly[h];
        const isOffline = (hr.offline_cranes || []).includes(c);
        let ownerVid = null;
        for (const [vid, asgn] of Object.entries(hr.assignments || {})) {
          if (c >= asgn.c_start && c <= asgn.c_end) {
            ownerVid = vid;
            break;
          }
        }

        const td = el("td", { className: "ops-rail-cell" });
        if (isOffline) {
          td.classList.add("offline");
          td.textContent = "M";
          td.setAttribute("title", `QC-${String(c).padStart(2, "0")} OFFLINE Maintenance at Hour ${h}`);
        } else if (ownerVid) {
          td.style.backgroundColor = colorForVessel(ownerVid);
          td.style.color = "#ffffff";
          const shortTag = ownerVid.startsWith("V-")
            ? ownerVid.slice(2, 5)
            : ownerVid.split("-")[0].slice(0, 3);
          td.textContent = shortTag;
          td.setAttribute("title", `QC-${String(c).padStart(2, "0")} working ${ownerVid} at Hour ${h}`);
        } else {
          td.classList.add("idle");
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(table);
  }

  function renderFleetAndOverrideSelect() {
    if (!opsState) return;
    const select = document.getElementById("ops-override-vessel");
    if (select) {
      const prevVal = selectedVesselId || select.value;
      clearNode(select);
      for (const p of opsState.placements) {
        const opt = el(
          "option",
          { value: p.vessel_id },
          `${p.vessel_id} — ${p.vessel_name} (${p.vessel_class}, Draft ${p.draft_m}m${p.locked ? ", LOCKED" : ""})`
        );
        select.appendChild(opt);
      }
      if (prevVal && opsState.placements.some((p) => p.vessel_id === prevVal)) {
        select.value = prevVal;
      } else if (opsState.placements.length > 0) {
        selectedVesselId = opsState.placements[0].vessel_id;
        select.value = selectedVesselId;
      }
    }

    // Fleet table
    const tbody = document.getElementById("ops-fleet-tbody");
    if (tbody) {
      clearNode(tbody);
      for (const p of opsState.placements) {
        const tr = el("tr", {
          className: p.vessel_id === selectedVesselId ? "ops-row-selected" : "",
        });
        tr.appendChild(el("td", { className: "mono" }, p.vessel_id));
        tr.appendChild(el("td", {}, p.vessel_name));
        tr.appendChild(el("td", { className: "mono" }, `${p.length_m}m / ${p.draft_m}m`));
        tr.appendChild(el("td", { className: "mono" }, `${p.bollard_start}-${p.bollard_end} (${p.berth_pos}m)`));
        tr.appendChild(el("td", { className: "mono" }, `T+${p.start_time}h → T+${p.end_time}h`));
        tr.appendChild(el("td", { className: "mono" }, p.crane_range));
        tr.appendChild(el("td", { className: "mono" }, `+${p.ukc_margin_m}m`));
        tr.appendChild(el("td", { className: "mono" }, p.source));
        const actionTd = el("td");
        const pickBtn = el(
          "button",
          { type: "button", className: "secondary-btn ops-mini-btn" },
          "Select"
        );
        pickBtn.addEventListener("click", () => selectVesselForOverride(p.vessel_id));
        actionTd.appendChild(pickBtn);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      }
    }
  }

  function selectVesselForOverride(vesselId) {
    selectedVesselId = vesselId;
    if (!opsState) return;
    const p = opsState.placements.find((x) => x.vessel_id === vesselId);
    if (!p) return;

    const select = document.getElementById("ops-override-vessel");
    const berthInput = document.getElementById("ops-override-berth");
    const startInput = document.getElementById("ops-override-start");
    if (select) select.value = vesselId;
    if (berthInput) berthInput.value = String(p.berth_pos);
    if (startInput) startInput.value = String(p.start_time);

    renderProductionBerthSvg();
    renderFleetAndOverrideSelect();
  }

  function renderShiftsMaintenanceAndAudit() {
    if (!opsState) return;
    const cfg = opsState.config;

    // Shifts table
    const shiftBody = document.getElementById("ops-shifts-tbody");
    if (shiftBody) {
      clearNode(shiftBody);
      for (const s of cfg.shifts) {
        const tr = el("tr");
        tr.appendChild(el("td", { className: "mono" }, s.id));
        tr.appendChild(el("td", {}, s.name));
        tr.appendChild(el("td", { className: "mono" }, `${s.max_gangs} gangs`));
        tr.appendChild(el("td", { className: "mono" }, `${Math.round(s.productivity_factor * 100)}%`));
        tr.appendChild(el("td", { className: "mono" }, `${s.overtime_cost_per_crane_hour.toFixed(2)}×`));
        shiftBody.appendChild(tr);
      }
    }

    // Maintenance windows list
    const maintList = document.getElementById("ops-maint-list");
    if (maintList) {
      clearNode(maintList);
      if (!cfg.crane_maintenance.length) {
        maintList.appendChild(el("div", { className: "ops-empty-note" }, "No scheduled crane outages."));
      } else {
        for (const m of cfg.crane_maintenance) {
          const item = el("div", { className: "ops-maint-item" });
          item.appendChild(
            el(
              "span",
              { className: "mono" },
              `QC-${String(m.crane_id).padStart(2, "0")} [T+${m.start_hour}h..T+${m.end_hour}h] — ${m.reason}`
            )
          );
          const rmBtn = el(
            "button",
            {
              type: "button",
              className: "secondary-btn ops-mini-btn",
              "data-requires-role": "admin",
            },
            "Clear"
          );
          rmBtn.disabled = !hasRole(["admin"]);
          rmBtn.addEventListener("click", async () => {
            const res = await apiFetch("/api/ops/config", {
              method: "POST",
              body: JSON.stringify({ action: "remove_maintenance", id: m.id }),
            });
            if (res.ok && res.data.state) {
              opsState = res.data.state;
              renderAll();
              setStatusBanner("ops-config-feedback", `Cleared outage ${m.id} and re-optimized.`, "ok");
            } else {
              setStatusBanner("ops-config-feedback", res.data.error || "Failed to clear outage.", "err");
            }
          });
          item.appendChild(rmBtn);
          maintList.appendChild(item);
        }
      }
    }

    // Audit Log table
    const auditBody = document.getElementById("ops-audit-tbody");
    if (auditBody) {
      clearNode(auditBody);
      const logs = opsState.audit_logs || [];
      if (!logs.length) {
        const tr = el("tr");
        const td = el("td", { colspan: "6", className: "ops-empty-note" }, "No audit events recorded yet.");
        tr.appendChild(td);
        auditBody.appendChild(tr);
      } else {
        for (const log of logs.slice(0, 15)) {
          const tr = el("tr");
          tr.appendChild(el("td", { className: "mono" }, (log.timestamp || "").replace("T", " ").slice(0, 19)));
          tr.appendChild(el("td", { className: "mono" }, log.actor));
          tr.appendChild(el("td", { className: "mono" }, String(log.role || "").toUpperCase()));
          tr.appendChild(el("td", { className: "mono" }, log.action));
          tr.appendChild(el("td", {}, log.details));
          tr.appendChild(
            el(
              "td",
              { className: `mono ${log.verified ? "ops-text-ok" : "ops-text-err"}` },
              log.verified ? "PASS" : "BLOCKED"
            )
          );
          auditBody.appendChild(tr);
        }
      }
    }
  }

  function renderAll() {
    updateAuthUI();
    renderKpiAndHa();
    renderProductionBerthSvg();
    renderCraneRailMatrix();
    renderFleetAndOverrideSelect();
    renderShiftsMaintenanceAndAudit();
  }

  async function previewOverride(vesselId, berthPos, startTime) {
    if (!hasRole(["planner", "admin"])) {
      setStatusBanner("ops-override-feedback", "Sign in as Berth Planner or Terminal Admin to validate/commit overrides.", "warn");
      return;
    }
    const res = await apiFetch("/api/ops/override", {
      method: "POST",
      body: JSON.stringify({
        vessel_id: vesselId,
        berth_pos: Number(berthPos),
        start_time: Number(startTime),
        snap_bollard: true,
        dry_run: true,
      }),
    });
    if (!res.ok) {
      setStatusBanner("ops-override-feedback", res.data.error || "Preview failed.", "err");
      return;
    }
    if (res.data.accepted) {
      setStatusBanner(
        "ops-override-feedback",
        `LIVE CHECK PASS (13/13 rules): ${vesselId} -> ${res.data.snapped_berth_pos}m [T+${res.data.start_time}h..T+${res.data.end_time}h]. Click Commit Override to apply.`,
        "ok"
      );
    } else {
      const reason = (res.data.verification && res.data.verification.violations && res.data.verification.violations[0]) || "Constraint violation";
      setStatusBanner("ops-override-feedback", `LIVE CHECK BLOCKED: ${reason}`, "err");
    }
  }

  async function loadOpsState() {
    const res = await apiFetch("/api/ops/state");
    if (res.ok) {
      opsState = res.data;
      if (!selectedVesselId && opsState.placements && opsState.placements.length > 0) {
        selectedVesselId = opsState.placements[0].vessel_id;
      }
      const feedTextarea = document.getElementById("ops-feed-payload");
      const feedTypeSel = document.getElementById("ops-feed-type");
      if (feedTextarea && !feedTextarea.value && opsState.sample_feeds) {
        const key = (feedTypeSel && feedTypeSel.value) || "baplie";
        feedTextarea.value = opsState.sample_feeds[key] || opsState.sample_feeds.baplie || "";
      }
      renderAll();
      if (selectedVesselId) selectVesselForOverride(selectedVesselId);
    }
  }

  function wireEvents() {
    // 1. First-Run Admin Claim
    const claimForm = document.getElementById("ops-claim-admin-form");
    if (claimForm) {
      claimForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const pwInput = document.getElementById("ops-claim-password");
        const pw = pwInput ? pwInput.value : "";
        const res = await apiFetch("/api/auth/claim-admin", {
          method: "POST",
          body: JSON.stringify({ password: pw }),
        });
        if (res.ok && res.data.token) {
          authToken = res.data.token;
          currentUser = res.data.user;
          if (pwInput) pwInput.value = "";
          setStatusBanner("ops-auth-feedback", "Terminal Admin claimed and signed in (token held in memory).", "ok");
          await loadOpsState();
        } else {
          setStatusBanner("ops-auth-feedback", res.data.error || "Admin setup failed.", "err");
        }
      });
    }

    // 2. Role Sign-In
    const loginForm = document.getElementById("ops-login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const role = document.getElementById("ops-login-role").value;
        const username = document.getElementById("ops-login-user").value;
        const password = document.getElementById("ops-login-pass").value;
        const res = await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ role, username, password }),
        });
        if (res.ok && res.data.token) {
          authToken = res.data.token;
          currentUser = res.data.user;
          document.getElementById("ops-login-pass").value = "";
          setStatusBanner(
            "ops-auth-feedback",
            `Signed in as ${currentUser.username} (${currentUser.role.toUpperCase()}).`,
            "ok"
          );
          await loadOpsState();
        } else {
          setStatusBanner("ops-auth-feedback", res.data.error || "Sign-in failed.", "err");
        }
      });
    }

    // 3. Sign Out
    const logoutBtn = document.getElementById("ops-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        authToken = null;
        currentUser = null;
        setStatusBanner("ops-auth-feedback", "Signed out. Session token cleared from memory.", "neutral");
        renderAll();
      });
    }

    // 4. Optimize Button
    const optBtn = document.getElementById("ops-reoptimize-btn");
    if (optBtn) {
      optBtn.addEventListener("click", async () => {
        const res = await apiFetch("/api/ops/optimize", { method: "POST", body: "{}" });
        if (res.ok) {
          opsState = res.data;
          renderAll();
          setStatusBanner("ops-override-feedback", "Re-optimized live schedule against all 13 production rules.", "ok");
        } else {
          setStatusBanner("ops-override-feedback", res.data.error || "Optimization rejected.", "err");
        }
      });
    }

    // 5. Override Vessel Select, Dry-Run Check, and Commit
    const vesselSel = document.getElementById("ops-override-vessel");
    if (vesselSel) {
      vesselSel.addEventListener("change", () => selectVesselForOverride(vesselSel.value));
    }

    const dryRunBtn = document.getElementById("ops-override-check-btn");
    if (dryRunBtn) {
      dryRunBtn.addEventListener("click", async () => {
        const vid = document.getElementById("ops-override-vessel").value;
        const b = document.getElementById("ops-override-berth").value;
        const s = document.getElementById("ops-override-start").value;
        await previewOverride(vid, b, s);
      });
    }

    const commitBtn = document.getElementById("ops-override-commit-btn");
    if (commitBtn) {
      commitBtn.addEventListener("click", async () => {
        const vid = document.getElementById("ops-override-vessel").value;
        const b = Number(document.getElementById("ops-override-berth").value);
        const s = Number(document.getElementById("ops-override-start").value);
        const res = await apiFetch("/api/ops/override", {
          method: "POST",
          body: JSON.stringify({
            vessel_id: vid,
            berth_pos: b,
            start_time: s,
            snap_bollard: true,
            dry_run: false,
          }),
        });
        if (res.ok && res.data.state) {
          opsState = res.data.state;
          renderAll();
          setStatusBanner(
            "ops-override-feedback",
            `COMMITTED: ${vid} moved to ${b}m at T+${s}h (13/13 rules passed, audit logged).`,
            "ok"
          );
        } else {
          const reason =
            (res.data.verification && res.data.verification.violations && res.data.verification.violations[0]) ||
            res.data.error ||
            "Override blocked.";
          if (res.data.audit_logs && opsState) {
            opsState.audit_logs = res.data.audit_logs;
            renderShiftsMaintenanceAndAudit();
          }
          setStatusBanner("ops-override-feedback", `BLOCKED: ${reason}`, "err");
        }
      });
    }

    // 6. Live Port Data Feeds (AIS / EDIFACT BAPLIE / TOS)
    const feedTypeSel = document.getElementById("ops-feed-type");
    const feedTextarea = document.getElementById("ops-feed-payload");
    if (feedTypeSel && feedTextarea) {
      feedTypeSel.addEventListener("change", () => {
        if (!opsState || !opsState.sample_feeds) return;
        const sample = opsState.sample_feeds[feedTypeSel.value];
        if (sample) feedTextarea.value = sample;
      });
    }

    const ingestBtn = document.getElementById("ops-ingest-feed-btn");
    if (ingestBtn) {
      ingestBtn.addEventListener("click", async () => {
        const ft = document.getElementById("ops-feed-type").value;
        const payload = document.getElementById("ops-feed-payload").value;
        const res = await apiFetch("/api/ops/ingest-feed", {
          method: "POST",
          body: JSON.stringify({ feed_type: ft, payload }),
        });
        if (res.ok && res.data.state) {
          opsState = res.data.state;
          renderAll();
          setStatusBanner("ops-feed-feedback", res.data.parsed.summary, "ok");
        } else {
          setStatusBanner("ops-feed-feedback", res.data.error || "Feed ingestion failed.", "err");
        }
      });
    }

    const exportBtn = document.getElementById("ops-export-tos-btn");
    if (exportBtn) {
      exportBtn.addEventListener("click", async () => {
        const fmt = document.getElementById("ops-export-tos-format").value;
        const res = await apiFetch(`/api/ops/export-tos?format=${encodeURIComponent(fmt)}`);
        const pre = document.getElementById("ops-tos-export-output");
        if (res.ok && pre) {
          pre.textContent = JSON.stringify(res.data, null, 2);
          pre.classList.remove("hidden");
          setStatusBanner("ops-feed-feedback", `Exported verified 13/13 berth plan in ${fmt.toUpperCase()} TOS schema.`, "ok");
        } else {
          setStatusBanner("ops-feed-feedback", res.data.error || "TOS export failed.", "err");
        }
      });
    }

    // 7. Admin Ops: Maintenance Outage, HA Failover Drill, Reset, Planner Provisioning
    const maintForm = document.getElementById("ops-maint-form");
    if (maintForm) {
      maintForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const craneId = Number(document.getElementById("ops-maint-crane").value);
        const startH = Number(document.getElementById("ops-maint-start").value);
        const endH = Number(document.getElementById("ops-maint-end").value);
        const reason = document.getElementById("ops-maint-reason").value;
        const res = await apiFetch("/api/ops/config", {
          method: "POST",
          body: JSON.stringify({
            action: "add_maintenance",
            crane_id: craneId,
            start_hour: startH,
            end_hour: endH,
            reason,
          }),
        });
        if (res.ok && res.data.state) {
          opsState = res.data.state;
          renderAll();
          setStatusBanner("ops-config-feedback", `Added outage QC-${String(craneId).padStart(2, "0")} and re-solved rail assignments.`, "ok");
        } else {
          setStatusBanner("ops-config-feedback", res.data.error || "Failed to add maintenance window.", "err");
        }
      });
    }

    const failoverBtn = document.getElementById("ops-failover-drill-btn");
    if (failoverBtn) {
      failoverBtn.addEventListener("click", async () => {
        const res = await apiFetch("/api/ops/config", {
          method: "POST",
          body: JSON.stringify({ action: "failover_drill" }),
        });
        if (res.ok && res.data.state) {
          opsState = res.data.state;
          renderAll();
          setStatusBanner(
            "ops-config-feedback",
            `HA Failover Drill completed -> Active Node: ${opsState.ha_status.active_node}.`,
            "ok"
          );
        } else {
          setStatusBanner("ops-config-feedback", res.data.error || "Failover drill requires Terminal Admin role.", "err");
        }
      });
    }

    const resetBtn = document.getElementById("ops-reset-terminal-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        const res = await apiFetch("/api/ops/config", {
          method: "POST",
          body: JSON.stringify({ action: "reset_terminal" }),
        });
        if (res.ok && res.data.state) {
          opsState = res.data.state;
          renderAll();
          setStatusBanner("ops-config-feedback", "Terminal state restored to default 1,200m baseline.", "ok");
        } else {
          setStatusBanner("ops-config-feedback", res.data.error || "Reset failed.", "err");
        }
      });
    }

    const addPlannerForm = document.getElementById("ops-create-planner-form");
    if (addPlannerForm) {
      addPlannerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const u = document.getElementById("ops-new-planner-user").value;
        const p = document.getElementById("ops-new-planner-pass").value;
        const res = await apiFetch("/api/auth/users", {
          method: "POST",
          body: JSON.stringify({ username: u, password: p }),
        });
        if (res.ok) {
          document.getElementById("ops-new-planner-user").value = "";
          document.getElementById("ops-new-planner-pass").value = "";
          setStatusBanner("ops-config-feedback", `Created Berth Planner account '${res.data.username}'.`, "ok");
          await loadOpsState();
        } else {
          setStatusBanner("ops-config-feedback", res.data.error || "Failed to create planner.", "err");
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    wireEvents();
    loadOpsState();
  });
})();
