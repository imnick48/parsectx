import fs from 'fs';
import path from 'path';
import { estimateTokens } from './tokenizer.js';

export async function calculateScores(files, graph, options = {}) {
  const { cwd, focusFiles = [], focusDepth = 2 } = options;
  const scores = new Map();
  const centrality = calculatePageRank(graph);
  const now = Date.now();
  const recency = new Map();
  for (const relPath of files) {
    const absPath = path.join(cwd, relPath);
    try {
      const stat = await fs.promises.stat(absPath);
      const ageDays = (now - stat.mtimeMs) / (1000 * 60 * 60 * 24);
      recency.set(relPath, Math.exp(-ageDays / 30));
    } catch {
      recency.set(relPath, 0.5);
    }
  }
  const proximity = calculateProximity(graph, focusFiles, focusDepth);
  for (const relPath of files) {
    const c = centrality.get(relPath) || 0;
    const r = recency.get(relPath) || 0;
    const p = proximity.get(relPath) || (focusFiles.length > 0 ? 0 : 0.5);
    const centralityWeight = 0.35;
    const recencyWeight = 0.25;
    const focusWeight = focusFiles.length > 0 ? 0.40 : 0.40;
    let score = (centralityWeight * c) + (recencyWeight * r) + (focusWeight * p);
    const absPath = path.join(cwd, relPath);
    let content;
    try {
      content = await fs.promises.readFile(absPath, 'utf8');
    } catch { continue; }
    const tokens = estimateTokens(content);
    if (tokens > 8000) {
      score *= 0.5;
    } else if (tokens > 4000) {
      score *= 0.7;
    } else if (tokens > 2000) {
      score *= 0.85;
    }
    const basename = path.basename(relPath);
    if (/^(index|main|app|server|cli)\./.test(basename)) {
      score *= 1.3;
    }
    if (/\.config\.|config\.json|package\.json|tsconfig|vite\.config/.test(relPath)) {
      score *= 1.15;
    }
    scores.set(relPath, score);
  }
  return scores;
}

function calculatePageRank(graph, iterations = 25, damping = 0.85) {
  const nodes = Array.from(graph.keys());
  const n = nodes.length;
  if (n === 0) return new Map();
  const pr = new Map(nodes.map(node => [node, 1 / n]));
  for (let i = 0; i < iterations; i++) {
    const newPr = new Map();
    for (const node of nodes) {
      let sum = 0;
      const data = graph.get(node);
      for (const neighbor of data.importedBy) {
        const neighborData = graph.get(neighbor);
        const outDegree = neighborData.imports.length || 1;
        sum += (pr.get(neighbor) || 0) / outDegree;
      }
      newPr.set(node, (1 - damping) / n + damping * sum);
    }
    for (const [k, v] of newPr) pr.set(k, v);
  }
  const maxVal = Math.max(...pr.values());
  if (maxVal > 0) {
    for (const [k, v] of pr) pr.set(k, v / maxVal);
  }
  return pr;
}

function calculateProximity(graph, focusFiles, maxDepth) {
  const proximity = new Map();
  if (focusFiles.length === 0) return proximity;
  const queue = [];
  const visited = new Set();
  for (const f of focusFiles) {
    if (graph.has(f)) {
      queue.push([f, 0]);
      visited.add(f);
    }
  }
  while (queue.length > 0) {
    const [file, depth] = queue.shift();
    proximity.set(file, Math.exp(-depth / 1.5));
    if (depth >= maxDepth) continue;
    const data = graph.get(file);
    if (!data) continue;
    const neighbors = [...data.imports, ...data.importedBy];
    for (const n of neighbors) {
      if (!visited.has(n)) {
        visited.add(n);
        queue.push([n, depth + 1]);
      }
    }
  }
  return proximity;
}
