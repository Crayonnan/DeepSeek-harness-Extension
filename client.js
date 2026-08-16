// Client half of dsh-quota-bar.
// Hand-written browser bundle in the lazy-CJS format the client module loader
// expects. Registers a "conversation.session.header.utilities" entry (a pill in
// the session header's right edge). The dropdown is a horizontal dashboard:
//   - quota row: three OpenCode Go usage windows side by side (or the DeepSeek
//     balance card),
//   - stats chips: current-session cache-hit rate, input/output tokens and
//     context occupancy in one row,
//   - model spend: per-model tokens and estimated USD (from the host usage()
//     aggregation over all durable session logs) with cost-share bars.
window.__ModuleLoader__.load({
  id: "dsh-quota-bar",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");

    const NS = "quotaBar";
    const inject = ["slots", "locale", "remote", "sessions"];

    const zh = {
      pillLoading: "额度…",
      pillUnsupported: "额度 N/A",
      pillRemaining: "余 {percent}%",
      cacheHit: "缓存 {percent}%",
      detailTitle: "额度详情",
      refresh: "刷新",
      close: "关闭",
      loading: "查询中…",
      updatedAt: "更新于 {time}",
      provider: "提供商",
      model: "模型",
      reasonNotInModels: "尚未在「设置 → 模型」中添加对应提供商。",
      reasonNoApiKey: "未找到 API Key（请检查凭据配置）。",
      reasonNoDefaultModel: "未设置默认模型。",
      errUnauthorized: "API Key 无效或已过期（401/403）。",
      errNetwork: "网络请求失败，请稍后重试。",
      errBadJson: "接口响应解析失败。",
      errHttp: "接口返回 HTTP {status}。",
      errRemote: "远端调用失败：{message}",
      unsupportedBody: "当前提供商「{provider}」暂不支持额度查询（支持 opencode-go 与 deepseek-official）。",
      rolling: "5h 滚动",
      weekly: "每周",
      monthly: "每月",
      limit: "限额",
      resetsAt: "重置",
      used: "已用",
      remaining: "剩余",
      unknown: "未知",
      balanceTotal: "总余额",
      balanceToppedUp: "充值",
      balanceGranted: "赠送",
      balanceAvailable: "余额充足",
      balanceUnavailable: "余额不足",
      sessionStats: "当前会话",
      cacheHitRate: "缓存命中",
      tokensIn: "输入",
      tokensOut: "输出",
      contextUsage: "上下文",
      spendTitle: "模型花费",
      spendScope: "{n} 个会话",
      total: "合计",
      costUnknown: "定价未知",
      noData: "暂无数据",
    };
    const en = {
      pillLoading: "quota…",
      pillUnsupported: "quota N/A",
      pillRemaining: "{percent}% left",
      cacheHit: "cache {percent}%",
      detailTitle: "Quota details",
      refresh: "Refresh",
      close: "Close",
      loading: "Loading…",
      updatedAt: "Updated {time}",
      provider: "Provider",
      model: "Model",
      reasonNotInModels: "The provider is not added under Settings → Models yet.",
      reasonNoApiKey: "No API key found (check your credentials).",
      reasonNoDefaultModel: "No default model configured.",
      errUnauthorized: "API key is invalid or expired (401/403).",
      errNetwork: "Network request failed, try again later.",
      errBadJson: "Failed to parse the response.",
      errHttp: "HTTP {status} from the endpoint.",
      errRemote: "Remote call failed: {message}",
      unsupportedBody: "Provider \"{provider}\" is not supported for quota lookup (opencode-go and deepseek-official are).",
      rolling: "5h rolling",
      weekly: "Weekly",
      monthly: "Monthly",
      limit: "limit",
      resetsAt: "resets",
      used: "used",
      remaining: "left",
      unknown: "unknown",
      balanceTotal: "Total",
      balanceToppedUp: "top-up",
      balanceGranted: "granted",
      balanceAvailable: "Balance available",
      balanceUnavailable: "Balance low",
      sessionStats: "Current session",
      cacheHitRate: "Cache hit",
      tokensIn: "Input",
      tokensOut: "Output",
      contextUsage: "Context",
      spendTitle: "Model spend",
      spendScope: "{n} sessions",
      total: "Total",
      costUnknown: "pricing unknown",
      noData: "No data yet",
    };

    // Client-side Remote contribution. The result codec is a pass-through
    // parser: the Host validates against its own zod schemas before crossing
    // the wire; this side only needs the strict descriptor shapes to mount.
    const TYPERT_REMOTE = {
      package: "dsh-quota-bar",
      descriptors: [
        {
          id: "dsh-quota-bar#quotaBar/status",
          service: "quotaBar",
          namespace: "quotaBar",
          method: "status",
          invocation: { kind: "direct" },
          parameters: [],
          result: {
            mode: "strict",
            typeSymbol: "dsh-quota-bar#QuotaBarStatus",
            schema: { parse(value) { return value; } },
          },
        },
        {
          id: "dsh-quota-bar#quotaBar/usage",
          service: "quotaBar",
          namespace: "quotaBar",
          method: "usage",
          invocation: { kind: "direct" },
          parameters: [],
          result: {
            mode: "strict",
            typeSymbol: "dsh-quota-bar#QuotaBarUsage",
            schema: { parse(value) { return value; } },
          },
        },
      ],
    };

    // OpenCode Go plan limits (context only; the usage endpoint does not
    // return them). Display-only.
    const LIMITS = { rolling: "$12", weekly: "$30", monthly: "$60" };

    const CSS = [
      ".dqb-root{position:relative;display:inline-flex;align-items:center;font:inherit}",
      ".dqb-pill{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);border-radius:999px;padding:2px 10px;font-size:12px;line-height:20px;cursor:pointer;white-space:nowrap}",
      ".dqb-pill:hover{background:var(--dsw-alias-bg-layer-1)}",
      ".dqb-pill:disabled{opacity:.6;cursor:default}",
      ".dqb-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-business-primary);flex:none}",
      ".dqb-dot.warn{background:var(--dsw-alias-state-error-primary)}",
      ".dqb-sep{color:var(--dsw-alias-label-tertiary)}",
      ".dqb-sub{color:var(--dsw-alias-label-tertiary)}",
      ".dqb-panel{position:fixed;z-index:1000;width:400px;max-height:76vh;overflow:auto;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);border-radius:12px;box-shadow:0 10px 32px rgba(0,0,0,.32);padding:12px 14px;display:flex;flex-direction:column;gap:10px}",
      ".dqb-head{display:flex;align-items:center;justify-content:space-between;gap:8px}",
      ".dqb-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);margin:0}",
      ".dqb-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);margin:0}",
      ".dqb-actions{display:flex;gap:6px}",
      ".dqb-btn{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;border-radius:6px;padding:3px 10px;cursor:pointer}",
      ".dqb-btn:hover{background:var(--dsw-alias-bg-layer-1)}",
      ".dqb-error{font-size:12px;color:var(--dsw-alias-state-error-primary);line-height:1.6;margin:0}",
      ".dqb-hint{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.6;margin:0}",
      ".dqb-row{display:flex;gap:8px}",
      // quota windows row
      ".dqb-wins{display:flex;gap:8px}",
      ".dqb-win{flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px}",
      ".dqb-win-name{font-size:11px;color:var(--dsw-alias-label-secondary);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".dqb-win-pct{font-size:16px;font-weight:700;color:var(--dsw-alias-label-primary);margin:0;line-height:1.1}",
      ".dqb-win-pct small{font-size:10px;font-weight:400;color:var(--dsw-alias-label-tertiary)}",
      ".dqb-win-reset{font-size:10px;color:var(--dsw-alias-label-tertiary);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".dqb-track{height:5px;border-radius:3px;background:var(--dsw-alias-bg-layer-3);overflow:hidden}",
      ".dqb-fill{height:100%;border-radius:3px;background:linear-gradient(90deg,var(--dsw-alias-state-business-primary),var(--dsw-alias-state-business-primary));transition:width .25s ease}",
      ".dqb-fill.warn{background:linear-gradient(90deg,var(--dsw-alias-state-error-primary),var(--dsw-alias-state-error-primary))}",
      // balance card
      ".dqb-bal{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;flex:1;min-width:0}",
      ".dqb-bal-top{display:flex;justify-content:space-between;align-items:center;gap:8px}",
      ".dqb-bal-total{font-size:20px;font-weight:700;color:var(--dsw-alias-label-primary);margin:0}",
      ".dqb-bal-detail{display:flex;gap:10px;font-size:11px;color:var(--dsw-alias-label-tertiary)}",
      ".dqb-badge{font-size:10px;border-radius:4px;padding:1px 6px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}",
      ".dqb-badge.ok{color:var(--dsw-alias-state-business-primary)}",
      ".dqb-badge.bad{color:var(--dsw-alias-state-error-primary)}",
      // stats chips
      ".dqb-chips{display:flex;gap:6px}",
      ".dqb-chip{flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:8px;padding:5px 8px;display:flex;flex-direction:column;gap:1px;align-items:center}",
      ".dqb-chip b{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);line-height:1.2;white-space:nowrap}",
      ".dqb-chip span{font-size:10px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}",
      // spend section
      ".dqb-section{display:flex;justify-content:space-between;align-items:baseline;margin:2px 0 0}",
      ".dqb-section b{font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary);text-transform:uppercase;letter-spacing:.04em}",
      ".dqb-section span{font-size:10px;color:var(--dsw-alias-label-tertiary)}",
      ".dqb-spend{display:flex;flex-direction:column;gap:7px}",
      ".dqb-spend-row{display:flex;flex-direction:column;gap:2px}",
      ".dqb-spend-top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}",
      ".dqb-spend-name{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".dqb-spend-cost{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}",
      ".dqb-spend-cost.unknown{color:var(--dsw-alias-label-tertiary);font-weight:400}",
      ".dqb-spend-toks{font-size:10px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".dqb-spend-bar{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}",
      ".dqb-spend-fill{height:100%;border-radius:2px;background:linear-gradient(90deg,var(--dsw-alias-state-business-primary),var(--dsw-alias-state-business-primary));transition:width .25s ease}",
      ".dqb-total{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid var(--dsw-alias-border-l2);padding-top:7px}",
      ".dqb-total span{font-size:11px;color:var(--dsw-alias-label-tertiary)}",
      ".dqb-total b{font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary)}",
      "@keyframes dqb-spin{to{transform:rotate(360deg)}}",
      ".dqb-spin{display:inline-block;width:12px;height:12px;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-state-business-primary);border-radius:50%;animation:dqb-spin .8s linear infinite;vertical-align:-2px}",
    ].join("\n");
    if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css='dsh-quota-bar']") === null) {
      const tag = document.createElement("style");
      tag.dataset.plugin = "dsh-quota-bar";
      tag.dataset.pluginCss = "dsh-quota-bar";
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    function fmtTime(d) {
      try { return d.toLocaleTimeString(); } catch { return ""; }
    }
    function fmtReset(resetsAt, unknownText) {
      if (!resetsAt) return unknownText;
      const d = new Date(resetsAt);
      if (Number.isNaN(d.getTime())) return resetsAt;
      return d.toLocaleString();
    }
    function fmtTokens(n) {
      if (typeof n !== "number" || !Number.isFinite(n)) return "0";
      if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
      if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
      return String(n);
    }
    function fmtUsd(v) {
      if (typeof v !== "number" || !Number.isFinite(v)) return "—";
      if (v >= 100) return "$" + v.toFixed(0);
      if (v >= 10) return "$" + v.toFixed(1);
      if (v >= 0.01) return "$" + v.toFixed(2);
      return "$" + v.toFixed(4);
    }
    function billedInput(usage) {
      return (usage.uncachedInputTokens || 0) + (usage.cacheReadTokens || 0) + (usage.cacheWriteTokens || 0);
    }
    function cacheHitPercent(usage) {
      const d = billedInput(usage);
      return d === 0 ? null : Math.round((usage.cacheReadTokens || 0) / d * 100);
    }
    function currencyPrefix(code) {
      if (code === "CNY") return "¥";
      if (code === "USD") return "$";
      if (code === "EUR") return "€";
      return (code || "") + " ";
    }
    function worstWindow(usage) {
      let worst = null;
      for (const key of ["rolling", "weekly", "monthly"]) {
        const w = usage && usage[key];
        if (w && typeof w.percent === "number" && (worst === null || w.percent > worst)) worst = w.percent;
      }
      return worst;
    }
    function modelHitPercent(m) {
      const d = (m.inputTokens || 0) + (m.cacheReadTokens || 0) + (m.cacheWriteTokens || 0);
      return d === 0 ? null : Math.round((m.cacheReadTokens || 0) / d * 100);
    }

    function useProjectionValue(source) {
      return React.useSyncExternalStore(
        source ? (cb) => source.subscribe(cb) : () => () => {},
        source ? () => source.getSnapshot() : () => undefined,
        source ? () => source.getSnapshot() : () => undefined
      );
    }

    // ── quota row ───────────────────────────────────────────────────────────

    function WinCard(props) {
      const w = props.w;
      const pct = w && typeof w.percent === "number" ? Math.max(0, Math.min(100, w.percent)) : null;
      return React.createElement("div", { className: "dqb-win" },
        React.createElement("p", { className: "dqb-win-name", title: props.limit + " · " + props.t("resetsAt") + " " + fmtReset(w && w.resetsAt, props.t("unknown")) },
          props.name + " · " + props.limit
        ),
        React.createElement("p", { className: "dqb-win-pct" },
          pct === null ? React.createElement("span", null, props.t("unknown")) : React.createElement(React.Fragment, null, pct + "%", React.createElement("small", null, " " + props.t("used"))),
          pct !== null ? React.createElement("small", null, " · " + (100 - pct) + "% " + props.t("remaining")) : null
        ),
        React.createElement("div", { className: "dqb-track" },
          React.createElement("div", { className: "dqb-fill" + (pct !== null && pct >= 90 ? " warn" : ""), style: { width: (pct || 0) + "%" } })
        ),
        React.createElement("p", { className: "dqb-win-reset" }, props.t("resetsAt") + " " + fmtReset(w && w.resetsAt, props.t("unknown")))
      );
    }

    function QuotaRow(props) {
      const t = props.t;
      if (props.kind === "opencode") {
        const usage = props.usage || {};
        return React.createElement("div", { className: "dqb-wins" },
          React.createElement(WinCard, { name: t("rolling"), limit: LIMITS.rolling, w: usage.rolling, t }),
          React.createElement(WinCard, { name: t("weekly"), limit: LIMITS.weekly, w: usage.weekly, t }),
          React.createElement(WinCard, { name: t("monthly"), limit: LIMITS.monthly, w: usage.monthly, t })
        );
      }
      if (props.kind === "deepseek") {
        const balance = props.balance || { isAvailable: null, infos: [] };
        const info = (balance.infos || [])[0];
        return React.createElement("div", { className: "dqb-bal" },
          React.createElement("div", { className: "dqb-bal-top" },
            React.createElement("p", { className: "dqb-bal-total" },
              info ? currencyPrefix(info.currency) + (info.total || "0") : t("unknown")
            ),
            balance.isAvailable === null ? null :
              React.createElement("span", { className: "dqb-badge " + (balance.isAvailable ? "ok" : "bad") },
                balance.isAvailable ? t("balanceAvailable") : t("balanceUnavailable"))
          ),
          info ? React.createElement("div", { className: "dqb-bal-detail" },
            React.createElement("span", null, t("balanceToppedUp") + " " + currencyPrefix(info.currency) + (info.toppedUp || "0")),
            React.createElement("span", null, t("balanceGranted") + " " + currencyPrefix(info.currency) + (info.granted || "0"))
          ) : null
        );
      }
      return null;
    }

    // ── current-session stats chips ─────────────────────────────────────────

    function StatsChips(props) {
      const t = props.t;
      const usage = props.usage;
      const pressure = props.pressure;
      if (!usage && !pressure) return null;
      const hit = usage ? cacheHitPercent(usage) : null;
      const used = pressure ? (pressure.projectedTokens != null ? pressure.projectedTokens : pressure.pressureTokens) : null;
      const occ = used != null && pressure && pressure.contextWindow ? Math.min(100, Math.round(used / pressure.contextWindow * 100)) : null;
      return React.createElement("div", { className: "dqb-chips" },
        React.createElement("div", { className: "dqb-chip" },
          React.createElement("b", null, hit === null ? "—" : hit + "%"),
          React.createElement("span", null, t("cacheHitRate"))
        ),
        React.createElement("div", { className: "dqb-chip" },
          React.createElement("b", null, usage ? fmtTokens(billedInput(usage)) : "—"),
          React.createElement("span", null, t("tokensIn"))
        ),
        React.createElement("div", { className: "dqb-chip" },
          React.createElement("b", null, usage ? fmtTokens(usage.outputTokens || 0) : "—"),
          React.createElement("span", null, t("tokensOut"))
        ),
        React.createElement("div", { className: "dqb-chip" },
          React.createElement("b", null, occ === null ? "—" : occ + "%"),
          React.createElement("span", null, t("contextUsage"))
        )
      );
    }

    // ── per-model spend ─────────────────────────────────────────────────────

    function SpendList(props) {
      const t = props.t;
      const data = props.data;
      if (!data || data.ok === false) {
        return React.createElement("p", { className: "dqb-hint" },
          data && data.error ? data.error : t("noData")
        );
      }
      const models = data.models || [];
      const maxCost = Math.max(0.000001, ...models.map((m) => m.costUsd || 0));
      return React.createElement("div", { className: "dqb-spend" },
        models.length === 0 ? React.createElement("p", { className: "dqb-hint" }, t("noData")) : null,
        models.map((m) => {
          const hit = modelHitPercent(m);
          return React.createElement("div", { key: m.model, className: "dqb-spend-row" },
            React.createElement("div", { className: "dqb-spend-top" },
              React.createElement("span", { className: "dqb-spend-name", title: m.model }, m.model),
              React.createElement("span", { className: "dqb-spend-cost" + (m.costKnown ? "" : " unknown") },
                m.costKnown ? fmtUsd(m.costUsd) : t("costUnknown"))
            ),
            React.createElement("div", { className: "dqb-spend-toks" },
              t("tokensIn") + " " + fmtTokens(m.inputTokens) +
              " · " + t("tokensOut") + " " + fmtTokens(m.outputTokens) +
              (hit !== null ? " · " + t("cacheHitRate") + " " + hit + "%" : "") +
              (m.reasoningTokens > 0 ? " · reasoning " + fmtTokens(m.reasoningTokens) : "")
            ),
            React.createElement("div", { className: "dqb-spend-bar" },
              React.createElement("div", { className: "dqb-spend-fill", style: { width: Math.max(2, Math.round((m.costUsd || 0) / maxCost * 100)) + "%" } })
            )
          );
        }),
        React.createElement("div", { className: "dqb-total" },
          React.createElement("span", null, t("total") + (data.totalCostKnown ? "" : " · " + t("costUnknown"))),
          React.createElement("b", null, fmtUsd(data.totalUsd))
        )
      );
    }

    function errorText(value, t) {
      if (!value) return null;
      if (value.reason === "no-api-key") return t("reasonNoApiKey");
      if (value.reason === "not-in-models") return t("reasonNotInModels");
      if (value.reason === "no-default-model") return t("reasonNoDefaultModel");
      if (value.error === "unauthorized") return t("errUnauthorized");
      if (value.error === "network") return t("errNetwork");
      if (value.error === "bad-json") return t("errBadJson");
      if (typeof value.error === "string" && value.error.indexOf("http-") === 0) return t("errHttp").replace("{status}", value.error.slice(5));
      if (typeof value.error === "string" && value.error) return t("errRemote").replace("{message}", value.error);
      return null;
    }

    function QuotaBarEntry(props) {
      const t = props.t;
      const queryStatus = props.queryStatus;
      const queryUsage = props.queryUsage;
      const [open, setOpen] = React.useState(false);
      const [state, setState] = React.useState({ kind: "idle" });
      const [usageState, setUsageState] = React.useState({ kind: "idle" });
      const [panelPos, setPanelPos] = React.useState(null);
      const rootRef = React.useRef(null);
      const pillRef = React.useRef(null);
      const computePos = React.useCallback(() => {
        const el = pillRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const width = 400;
        return {
          top: Math.round(rect.bottom + 6),
          left: Math.max(8, Math.round(Math.min(rect.right - width, window.innerWidth - width - 8))),
        };
      }, []);

      const usage = useProjectionValue(props.usageSource);
      const pressure = useProjectionValue(props.pressureSource);

      const load = React.useCallback(() => {
        setState((s) => ({ kind: "loading", value: s && s.value }));
        Promise.resolve()
          .then(() => queryStatus())
          .then((result) => {
            if (!result || result.ok === false) {
              setState({ kind: "failure", message: (result && result.error && result.error.message) || "remote failed" });
              return;
            }
            setState({ kind: "done", value: result.value, at: new Date() });
          })
          .catch((e) => setState({ kind: "failure", message: String((e && e.message) || e) }));
        setUsageState((s) => ({ kind: "loading", value: s && s.value }));
        Promise.resolve()
          .then(() => queryUsage())
          .then((result) => {
            if (!result || result.ok === false) {
              setUsageState({ kind: "failure", message: (result && result.error && result.error.message) || "remote failed" });
              return;
            }
            setUsageState({ kind: "done", value: result.value });
          })
          .catch((e) => setUsageState({ kind: "failure", message: String((e && e.message) || e) }));
      }, [queryStatus, queryUsage]);

      React.useEffect(() => { load(); }, [load]);

      React.useEffect(() => {
        if (!open) return undefined;
        setPanelPos(computePos());
        const onDown = (e) => {
          if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
        };
        const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
        const onResize = () => setPanelPos(computePos());
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        window.addEventListener("resize", onResize);
        return () => {
          document.removeEventListener("mousedown", onDown);
          document.removeEventListener("keydown", onKey);
          window.removeEventListener("resize", onResize);
        };
      }, [open, computePos]);

      // Pill summary.
      const hit = usage ? cacheHitPercent(usage) : null;
      let main = t("pillLoading");
      let warn = false;
      const value = state.kind === "done" ? state.value : null;
      if (state.kind === "failure") { main = "⚠"; warn = true; }
      else if (value) {
        const err = errorText(value, t);
        if (err) { main = "⚠"; warn = true; }
        else if (value.kind === "opencode") {
          const worst = worstWindow(value.usage);
          main = worst === null ? "Go —" : "Go " + t("pillRemaining").replace("{percent}", String(100 - worst));
          warn = worst !== null && worst >= 90;
        } else if (value.kind === "deepseek") {
          const info = value.balance && value.balance.infos && value.balance.infos[0];
          main = info ? currencyPrefix(info.currency) + (info.total || "0") : "—";
          warn = value.balance && value.balance.isAvailable === false;
        } else {
          main = t("pillUnsupported");
        }
      }
      const spend = usageState.kind === "done" && usageState.value && usageState.value.totalCostKnown ? fmtUsd(usageState.value.totalUsd) : null;

      const panelStyle = panelPos ? { top: panelPos.top + "px", left: panelPos.left + "px" } : { top: "48px", right: "8px" };
      const panel = open ? React.createElement("div", { className: "dqb-panel", style: panelStyle, role: "dialog", "aria-label": t("detailTitle") },
        React.createElement("div", { className: "dqb-head" },
          React.createElement("div", null,
            React.createElement("p", { className: "dqb-title" }, t("detailTitle")),
            value && value.provider ? React.createElement("p", { className: "dqb-meta" }, t("provider") + ": " + value.provider + (value.model ? " · " + t("model") + ": " + value.model : "")) : null
          ),
          React.createElement("div", { className: "dqb-actions" },
            React.createElement("button", { className: "dqb-btn", onClick: load }, t("refresh")),
            React.createElement("button", { className: "dqb-btn", onClick: () => setOpen(false) }, t("close"))
          )
        ),
        state.kind === "loading" && !value ? React.createElement("p", { className: "dqb-hint" }, React.createElement("span", { className: "dqb-spin" }), " ", t("loading")) : null,
        state.kind === "failure" ? React.createElement("p", { className: "dqb-error" }, state.message) : null,
        value && errorText(value, t) ? React.createElement("p", { className: "dqb-error" }, errorText(value, t)) : null,
        value && !errorText(value, t) ? React.createElement(QuotaRow, { kind: value.kind, usage: value.usage, balance: value.balance, t }) : null,
        value && !errorText(value, t) && value.kind === "unsupported" ? React.createElement("p", { className: "dqb-hint" }, t("unsupportedBody").replace("{provider}", value.provider || "?")) : null,
        React.createElement(StatsChips, { usage, pressure, t }),
        React.createElement("div", { className: "dqb-section" },
          React.createElement("b", null, t("spendTitle")),
          React.createElement("span", null,
            usageState.kind === "done" && usageState.value ? t("spendScope").replace("{n}", String(usageState.value.sessions || 0)) : "")
        ),
        usageState.kind === "loading" && !usageState.value ? React.createElement("p", { className: "dqb-hint" }, React.createElement("span", { className: "dqb-spin" }), " ", t("loading")) : null,
        usageState.kind === "failure" ? React.createElement("p", { className: "dqb-error" }, usageState.message) : null,
        usageState.kind === "done" ? React.createElement(SpendList, { data: usageState.value, t }) : null,
        state.kind === "done" ? React.createElement("p", { className: "dqb-meta" }, t("updatedAt").replace("{time}", fmtTime(state.at))) : null
      ) : null;

      return React.createElement("span", { className: "dqb-root", ref: rootRef },
        React.createElement("button", {
          className: "dqb-pill",
          ref: pillRef,
          onClick: () => { if (!open) load(); setOpen(!open); },
          title: t("detailTitle"),
        },
          React.createElement("span", { className: "dqb-dot" + (warn ? " warn" : "") }),
          React.createElement("span", null, main),
          hit !== null ? React.createElement("span", { className: "dqb-sep" }, "·") : null,
          hit !== null ? React.createElement("span", { className: "dqb-sub" }, t("cacheHit").replace("{percent}", String(hit))) : null,
          spend !== null ? React.createElement("span", { className: "dqb-sep" }, "·") : null,
          spend !== null ? React.createElement("span", { className: "dqb-sub" }, spend) : null
        ),
        panel
      );
    }

    function apply(ctx) {
      const mountReady = ctx.remote.$mount(TYPERT_REMOTE);
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "quota-bar: dictionaries");
      const t = ctx.locale.bind(NS);

      const queryStatus = async () => {
        await mountReady;
        const api = ctx.get("remote.quotaBar");
        if (!api) throw new Error("quotaBar remote is unavailable");
        return api.status();
      };
      const queryUsage = async () => {
        await mountReady;
        const api = ctx.get("remote.quotaBar");
        if (!api) throw new Error("quotaBar remote is unavailable");
        return api.usage();
      };

      ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
        name: "conversation.session.header.utilities",
        id: "quota-bar",
        order: 30,
        locale: NS,
        inject: (sessionId) => ({
          queryStatus,
          queryUsage,
          t,
          usageSource: (() => { try { return ctx.sessions.binding(sessionId)?.session.projections.faceOf("tokenUsage") ?? null; } catch { return null; } })(),
          pressureSource: (() => { try { return ctx.sessions.binding(sessionId)?.session.projections.faceOf("contextPressure") ?? null; } catch { return null; } })(),
        }),
      }, QuotaBarEntry));
    }

    exports.NS = NS;
    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
