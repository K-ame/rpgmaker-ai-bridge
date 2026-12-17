import assert from 'node:assert/strict';
import { test } from 'node:test';

const { parseToolProfile, profileAllows, TOOL_PROFILES } = await import('../dist/profile.js');
const { createMcpServer } = await import('../dist/mcp.js');
const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');

test('profile defaults to full and rejects unknown values', () => {
  assert.equal(parseToolProfile(undefined), 'full');
  assert.equal(parseToolProfile(''), 'full');
  assert.equal(parseToolProfile('minimal'), 'minimal');
  assert.throws(() => parseToolProfile('tiny'), /Invalid profile/);
  assert.throws(() => parseToolProfile(true), /Invalid profile/);
});

test('tiers are cumulative and full keeps every tool', () => {
  for (const tool of TOOL_PROFILES.minimal) assert.ok(profileAllows('standard', tool), tool);
  for (const tool of TOOL_PROFILES.standard) assert.ok(profileAllows('full', tool), tool);
  assert.equal(TOOL_PROFILES.full.length, 21);
  // The escape hatches are full-only; the core loop is in minimal.
  assert.equal(profileAllows('standard', 'input'), false);
  assert.equal(profileAllows('standard', 'game_data'), false);
  assert.ok(profileAllows('minimal', 'progress'));
  assert.equal(profileAllows('minimal', 'note'), false);
});

async function listToolNames(profile) {
  const core = { run: async () => ({ ok: true }) };
  const server = createMcpServer(core, profile);
  const client = new Client({ name: 'profile-test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const { tools } = await client.listTools();
    return tools.map((t) => t.name).sort();
  } finally {
    await client.close();
    await server.close();
  }
}

test('MCP server registers only the profile tools', async () => {
  assert.deepEqual(await listToolNames('minimal'), [...TOOL_PROFILES.minimal].sort());
  assert.deepEqual(await listToolNames('standard'), [...TOOL_PROFILES.standard].sort());
  assert.deepEqual(await listToolNames('full'), [...TOOL_PROFILES.full].sort());
  // No profile argument keeps the pre-profile behaviour: everything.
  const core = { run: async () => ({ ok: true }) };
  const server = createMcpServer(core);
  const client = new Client({ name: 'profile-test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    assert.equal((await client.listTools()).tools.length, 21);
  } finally {
    await client.close();
    await server.close();
  }
});
