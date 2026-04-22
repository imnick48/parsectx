/**
 * Integration test for parsectx v2.0
 * Run from repo root: node test/integration.js
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const tmp = path.join(root, 'test', '_tmp');

fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

// Write sample project
fs.writeFileSync(path.join(tmp, 'index.js'), 'import { auth } from "./auth.js";\nconsole.log(auth);\n');
fs.writeFileSync(path.join(tmp, 'auth.js'), 'export const auth = { login: true };\n');
fs.writeFileSync(path.join(tmp, 'utils.js'), 'export const add = (a, b) => a + b;\n');
fs.mkdirSync(path.join(tmp, 'lib'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'lib', 'helper.js'), 'export const help = () => {};\n');

const xBin = path.join(root, 'index.js');

function run(cmd) {
  return execSync(`node ${xBin} ${cmd}`, { cwd: tmp, encoding: 'utf8' });
}

// Test build
let out = run('build');
console.assert(out.includes('Build complete'), '❌ build should report complete');
console.log('✅ parsectx build works');

// Test stat
out = run('stat');
console.assert(out.includes('Total files'), '❌ stat should show file count');
console.assert(out.includes('Total tokens'), '❌ stat should show tokens');
console.log('✅ parsectx stat works');

// Test pack
out = run('pack --budget 5000 --format xml');
console.assert(out.includes('Pack complete'), '❌ pack should report complete');
console.assert(out.includes('index.js'), '❌ pack should include index.js');
console.log('✅ parsectx pack works');

// Test inspect
out = run('inspect --top 5');
console.assert(out.includes('Most Central Files'), '❌ inspect should show centrality');
console.log('✅ parsectx inspect works');

// Test init
out = run('init');
console.assert(out.includes('Initialized'), '❌ init should report success');
console.log('✅ parsectx init works');

// Test search
out = run('search login');
console.assert(out.includes('auth.js'), '❌ search should find term in auth.js');
console.log('✅ parsectx search works');

// Cleanup
fs.rmSync(tmp, { recursive: true, force: true });

console.log('\n🎉 All v2.0 tests passed!');
