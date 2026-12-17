# 更新日志

[English](CHANGELOG.md) | [简体中文](CHANGELOG.zh-CN.md) | [日本語](CHANGELOG.ja.md)

## 未发布

- 工具分档：`serve --profile minimal|standard|full`（或 `MV_AI_BRIDGE_PROFILE`）收窄可见 MCP 工具
  （10/19/21 个）。默认仍为 `full`，已有配置不受影响。
- `FreezeWhileThinking` 新安装默认开启，且仅在桥接连接时冻结，不开代理游玩不受影响。重新安装保留已有
  `FreezeWhileThinking`/`Seed`/`LogFile`/`ReadDelay`；`install --freeze|--no-freeze` 可覆盖。
- 可选随机种子：插件参数 `Seed`（或 `install --seed`）使 `Math.random` 确定性化，`observe` 返回
  `state.rng`，检查点保存并恢复随机数状态。默认关闭。

## v1.0.1

- 修复 MZ 存档元数据及窗口索引映射（含自动存档），覆盖授权绑定实际存档 ID。
- 隔离旧连接，断线取消插件任务，连接变化时停止 progress。
- 多进程笔记写入加锁，写入前重新读取，保留有效恢复备份。
- 拒绝空 Token，启动日志不再输出 Token，限制会话文件权限，原子替换安装文件。
- 更新存在漏洞的依赖，迁移 Zod 4 record schema；协议仍为版本 1。
- 自动化测试通过；真实 MZ 游戏仍待验证。

## v1.0.0

- **仓库改名**：由 `rpgmaker-mv-ai-bridge` 改为 `rpgmaker-ai-bridge`，因为现在
  也支持 MZ。已安装的标识不变：插件文件仍为 `MV_AI_Bridge.js`，包名、CLI 与
  `~/.mv-ai-bridge/` 目录保持原名。
- **支持 RPG Maker MZ。** 同一个插件文件兼容 MV 与 MZ：引擎检测、MZ 消息子窗口
  （`_choiceListWindow`、`_numberInputWindow`、`_eventItemWindow`）、
  `DataManager.savefileInfo`、标题继续游戏的异步读档、`install`/`doctor` 的 MZ
  工程布局（游戏根目录 `js/`）、`@target MZ` 插件头、MZ 专属 `control` 按键，
  以及时间进度战斗的 `battle.tpb` 标记。`state.engine` 与 `/health` 会报告连接的
  引擎。目前为 stub 测试，尚未在真实 MZ 游戏上实测。
- **数字输入。** `select` 接受 `value` 并逐位输入整个数字；窗口打开时 `observe`
  报告 `message.number`。此前这里会死在 `number_input_not_supported`。
- **`game_data` 新增 actors/classes**，包括采样的职业参数曲线与技能习得。
- 修复：消息/日志事件上下文丢失 event id（`_eventId` 是数字不是函数）；
  `checkpoint delete` 恒报 `existed: true`；存档界面 `select` 会直接确认并写入
  本应只聚焦的存档——现在只聚焦，由 `input ok` 执行覆盖。
- 复核修复：`advance` 在数字输入与选择道具窗口前停下，不再确认其默认值；
  存档界面的 `ok` 授权绑定聚焦的槽位；数字输入等待窗口激活、重按被吞掉的
  确认、且不确认紧接着的第二个数字输入；标题继续游戏的读档超时可达
  （只按一次，然后等待）；`install` 按核心脚本区分 MV/MZ 双布局，
  两边都无法识别引擎时拒绝写入；MZ 的 `battle.turn` 改读
  `$gameTroop.turnCount()`；`message.number` 只在数字输入期间出现。

## v0.3.1

修复 `progress` 在地图场景将已关闭窗口空壳和仅用于显示名称的 `Window_NameBox` 误判为需要操作的 UI。仍会在地图窗口处于打开或激活状态时停下，以便 Agent 处理选项、数字输入、道具选择、菜单和自定义 UI。

## v0.3.0

一次面向 Agent 游玩工作流的升级：新增推进至决策点的能力、结构化 Campaign 持久化，以及可移植的 RPG Maker MV Player Skill。

### 游玩工作流

- 新增 `progress`：自动推进普通地图对话与战斗结算/日志，收集经过的文本页，并停在剧情选项、战斗指令、菜单/自定义 UI 或稳定地图。它不会替 Agent 选择剧情分支、战斗指令、菜单项目或移动目标。
- 新增 `playthrough`：在现有原子化 Notes 存储中保存最终目标、阶段目标、有证据支持的事实/规则、假设、失败方案、尝试记录和下一步。Campaign 按游戏标题与 `campaign_id` 隔离；游戏连接时，`resume` 还会获取一次新观察。
- 新增可移植 Agent Skill：`skills/rpgmaker-mv-player/`，包含游玩循环、探索与规则推理、战斗、恢复和记忆规范。

### 游戏知识

- `game_data` 新增 `enemies` 与 `states`。
- 技能数据增加目标范围、命中/伤害类型、属性与效果。
- 敌人数据增加基础参数、经验/金币、掉落、数据库行动模式和特性描述；状态数据增加行动限制、解除规则、消息和特性描述。
- 明确说明这些内容是 MV 数据库定义，游戏插件可能改变运行时行为。

### 兼容性

- WebSocket 协议保持版本 1；新增工作流工具由 Bridge 侧编排，不需要修改握手协议。
- 原有低层游玩工具及其参数保持可用。
- 新增 progress 决策停止、Campaign 持久化、敌人/技能/状态数据库查询的回归测试。

