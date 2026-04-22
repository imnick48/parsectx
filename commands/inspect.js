import fs from 'fs';
import path from 'path';
import { collectFiles } from '../lib/utils.js';
import { buildImportGraph } from '../lib/graph.js';
import { calculateScores } from '../lib/scorer.js';
import { estimateTokens } from '../lib/tokenizer.js';

export async function inspect(args) {
  const cwd = process.cwd();
  const topN = args.includes('--top') ? parseInt(args[args.indexOf('--top') + 1], 10) || 20 : 20;
  const graphRoot = args.includes('--graph') ? args[args.indexOf('--graph') + 1] : null;

  console.log(`⚙  Analyzing codebase…`);

  const allFiles = [];
  for await (const relPath of collectFiles(cwd)) {
    allFiles.push(relPath);
  }

  console.log(`   Files found: ${allFiles.length}`);
  console.log(`   Building dependency graph…`);

  const graph = await buildImportGraph(allFiles, cwd);
  const scores = await calculateScores(allFiles, graph, { cwd });
  const sorted = [...allFiles].sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0));

  console.log(`\n📊 Top ${topN} Most Central Files (by PageRank + Recency)`);
  console.log(`   ${'Rank'.padEnd(6)} ${'Score'.padEnd(8)} ${'Tokens'.padEnd(8)} File`);
  console.log(`   ${'─'.repeat(60)}`);

  for (let i = 0; i < Math.min(topN, sorted.length); i++) {
    const f = sorted[i];
    const score = scores.get(f) || 0;
    const absPath = path.join(cwd, f);
    const content = await fs.promises.readFile(absPath, 'utf8').catch(() => '');
    const tokens = estimateTokens(content);
    const rank = (i + 1).toString().padStart(4);
    console.log(`   ${rank}  ${score.toFixed(3).padEnd(7)} ${tokens.toString().padStart(6)}  ${f}`);
  }

  if (graphRoot && graph.has(graphRoot)) {
    console.log(`\n🌳 Dependency Tree for ${graphRoot}`);
    printTree(graph, graphRoot, '', new Set());
  }

  const totalImports = Array.from(graph.values()).reduce((sum, d) => sum + d.imports.length, 0);
  const filesWithImports = Array.from(graph.values()).filter(d => d.imports.length > 0).length;

  console.log(`\n📈 Graph Statistics`);
  console.log(`   Total files:        ${allFiles.length}`);
  console.log(`   Files with imports: ${filesWithImports}`);
  console.log(`   Total import edges: ${totalImports}`);
  console.log(`   Avg imports/file:   ${(totalImports / allFiles.length).toFixed(2)}`);
}

function printTree(graph, node, prefix, visited) {
  if (visited.has(node)) {
    console.log(`${prefix}└─ ${node} [circular]`);
    return;
  }
  visited.add(node);
  const data = graph.get(node);
  if (!data) return;
  const imports = data.imports;
  for (let i = 0; i < imports.length; i++) {
    const isLast = i === imports.length - 1;
    const connector = isLast ? '└─' : '├─';
    console.log(`${prefix}${connector} ${imports[i]}`);
    if (graph.has(imports[i])) {
      const newPrefix = prefix + (isLast ? '   ' : '│  ');
      printTree(graph, imports[i], newPrefix, new Set(visited));
    }
  }
}
