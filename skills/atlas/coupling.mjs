// Which boxes change together, from git history. Two boxes that keep changing in the same commit are the first
// place to check for a boundary drawn in the wrong spot.
//
// A box is the node `level` steps below the canvas (2 = the containers, the level the viewer groups by). Quiet boxes
// and anything in `exclude` are left out. A box counts for a commit only when `minLines` or more of its lines changed,
// so a one-line touch in a test says nothing. A commit that touches more than `maxBoxes` boxes is a sweep, not a
// signal, and is skipped. Pairs seen in fewer than `min` commits are not reported.
export function coupling(commits, nodes, { level = 2, minLines = 3, maxBoxes = 4, min = 3, exclude = [] } = {}) {
  const skip = new Set(exclude), cache = new Map();
  const boxOf = (id) => {
    if (cache.has(id)) return cache.get(id);
    let n = nodes.get(id);
    while (n && n.kind === "file") n = nodes.get(n.parent);
    const chain = [];
    for (; n; n = nodes.get(n.parent)) chain.unshift(n);
    const box = !chain.length || chain.some((x) => x.quiet || skip.has(x.id)) ? null : chain[Math.min(level, chain.length - 1)].id;
    cache.set(id, box);
    return box;
  };
  const boxes = {}, pairs = new Map();
  let counted = 0, single = 0, sweeps = 0;
  for (const c of commits) {
    const size = new Map();
    for (const f of c.files) { const b = boxOf(f.n); if (b) size.set(b, (size.get(b) || 0) + f.add + f.del); }
    const hit = [...size].filter(([, n]) => n >= minLines).map(([b]) => b).sort();
    if (!hit.length) continue;
    if (hit.length > maxBoxes) { sweeps++; continue; }
    counted++;
    if (hit.length === 1) single++;
    for (const [i, a] of hit.entries()) {
      const box = boxes[a] || (boxes[a] = { commits: 0, alone: 0 });
      box.commits++;
      if (hit.length === 1) box.alone++;
      for (const b of hit.slice(i + 1)) {
        const key = JSON.stringify([a, b]);
        if (!pairs.has(key)) pairs.set(key, []);
        pairs.get(key).push(c.sh);
      }
    }
  }
  const list = [...pairs].filter(([, sh]) => sh.length >= min).map(([key, sh]) => {
    const [a, b] = JSON.parse(key);
    // share of the quieter box's commits: 100 means it never changed without the other
    return { a, b, n: sh.length, share: Math.round((100 * sh.length) / Math.min(boxes[a].commits, boxes[b].commits)), sh };
  }).sort((x, y) => y.n - x.n || y.share - x.share);
  return { minLines, counted, single, sweeps, boxes, pairs: list };
}
