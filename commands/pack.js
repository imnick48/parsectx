import fs from 'fs';
import path from 'path';
import { collectFiles, ensureOutputDir, formatBytes, getFileSize, OUTPUT_DIR } from '../lib/utils.js';
import { estimateTokens } from '../lib/tokenizer.js';
import { buildImportGraph } from '../lib/graph.js';
import { calculateScores } from '../lib/scorer.js';
import { formatOutput } from '../lib/formatter.js';
import { loadConfig } from '../lib/config.js';

export async function pack(args) {
  const cwd = process.cwd();
  const config = await loadConfig(cwd);

  let budget = config.budget || 128000;
  let format = config.format || 'xml';
  let focusFiles = [];
  let focusDepth = config.focusDepth || 2;
  let outputFile = null;
  let stdout = false;
  let summarizeThreshold = config.summarizeThreshold || 500;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--budget' || args[i] === '-b') {
      budget = parseInt(args[++i], 10);
    } else if (args[i] === '--format' || args[i] === '-f') {
      format = args[++i];
    } else if (args[i] === '--focus') {
      focusFiles.push(args[++i]);
    } else if (args[i] === '--depth' || args[i] === '-d') {
      focusDepth = parseInt(args[++i], 10);
    } else if (args[i] === '--output' || args[i] === '-o') {
      outputFile = args[++i];
    } else if (args[i] === '--stdout') {
      stdout = true;
    } else if (args[i] === '--summarize') {
      summarizeThreshold = parseInt(args[++i], 10);
    }
  }

  console.log(`⚙  Building intelligent context pack…`);
  console.log(`   Budget: ${budget.toLocaleString()} tokens`);
  console.log(`   Format: ${format}`);
  if (focusFiles.length > 0) {
    console.log(`   Focus:  ${focusFiles.join(', ')} (depth ${focusDepth})`);
  }

  const allFiles = [];
  for await (const relPath of collectFiles(cwd)) {
    allFiles.push(relPath);
  }
  console.log(`   Found ${allFiles.length} source files`);

  console.log(`   Analyzing dependencies…`);
  const graph = await buildImportGraph(allFiles, cwd);

  const absFocusFiles = focusFiles.map(f => {
    if (path.isAbsolute(f)) return path.relative(cwd, f).split(path.sep).join('/');
    return f;
  }).filter(f => allFiles.includes(f));

  const scores = await calculateScores(allFiles, graph, {
    cwd,
    focusFiles: absFocusFiles,
    focusDepth
  });

  const sortedFiles = [...allFiles].sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0));

  const packedFiles = [];
  const contents = new Map();
  let usedTokens = 0;
  let skippedLarge = 0;
  let summarizedCount = 0;
  const summarizedFiles = new Set();

  const metadataOverhead = estimateTokens(sortedFiles.join('\n')) + 1000;
  const availableBudget = Math.max(1000, budget - metadataOverhead);

  for (const relPath of sortedFiles) {
    const absPath = path.join(cwd, relPath);
    let content;
    try {
      content = await fs.promises.readFile(absPath, 'utf8');
    } catch { continue; }

    const fileTokens = estimateTokens(content);
    const isFocusFile = absFocusFiles.includes(relPath);

    if (fileTokens > summarizeThreshold && !isFocusFile) {
      const lines = content.split('\n');
      const previewLines = Math.min(40, Math.floor(lines.length * 0.15));
      const summaryLines = lines.slice(0, previewLines);
      if (lines.length > previewLines) {
        summaryLines.push('');
        summaryLines.push(`// ... [${lines.length - previewLines} lines truncated, ${fileTokens} tokens total]`);
      }
      content = summaryLines.join('\n');
      const summaryTokens = estimateTokens(content);
      summarizedCount++;
      summarizedFiles.add(relPath);

      if (usedTokens + summaryTokens > availableBudget) {
        skippedLarge++;
        continue;
      }
      usedTokens += summaryTokens;
    } else {
      if (usedTokens + fileTokens > availableBudget) {
        skippedLarge++;
        continue;
      }
      usedTokens += fileTokens;
    }

    packedFiles.push(relPath);
    contents.set(relPath, content);

    if (usedTokens >= availableBudget * 0.98) break;
  }

  const projectName = path.basename(cwd);
  const output = formatOutput(packedFiles, contents, format, { projectName });
  const outputTokens = estimateTokens(output);

  if (stdout) {
    console.log(output);
  } else {
    const outDir = await ensureOutputDir(cwd);
    const ext = format === 'flat' ? 'txt' : format === 'markdown' ? 'md' : format;
    const outPath = outputFile
      ? (path.isAbsolute(outputFile) ? outputFile : path.join(cwd, outputFile))
      : path.join(outDir, `pack.${ext}`);
    const tmpPath = outPath + '.tmp';

    await fs.promises.writeFile(tmpPath, output, 'utf8');
    await fs.promises.rename(tmpPath, outPath);

    const size = await getFileSize(outPath);
    console.log(`\n✅ Pack complete`);
    console.log(`   Files packed   : ${packedFiles.length} / ${allFiles.length}`);
    console.log(`   Summarized     : ${summarizedCount}`);
    console.log(`   Output tokens  : ${outputTokens.toLocaleString()} / ${budget.toLocaleString()}`);
    console.log(`   Budget used    : ${((outputTokens / budget) * 100).toFixed(1)}%`);
    if (skippedLarge > 0) console.log(`   Files skipped  : ${skippedLarge} (budget limit)`);
    console.log(`   Output size    : ${formatBytes(size)}`);
    console.log(`   → ${path.relative(cwd, outPath)}`);

    console.log(`\n   📊 Top files by relevance:`);
    for (let i = 0; i < Math.min(8, packedFiles.length); i++) {
      const f = packedFiles[i];
      const score = scores.get(f) || 0;
      const marker = absFocusFiles.includes(f) ? ' ⭐' : (summarizedFiles.has(f) ? ' ✂️' : '');
      console.log(`     ${(i+1).toString().padStart(2)}. ${f} (score: ${score.toFixed(3)})${marker}`);
    }
  }
}
