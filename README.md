# dsh-quota-bar

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) web-GUI plugin: a **quota bar** in the session header's right edge with a horizontal dashboard.

## Features

- **Quota pill** in the session header (right edge):
  - **OpenCode Go** (`opencode-go`): worst-window remaining percent; the dropdown shows the three usage windows (5h rolling / weekly / monthly) with percent used, plan limit and reset time. Data: `GET https://opencode.ai/zen/go/v1/usage`.
  - **DeepSeek API** (`deepseek-official`): account total balance; the dropdown shows total / topped-up / granted balance and availability. Data: `GET https://api.deepseek.com/user/balance`.
- **Horizontal dashboard** on click:
  1. Quota row: three window cards (progress bar + used/remaining % + reset time) or the balance card.
  2. Current-session stats chips: cache-hit rate / input / output / context occupancy (live from the host `tokenUsage` / `contextPressure` projections).
  3. **Model spend**: the host aggregates every durable session log (`~/.dsh/sessions/**/session.jsonl.zstd`, zstd multi-frame decode, per-(turn,step) last sample, attributed to the model of the latest `request/header`), prices it with the pi-ai model catalog (USD per 1M tokens), and shows per-model tokens and estimated cost with horizontal cost-share bars plus a total. ~15s cache.

The provider is auto-detected from the `agent-default-model` settings namespace on every query. API keys are resolved through the DSH credentials seam (`OPENCODE_GO_API_KEY` / `DEEPSEEK_API_KEY`, with the OpenCode CLI `auth.json` fallback) and never leave the host.

## Install

```sh
dsh plugin --profile web add "github:Crayonnan/DeepSeek-harness-Extension"
```

Add the plugin row to your profile's patch layer (`$DSH_HOME/profiles/web/cordis.patch.yml`):

```yaml
- insert:
    - id: quota-bar
      name: 'dsh-quota-bar'
```

Restart `dsh web` (the client bundle hot-reloads on refresh; host changes need a restart).

## Configuration

```yaml
- id: quota-bar
  name: dsh-quota-bar
  config:
    opencodeUsageUrl: https://opencode.ai/zen/go/v1/usage  # default
    deepseekBaseUrl: https://api.deepseek.com              # default
    timeoutMs: 15000                                       # default
    sessionsRoot: <absolute path>                          # optional; defaults to $DSH_HOME/sessions
    modelCosts:                                            # optional; overrides catalog pricing (USD per 1M tokens)
      kimi-k3: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 }
```

Pricing priority: built-in table < pi-ai model catalog (<provider>.json) < `modelCosts`.

## Requirements

- Node.js with zstd support in `node:zlib` (Node 22.15+ / 23+)
- DeepSeek Harness web profile (default `dsh web`)
- An OpenCode Go plan or a DeepSeek API key configured in Settings → Models

## Uninstall

Remove the patch row, then `dsh plugin --profile web remove dsh-quota-bar`.

## License

MIT
