// Razor: each .razor file is a component (a type named for the file) and is read as the C# it becomes.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "atlas", "build.mjs");
const project = (root) => `<Project Sdk="Microsoft.NET.Sdk.Razor">\n  <PropertyGroup><RootNamespace>${root}</RootNamespace></PropertyGroup>\n</Project>\n`;

const repoFiles = {
  "Contracts/Shop.Contracts.csproj": project("Shop"),
  "Contracts/Order.cs": "namespace Shop.Orders;\n\npublic sealed record Order(int Id);\n\npublic sealed class Store { }\n",
  "Web/Shop.Web.csproj": project("Shop.Web"),
  // a byte-order mark sits in front of the first line, as Visual Studio saves it
  "Web/_Imports.razor": "\uFEFF@using Shop.Orders\r\n@using Shop.Web.Shared\r\n",
  "Web/Pages/Cart.razor": "@page \"/cart\"\n<h1>Store hours</h1>\n<OrderRow Item=\"order\" />\n<Icon />\n<Badge />\n<Panel />\n@* Gadget *@\n@code {\n    Order order = new(1);\n}\n",
  "Web/Pages/OrderRow.razor": "<tr></tr>\n",
  "Web/Shared/Icon.razor": "<i></i>\n",
  "Web/Shared/Badge.razor": "@namespace Shop.Web.Elsewhere\n<b></b>\n",
  "Web/Pages/Panel.razor": "<p></p>\n",
  "Web/Pages/Panel.razor.cs": "namespace Shop.Web.Pages;\n\npublic partial class Panel\n{\n    Order? last;\n}\n",
};

test("razor components link by name, and plain text in markup does not", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-razor-"));
  for (const [f, text] of Object.entries(repoFiles)) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); }
  const groups = ["Contracts", "Web"].map((name) => ({ id: name.toLowerCase(), name, paths: [`${name}/**`] }));
  fs.mkdirSync(path.join(repo, ".atlas"));
  fs.writeFileSync(path.join(repo, ".atlas", "model.json"), JSON.stringify({ name: "Shop", root: { id: "w", kind: "world", name: "Shop", children: groups } }));
  const out = path.join(repo, "out.html");
  const r = spawnSync(process.execPath, [build, path.join(repo, ".atlas", "model.json"), "--no-history", "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(fs.readFileSync(out, "utf8").match(/const DATA=(.*?)<\/script>/s)[1].trim().replace(/;$/, ""));
  fs.rmSync(repo, { recursive: true, force: true });

  assert.deepEqual(data.edges.map((e) => `${e.s.replace("f:", "")} > ${e.t.replace("f:", "")}`).sort(), [
    "Web/Pages/Cart.razor > Contracts/Order.cs",      // Order, through _Imports.razor's @using, behind a byte-order mark
    "Web/Pages/Cart.razor > Web/Pages/OrderRow.razor", // same folder, so same namespace
    "Web/Pages/Cart.razor > Web/Pages/Panel.razor",    // a partial type keeps every file it is written in,
    "Web/Pages/Cart.razor > Web/Pages/Panel.razor.cs", // the code-behind too
    "Web/Pages/Cart.razor > Web/Shared/Icon.razor",    // Shop.Web.Shared, from _Imports.razor
    // <Badge /> sits in Shop.Web.Elsewhere (its @namespace), which nothing imports: no arrow
  ]);
});
