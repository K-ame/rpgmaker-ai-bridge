import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BRIDGE_DIR, ensureBridgeDir } from '../core.js';

export const TOKEN_FILE = path.join(BRIDGE_DIR, 'token');
export const SESSION_FILE = path.join(BRIDGE_DIR, 'session.json');

export interface SessionInfo {
  pid: number;
  host: string;
  port: number;
  token: string;
  url: string;
  startedAt: string;
  version: string;
}

export function getOrCreateToken(): string {
  ensureBridgeDir();
  try {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (existing) return existing;
  } catch {
    /* create below */
  }
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, token + '\n', { encoding: 'utf8', mode: 0o600 });
  return token;
}

export function writeSession(info: SessionInfo): void {
  ensureBridgeDir();
  const tmp = `${SESSION_FILE}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(info, null, 2) + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(tmp, SESSION_FILE);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

export function readSession(): SessionInfo | null {
  try {
    return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) as SessionInfo;
  } catch {
    return null;
  }
}

export function removeSession(pid: number): void {
  const current = readSession();
  if (current && current.pid === pid) {
    try {
      fs.unlinkSync(SESSION_FILE);
    } catch {
      /* ignore */
    }
  }
}

export function isProcessRunning(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export type Engine = 'MV' | 'MZ' | 'unknown';

export interface ProjectLayout {
  gameDir: string;
  /** Folder holding js/ and data/: www/ on MV, the game root on MZ. */
  runtimeDir: string;
  pluginsJs: string;
  pluginsDir: string;
  engine: Engine;
  /** Set when both layouts exist and one had to be chosen or refused. */
  warning?: string;
  /** Both layouts exist and neither identifies its engine: do not write. */
  ambiguous?: boolean;
}

// MV ships its runtime under www/ (www/js/rpg_core.js); MZ puts it at the
// game root (js/rmmz_core.js). A deployed MV game can also sit at the root,
// so the core script name, not the folder, decides the engine.
function detectEngine(runtimeDir: string): Engine {
  if (fs.existsSync(path.join(runtimeDir, 'js', 'rmmz_core.js'))) return 'MZ';
  if (fs.existsSync(path.join(runtimeDir, 'js', 'rpg_core.js'))) return 'MV';
  return 'unknown';
}

export function findProject(gameDir: string): ProjectLayout | null {
  const found: ProjectLayout[] = [];
  for (const runtimeDir of [path.join(gameDir, 'www'), gameDir]) {
    const pluginsJs = path.join(runtimeDir, 'js', 'plugins.js');
    if (fs.existsSync(pluginsJs)) {
      found.push({
        gameDir,
        runtimeDir,
        pluginsJs,
        pluginsDir: path.join(runtimeDir, 'js', 'plugins'),
        engine: detectEngine(runtimeDir),
      });
    }
  }
  if (!found.length) return null;
  if (found.length === 1) return found[0];

  // Both www/js/plugins.js and js/plugins.js exist: one is the game, the
  // other is a leftover (an MZ project with a www/ web export, an MV
  // project deployed at the root next to its www/ source). The core script
  // name decides; folder order alone installed into the export.
  const [www, root] = found;
  const both = `both ${www.pluginsJs} and ${root.pluginsJs} exist`;
  if (www.engine === 'unknown' && root.engine === 'unknown') {
    return {
      ...www,
      ambiguous: true,
      warning:
        `Ambiguous game layout: ${both} and neither folder has rpg_core.js or rmmz_core.js ` +
        'to identify the engine. Refusing to guess which one the game loads; ' +
        'remove or rename the leftover layout, then re-run install.',
    };
  }
  if (www.engine === 'unknown' || root.engine === 'unknown') {
    const chosen = www.engine === 'unknown' ? root : www;
    return {
      ...chosen,
      warning: `Game layout: ${both}; using ${chosen.pluginsJs} (RPG Maker ${chosen.engine}), the other has no core script.`,
    };
  }
  if (www.engine !== root.engine) {
    // The folder the user pointed at is a runnable game root; www/ is the
    // export artifact. Prefer the root layout.
    return {
      ...root,
      warning:
        `Game layout: ${both} with different engines; using ${root.pluginsJs} ` +
        `(RPG Maker ${root.engine}) and ignoring the www/ layout (RPG Maker ${www.engine}).`,
    };
  }
  // Same engine in both places: MV's source layout is www/ (root is a
  // deployment), MZ's source layout is the root (www/ is a web export).
  const chosen = www.engine === 'MV' ? www : root;
  return {
    ...chosen,
    warning: `Game layout: ${both} (RPG Maker ${chosen.engine}); using ${chosen.pluginsJs}.`,
  };
}

export interface PluginEntry {
  name: string;
  status: boolean;
  description?: string;
  parameters?: Record<string, string>;
}

export function readPlugins(pluginsJs: string): PluginEntry[] {
  let text = fs.readFileSync(pluginsJs, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) throw new Error('plugins.js does not contain a plugin array');
  const json = text.slice(start, end + 1);
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('plugins.js plugin list is not an array');
  return parsed as PluginEntry[];
}

export function writePlugins(pluginsJs: string, entries: PluginEntry[]): void {
  const body = entries.map((entry) => JSON.stringify(entry)).join(',\n');
  // RPG Maker writes a two-line comment header above $plugins and the editor
  // regenerates it on save. Keep whatever comment lines are already there so a
  // re-install does not show up as an unrelated diff in the game's repository.
  let header = '';
  try {
    const source = fs.readFileSync(pluginsJs, 'utf8');
    const marker = source.indexOf('var $plugins');
    if (marker > 0) {
      const kept = source
        .slice(0, marker)
        .split('\n')
        .filter((line) => line.trim() === '' || line.trim().startsWith('//'))
        .join('\n')
        .replace(/\n+$/, '');
      if (kept.trim()) header = kept + '\n';
    }
  } catch {
    /* new file, nothing to keep */
  }
  const tmp = `${pluginsJs}.mv-ai-bridge.tmp-${process.pid}`;
  const mode = fs.statSync(pluginsJs).mode & 0o777;
  try {
    fs.writeFileSync(tmp, `${header}var $plugins =\n[\n${body}\n];\n`, { encoding: 'utf8', mode, flag: 'wx' });
    fs.renameSync(tmp, pluginsJs);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}
