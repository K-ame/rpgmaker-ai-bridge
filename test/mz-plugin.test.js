import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';

// Loads the real plugin file against MZ-shaped stubs: the places where the
// MZ runtime differs from MV (message sub-windows as scene members,
// DataManager.savefileInfo instead of loadSavefileInfo, no www/ folder,
// Utils.RPGMAKER_NAME, TPB battles). This is not a game; it checks the
// branches the plugin owns, not RPG Maker itself.

const PLUGIN = fs.readFileSync(new URL('../plugin/MV_AI_Bridge.js', import.meta.url), 'utf8');

class FakeWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }

  send(data) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = 3;
  }
}
FakeWebSocket.instances = [];

class Scene_Map {}
class Scene_Battle {}
class Scene_Save {}

function loadMzPlugin({ params = {} } = {}) {
  FakeWebSocket.instances = [];
  const timers = [];
  const calls = [];
  const appended = [];

  const fakeFs = {
    readFileSync() {
      const err = new Error('ENOENT');
      err.code = 'ENOENT';
      throw err;
    },
    appendFileSync(dest, line) {
      appended.push({ dest, line });
    },
  };

  const ctx = {
    console: { log: () => {}, error: () => {} },
    setTimeout: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout: () => {},
    performance: { now: () => Date.now() },
    process: { env: {}, cwd: () => '/game' },
    require: (name) => {
      if (name === 'fs') return fakeFs;
      if (name === 'path') return path;
      if (name === 'os') return { homedir: () => '/home/tester' };
      throw new Error(`unexpected require(${name})`);
    },
    PluginManager: { parameters: () => params },
    // MZ-only identity markers.
    Utils: { RPGMAKER_NAME: 'MZ', RPGMAKER_VERSION: '1.7.0' },
    SceneManager: {
      _scene: null,
      updateMain() {},
      updateScene() {},
      isSceneChanging: () => false,
      isCurrentSceneStarted: () => true,
      goto(cls) {
        calls.push(`goto:${cls.name}`);
      },
    },
    Input: { _currentState: {} },
    WebSocket: FakeWebSocket,
    JsonEx: { stringify: JSON.stringify, parse: JSON.parse },
    DataManager: {
      makeSaveContents: () => ({ map: 1 }),
      createGameObjects() {
        calls.push('createGameObjects');
      },
      extractSaveContents() {
        calls.push('extractSaveContents');
      },
      maxSavefiles: () => 20,
      savefileExists: (id) => id === 0 || id === 1,
      // MZ has savefileInfo and no loadSavefileInfo.
      savefileInfo: (id) =>
        id === 0 || id === 1
          ? { title: 'MZ Game', timestamp: 1700000000000, playtime: '01:23', characters: [['Hero', 0]] }
          : null,
    },
    Scene_Map,
    Scene_Battle,
    Scene_Save,
  };
  ctx.window = ctx;
  ctx.global = ctx;

  const W = 20;
  ctx.SceneManager._scene = new Scene_Map();
  ctx.$dataSystem = { gameTitle: 'MZ Game', versionId: 42, switches: [], variables: [] };
  ctx.$dataMap = {};
  ctx.$dataMapInfos = {};
  ctx.$gameMap = {
    isEventRunning: () => false,
    mapId: () => 1,
    width: () => W,
    height: () => W,
    events: () => [],
    event: () => null,
    _interpreter: null,
    isValid: (x, y) => x >= 0 && y >= 0 && x < W && y < W,
    roundXWithDirection: (x, d) => x + (d === 6 ? 1 : d === 4 ? -1 : 0),
    roundYWithDirection: (y, d) => y + (d === 2 ? 1 : d === 8 ? -1 : 0),
  };
  ctx.$gamePlayer = {
    x: 0,
    y: 0,
    isTransferring: () => false,
    isMoving: () => false,
    direction: () => 2,
    canPass: () => true,
  };
  ctx.$gameMessage = { isBusy: () => false };
  ctx.$gameSystem = { onBeforeSave() {}, onAfterLoad() {} };
  ctx.$gameParty = { gold: () => 0, members: () => [], allMembers: () => [] };

  vm.createContext(ctx);
  vm.runInContext(PLUGIN, ctx);

  const connect = () => {
    timers.shift()();
    const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    ws.readyState = 1;
    ws.onopen();
    return ws;
  };

  let nextId = 1;
  const command = (ws, action, args = {}) => {
    const id = nextId++;
    ws.onmessage({ data: JSON.stringify({ t: 'cmd', id, action, args }) });
    const reply = ws.sent.find((m) => m.t === 'reply' && m.id === id);
    assert.ok(reply, `no reply to ${action}`);
    return reply.result;
  };

  // Async jobs finish over frames; drive updateMain until the reply lands.
  const commandAsync = async (ws, action, args = {}) => {
    const id = nextId++;
    ws.onmessage({ data: JSON.stringify({ t: 'cmd', id, action, args }) });
    for (let i = 0; i < 60; i++) {
      const reply = ws.sent.find((m) => m.t === 'reply' && m.id === id);
      if (reply) return reply.result;
      await new Promise((resolve) => setTimeout(resolve, 25));
      ctx.SceneManager.updateMain();
    }
    assert.fail(`no reply to ${action}`);
  };

  return { ctx, calls, appended, connect, command, commandAsync };
}

