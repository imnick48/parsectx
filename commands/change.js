import fs from 'fs';
import path from 'path';
import {
  collectFiles,
  hashFile,
  writeChangedBlock,
  ensureOutputDir,
  loadMeta,
  saveMeta,
  formatBytes,
  getFileSize,
  loadSnapshotLines,
} from '../lib/utils.js';

export async function change(_args) {
  const cwd = process.cwd();
  const outDir = await ensureOutputDir(cwd);
  const previousMeta = await loadMeta(cwd);
  const hasPrevious = Object.keys(previousMeta).length > 0;

  if (!hasPrevious) {
    console.error('⚠  No previous snapshot found. Run `parsectx build` first.');
    process.exit(1);
  }

  const oldSnapshotLines = await loadSnapshotLines(cwd);
  console.log('⚙  Scanning for changes…');

  const changePath = path.join(outDir, 'change.txt');
  const tmpPath = changePath + '.tmp';
  const writeStream = fs.createWriteStream(tmpPath, { encoding: 'utf8' });

  const newMeta = {};
  const changedFiles = [];
  const newFiles = [];
  let totalScanned = 0;
  const startTime = Date.now();

  for await (const relPath of collectFiles(cwd)) {
    const absPath = path.join(cwd, relPath);
    const hash = await hashFile(absPath);
    if (hash === null) continue;
    totalScanned++;
    newMeta[relPath] = hash;
    const prevHash = previousMeta[relPath];

    if (!prevHash) {
      newFiles.push(relPath);
      await writeChangedBlock(writeStream, relPath, absPath, []);
    } else if (prevHash !== hash) {
      changedFiles.push(relPath);
      const oldLines = oldSnapshotLines.get(relPath) || [];
      await writeChangedBlock(writeStream, relPath, absPath, oldLines);
    }

    if (totalScanned % 50 === 0) {
      process.stdout.write(`\r  ${totalScanned} files scanned…`);
    }
  }

  await new Promise((res, rej) => writeStream.end((err) => err ? rej(err) : res()));
  await fs.promises.rename(tmpPath, changePath);
  const deletedFiles = Object.keys(previousMeta).filter((f) => !newMeta[f]);
  await saveMeta(cwd, newMeta);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  const changeSize = await getFileSize(changePath);
  process.stdout.write('\r');
  const totalChanged = changedFiles.length + newFiles.length;

  if (totalChanged === 0 && deletedFiles.length === 0) {
    console.log('✅ No changes detected.');
  } else {
    console.log(`✅ Change detection complete`);
  }

  console.log(`   Files scanned  : ${totalScanned}`);
  if (newFiles.length > 0) {
    console.log(`   New files      : ${newFiles.length}`);
    for (const f of newFiles) console.log(`     + ${f}`);
  }
  if (changedFiles.length > 0) {
    console.log(`   Modified files : ${changedFiles.length}`);
    for (const f of changedFiles) console.log(`     ~ ${f}`);
  }
  if (deletedFiles.length > 0) {
    console.log(`   Deleted files  : ${deletedFiles.length}`);
    for (const f of deletedFiles) console.log(`     - ${f}`);
  }
  if (totalChanged > 0) {
    console.log(`   Output size    : ${formatBytes(changeSize)}`);
    console.log(`   Time elapsed   : ${elapsed}s`);
    console.log(`   → ${path.relative(cwd, changePath)}`);
  }
  console.log(`   → meta.json updated`);
}
