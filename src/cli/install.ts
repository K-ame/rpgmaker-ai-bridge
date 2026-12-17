import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProject, getOrCreateToken, PluginEntry, ProjectLayout, readPlugins, writePlugins } from './files.js';
import { PLUGIN_NAME } from './constants.js';

function scriptDir(): string | null {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    // The single-file CJS bundle has no import.meta.url.
    return null;
  }
}

// The plugin ships next to dist/ in the package, and next to the bundle in the
// release zip, so look in every layout instead of assuming one.
export function pluginSource(): string {
  const here = scriptDir();
  const dirs = [
    here ? path.resolve(here, '..', '..') : null,
    path.dirname(process.argv[1] || ''),
    process.cwd(),
    path.dirname(process.execPath),
  ].filter((dir): dir is string => !!dir);
  const tried: string[] = [];
  for (const dir of dirs) {
    const candidate = path.join(dir, 'plugin', 'MV_AI_Bridge.js');
    if (tried.includes(candidate)) continue;
    tried.push(candidate);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`plugin source not found; looked in:\n  ${tried.join('\n  ')}`);
}

export interface InstallResult {
  layout: ProjectLayout;
  pluginPath: string;
  backupPath: string | null;
  entry: PluginEntry;
}

export interface InstallOptions {
  // Undefined preserves the existing entry's value on reinstall; a fresh
  // install defaults FreezeWhileThinking on (it only freezes while the
  // bridge is connected, so playing without the agent is unaffected) and
  // Seed off.
  freeze?: boolean;
  seed?: string;
}

export function installPlugin(gameDir: string, port: number, debug = false, options: InstallOptions = {}): InstallResult {
  const layout = findProject(gameDir);
  if (!layout) {
    throw new Error(
      `Could not find js/plugins.js under ${gameDir} (looked in www/js for MV and js for MZ). ` +
        'Pass the game folder that contains Game.exe.',
    );
  }
  if (layout.ambiguous) {
    throw new Error(layout.warning || 'Ambiguous game layout; refusing to guess which plugins.js the game loads.');
  }
  // Validate plugins.js before touching the game directory, so a malformed
  // list does not leave a copied plugin behind without a registration.
  const entries = readPlugins(layout.pluginsJs);
  fs.mkdirSync(layout.pluginsDir, { recursive: true });
  const dest = path.join(layout.pluginsDir, `${PLUGIN_NAME}.js`);
  const source = pluginSource();

  const previous = entries.find((e) => e && e.name === PLUGIN_NAME);
  const prevParams = (previous && previous.parameters) || {};
  const keep = (key: string, fallback: string): string =>
    typeof prevParams[key] === 'string' && prevParams[key] !== '' ? prevParams[key] : fallback;
  const filtered = entries.filter((e) => e && e.name !== PLUGIN_NAME);
  const entry: PluginEntry = {
    name: PLUGIN_NAME,
    status: true,
    description: 'AI bridge (mv-ai-bridge): structured state and player input over a local WebSocket.',
    parameters: {
      Host: '127.0.0.1',
      Port: String(port),
      // Written because the game and the bridge can run on different sides of
      // WSL, where the plugin's HOME is not the bridge's HOME. A token stored
      // here still works when the files cannot see each other.
      Token: getOrCreateToken(),
      Debug: debug ? 'true' : 'false',
      FreezeWhileThinking:
        options.freeze !== undefined ? String(options.freeze) : keep('FreezeWhileThinking', 'true'),
      Seed: options.seed !== undefined ? options.seed : keep('Seed', ''),
      LogFile: keep('LogFile', ''),
      ReadDelay: keep('ReadDelay', '2000'),
    },
  };
  filtered.push(entry);

  const backup = `${layout.pluginsJs}.mv-ai-bridge.bak`;
  let backupPath: string | null = null;
  if (!fs.existsSync(backup)) {
    fs.copyFileSync(layout.pluginsJs, backup);
    backupPath = backup;
  }

  // Replace the plugin atomically too; a failed install must not leave a truncated script.
  const tmp = `${dest}.tmp-${process.pid}`;
  try {
    fs.copyFileSync(source, tmp, fs.constants.COPYFILE_EXCL);
    fs.renameSync(tmp, dest);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
  writePlugins(layout.pluginsJs, filtered);
  return { layout, pluginPath: dest, backupPath, entry };
}

export function manualSnippet(port: number): string {
  return JSON.stringify(
    {
      name: PLUGIN_NAME,
      status: true,
      description: 'AI bridge (mv-ai-bridge).',
      parameters: {
        Host: '127.0.0.1',
        Port: String(port),
        Token: getOrCreateToken(),
        Debug: 'false',
        FreezeWhileThinking: 'true',
        Seed: '',
      },
    },
    null,
    2,
  );
}