## v0.2.0

可靠性与感知版本：桥接现在能说清自己是否真正就绪、调用超时时到底发生了什么，并直接把 AI 找下一步所需的游戏数据摆出来。

### 连接与错误

- 显式连接状态：`disconnected`、`handshaking`、`ready`、`incompatible`。收到插件的 `hello` 前忽略状态；握手 5 秒超时以 `4001` 关闭，协议不匹配则保持连接并给出明确拒绝，避免反复重连。`/health` 报告状态、双方协议版本和插件版本。
- `game_not_ready`（socket 已连但握手不兼容）与 `game_not_connected`（没有连接）分开，`effect.connection` 说明原因。
- 超时信封带 `action_id` 和 `effect: {outcome: "unknown", retry_safe, hint}`；迟到的游戏回执会在 `warnings` 里出现一次，避免盲目重放。
- `/health` 统计 `connection.replaced_connections`，同时开多个 `Game.exe` 抢夺 `/game` 时不再表现成状态乱跳。
- `--host` 不是回环地址时打印警告。

### 感知

- `list_events` 暴露条件事件页：每页的 `index`、`active`、`trigger`，以及等待的开关、变量下限、独立开关、道具或角色，全部解析成名称和当前值。
- 新增只读工具 `game_data`：有名字的开关/变量及当前值、道具/武器/防具/技能的帮助文本查询、商店事件的商品与实际价格。
- `observe` 增加 `party.inventory`（关键物品在前，普通物品在后，并给总数）。
- `list_events` 与 `nearby` 的传送事件带 `destination`（`map_id`、`x`、`y`、地图名；非激活页附 `page_index` 与条件）；空结果用 `diagnostic` 说明读取到的事件数、半径和传送/消息状态，不再像一张没有事件的地图。
- `game_data` 的商店按 MV 真实指令格式解析（每个 `302` 一件商品，后续 `605` 追加），并返回所有带商品的页及其条件。
- `go_to` 成功抵达时返回 `events_at_target` / `arrived_event`，说明「到了却没反应」是还需要按 OK 还是再走一步。
- 消息正文用图片绘制时，暴露 `message.image_text`（DTextPicture）、可见图片名和 `text_source`（`image_text` / `picture`）。
- 地图事件运行期间，消息、日志与 `advance` 带 `context`（`map_id`、`event_id`、`common_event_id`、`command_index`），无法观测的字段直接省略而不是猜测；`talk_to` 错误会标明失败阶段 `stage`（`locate` / `trigger` / `move`）。

### 持久化与工具链

- `notes.json` 使用带版本的 schema、原子写入、`.bak` 备份和损坏副本恢复；`note` 与 `/health` 会返回警告。
- 修复打包版 CLI 找不到插件的问题（单文件包没有 `import.meta.url`）；`install` 先校验 `plugins.js` 再复制，不会留下半个安装。
- `doctor` 在 `plugins.js` 与桥接 token 文件不一致时直接失败，在插件/桥接版本不一致时警告。
- 所有 MCP 工具补全只读/破坏性/幂等注解。
- 版本检查覆盖 `package.json`、CLI、插件与 lockfile。

## v0.1.2

第一个经过实机游玩的版本：桥跑在 WSL、游戏跑在 Windows，真的打了一场。

### 连接

- `install` 会把当前的 token 写进 `plugins.js`，桥和游戏不再需要同一个家目录（WSL + Windows 开箱即用）。
- `serve` 启动时打印 home、token、session 的绝对路径。
- `/health` 增加 `rejected_last_minute`，按来源分类（`game`、`extension`、`none`、`web`），不再只有一条被限流的日志。

### 读取游戏

- `state.message_history` 保留最近三句台词，`effect.pages` 带上一次 `advance` 期间出现过的所有页。
- `state.nearby` 按距离列出事件并标注 `kind`（`action`、`touch`、`transfer`、`shop`、`other`），门、床、柜台不再隐身。
- `go_to` 支持 `dry_run`，并且总是返回 `path` / `path_length`。
- 剧情在同一张图内瞬移玩家时记一条 `transfer_by_event`。

### 移动与界面

- `walk` / `go_to` 在有窗口占用画面时返回 `busy` + `blocked_by`（`message`、`choice`、`transfer`），不再误报 `unreachable`。
- 地图场景也会计算 `state.ui`，光标驱动的覆盖菜单可以看到；`input` 会报告光标所在的窗口。

### 战斗

- `skill` / `item` 选择失败时先关掉窗口再返回，不会让后续指令一直报 `skill_not_found`。
- 角色指令的匹配顺序改为 `command_index` → symbol → 可见文本，`attack` 还能兜底第一个可用项。
- `auto` 支持 `policy: "skill_first"`；默认的 `attack` 不变，文档也写明 `auto` 是「重复指令」，不是引擎自动战斗。
- `effect.turn` / `effect.turns` 给出回合数，`state.battle.log` 暴露战斗日志。
- `escape` 返回 `nearest_threat`（坐标 + 方向），方便逃跑后立刻离开原位。

## v0.1.1

- `/game` 必须带 token，没有就返回 401。
- 插件新增可选 `Token` 参数，供读不到 `~/.mv-ai-bridge` 的环境使用。
- `checkpoint` 只允许在静止的地图场景保存。

## v0.1.0

- 首个公开版本：游戏内插件、MCP 服务器、按键级输入、结构化状态，以及打包成单文件的发行包。
