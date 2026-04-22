import fs from 'fs';
import path from 'path';
import {
  collectFiles,
  hashFile,
  writeFileBlock,
  ensureOutputDir,
  saveMeta,
  formatBytes,
  getFileSize,
} from '../lib/utils.js';

export async function build(args) {
  const cwd = process.cwd();
  const outDir = await ensureOutputDir(cwd);
  const buildPath = path.join(outDir, 'build.txt');
  const tmpPath = buildPath + '.tmp';

  const filesToAdd = [];
  let useCustomFiles = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-c' && i + 1 < args.length) {
      useCustomFiles = true;
      i++;
      while (i < args.length && !args[i].startsWith('-')) {
        filesToAdd.push(args[i]);
        i++;
      }
      i--;
    }
  }

  console.log('⚙  Scanning files…');
  const writeStream = fs.createWriteStream(tmpPath, { encoding: 'utf8' });
  const meta = {};
  let fileCount = 0;
  let skipped = 0;
  const startTime = Date.now();

  if (useCustomFiles && filesToAdd.length > 0) {
    console.log(`  Adding ${filesToAdd.length} specified file(s)…`);
    for (const relPath of filesToAdd) {
      const absPath = path.isAbsolute(relPath) ? relPath : path.join(cwd, relPath);
      const normalizedRelPath = path.relative(cwd, absPath).split(path.sep).join('/');
      try {
        await fs.promises.access(absPath, fs.constants.F_OK | fs.constants.R_OK);
      } catch (err) {
        console.error(`  ⚠  Cannot access file: ${relPath}`);
        skipped++;
        continue;
      }
      const hash = await hashFile(absPath);
      if (hash === null) {
        console.error(`  ⚠  Cannot hash file: ${relPath}`);
        skipped++;
        continue;
      }
      meta[normalizedRelPath] = hash;
      fileCount++;
      await writeFileBlock(writeStream, normalizedRelPath, absPath);
      if (fileCount % 50 === 0) {
        process.stdout.write(`\r  ${fileCount} files processed…`);
      }
    }
  } else {
    for await (const relPath of collectFiles(cwd)) {
      const absPath = path.join(cwd, relPath);
      const hash = await hashFile(absPath);
      if (hash === null) {
        skipped++;
        continue;
      }
      meta[relPath] = hash;
      fileCount++;
      await writeFileBlock(writeStream, relPath, absPath);
      if (fileCount % 50 === 0) {
        process.stdout.write(`\r  ${fileCount} files processed…`);
      }
    }
  }

  await new Promise((res, rej) => writeStream.end((err) => err ? rej(err) : res()));
  await fs.promises.rename(tmpPath, buildPath);
  await saveMeta(cwd, meta);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  const buildSize = await getFileSize(buildPath);
  process.stdout.write('\r');
  console.log(`✅ Build complete`);
  console.log(`   Files indexed : ${fileCount}`);
  if (skipped > 0) console.log(`   Files skipped : ${skipped}`);
  console.log(`   Output size   : ${formatBytes(buildSize)}`);
  console.log(`   Time elapsed  : ${elapsed}s`);
  console.log(`   → ${path.relative(cwd, buildPath)}`);
  console.log(`   → ${path.relative(cwd, path.join(outDir, 'meta.json'))}`);
}
