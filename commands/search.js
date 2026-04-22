import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { OUTPUT_DIR } from '../lib/utils.js';

export async function search(args) {
  const term = args[0];
  if (!term) {
    console.error('Usage: parsectx search <term>');
    process.exit(1);
  }

  const cwd = process.cwd();
  const buildPath = path.join(cwd, OUTPUT_DIR, 'build.txt');

  try {
    await fs.promises.access(buildPath);
  } catch {
    console.error('⚠  No build snapshot found. Run `parsectx build` first.');
    process.exit(1);
  }

  const isCaseSensitive = args.includes('--case') || args.includes('-c');
  const maxResults = parseInt(args.find(a => a.startsWith('--max='))?.split('=')[1] ?? '100', 10);
  const needle = isCaseSensitive ? term : term.toLowerCase();

  console.log(`🔍 Searching for "${term}"${isCaseSensitive ? ' (case-sensitive)' : ''}…\n`);

  const rl = readline.createInterface({
    input: fs.createReadStream(buildPath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  let currentFile = null;
  let matchCount = 0;
  let filesWithMatches = new Set();
  let hitLimit = false;

  for await (const line of rl) {
    if (hitLimit) break;
    if ((line.startsWith('./') || line.startsWith('/')) && !line.match(/^\d+ /)) {
      currentFile = line.trim();
      continue;
    }
    const lineMatch = line.match(/^(\d+) (.*)/);
    if (!lineMatch || !currentFile) continue;

    const lineNum = lineMatch[1];
    const content = lineMatch[2];
    const haystack = isCaseSensitive ? content : content.toLowerCase();

    if (haystack.includes(needle)) {
      if (!filesWithMatches.has(currentFile)) {
        filesWithMatches.add(currentFile);
        console.log(`\n  ${currentFile}`);
      }
      const highlighted = highlightTerm(content, term, isCaseSensitive);
      console.log(`    ${lineNum.padStart(5)}: ${highlighted}`);
      matchCount++;
      if (matchCount >= maxResults) {
        hitLimit = true;
      }
    }
  }

  console.log('');
  if (matchCount === 0) {
    console.log('No matches found.');
  } else {
    if (hitLimit) {
      console.log(`⚠  Showing first ${maxResults} matches. Use --max=N to show more.`);
    }
    console.log(`✅ Found ${matchCount} match${matchCount !== 1 ? 'es' : ''} across ${filesWithMatches.size} file${filesWithMatches.size !== 1 ? 's' : ''}.`);
  }
}

function highlightTerm(content, term, caseSensitive) {
  const flags = caseSensitive ? 'g' : 'gi';
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, flags);
  return content.replace(re, (match) => `\x1b[1;33m${match}\x1b[0m`);
}
