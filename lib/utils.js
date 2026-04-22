import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { pipeline } from 'stream/promises';
import readline from 'readline';

export const EXCLUDED_DIRS = new Set(['node_modules', 'venv', '.git', 'parsectx', '.parsectx']);
export const OUTPUT_DIR = 'parsectx';

export function isBinaryBuffer(buffer) {
  const checkLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < checkLen; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

export async function* collectFiles(dir, base) {
  base = base ?? dir;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(base, fullPath).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      yield* collectFiles(fullPath, base);
    } else if (entry.isFile()) {
      let fd;
      try {
        fd = await fs.promises.open(fullPath, 'r');
        const buf = Buffer.alloc(8192);
        const { bytesRead } = await fd.read(buf, 0, 8192, 0);
        if (bytesRead > 0 && isBinaryBuffer(buf.subarray(0, bytesRead))) {
          continue;
        }
      } catch {
        continue;
      } finally {
        if (fd) await fd.close().catch(() => {});
      }
      yield relPath;
    }
  }
}

export async function loadSnapshotLines(cwd) {
  const files = new Map();
  async function parseFile(filePath) {
    try {
      await fs.promises.access(filePath);
    } catch { return; }
    const rl = readline.createInterface({
      input: fs.createReadStream(filePath, { encoding: 'utf8' }),
      crlfDelay: Infinity
    });
    let currentFile = null;
    for await (const line of rl) {
      if ((line.startsWith('./') || line.startsWith('/')) && !line.match(/^\d+ /)) {
        let normalized = line.trim();
        if (normalized.startsWith('./')) normalized = normalized.slice(2);
        else if (normalized.startsWith('/')) normalized = normalized.slice(1);
        currentFile = normalized;
        files.set(currentFile, []);
        continue;
      }
      const match = line.match(/^(\d+) (.*)$/);
      if (match && currentFile) {
        files.get(currentFile).push(match[2]);
      }
    }
  }
  await parseFile(path.join(cwd, OUTPUT_DIR, 'build.txt'));
  await parseFile(path.join(cwd, OUTPUT_DIR, 'change.txt'));
  return files;
}

export function getChangedLineNumbers(oldLines, newLines) {
  const changed = new Set();
  const N = oldLines.length;
  const M = newLines.length;
  const MAX = N + M;
  if (MAX === 0) return changed;
  const v = new Int32Array(2 * MAX + 1);
  const trace = [];
  for (let D = 0; D <= MAX; D++) {
    if (D > 3000) {
      for(let i = 0; i < M; i++) changed.add(i);
      return changed;
    }
    const row = new Int32Array(2 * D + 1);
    for (let k = -D; k <= D; k += 2) {
      const idx = k + MAX;
      let x;
      if (k === -D || (k !== D && v[idx - 1] < v[idx + 1])) {
        x = v[idx + 1];
      } else {
        x = v[idx - 1] + 1;
      }
      let y = x - k;
      while (x < N && y < M && oldLines[x] === newLines[y]) {
        x++; y++;
      }
      v[idx] = x;
      row[k + D] = x;
      if (x >= N && y >= M) {
        let currX = N;
        let currY = M;
        for (let d = D; d > 0; d--) {
          const rTrace = trace[d - 1];
          const kTrace = currX - currY;
          let prevK;
          if (kTrace === -d || (kTrace !== d && rTrace[kTrace - 1 + d - 1] < rTrace[kTrace + 1 + d - 1])) {
            prevK = kTrace + 1;
          } else {
            prevK = kTrace - 1;
          }
          const prevX = rTrace[prevK + d - 1];
          const prevY = prevX - prevK;
          const isInsertion = (prevK === kTrace + 1);
          while (currX > prevX || currY > prevY) {
            if (currX > prevX && currY > prevY && oldLines[currX - 1] === newLines[currY - 1]) {
              currX--; currY--;
            } else {
              if (isInsertion) {
                currY--;
                changed.add(currY);
              } else {
                currX--;
              }
              break;
            }
          }
        }
        return changed;
      }
    }
    trace.push(row);
  }
  return changed;
}

export async function writeChangedBlock(writeStream, relPath, absPath, oldLines) {
  try {
    const newContent = await fs.promises.readFile(absPath, 'utf8');
    const lines = newContent.split('\n');
    if (lines.length > 0 && lines[lines.length - 1] === '') {
      lines.pop();
    }
    const changedIndices = getChangedLineNumbers(oldLines, lines);
    if (changedIndices.size > 0) {
      const displayPath = relPath.startsWith('/') ? relPath : `/${relPath}`;
      await new Promise((resolve, reject) => {
        writeStream.write(`${displayPath}\n`, err => err ? reject(err) : resolve());
      });
      const sortedIndices = Array.from(changedIndices).sort((a, b) => a - b);
      for (const i of sortedIndices) {
        if (!writeStream.write(`${i + 1} ${lines[i]}\n`)) {
          await new Promise(r => writeStream.once('drain', r));
        }
      }
      await new Promise((resolve, reject) => {
        writeStream.write('\n', err => err ? reject(err) : resolve());
      });
    }
  } catch (err) {
    // Skip gracefully
  }
}

export async function hashFile(filePath) {
  try {
    const hash = createHash('sha256');
    const stream = fs.createReadStream(filePath);
    await pipeline(stream, async function* (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    }, async function* (source) {
      for await (const _ of source) { /* drain */ }
    });
    return hash.digest('hex');
  } catch {
    return null;
  }
}

export async function writeFileBlock(writeStream, relPath, absPath) {
  return new Promise((resolve, reject) => {
    writeStream.write(`./${relPath}\n`, (err) => {
      if (err) return reject(err);
    });
    const readStream = fs.createReadStream(absPath, { encoding: 'utf8' });
    let lineNum = 1;
    let remainder = '';
    readStream.on('data', (chunk) => {
      const data = remainder + chunk;
      const lines = data.split('\n');
      remainder = lines.pop();
      for (const line of lines) {
        if (!writeStream.write(`${lineNum} ${line}\n`)) {
          readStream.pause();
          writeStream.once('drain', () => readStream.resume());
        }
        lineNum++;
      }
    });
    readStream.on('end', () => {
      if (remainder.length > 0) {
        writeStream.write(`${lineNum} ${remainder}\n`);
      }
      writeStream.write('\n', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    readStream.on('error', (err) => {
      writeStream.write('\n', () => resolve());
    });
  });
}

export async function ensureOutputDir(cwd) {
  const outDir = path.join(cwd, OUTPUT_DIR);
  await fs.promises.mkdir(outDir, { recursive: true });
  return outDir;
}

export async function loadMeta(cwd) {
  const metaPath = path.join(cwd, OUTPUT_DIR, 'meta.json');
  try {
    const raw = await fs.promises.readFile(metaPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function saveMeta(cwd, meta) {
  const metaPath = path.join(cwd, OUTPUT_DIR, 'meta.json');
  const tmpPath = metaPath + '.tmp';
  const sorted = Object.keys(meta).sort().reduce((acc, k) => {
    acc[k] = meta[k];
    return acc;
  }, {});
  await fs.promises.writeFile(tmpPath, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  await fs.promises.rename(tmpPath, metaPath);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
}

export async function getFileSize(filePath) {
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.size;
  } catch {
    return 0;
  }
}
