# dsh-quota-bar · 额度可视化插件
# dsh-quota-bar — Quota Bar for DeepSeek Harness

> **中文 | English** — 本文件为中英文并行介绍（This README is bilingual）

一个运行在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Web GUI 里的插件：在会话头部右侧常驻一个**额度胶囊**，点开是横排的**额度面板**——套餐用量、账户余额、缓存命中率、各模型花费一目了然。
A web-GUI plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness): a **quota pill** sits in the session header's right edge; click it to open a horizontal **quota dashboard** — plan usage, account balance, cache-hit rate and per-model spend at a glance.

---

## ✨ 功能特性 Features

### ① 提供商额度 Provider quota

根据当前默认模型自动识别提供商，实时查询官方接口：
The provider is auto-detected from the default model; the official endpoint is queried live:

| 提供商 Provider | 胶囊显示 Pill shows | 展开详情 Dropdown details |
|---|---|---|
| **OpenCode Go** (`opencode-go`) | 最差窗口剩余百分比<br>worst-window remaining % | 三个用量窗口：5小时滚动 / 每周 / 每月，含已用%、进度条、限额($12/$30/$60)、重置时间<br>three windows (5h rolling / weekly / monthly) with used %, progress bar, plan limit and reset time |
| **DeepSeek API** (`deepseek-official`) | 账户总余额<br>account total balance | 总余额 / 充值余额 / 赠送余额 + 可用状态<br>total / topped-up / granted balance + availability |

接口数据源 Data sources:
- OpenCode Go: `GET https://opencode.ai/zen/go/v1/usage`
- DeepSeek: `GET https://api.deepseek.com/user/balance`

### ② 当前会话统计 Session stats

横排胶囊一行展示（实时来自宿主 `tokenUsage` / `contextPressure` 投影）：
A row of live chips (fed by the host `tokenUsage` / `contextPressure` projections):

**缓存命中率** cache-hit rate ｜ **输入 tokens** input ｜ **输出 tokens** output ｜ **上下文占用率** context occupancy

### ③ 模型花费统计 Model spend

宿主端聚合**所有持久会话日志**（`~/.dsh/sessions/**/session.jsonl.zstd`，zstd 多帧解码，按 (turn, step) 末样本计费并归属到对应模型），按 **pi-ai 模型目录定价**（USD / 1M tokens）估算花费：
The host aggregates **every durable session log** (`~/.dsh/sessions/**/session.jsonl.zstd`, zstd multi-frame decode, per-(turn,step) last usage sample attributed to the model of the latest `request/header`), priced with the **pi-ai model catalog** (USD per 1M tokens):

- 每个模型一行：输入 / 输出 / 缓存命中率 / 推理 tokens + **横向成本占比条** + 花费
- one row per model: input / output / cache-hit rate / reasoning tokens + **horizontal cost-share bar** + cost
- 底部合计行（全部会话总花费）
- a total row (spend across all sessions)
- 首次扫描约 2 秒，随后 15 秒缓存
- first scan ~2s, then cached for 15s

### ④ 安全与隐私 Security & privacy

- API Key 经 DSH 凭据缝解析（`OPENCODE_GO_API_KEY` / `DEEPSEEK_API_KEY`，含 OpenCode CLI `auth.json` 兜底），**永不离开宿主进程**，接口只返回解析后的额度/余额/用量事实
- API keys resolve through the DSH credentials seam (`OPENCODE_GO_API_KEY` / `DEEPSEEK_API_KEY`, with the OpenCode CLI `auth.json` fallback) and **never leave the host** — only parsed quota/balance/usage facts cross the wire
- 会话日志在**本机**聚合，不经过任何第三方
- session logs are aggregated **locally**, never sent anywhere

---

## 📦 安装 Install

```sh
dsh plugin --profile web add "github:Crayonnan/DeepSeek-harness-Extension"
```

在 profile 补丁层添加插件行（Add the plugin row to `$DSH_HOME/profiles/web/cordis.patch.yml`）：

```yaml
- insert:
    - id: quota-bar
      name: 'dsh-quota-bar'
```

重启 `dsh web`（客户端 bundle 刷新即热载；宿主改动需重启）。
Restart `dsh web` (the client bundle hot-reloads on refresh; host changes need a restart).

> **网络受限环境 Network-restricted environments**：若 `codeload.github.com` 不可达，可用 git 协议源替代 / if codeload is unreachable, use the git protocol source instead:
> `dsh plugin --profile web add "git+https://github.com/Crayonnan/DeepSeek-harness-Extension.git"`

## ⚙️ 配置 Configuration

```yaml
- id: quota-bar
  name: dsh-quota-bar
  config:
    opencodeUsageUrl: https://opencode.ai/zen/go/v1/usage  # 默认 default
    deepseekBaseUrl: https://api.deepseek.com              # 默认 default
    timeoutMs: 15000                                       # 默认 default
    sessionsRoot: <absolute path>                          # 可选 optional; 默认 $DSH_HOME/sessions
    modelCosts:                                            # 可选 optional; 覆盖目录定价 overrides catalog pricing (USD per 1M tokens)
      kimi-k3: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 }
```

**定价优先级 Pricing priority**：内置表 built-in table < pi-ai 模型目录 pi-ai catalog (`<provider>.json`) < `modelCosts` 配置

## ✅ 环境要求 Requirements

- Node.js 且 `node:zlib` 支持 zstd（Node 22.15+ / 23+）
- Node.js with zstd support in `node:zlib` (Node 22.15+ / 23+)
- DeepSeek Harness web profile（默认 `dsh web`）
- DeepSeek Harness web profile (default `dsh web`)
- 已配置 OpenCode Go 套餐或 DeepSeek API Key（设置 → 模型）
- An OpenCode Go plan or a DeepSeek API key configured (Settings → Models)

## 🗑️ 卸载 Uninstall

删除 patch 行，然后执行：Remove the patch row, then:

```sh
dsh plugin --profile web remove dsh-quota-bar
```

## 📄 许可 License

MIT
