/**
 * Session 9 Interactive Controller:
 *   1. AST-Verified BAP Codebase Mindmap & Function Call-Graph Explorer
 *   2. Must-Know Proof-of-Work Terminologies (Defense Glossary)
 *
 * Uses strict DOM/SVG creation APIs (zero innerHTML) and reads pure data +
 * connectivity queries from `window.BAP_MINDMAP_DATA`.
 */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === "className") node.className = attrs[k];
        else if (k === "type" && tag === "button") node.type = attrs[k];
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

  function truncateLabel(str, maxChars) {
    if (!str || str.length <= maxChars) return str || "";
    return str.slice(0, maxChars - 1) + "\u2026";
  }

  function initMindmapWorkbench() {
    const data = window.BAP_MINDMAP_DATA;
    if (!data) return;

    const index = data.buildIndex();
    const stats = data.getSummaryStats();

    // State
    const state = {
      rootExpanded: true,
      expandedFiles: new Set(["file_solvers"]),
      selectedType: "function", // "root" | "file" | "function"
      selectedId: "solve_reevo_vrpagent_bap",
      provenanceFilter: "all",
      searchQuery: "",
      termCategory: "all",
      termQuery: "",
    };

    // Populate KPI Strip
    const kpiFiles = document.getElementById("mm-kpi-files");
    const kpiFuncs = document.getElementById("mm-kpi-funcs");
    const kpiFuncsSub = document.getElementById("mm-kpi-funcs-sub");
    const kpiEdges = document.getElementById("mm-kpi-edges");
    const kpiTerms = document.getElementById("mm-kpi-terms");
    if (kpiFiles) kpiFiles.textContent = String(stats.fileCount);
    if (kpiFuncs) kpiFuncs.textContent = String(stats.functionCount);
    if (kpiFuncsSub) {
      kpiFuncsSub.textContent = `${stats.reevoCount} ReEvo/VRPAgent · ${stats.paperCount} Paper · ${stats.auditCount} Exact/Audit`;
    }
    if (kpiEdges) kpiEdges.textContent = String(stats.totalEdges);
    if (kpiTerms) kpiTerms.textContent = String(stats.termCount);

    function getVisibleFunctionsByFile() {
      const matched = data.filterFunctions({
        provenance: state.provenanceFilter,
        query: state.searchQuery,
      });
      const map = {};
      data.FILES.forEach((f) => {
        map[f.id] = [];
      });
      matched.forEach((fn) => {
        if (map[fn.fileId]) map[fn.fileId].push(fn);
      });
      return { matched, map };
    }

    function renderQuickFileButtons(byFile) {
      const bar = document.getElementById("mm-file-quickbar");
      if (!bar) return;
      clearNode(bar);

      const rootBtn = el(
        "button",
        {
          type: "button",
          className:
            "mm-chip-btn" + (state.selectedType === "root" ? " active" : ""),
          "aria-expanded": state.rootExpanded ? "true" : "false",
        },
        state.rootExpanded ? "BAP Root (−)" : "BAP Root (+)"
      );
      rootBtn.addEventListener("click", () => {
        state.rootExpanded = !state.rootExpanded;
        state.selectedType = "root";
        state.selectedId = "bap_root";
        renderAllMindmapViews();
      });
      bar.appendChild(rootBtn);

      data.FILES.forEach((file) => {
        const count = (byFile[file.id] || []).length;
        const isOpen = state.rootExpanded && state.expandedFiles.has(file.id);
        const isSelected =
          state.selectedType === "file" && state.selectedId === file.id;
        const btn = el(
          "button",
          {
            type: "button",
            className:
              "mm-chip-btn" +
              (isSelected ? " active" : "") +
              (isOpen ? " expanded" : ""),
            "aria-expanded": isOpen ? "true" : "false",
            "data-file-id": file.id,
          },
          `${file.shortName} (${count})`
        );
        btn.addEventListener("click", () => {
          state.rootExpanded = true;
          if (state.expandedFiles.has(file.id) && state.selectedId === file.id) {
            state.expandedFiles.delete(file.id);
          } else {
            state.expandedFiles.add(file.id);
          }
          state.selectedType = "file";
          state.selectedId = file.id;
          renderAllMindmapViews();
        });
        bar.appendChild(btn);
      });
    }

    function renderMindmapSvg(byFile) {
      const svg = document.getElementById("mm-mindmap-svg");
      if (!svg) return;
      clearNode(svg);

      const W = 860;
      const rootX = 12;
      const rootW = 156;
      const rootH = 64;

      const fileX = 204;
      const fileW = 192;
      const fileH = 44;

      const fnX = 434;
      const fnW = 318;
      const fnH = 27;
      const fnGap = 5;
      const fileGap = 12;

      const filterActive =
        state.provenanceFilter !== "all" || state.searchQuery.trim().length > 0;

      // Determine active connectivity sets for highlighting
      let selectedCalleeIds = new Set();
      let selectedCallerIds = new Set();
      if (state.selectedType === "function") {
        const conn = data.getConnectivity(state.selectedId);
        conn.calls.forEach((c) => selectedCalleeIds.add(c.id));
        conn.calledBy.forEach((c) => selectedCallerIds.add(c.id));
      }

      // Compute layout blocks per file
      const fileLayouts = [];
      let cursorY = 28;

      const visibleFiles = state.rootExpanded
        ? data.FILES.filter((f) => !filterActive || (byFile[f.id] || []).length > 0)
        : [];

      visibleFiles.forEach((file) => {
        const funcs = byFile[file.id] || [];
        const isExpanded = filterActive || state.expandedFiles.has(file.id);
        const fnBlockH =
          isExpanded && funcs.length > 0
            ? funcs.length * fnH + (funcs.length - 1) * fnGap
            : 0;
        const blockH = Math.max(fileH, fnBlockH);
        const fileY = cursorY + (blockH - fileH) / 2;

        const fnPositions = [];
        if (isExpanded && funcs.length > 0) {
          let fy = cursorY + (blockH - fnBlockH) / 2;
          funcs.forEach((fn) => {
            fnPositions.push({ fn, x: fnX, y: fy, w: fnW, h: fnH });
            fy += fnH + fnGap;
          });
        }

        fileLayouts.push({
          file,
          funcs,
          isExpanded,
          x: fileX,
          y: fileY,
          w: fileW,
          h: fileH,
          fnPositions,
        });
        cursorY += blockH + fileGap;
      });

      const totalH = Math.max(360, cursorY + 22);
      // Keep BAP Root node visible near the upper viewport even when a large module is expanded
      const rootY = state.rootExpanded
        ? Math.min(148, Math.max(38, (totalH - rootH) / 2))
        : 146;

      svg.setAttribute("viewBox", `0 0 ${W} ${totalH}`);
      svg.setAttribute("height", String(totalH));

      // Defs for arrowheads
      const defs = svgEl("defs");
      const mCall = svgEl("marker", {
        id: "mm-arrow-call",
        viewBox: "0 0 10 10",
        refX: 8,
        refY: 5,
        markerWidth: 6,
        markerHeight: 6,
        orient: "auto",
      });
      mCall.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#047857" }));
      defs.appendChild(mCall);

      const mCaller = svgEl("marker", {
        id: "mm-arrow-caller",
        viewBox: "0 0 10 10",
        refX: 8,
        refY: 5,
        markerWidth: 6,
        markerHeight: 6,
        orient: "auto",
      });
      mCaller.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#1d4ed8" }));
      defs.appendChild(mCaller);
      svg.appendChild(defs);

      // Subtle background grid surface
      svg.appendChild(
        svgEl("rect", {
          x: 0,
          y: 0,
          width: W,
          height: totalH,
          fill: "#f8fafc",
          rx: 8,
        })
      );

      // Column headers
      svg.appendChild(
        svgEl(
          "text",
          { x: rootX + 4, y: 16, "font-size": 10.5, "font-weight": 700, fill: "#64748b" },
          "1. ROOT SYSTEM"
        )
      );
      svg.appendChild(
        svgEl(
          "text",
          { x: fileX + 4, y: 16, "font-size": 10.5, "font-weight": 700, fill: "#64748b" },
          "2. PYTHON MODULES (.py)"
        )
      );
      svg.appendChild(
        svgEl(
          "text",
          { x: fnX + 4, y: 16, "font-size": 10.5, "font-weight": 700, fill: "#64748b" },
          "3. FUNCTIONS & METHODS (CLICK FOR FORMULAS + CALL GRAPH)"
        )
      );

      const treeLayer = svgEl("g", { class: "mm-tree-layer" });
      const arcLayer = svgEl("g", { class: "mm-arc-layer" });
      const nodeLayer = svgEl("g", { class: "mm-node-layer" });
      svg.appendChild(treeLayer);
      svg.appendChild(arcLayer);
      svg.appendChild(nodeLayer);

      // Track rendered coordinates for connectivity arcs
      const fnCoords = {};
      const fileCoords = {};

      // Draw Root -> File edges & File -> Function edges
      const rootRightX = rootX + rootW;
      const rootMidY = rootY + rootH / 2;

      fileLayouts.forEach((fl) => {
        const fMidY = fl.y + fl.h / 2;
        fileCoords[fl.file.id] = {
          leftX: fl.x,
          rightX: fl.x + fl.w,
          midY: fMidY,
        };

        const c1x = rootRightX + 26;
        const c2x = fl.x - 26;
        treeLayer.appendChild(
          svgEl("path", {
            d: `M ${rootRightX} ${rootMidY} C ${c1x} ${rootMidY}, ${c2x} ${fMidY}, ${fl.x} ${fMidY}`,
            fill: "none",
            stroke: fl.isExpanded ? fl.file.accent : "#cbd5e1",
            "stroke-width": fl.isExpanded ? 2 : 1.5,
          })
        );

        fl.fnPositions.forEach((fp) => {
          const fnMidY = fp.y + fp.h / 2;
          fnCoords[fp.fn.id] = {
            leftX: fp.x,
            rightX: fp.x + fp.w,
            midY: fnMidY,
            fileId: fl.file.id,
          };
          const fc1x = fl.x + fl.w + 24;
          const fc2x = fp.x - 24;
          const isHighlight =
            state.selectedType === "function" &&
            (fp.fn.id === state.selectedId ||
              selectedCalleeIds.has(fp.fn.id) ||
              selectedCallerIds.has(fp.fn.id));
          treeLayer.appendChild(
            svgEl("path", {
              d: `M ${fl.x + fl.w} ${fMidY} C ${fc1x} ${fMidY}, ${fc2x} ${fnMidY}, ${fp.x} ${fnMidY}`,
              fill: "none",
              stroke: isHighlight ? fl.file.accent : "#cbd5e1",
              "stroke-width": isHighlight ? 2 : 1.25,
            })
          );
        });
      });

      // Draw Call-Connectivity Arcs on the right gutter when a function is selected
      if (state.selectedType === "function" && fnCoords[state.selectedId]) {
        const src = fnCoords[state.selectedId];
        const conn = data.getConnectivity(state.selectedId);

        let arcSlot = 0;
        const drawnTargets = new Set();

        // Outgoing: selected -> callees (emerald)
        conn.calls.forEach((callee) => {
          const tgtFn = fnCoords[callee.id];
          const tgtFile = fileCoords[callee.fileId];
          if (tgtFn) {
            const key = "out:" + callee.id;
            if (drawnTargets.has(key)) return;
            drawnTargets.add(key);
            arcSlot += 1;
            const bendX = Math.min(W - 14, src.rightX + 26 + (arcSlot % 5) * 18);
            arcLayer.appendChild(
              svgEl("path", {
                d: `M ${src.rightX} ${src.midY} C ${bendX} ${src.midY}, ${bendX} ${tgtFn.midY}, ${tgtFn.rightX + 2} ${tgtFn.midY}`,
                fill: "none",
                stroke: "#047857",
                "stroke-width": 1.9,
                "marker-end": "url(#mm-arrow-call)",
              })
            );
          } else if (tgtFile) {
            const key = "out-file:" + callee.fileId;
            if (drawnTargets.has(key)) return;
            drawnTargets.add(key);
            const bendX = Math.min(W - 12, src.rightX + 68);
            arcLayer.appendChild(
              svgEl("path", {
                d: `M ${src.rightX} ${src.midY} C ${bendX} ${src.midY}, ${bendX} ${tgtFile.midY}, ${tgtFile.rightX + 4} ${tgtFile.midY}`,
                fill: "none",
                stroke: "#047857",
                "stroke-width": 1.5,
                "stroke-dasharray": "4,3",
                "marker-end": "url(#mm-arrow-call)",
              })
            );
          }
        });

        // Incoming: callers -> selected (royal blue)
        conn.calledBy.forEach((caller) => {
          const srcFn = fnCoords[caller.id];
          const srcFile = fileCoords[caller.fileId];
          if (srcFn) {
            const key = "in:" + caller.id;
            if (drawnTargets.has(key)) return;
            drawnTargets.add(key);
            arcSlot += 1;
            const bendX = Math.min(W - 14, src.rightX + 34 + (arcSlot % 5) * 18);
            arcLayer.appendChild(
              svgEl("path", {
                d: `M ${srcFn.rightX} ${srcFn.midY} C ${bendX} ${srcFn.midY}, ${bendX} ${src.midY}, ${src.rightX + 2} ${src.midY}`,
                fill: "none",
                stroke: "#1d4ed8",
                "stroke-width": 1.8,
                "marker-end": "url(#mm-arrow-caller)",
              })
            );
          } else if (srcFile) {
            const key = "in-file:" + caller.fileId;
            if (drawnTargets.has(key)) return;
            drawnTargets.add(key);
            const bendX = Math.min(W - 12, src.rightX + 84);
            arcLayer.appendChild(
              svgEl("path", {
                d: `M ${srcFile.rightX + 4} ${srcFile.midY} C ${bendX} ${srcFile.midY}, ${bendX} ${src.midY}, ${src.rightX + 2} ${src.midY}`,
                fill: "none",
                stroke: "#1d4ed8",
                "stroke-width": 1.4,
                "stroke-dasharray": "4,3",
                "marker-end": "url(#mm-arrow-caller)",
              })
            );
          }
        });
      }

      // Render Root Node
      const rootG = svgEl("g", {
        class: "mm-svg-node",
        role: "button",
        tabindex: "0",
        "aria-label": state.rootExpanded
          ? "Collapse BAP Codebase root node"
          : "Expand BAP Codebase root node",
      });
      rootG.appendChild(
        svgEl("rect", {
          x: rootX,
          y: rootY,
          width: rootW,
          height: rootH,
          rx: 8,
          fill: "#0f172a",
          stroke: state.selectedType === "root" ? "#38bdf8" : "#1e293b",
          "stroke-width": state.selectedType === "root" ? 2.5 : 1.5,
        })
      );
      rootG.appendChild(
        svgEl(
          "text",
          {
            x: rootX + 14,
            y: rootY + 25,
            "font-size": 13,
            "font-weight": 800,
            fill: "#ffffff",
          },
          "BAP Codebase"
        )
      );
      rootG.appendChild(
        svgEl(
          "text",
          {
            x: rootX + 14,
            y: rootY + 44,
            "font-size": 10.5,
            fill: "#cbd5e1",
          },
          `${stats.fileCount} .py files · ${stats.functionCount} methods`
        )
      );
      rootG.appendChild(
        svgEl(
          "text",
          {
            x: rootX + rootW - 14,
            y: rootY + 26,
            "font-size": 14,
            "font-weight": 800,
            fill: "#93c5fd",
            "text-anchor": "end",
          },
          state.rootExpanded ? "−" : "+"
        )
      );
      const toggleRoot = () => {
        state.rootExpanded = !state.rootExpanded;
        state.selectedType = "root";
        state.selectedId = "bap_root";
        renderAllMindmapViews();
      };
      rootG.addEventListener("click", toggleRoot);
      rootG.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleRoot();
        }
      });
      nodeLayer.appendChild(rootG);

      // Render .py File Nodes + Expanded Function Nodes
      fileLayouts.forEach((fl) => {
        const isFileSelected =
          state.selectedType === "file" && state.selectedId === fl.file.id;
        const fg = svgEl("g", {
          class: "mm-svg-node",
          role: "button",
          tabindex: "0",
          "aria-label": `${fl.file.shortName}, ${fl.funcs.length} functions, ${fl.isExpanded ? "expanded" : "collapsed"}`,
        });
        fg.appendChild(
          svgEl("rect", {
            x: fl.x,
            y: fl.y,
            width: fl.w,
            height: fl.h,
            rx: 7,
            fill: isFileSelected ? "#eff6ff" : "#ffffff",
            stroke: isFileSelected || fl.isExpanded ? fl.file.accent : "#cbd5e1",
            "stroke-width": isFileSelected ? 2.4 : fl.isExpanded ? 1.8 : 1.2,
          })
        );
        fg.appendChild(
          svgEl(
            "text",
            {
              x: fl.x + 12,
              y: fl.y + 20,
              "font-size": 12,
              "font-weight": 800,
              "font-family": "var(--font-mono)",
              fill: "#0f172a",
            },
            fl.file.shortName
          )
        );
        fg.appendChild(
          svgEl(
            "text",
            {
              x: fl.x + 12,
              y: fl.y + 36,
              "font-size": 10,
              fill: "#475569",
            },
            `${fl.funcs.length} methods · ${truncateLabel(fl.file.role, 24)}`
          )
        );
        fg.appendChild(
          svgEl(
            "text",
            {
              x: fl.x + fl.w - 11,
              y: fl.y + 22,
              "font-size": 14,
              "font-weight": 800,
              fill: fl.file.accent,
              "text-anchor": "end",
            },
            fl.isExpanded ? "−" : "+"
          )
        );
        const onFileSelect = () => {
          if (state.expandedFiles.has(fl.file.id) && state.selectedId === fl.file.id) {
            state.expandedFiles.delete(fl.file.id);
          } else {
            state.expandedFiles.add(fl.file.id);
          }
          state.selectedType = "file";
          state.selectedId = fl.file.id;
          renderAllMindmapViews();
        };
        fg.addEventListener("click", onFileSelect);
        fg.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onFileSelect();
          }
        });
        nodeLayer.appendChild(fg);

        // Function child nodes
        fl.fnPositions.forEach((fp) => {
          const fn = fp.fn;
          const pMeta = data.PROVENANCE_META[fn.provenance];
          const isSelected =
            state.selectedType === "function" && state.selectedId === fn.id;
          const isCallee = selectedCalleeIds.has(fn.id);
          const isCaller = selectedCallerIds.has(fn.id);

          let fill = "#ffffff";
          let stroke = "#cbd5e1";
          let strokeW = 1.1;
          if (isSelected) {
            fill = pMeta.bg;
            stroke = pMeta.color;
            strokeW = 2.4;
          } else if (isCallee) {
            fill = "#ecfdf5";
            stroke = "#047857";
            strokeW = 1.8;
          } else if (isCaller) {
            fill = "#eff6ff";
            stroke = "#1d4ed8";
            strokeW = 1.8;
          }

          const fnG = svgEl("g", {
            class: "mm-svg-node",
            role: "button",
            tabindex: "0",
            "aria-label": `${fn.name} in ${fl.file.shortName}, ${pMeta.label}`,
          });
          fnG.appendChild(
            svgEl("rect", {
              x: fp.x,
              y: fp.y,
              width: fp.w,
              height: fp.h,
              rx: 6,
              fill,
              stroke,
              "stroke-width": strokeW,
            })
          );

          const tagPrefix =
            fn.provenance === "reevo"
              ? "OURS"
              : fn.provenance === "paper"
              ? "PAPER"
              : "AUDIT";

          fnG.appendChild(
            svgEl(
              "text",
              {
                x: fp.x + 9,
                y: fp.y + 17.5,
                "font-size": 10.8,
                "font-weight": isSelected ? 800 : 600,
                "font-family": "var(--font-mono)",
                fill: "#0f172a",
              },
              truncateLabel(`${fn.name}()`, 31)
            )
          );
          fnG.appendChild(
            svgEl(
              "text",
              {
                x: fp.x + fp.w - 9,
                y: fp.y + 17.5,
                "font-size": 9.2,
                "font-weight": 700,
                fill: pMeta.color,
                "text-anchor": "end",
              },
              `${tagPrefix} · ${fn.lines}`
            )
          );

          const onFnSelect = () => {
            state.selectedType = "function";
            state.selectedId = fn.id;
            renderAllMindmapViews();
          };
          fnG.addEventListener("click", onFnSelect);
          fnG.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onFnSelect();
            }
          });
          nodeLayer.appendChild(fnG);
        });
      });

      // Empty filter notice inside SVG if search matched 0 functions
      if (state.rootExpanded && fileLayouts.length === 0) {
        svg.appendChild(
          svgEl(
            "text",
            {
              x: 490,
              y: 185,
              "font-size": 13,
              "font-weight": 600,
              fill: "#64748b",
              "text-anchor": "middle",
            },
            "No functions match the active filter. Clear search or switch to All Functions."
          )
        );
      }
    }

    function jumpToFunction(funcId) {
      const fn = index.funcById[funcId];
      if (!fn) return;
      state.rootExpanded = true;
      state.provenanceFilter = "all";
      state.searchQuery = "";
      const searchInput = document.getElementById("mm-search-input");
      if (searchInput) searchInput.value = "";
      syncProvenanceButtons();
      state.expandedFiles.add(fn.fileId);
      state.selectedType = "function";
      state.selectedId = fn.id;
      renderAllMindmapViews();

      const mindmapAnchor = document.getElementById("mm-workbench-anchor");
      if (mindmapAnchor && typeof mindmapAnchor.scrollIntoView === "function") {
        mindmapAnchor.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    function renderInspector(byFile) {
      const panel = document.getElementById("mm-inspector-panel");
      if (!panel) return;
      clearNode(panel);

      if (state.selectedType === "root") {
        panel.appendChild(
          el("div", { className: "mm-meta-line" }, "Root Architecture · 7 Python Modules")
        );
        panel.appendChild(
          el("h3", { className: "mm-inspector-title" }, "BAP Codebase Overview")
        );
        panel.appendChild(
          el(
            "p",
            { className: "mm-inspector-copy" },
            "Click any .py file node on the mindmap (or in the quick bar) to expand its methods, inspect exact paper equations vs. our ReEvo-VRPAgent add-ons, and trace live function-to-function call connectivity."
          )
        );
        const list = el("div", { className: "mm-method-list" });
        data.FILES.forEach((file) => {
          const btn = el(
            "button",
            { type: "button", className: "mm-method-row-btn" },
            `${file.path} (${(byFile[file.id] || []).length} methods) — ${file.role}`
          );
          btn.addEventListener("click", () => {
            state.rootExpanded = true;
            state.expandedFiles.add(file.id);
            state.selectedType = "file";
            state.selectedId = file.id;
            renderAllMindmapViews();
          });
          list.appendChild(btn);
        });
        panel.appendChild(list);
        return;
      }

      if (state.selectedType === "file") {
        const file = index.fileById[state.selectedId];
        if (!file) return;
        const pMeta = data.PROVENANCE_META[file.provenance];
        const funcs = byFile[file.id] || [];

        panel.appendChild(
          el(
            "div",
            { className: "mm-meta-line" },
            `${file.path} · ${pMeta.label} · ${funcs.length} methods`
          )
        );
        panel.appendChild(el("h3", { className: "mm-inspector-title" }, file.shortName));
        panel.appendChild(el("p", { className: "mm-inspector-role" }, file.role));
        panel.appendChild(el("p", { className: "mm-inspector-copy" }, file.summary));

        const papersBlock = el("div", { className: "mm-detail-section" });
        papersBlock.appendChild(el("div", { className: "mm-detail-label" }, "Extracted / Referenced Sources"));
        papersBlock.appendChild(
          el("div", { className: "mm-detail-value" }, file.papers.join(" · "))
        );
        panel.appendChild(papersBlock);

        const methodsBlock = el("div", { className: "mm-detail-section" });
        methodsBlock.appendChild(
          el(
            "div",
            { className: "mm-detail-label" },
            `Methods Inside ${file.shortName} (Click any method to inspect formula & call links)`
          )
        );
        const list = el("div", { className: "mm-method-list" });
        funcs.forEach((fn) => {
          const tag =
            fn.provenance === "reevo"
              ? "ReEvo/VRPAgent (Ours)"
              : fn.provenance === "paper"
              ? "Paper-Extracted"
              : "Exact/Audit";
          const btn = el(
            "button",
            { type: "button", className: "mm-method-row-btn" },
            `${fn.name}() [${fn.lines}] · ${tag}`
          );
          btn.addEventListener("click", () => {
            state.selectedType = "function";
            state.selectedId = fn.id;
            renderAllMindmapViews();
          });
          list.appendChild(btn);
        });
        methodsBlock.appendChild(list);
        panel.appendChild(methodsBlock);
        return;
      }

      // Function Deep Explainability View
      const conn = data.getConnectivity(state.selectedId);
      if (!conn.func || !conn.file) return;
      const fn = conn.func;
      const file = conn.file;
      const pMeta = data.PROVENANCE_META[fn.provenance];

      panel.appendChild(
        el(
          "div",
          { className: "mm-meta-line" },
          `${file.path} · ${fn.lines} · ${pMeta.label}`
        )
      );
      panel.appendChild(
        el("h3", { className: "mm-inspector-title mono" }, `${fn.name}()`)
      );

      // Provenance / Paper vs ReEvo Source
      const srcBox = el("div", { className: "mm-detail-section" });
      srcBox.appendChild(
        el("div", { className: "mm-detail-label" }, "Origin (Paper Extracted vs. Proposed ReEvo Add-On)")
      );
      srcBox.appendChild(
        el("div", { className: "mm-source-callout " + fn.provenance }, fn.sourceLabel)
      );
      panel.appendChild(srcBox);

      // Mathematical Formula
      const formBox = el("div", { className: "mm-detail-section" });
      formBox.appendChild(el("div", { className: "mm-detail-label" }, "Mathematical Formula / Rule"));
      formBox.appendChild(el("pre", { className: "mm-formula-pre" }, fn.formula));
      panel.appendChild(formBox);

      // Why Needed
      const whyBox = el("div", { className: "mm-detail-section" });
      whyBox.appendChild(el("div", { className: "mm-detail-label" }, "Why This Function Is Needed"));
      whyBox.appendChild(el("p", { className: "mm-inspector-copy" }, fn.whyNeeded));
      panel.appendChild(whyBox);

      // How Extracted / Created
      const howBox = el("div", { className: "mm-detail-section" });
      howBox.appendChild(
        el("div", { className: "mm-detail-label" }, "How Extracted From Paper or Built via ReEvo")
      );
      howBox.appendChild(el("p", { className: "mm-inspector-copy" }, fn.howExtracted));
      panel.appendChild(howBox);

      // Live Connectivity: Outgoing Calls
      const callsBox = el("div", { className: "mm-detail-section" });
      callsBox.appendChild(
        el(
          "div",
          { className: "mm-detail-label" },
          `Calls (${conn.calls.length} downstream ${conn.calls.length === 1 ? "function" : "functions"})`
        )
      );
      if (conn.calls.length === 0) {
        callsBox.appendChild(
          el("div", { className: "mm-empty-note" }, "Leaf primitive — zero downstream BAP calls.")
        );
      } else {
        const wrap = el("div", { className: "mm-conn-list" });
        conn.calls.forEach((callee) => {
          const cf = index.fileById[callee.fileId];
          const btn = el(
            "button",
            { type: "button", className: "mm-conn-btn outgoing" },
            `\u2192 ${callee.name}() · ${cf ? cf.shortName : ""}`
          );
          btn.addEventListener("click", () => jumpToFunction(callee.id));
          wrap.appendChild(btn);
        });
        callsBox.appendChild(wrap);
      }
      panel.appendChild(callsBox);

      // Live Connectivity: Incoming Called By
      const callersBox = el("div", { className: "mm-detail-section" });
      callersBox.appendChild(
        el(
          "div",
          { className: "mm-detail-label" },
          `Called By (${conn.calledBy.length} upstream ${conn.calledBy.length === 1 ? "caller" : "callers"})`
        )
      );
      if (conn.calledBy.length === 0) {
        callersBox.appendChild(
          el("div", { className: "mm-empty-note" }, "Top-level CLI / API entrypoint.")
        );
      } else {
        const wrap = el("div", { className: "mm-conn-list" });
        conn.calledBy.forEach((caller) => {
          const cf = index.fileById[caller.fileId];
          const btn = el(
            "button",
            { type: "button", className: "mm-conn-btn incoming" },
            `\u2190 ${caller.name}() · ${cf ? cf.shortName : ""}`
          );
          btn.addEventListener("click", () => jumpToFunction(caller.id));
          wrap.appendChild(btn);
        });
        callersBox.appendChild(wrap);
      }
      panel.appendChild(callersBox);
    }

    function renderTerminologies() {
      const grid = document.getElementById("mm-terms-grid");
      const countEl = document.getElementById("mm-terms-count");
      if (!grid) return;
      clearNode(grid);

      const items = data.filterTerminologies({
        category: state.termCategory,
        query: state.termQuery,
      });

      if (countEl) {
        countEl.textContent = `Showing ${items.length} of ${data.TERMINOLOGIES.length} must-know defense terms`;
      }

      if (items.length === 0) {
        grid.appendChild(
          el(
            "div",
            { className: "mm-empty-state" },
            "No terminologies matched your search. Clear the filter to view all 28 proof-of-work terms."
          )
        );
        return;
      }

      const catLabels = {};
      data.TERMINOLOGY_CATEGORIES.forEach((c) => {
        catLabels[c.id] = c.label;
      });

      items.forEach((item) => {
        const linkedFn = index.funcById[item.linkedFunctionId];
        const linkedFile = linkedFn ? index.fileById[linkedFn.fileId] : null;

        const card = el("article", { className: "mm-term-card" });
        card.appendChild(
          el(
            "div",
            { className: "mm-meta-line" },
            `${catLabels[item.category] || item.category} · ${item.priority}${linkedFile ? " · " + linkedFile.shortName : ""}`
          )
        );
        card.appendChild(el("h3", { className: "mm-term-title" }, item.term));

        const meanRow = el("p", { className: "mm-term-meaning" });
        meanRow.appendChild(el("strong", null, "Plain Meaning: "));
        meanRow.appendChild(document.createTextNode(item.plainMeaning));
        card.appendChild(meanRow);

        const sayBox = el("div", { className: "mm-term-defense" });
        sayBox.appendChild(
          el("div", { className: "mm-term-defense-label" }, "Exact Defense Phrasing (Say to Prof / Scholar)")
        );
        sayBox.appendChild(el("p", { className: "mm-term-defense-quote" }, item.defenseSay));
        card.appendChild(sayBox);

        if (linkedFn) {
          const footer = el("div", { className: "mm-term-footer" });
          const locateBtn = el(
            "button",
            { type: "button", className: "secondary-btn mm-locate-btn" },
            `Locate ${linkedFn.name}() in Mindmap`
          );
          locateBtn.addEventListener("click", () => jumpToFunction(linkedFn.id));
          footer.appendChild(locateBtn);
          card.appendChild(footer);
        }

        grid.appendChild(card);
      });
    }

    function syncProvenanceButtons() {
      document.querySelectorAll("[data-mm-prov]").forEach((btn) => {
        const active = btn.getAttribute("data-mm-prov") === state.provenanceFilter;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function renderAllMindmapViews() {
      const { map } = getVisibleFunctionsByFile();
      renderQuickFileButtons(map);
      renderMindmapSvg(map);
      renderInspector(map);
    }

    // Bind Toolbar Controls
    document.querySelectorAll("[data-mm-prov]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.provenanceFilter = btn.getAttribute("data-mm-prov") || "all";
        state.rootExpanded = true;
        syncProvenanceButtons();
        renderAllMindmapViews();
      });
    });

    const searchInput = document.getElementById("mm-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value || "";
        state.rootExpanded = true;
        renderAllMindmapViews();
      });
    }

    const expandAllBtn = document.getElementById("mm-expand-all-btn");
    if (expandAllBtn) {
      expandAllBtn.addEventListener("click", () => {
        state.rootExpanded = true;
        data.FILES.forEach((f) => state.expandedFiles.add(f.id));
        renderAllMindmapViews();
      });
    }

    const collapseFilesBtn = document.getElementById("mm-collapse-files-btn");
    if (collapseFilesBtn) {
      collapseFilesBtn.addEventListener("click", () => {
        state.rootExpanded = true;
        state.expandedFiles.clear();
        state.selectedType = "root";
        state.selectedId = "bap_root";
        renderAllMindmapViews();
      });
    }

    const traceReevoBtn = document.getElementById("mm-trace-reevo-btn");
    if (traceReevoBtn) {
      traceReevoBtn.addEventListener("click", () => {
        state.rootExpanded = true;
        state.provenanceFilter = "all";
        state.searchQuery = "";
        if (searchInput) searchInput.value = "";
        syncProvenanceButtons();
        state.expandedFiles = new Set(["file_solvers", "file_model", "file_benchmark"]);
        state.selectedType = "function";
        state.selectedId = "solve_reevo_vrpagent_bap";
        renderAllMindmapViews();
      });
    }

    // Bind Terminology Filter Buttons & Search
    const catContainer = document.getElementById("mm-term-categories");
    if (catContainer) {
      clearNode(catContainer);
      data.TERMINOLOGY_CATEGORIES.forEach((cat) => {
        const btn = el(
          "button",
          {
            type: "button",
            className: "qa-pill" + (cat.id === state.termCategory ? " active" : ""),
            "data-mm-term-cat": cat.id,
          },
          cat.label
        );
        btn.addEventListener("click", () => {
          state.termCategory = cat.id;
          catContainer.querySelectorAll("[data-mm-term-cat]").forEach((b) => {
            b.classList.toggle("active", b.getAttribute("data-mm-term-cat") === cat.id);
          });
          renderTerminologies();
        });
        catContainer.appendChild(btn);
      });
    }

    const termSearch = document.getElementById("mm-term-search");
    if (termSearch) {
      termSearch.addEventListener("input", (e) => {
        state.termQuery = e.target.value || "";
        renderTerminologies();
      });
    }

    // Initial render
    renderAllMindmapViews();
    renderTerminologies();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMindmapWorkbench);
  } else {
    initMindmapWorkbench();
  }
})();
