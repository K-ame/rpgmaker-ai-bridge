// Tool profiles (design v0.2 ch.5): fewer visible tools, fewer wrong picks.
// The default stays "full" so existing MCP configs keep every tool they had;
// narrowing is opt-in via `serve --profile` or MV_AI_BRIDGE_PROFILE.
//
// Tiers are cumulative. "minimal" is the core play loop (progress included:
// it is the post-design addition the loop now starts with). "standard" adds
// exploration, party management and long-term memory. "full" adds the two
// escape hatches most likely to be picked by mistake or to break the
// fair-information line: raw button input and the whole game database.

export type ToolProfile = 'minimal' | 'standard' | 'full';

export const TOOL_PROFILES: Record<ToolProfile, readonly string[]> = {
  minimal: [
    'observe',
    'progress',
    'look',
    'go_to',
    'talk_to',
    'advance',
    'select',
    'back',
    'battle',
    'checkpoint',
  ],
  standard: [
    'observe',
    'progress',
    'look',
    'list_events',
    'walk',
    'go_to',
    'talk_to',
    'interact',
    'advance',
    'select',
    'back',
    'battle',
    'manage',
    'title',
    'wait',
    'checkpoint',
    'log',
    'note',
    'playthrough',
  ],
  full: [
    'observe',
    'progress',
    'look',
    'list_events',
    'game_data',
    'walk',
    'go_to',
    'talk_to',
    'interact',
    'advance',
    'select',
    'back',
    'battle',
    'manage',
    'title',
    'wait',
    'checkpoint',
    'input',
    'log',
    'note',
    'playthrough',
  ],
};

export function parseToolProfile(value: string | boolean | undefined): ToolProfile {
  if (value === undefined || value === '') return 'full';
  if (value === 'minimal' || value === 'standard' || value === 'full') return value;
  throw new Error(`Invalid profile: ${String(value)} (expected minimal, standard or full)`);
}

export function profileAllows(profile: ToolProfile, tool: string): boolean {
  return TOOL_PROFILES[profile].includes(tool);
}
