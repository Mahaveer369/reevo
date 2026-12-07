import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mindmap = require("../static/bap_mindmap_data.js");

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

test("Every .py file and every function in BAP mindmap exists verbatim on disk", () => {
  const fileContents = new Map();

  for (const file of mindmap.FILES) {
    const absPath = path.join(ROOT_DIR, file.path);
    assert.ok(fs.existsSync(absPath), `Missing .py file referenced in mindmap: ${file.path}`);
    fileContents.set(file.id, fs.readFileSync(absPath, "utf-8"));
  }

  assert.equal(mindmap.FILES.length, 7);
  assert.ok(mindmap.FUNCTIONS.length >= 45, `Expected >=45 functions, got ${mindmap.FUNCTIONS.length}`);

  for (const fn of mindmap.FUNCTIONS) {
    const content = fileContents.get(fn.fileId);
    assert.ok(content, `Unknown fileId ${fn.fileId} on function ${fn.name}`);
    const defPattern = new RegExp(`^def\\s+${fn.name}\\s*\\(`, "m");
    assert.match(
      content,
      defPattern,
      `Function def ${fn.name}() not found in file ${fn.fileId}`
    );
    assert.ok(fn.formula && fn.formula.length > 5, `Missing formula for ${fn.name}`);
    assert.ok(fn.whyNeeded && fn.whyNeeded.length > 10, `Missing whyNeeded for ${fn.name}`);
    assert.ok(fn.sourceLabel && fn.sourceLabel.length > 5, `Missing sourceLabel for ${fn.name}`);
  }
});

test("All call-graph edges resolve to valid functions and bidirectional callers match", () => {
  const idx = mindmap.buildIndex();

  for (const fn of mindmap.FUNCTIONS) {
    for (const calleeId of fn.calls) {
      assert.ok(
        idx.funcById[calleeId],
        `Broken call edge: ${fn.id} -> ${calleeId} does not exist`
      );
      assert.ok(
        idx.callersByFunc[calleeId].includes(fn.id),
        `Reverse caller index missing ${fn.id} on ${calleeId}`
      );
    }
  }

  // Verify ReEvo flagship connectivity specifically
  const reevoConn = mindmap.getConnectivity("solve_reevo_vrpagent_bap");
  assert.equal(reevoConn.func.provenance, "reevo");
  const calleeIds = reevoConn.calls.map((c) => c.id);
  assert.ok(calleeIds.includes("reevo_spatiotemporal_insertion_scorer"));
  assert.ok(calleeIds.includes("reevo_priority_key"));
  assert.ok(calleeIds.includes("_alns_destroy_and_repair"));
  assert.ok(calleeIds.includes("_branch_and_bound_window_polish"));

  const callerIds = reevoConn.calledBy.map((c) => c.id);
  assert.ok(callerIds.includes("run_bap_benchmarks"));
  assert.ok(callerIds.includes("compare_rolling_horizon_strategies"));
  assert.ok(callerIds.includes("evaluate_custom_bap_heuristic"));
});

test("Provenance filtering and search work accurately across functions", () => {
  const reevoOnly = mindmap.filterFunctions({ provenance: "reevo" });
  assert.ok(reevoOnly.length >= 4);
  assert.ok(reevoOnly.every((f) => f.provenance === "reevo"));

  const leeHits = mindmap.filterFunctions({ query: "Lee" });
  assert.ok(leeHits.some((f) => f.id === "solve_cbap_with_gurobi"));
  assert.ok(leeHits.some((f) => f.id === "generate_candidate_berth_positions"));
  assert.ok(leeHits.some((f) => f.id === "solve_grasp_lee2010"));

  const stats = mindmap.getSummaryStats();
  assert.equal(stats.fileCount, 7);
  assert.equal(stats.reevoCount + stats.paperCount + stats.auditCount, stats.functionCount);
  assert.ok(stats.totalEdges >= 50);
});

test("All Proof-of-Work terminologies have complete defense copy and valid mindmap links", () => {
  const idx = mindmap.buildIndex();
  assert.ok(mindmap.TERMINOLOGIES.length >= 25);

  for (const t of mindmap.TERMINOLOGIES) {
    assert.ok(t.term.length > 2);
    assert.ok(t.plainMeaning.length > 15);
    assert.ok(t.defenseSay.length > 20);
    assert.ok(
      idx.funcById[t.linkedFunctionId],
      `Terminology ${t.id} links to unknown function ${t.linkedFunctionId}`
    );
  }

  const mathTerms = mindmap.filterTerminologies({ category: "math", query: "Big-M" });
  assert.equal(mathTerms.length, 1);
  assert.equal(mathTerms[0].id, "term_rpf_bigm");
});
