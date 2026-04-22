import fs from 'fs';
import path from 'path';
import { saveConfig } from '../lib/config.js';

export async function init(args) {
  const cwd = process.cwd();
  const configDir = path.join(cwd, '.parsectx');

  try {
    await fs.promises.access(configDir);
    console.log('⚠  .parsectx/ already exists. Run with --force to overwrite.');
    if (!args.includes('--force')) return;
  } catch {
    // doesn't exist
  }

  const config = {
    budget: 128000,
    format: 'xml',
    focusDepth: 2,
    summarizeThreshold: 500,
    exclude: ['*.test.js', '*.spec.ts', '*.d.ts'],
    include: []
  };

  await saveConfig(cwd, config);

  const gitignorePath = path.join(cwd, '.gitignore');
  let gitignoreContent = '';
  try {
    gitignoreContent = await fs.promises.readFile(gitignorePath, 'utf8');
  } catch { /* no .gitignore */ }

  if (!gitignoreContent.includes('parsectx/')) {
    const append = gitignoreContent.endsWith('\n') ? '' : '\n';
    await fs.promises.writeFile(gitignorePath, gitignoreContent + append + '# ParseCTX output\nparsectx/\n', 'utf8');
    console.log('   Added parsectx/ to .gitignore');
  }

  console.log('✅ Initialized .parsectx/config.json');
  console.log('   Edit this file to set your default token budget and output format.');
}
