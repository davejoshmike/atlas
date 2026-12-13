import { test } from "node:test";
import assert from "node:assert/strict";
import { coupling } from "../skills/atlas/coupling.mjs";

const node = (id, parent, extra = {}) => [id, { id, parent, kind: "group", ...extra }];
const nodes = new Map([
  node("w", null), node("shop", "w"),
  node("orders", "shop"), node("orders-code", "orders"), node("orders-tests", "orders"),
  node("billing", "shop"), node("billing-code", "billing"),
  node("shared", "shop", { quiet: true }), node("shared-code", "shared"),
  node("app", "shop"), node("app-code", "app"),
  ["f:src/order.js", { id: "f:src/order.js", parent: "orders-code", kind: "file" }],
]);
const commit = (sh, ...files) => ({ sh, files: files.map(([n, add, del = 0]) => ({ n, add, del })) });

test("counts boxes that change together, ignoring small touches, quiet and excluded boxes", () => {
  const got = coupling([
    commit("a", ["f:src/order.js", 10], ["billing-code", 5]),
    commit("b", ["orders-code", 4], ["billing-code", 2, 1], ["shared-code", 50], ["app-code", 50]),
    commit("c", ["orders-code", 2], ["orders-tests", 1], ["billing-code", 9]),
    commit("d", ["orders-code", 8], ["billing-code", 1]),
  ], nodes, { exclude: ["app"] });

  assert.deepEqual(got.boxes, { billing: { commits: 3, alone: 0 }, orders: { commits: 4, alone: 1 } });
  assert.deepEqual(got.pairs, [{ a: "billing", b: "orders", n: 3, share: 100, sh: ["a", "b", "c"] }]);
  assert.deepEqual([got.counted, got.single, got.sweeps], [4, 1, 0]);
});

test("skips a sweeping commit and reports no pair seen fewer than min times", () => {
  const got = coupling([
    commit("a", ["orders-code", 5], ["billing-code", 5], ["app-code", 5]),
    commit("b", ["orders-code", 5], ["billing-code", 5]),
  ], nodes, { maxBoxes: 2 });

  assert.deepEqual([got.counted, got.sweeps, got.pairs.length], [1, 1, 0]);
});
