// C#: arrows come from the type names a file uses, within its usings, and only into projects its .csproj references.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const build = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "atlas", "build.mjs");
const project = (inner = "") => `<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup><RootNamespace>Shop</RootNamespace></PropertyGroup>\n  <ItemGroup>${inner}</ItemGroup>\n</Project>\n`;
const ref = (p) => `<ProjectReference Include="..\\${p}\\Shop.${p}.csproj" />`;

const repoFiles = {
  "Contracts/Shop.Contracts.csproj": project(),
  "Contracts/Order.cs": `namespace Shop.Orders;\n\n/// <summary>What an <see cref="Order"/> holds, before tax.</summary>\npublic sealed record Order(int Id);\n\npublic static class OrderExtensions\n{\n    public static int Total(this Order order) => order.Id;\n}\n`,
  "Core/Shop.Core.csproj": project(ref("Contracts") + `<InternalsVisibleTo Include="Shop.Tests" />`),
  "Core/Store.cs": `using Some.Library;\nnamespace Shop.Orders;\n\ninternal sealed class Store\n{\n    private sealed record Row(int Id);\n    Order? Find() => null; // Cart\n    string Label = "OrderRow";\n}\n`,
  "Core/obj/Generated.cs": "namespace Shop.Orders;\npublic class Generated { }\n",
  "Other/Shop.Other.csproj": project(),
  "Other/Order.cs": "namespace Shop.Orders\n{\n    public class Order { }\n}\n",
  "Web/Shop.Web.csproj": project(ref("Contracts") + ref("Core")),
  "Web/_Imports.razor": "@using Shop.Orders\n",
  "Web/Pages/Cart.razor": `<h1>Store hours</h1>\n<OrderRow Item="order" />\n@* Row *@\n@code {\n    Order order = new(1);\n    Store? hidden;\n    int Sum() => order.Total();\n}\n`,
  "Web/Pages/OrderRow.razor": "<tr></tr>\n",
  "Tests/Shop.Tests.csproj": project(ref("Core")),
  "Tests/Usings.cs": "global using Shop.Orders;\n",
  "Tests/StoreTests.cs": "namespace Shop.Tests;\n\npublic class StoreTests\n{\n    Store? store;\n}\n",
  "Web/Alias.cs": "using Basket = global::Shop.Orders.Order;\nnamespace Shop.Web;\n\npublic class Alias { Basket? basket; }\n",
};
// Visual Studio saves files with a byte-order mark, which sits in front of the first line's using or @using.
for (const f of ["Core/Store.cs", "Web/_Imports.razor"]) repoFiles[f] = "﻿" + repoFiles[f];

test("arrows follow usings and project references", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-cs-"));
  for (const [f, text] of Object.entries(repoFiles)) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); }
  const groups = ["Contracts", "Core", "Other", "Web", "Tests"].map((name) => ({ id: name.toLowerCase(), name, paths: [`${name}/**`] }));
  const outside = { id: "outside", kind: "outside", name: "Outside", children: [{ id: "lib", kind: "external", name: "Library", detect: { packages: ["Some.*"] } }] };
  fs.mkdirSync(path.join(repo, ".atlas"));
  fs.writeFileSync(path.join(repo, ".atlas", "model.json"), JSON.stringify({ name: "Shop", root: { id: "w", kind: "world", name: "Shop", children: [...groups, outside] } }));
  const out = path.join(repo, "out.html");
  const r = spawnSync(process.execPath, [build, path.join(repo, ".atlas", "model.json"), "--no-history", "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(fs.readFileSync(out, "utf8").match(/const DATA=(.*?)<\/script>/s)[1].trim().replace(/;$/, ""));
  fs.rmSync(repo, { recursive: true, force: true });

  assert.deepEqual(data.edges.map((e) => `${e.s.replace("f:", "")} > ${e.t.replace("f:", "")}`).sort(), [
    "Core/Store.cs > Contracts/Order.cs",
    "Core/Store.cs > lib",
    "Tests/StoreTests.cs > Core/Store.cs",
    "Web/Alias.cs > Contracts/Order.cs",
    "Web/Pages/Cart.razor > Contracts/Order.cs",
    "Web/Pages/Cart.razor > Web/Pages/OrderRow.razor",
  ]);
  const nodes = new Map(data.nodes.map((n) => [n.id, n]));
  assert.equal(nodes.has("f:Core/obj/Generated.cs"), false, "build output beside a project is not source");
  assert.equal(nodes.get("f:Contracts/Order.cs").summary, "What an Order holds, before tax.");
});
