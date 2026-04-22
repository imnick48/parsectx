#!/usr/bin/env node

import { build } from './commands/build.js';
import { change } from './commands/change.js';
import { stat } from './commands/stat.js';
import { search } from './commands/search.js';
import { pack } from './commands/pack.js';
import { inspect } from './commands/inspect.js';
import { init } from './commands/init.js';

const command = process.argv[2];
const args = process.argv.slice(3);

const help = `
parsectx v2.0 — intelligent context engine for LLMs

COMMANDS
  build              Flatten all source files into ./parsectx/build.txt
  build -c <files>   Add specific files to snapshot
  change             Detect changed/new files since last build (Myers diff)
  stat               Show stats about the last snapshot
  search <term>      Search for a term across the snapshot
  pack               🧠 INTELLIGENT PACK: token-aware context assembly
  inspect            Analyze dependency graph and file centrality
  init               Create .parsectx/config.json

PACK OPTIONS (the magic command)
  parsectx pack --budget 100000 --focus src/index.js --depth 2 --format xml
  parsectx pack -b 50000 -f markdown --focus src/auth.js -o context.md

  --budget, -b N      Max tokens (default: 128000)
  --format, -f FMT    Output: xml | markdown | json | blocks | flat (default: xml)
  --focus FILE        Start from this file, follow imports
  --depth, -d N       Import traversal depth (default: 2)
  --output, -o FILE   Write to file instead of ./parsectx/pack.*
  --stdout            Print to stdout instead of file
  --summarize N       Summarize files larger than N tokens (default: 500)

INSPECT OPTIONS
  parsectx inspect --top 20
  parsectx inspect --graph src/index.js

GLOBAL OPTIONS
  --help, -h          Show this help
`.trim();

switch (command) {
  case 'build':
    await build(args);
    break;
  case 'change':
    await change(args);
    break;
  case 'stat':
    await stat(args);
    break;
  case 'search':
    await search(args);
    break;
  case 'pack':
    await pack(args);
    break;
  case 'inspect':
    await inspect(args);
    break;
  case 'init':
    await init(args);
    break;
  case '--help':
  case '-h':
  case undefined:
    console.log(help);
    break;
  default:
    console.error(`Unknown command: ${command}\n`);
    console.log(help);
    process.exit(1);
}
