// History follows renames: a commit made before a file moved is placed, and listed, under the name the file has now.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "atlas", "build.mjs");
const lines = (tag) => Array.from({ length: 20 }, (_, i) => `export const ${tag}${i} = ${i};`).join("\n") + "\n";

test("changes made before a rename land on the file's current box", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-renames-"));
  const git = (...a) => {
    const r = spawnSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.com", ...a], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  const write = (f, text) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); };
  const commit = (s) => { git("add", "-A"); git("commit", "-qm", s); };

  git("init", "-q");
  write("old/thing.js", lines("a")); commit("add");
  write("old/thing.js", lines("a") + "export const extra = 1;\n"); commit("edit");
  fs.mkdirSync(path.join(repo, "new")); git("mv", "old/thing.js", "new/thing.js"); commit("move");
  write("old/thing.js", lines("b")); commit("unrelated file takes the old name");

  write(".atlas/model.json", JSON.stringify({ name: "Moves", root: { id: "w", kind: "world", name: "Moves", children: [{ id: "app", name: "App", paths: ["new/**"] }] } }));
  const out = path.join(repo, "out.html");
  const r = spawnSync(process.execPath, [build, path.join(repo, ".atlas", "model.json"), "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(fs.readFileSync(out, "utf8").match(/const DATA=(.*?)<\/script>/s)[1].trim().replace(/;$/, ""));
  const diffs = JSON.parse(fs.readFileSync(path.join(repo, "diffs.json"), "utf8"));
  fs.rmSync(repo, { recursive: true, force: true });

  const [add, edit, move, reuse] = data.history.commits;
  for (const c of [add, edit]) {
    assert.deepEqual(c.files.map((f) => [f.p, f.n, f.was]), [["new/thing.js", "f:new/thing.js", "old/thing.js"]], c.s);
    assert.match(diffs[c.h]["new/thing.js"], /old\/thing\.js/, `${c.s}: diff is stored under the current name`);
  }
  assert.equal(move.files[0].from, "old/thing.js");
  assert.equal(move.files[0].was, undefined);
  assert.deepEqual([reuse.files.length, reuse.out], [0, 1], "a new file under an old name is not the moved one");
});