test('MZ: hello and state report the MZ engine', () => {
  const { connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  const hello = ws.sent.find((m) => m.t === 'hello');
  assert.equal(hello.game.engine, 'MZ');
  assert.equal(hello.game.rpgmaker, '1.7.0');
  assert.equal(command(ws, 'state').effect.engine, 'MZ');
});

test('MZ: choice window is found as a scene member (_choiceListWindow)', () => {
  const { ctx, connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  ctx.$gameMessage = {
    isBusy: () => true,
    isChoice: () => true,
    isNumberInput: () => false,
    isItemChoice: () => false,
    _texts: ['どちらにする？'],
    _choices: ['はい', 'いいえ'],
    _speakerName: '広',
  };
  const scene = ctx.SceneManager._scene;
  scene._messageWindow = { isOpen: () => true, isHidden: () => false };
  scene._choiceListWindow = {
    active: true,
    visible: true,
    _list: [{ name: 'はい' }, { name: 'いいえ' }],
    isOpen: () => true,
    index: () => 1,
  };

  const state = command(ws, 'state').effect;
  assert.equal(state.message.waiting_for, 'choice');
  assert.equal(state.message.speaker, '広');
  assert.deepEqual(state.choices, { visible: true, index: 1, items: ['はい', 'いいえ'] });

  const blocked = command(ws, 'go_to', { x: 2, y: 1 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.effect.blocked_by, 'choice');
});

test('MZ: Select Item window is found as _eventItemWindow', async () => {
  const { ctx, connect, commandAsync } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  ctx.$gameMessage = {
    isBusy: () => true,
    isChoice: () => false,
    isNumberInput: () => false,
    isItemChoice: () => true,
    _texts: [],
    _choices: [],
  };
  const scene = ctx.SceneManager._scene;
  scene._messageWindow = { isOpen: () => true, isHidden: () => false };
  scene._eventItemWindow = {
    active: true,
    visible: true,
    _data: [{ id: 7, name: 'Old Key' }],
    isOpen: () => true,
    index: () => 0,
    maxCols: () => 1,
  };

  const reply = await commandAsync(ws, 'select', { index: 0 });
  assert.equal(reply.ok, true);
  assert.equal(reply.effect.selected, 0);
  assert.equal(reply.effect.label, 'Old Key');
});

test('MZ: save slots read DataManager.savefileInfo', () => {
  const { ctx, connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  const scene = new Scene_Save();
  const win = {
    constructor: { name: 'Window_SavefileList' },
    visible: true,
    active: true,
    isOpen: () => true,
    index: () => 0,
    maxCols: () => 1,
    maxItems: () => 20,
  };
  scene._listWindow = win;
  scene._windowLayer = { children: [win] };
  ctx.SceneManager._scene = scene;

  const ui = command(ws, 'observe').state.ui;
  const listed = ui.windows.find((w) => w.name === 'Window_SavefileList');
  assert.ok(listed, JSON.stringify(ui));
  assert.equal(listed.slots.length, 20);
  assert.equal(listed.slots[0].exists, true);
  assert.equal(listed.slots[0].title, 'MZ Game');
  assert.equal(listed.slots[0].lead, 'Hero');
  assert.equal(listed.slots[1].exists, false);
  // MZ load windows can display autosave at index 0.
  win.indexToSavefileId = (index) => index;
  win.maxItems = () => 21;
  const autosave = command(ws, 'observe').state.ui.windows.find((w) => w.name === 'Window_SavefileList').slots;
  assert.equal(autosave[0].file_id, 0);
  assert.equal(autosave[0].exists, true);
  assert.equal(autosave[1].file_id, 1);
  assert.equal(autosave[1].exists, true);
});

test('MZ: LogFile true writes beside Game.exe, not under www/', () => {
  const { appended, connect } = loadMzPlugin({ params: { Token: 't', LogFile: 'true' } });
  connect();
  assert.ok(appended.length > 0);
  assert.equal(appended[0].dest, path.join('/game', 'mv-ai-bridge.log'));
});

test('MZ: checkpoint save/load use the same DataManager surface', () => {
  const { calls, connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  assert.equal(command(ws, 'checkpoint', { action: 'save', id: 'a' }).ok, true);
  assert.equal(command(ws, 'checkpoint', { action: 'load', id: 'a' }).ok, true);
  assert.deepEqual(calls, ['createGameObjects', 'extractSaveContents', 'goto:Scene_Map']);
});

test('MZ: TPB battles are flagged in battle state', () => {
  const { ctx, connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  ctx.SceneManager._scene = new Scene_Battle();
  ctx.BattleManager = {
    _phase: 'input',
    // No _turn: MZ BattleManager does not have one.
    isInputting: () => false,
    isTpb: () => true,
    actor: () => null,
    canEscape: () => true,
  };
  ctx.$gameTroop = { members: () => [], aliveMembers: () => [], turnCount: () => 3 };
  const battle = command(ws, 'state').effect.battle;
  assert.equal(battle.tpb, true);
  assert.equal(battle.phase, 'input');
  assert.equal(battle.turn, 3);
});

test('MZ: number input is found as _numberInputWindow and entered', async () => {
  const { ctx, connect } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  let number = 0;
  let cursor = 0;
  let confirmed = null;
  const scene = ctx.SceneManager._scene;
  scene._messageWindow = { isOpen: () => true, isHidden: () => false };
  // MZ form: scene member, not a child of the message window.
  scene._numberInputWindow = {
    constructor: { name: 'Window_NumberInput' },
    active: true,
    visible: true,
    _maxDigits: 2,
    isOpen: () => true,
    number: () => number,
    index: () => cursor,
  };
  ctx.$gameMessage = {
    isBusy: () => confirmed === null,
    isChoice: () => false,
    isItemChoice: () => false,
    isNumberInput: () => confirmed === null,
    numberInputMaxDigits: () => 2,
    numberInputVariableId: () => 5,
    _texts: ['いくつ？'],
    _choices: [],
  };

  ws.onmessage({ data: JSON.stringify({ t: 'cmd', id: 44, action: 'select', args: { value: 42 } }) });
  const prev = {};
  let reply = null;
  for (let i = 0; i < 200 && !reply; i++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    ctx.SceneManager.updateMain();
    const input = ctx.Input._currentState;
    for (const btn of ['up', 'down', 'left', 'right', 'ok']) {
      if (input[btn] && !prev[btn]) {
        const digits = String(number).padStart(2, '0').split('');
        if (btn === 'up') digits[cursor] = String((Number(digits[cursor]) + 1) % 10);
        else if (btn === 'down') digits[cursor] = String((Number(digits[cursor]) + 9) % 10);
        else if (btn === 'right') cursor = Math.min(1, cursor + 1);
        else if (btn === 'left') cursor = Math.max(0, cursor - 1);
        else if (btn === 'ok') confirmed = number;
        number = Number(digits.join(''));
      }
      prev[btn] = !!input[btn];
    }
    reply = ws.sent.find((m) => m.t === 'reply' && m.id === 44);
  }
  assert.ok(reply, 'select never replied');
  assert.equal(confirmed, 42);
  assert.equal(reply.result.ok, true);
  assert.equal(reply.result.effect.selected, 42);
});

test('MZ: save focus works without _mode and ok is bound to the focused slot', async () => {
  const { ctx, connect, command } = loadMzPlugin({ params: { Token: 't' } });
  const ws = connect();
  const scene = new Scene_Save();
  let cursor = 0;
  const win = {
    constructor: { name: 'Window_SavefileList' },
    // No _mode: MZ does not reliably set it; the scene class is the signal.
    visible: true,
    active: true,
    isOpen: () => true,
    index: () => cursor,
    maxCols: () => 1,
    maxItems: () => 20,
  };
  scene._listWindow = win;
  scene._windowLayer = { children: [win] };
  ctx.SceneManager._scene = scene;

  const focused = command(ws, 'select', { index: 0 });
  assert.equal(focused.ok, true);
  assert.equal(focused.effect.focused, true);
  assert.equal(focused.effect.slot, 0);

  cursor = 3;
  const refused = command(ws, 'input', { button: 'ok' });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'save_slot_not_chosen');
  assert.equal(refused.effect.focused_slot, 0);
  assert.equal(refused.effect.slot, 3);
});
