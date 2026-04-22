import fs from 'fs';
import path from 'path';
import { loadMeta, formatBytes, getFileSize, OUTPUT_DIR } from '../lib/utils.js';
import { estimateTokens } from '../lib/tokenizer.js';

export async function stat(_args) {
  const cwd = process.cwd();
  const meta = await loadMeta(cwd);

  const fileCount = Object.keys(meta).length;
  if (fileCount === 0) {
    console.log('⚠  No snapshot found. Run `parsectx build` first.');
    return;
  }

  const buildPath = path.join(cwd, OUTPUT_DIR, 'build.txt');
  const changePath = path.join(cwd, OUTPUT_DIR, 'change.txt');
  const metaPath = path.join(cwd, OUTPUT_DIR, 'meta.json');

  const buildSize = await getFileSize(buildPath);
  const changeSize = await getFileSize(changePath);
  const metaSize = await getFileSize(metaPath);

  let totalTokens = 0;
  const fileTokens = [];
  for (const relPath of Object.keys(meta)) {
    const absPath = path.join(cwd, relPath);
    try {
      const content = await fs.promises.readFile(absPath, 'utf8');
      const tokens = estimateTokens(content);
      totalTokens += tokens;
      fileTokens.push([relPath, tokens]);
    } catch {
      fileTokens.push([relPath, 0]);
    }
  }

  const extMap = {};
  for (const relPath of Object.keys(meta)) {
    const ext = path.extname(relPath) || '(no ext)';
    extMap[ext] = (extMap[ext] || 0) + 1;
  }
  const topExts = Object.entries(extMap).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const dirMap = {};
  for (const relPath of Object.keys(meta)) {
    const parts = relPath.split('/');
    const top = parts.length > 1 ? parts[0] : '.';
    dirMap[top] = (dirMap[top] || 0) + 1;
  }
  const topDirs = Object.entries(dirMap).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const topTokens = fileTokens.sort((a, b) => b[1] - a[1]).slice(0, 8);

  console.log('\n📊 Snapshot Statistics\n');
  console.log(`  Total files indexed : ${fileCount}`);
  console.log(`  Total tokens        : ${totalTokens.toLocaleString()}`);
  console.log(`  build.txt size      : ${formatBytes(buildSize)}`);
  if (changeSize > 0) console.log(`  change.txt size     : ${formatBytes(changeSize)}`);
  console.log(`  meta.json size      : ${formatBytes(metaSize)}`);

  console.log('\n  Top file types:');
  for (const [ext, count] of topExts) {
    const bar = '█'.repeat(Math.ceil((count / fileCount) * 20));
    console.log(`    ${ext.padEnd(14)} ${String(count).padStart(5)}  ${bar}`);
  }

  console.log('\n  Top directories:');
  for (const [dir, count] of topDirs) {
    const bar = '█'.repeat(Math.ceil((count / fileCount) * 20));
    console.log(`    ${dir.padEnd(14)} ${String(count).padStart(5)}  ${bar}`);
  }

  console.log('\n  Largest files by tokens:');
  for (const [f, tokens] of topTokens) {
    console.log(`    ${f.padEnd(40)} ${tokens.toLocaleString().padStart(6)} tokens`);
  }

  console.log('');
}
