import fs from 'fs';
import path from 'path';

const PARSERS = {
  '.js': parseJsImports,
  '.ts': parseJsImports,
  '.jsx': parseJsImports,
  '.tsx': parseJsImports,
  '.mjs': parseJsImports,
  '.cjs': parseJsImports,
  '.py': parsePythonImports,
  '.rs': parseRustImports,
  '.go': parseGoImports,
  '.java': parseJavaImports,
  '.kt': parseJavaImports,
};

export function parseImports(filePath, content) {
  const ext = path.extname(filePath);
  const parser = PARSERS[ext];
  if (!parser) return [];
  return parser(content);
}

function parseJsImports(content) {
  const imports = [];
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) continue;
    let m = trimmed.match(/import\s+.*?from\s+['"]([^'"]+)['"]/);
    if (m) { imports.push(m[1]); continue; }
    m = trimmed.match(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/);
    if (m) { imports.push(m[1]); continue; }
    m = trimmed.match(/export\s+.*?from\s+['"]([^'"]+)['"]/);
    if (m) imports.push(m[1]);
  }
  return imports;
}

function parsePythonImports(content) {
  const imports = [];
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) continue;
    let m = trimmed.match(/from\s+([^\s]+)\s+import/);
    if (m) { imports.push(m[1]); continue; }
    m = trimmed.match(/import\s+([^\s,]+)/);
    if (m) imports.push(m[1]);
  }
  return imports;
}

function parseRustImports(content) {
  const imports = [];
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) continue;
    let m = trimmed.match(/use\s+([^;]+);/);
    if (m) { imports.push(m[1].trim()); continue; }
    m = trimmed.match(/mod\s+([^\s;{]+)/);
    if (m) imports.push(m[1]);
  }
  return imports;
}

function parseGoImports(content) {
  const imports = [];
  const lines = content.split('\n');
  let inImportBlock = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('import (')) { inImportBlock = true; continue; }
    if (inImportBlock && trimmed.startsWith(')')) { inImportBlock = false; continue; }
    let m = trimmed.match(/import\s+"([^"]+)"/);
    if (m) { imports.push(m[1]); }
    else if (inImportBlock) {
      m = trimmed.match(/"([^"]+)"/);
      if (m) imports.push(m[1]);
    }
  }
  return imports;
}

function parseJavaImports(content) {
  const imports = [];
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) continue;
    const m = trimmed.match(/import\s+([^;]+);/);
    if (m) imports.push(m[1]);
  }
  return imports;
}

function resolveImport(importPath, fromFile, fileSet) {
  if (!importPath.startsWith('.')) return null;
  const dir = path.dirname(fromFile);
  const base = path.join(dir, importPath).split(path.sep).join('/');
  const candidates = [
    base, base + '.js', base + '.ts', base + '.jsx', base + '.tsx',
    base + '.mjs', base + '.cjs', base + '.py', base + '.rs', base + '.go',
    base + '.java', base + '.kt', base + '/index.js', base + '/index.ts',
    base + '/index.jsx', base + '/index.tsx', base + '/__init__.py',
    base + '/mod.rs', base + '/lib.rs'
  ];
  for (const c of candidates) {
    if (fileSet.has(c)) return c;
  }
  return null;
}

export async function buildImportGraph(files, cwd) {
  const graph = new Map();
  const fileSet = new Set(files);
  for (const f of files) {
    graph.set(f, { imports: [], importedBy: [] });
  }
  for (const relPath of files) {
    const absPath = path.join(cwd, relPath);
    let content;
    try {
      content = await fs.promises.readFile(absPath, 'utf8');
    } catch { continue; }
    const rawImports = parseImports(relPath, content);
    const resolved = [];
    for (const imp of rawImports) {
      const resolvedPath = resolveImport(imp, relPath, fileSet);
      if (resolvedPath) resolved.push(resolvedPath);
    }
    graph.get(relPath).imports = resolved;
  }
  for (const [file, data] of graph) {
    for (const imp of data.imports) {
      if (graph.has(imp)) {
        graph.get(imp).importedBy.push(file);
      }
    }
  }
  return graph;
}
