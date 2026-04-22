import fs from 'fs';
import path from 'path';

const DEFAULT_CONFIG = {
  budget: 128000,
  format: 'xml',
  focusDepth: 2,
  summarizeThreshold: 500,
  exclude: [],
  include: []
};

export async function loadConfig(cwd) {
  const configPath = path.join(cwd, '.parsectx', 'config.json');
  try {
    const raw = await fs.promises.readFile(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(cwd, config) {
  const configDir = path.join(cwd, '.parsectx');
  await fs.promises.mkdir(configDir, { recursive: true });
  const configPath = path.join(configDir, 'config.json');
  await fs.promises.writeFile(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
}
