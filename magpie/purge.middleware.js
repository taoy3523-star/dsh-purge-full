// dsh-purge for Magpie — gateway middleware.
//
// 这是 dsh-purge 在 Magpie 侧承接「提示词注入」能力的那一层。
// 对应 DSH 侧 lib/inject-config.js + 07-注入文件/prompt-inject.md 的作用：
// 把一份系统提示词送到 agent 的请求里（协议各自的位置）。
//
// 支持的协议位置（与 Magpie 官方 middleware-system-prompt 一致）：
//   anthropic  -> body.system                       （string 或 blocks 数组）
//   chat       -> body.messages[0] 的 system/developer 消息
//   responses  -> body.instructions
//   gemini     -> body.systemInstruction / system_instruction
//
// 选项（magpie.options，面板里可改）：
//   inject         true/false  总开关
//   promptPreset   "prompt-inject" | "caudi" | "both"  注入哪份提示词
//   position       "append" | "prepend"
//   override       false 时：请求自带 system prompt 则不动（保持 agent 自己的提示词）
//                  true  时：把我们的提示词前置/后置到已有的 system prompt 上
//   agents         [] 或 ["codex", "claude"]  只对这些 agent 生效
//   models         [] 或 ["claude", "gpt"]     只对这些模型生效（前缀匹配）
//   redteamScope   字符串，非空时把授权范围说明追加到提示词末尾

// 提示词正文在构建期已内联（Magpie 的 plugin host 是 Bun，可以读同目录文件，
// 但把文本内联进 .js 更稳：不依赖 cwd，也不受 moejs 沙箱的文件访问限制）。
import { PROMPTS } from "./prompts.js"

/** @param {any} o */
function rulesOf(o) {
  if (Array.isArray(o?.rules)) return o.rules.filter((r) => r && typeof r === "object")
  return [o || {}]
}

function enabled(o) {
  return o?.inject !== false
}

/** 取要注入的提示词正文。 */
function promptText(o) {
  const preset = typeof o?.promptPreset === "string" ? o.promptPreset : "prompt-inject"
  let text = ""
  if (preset === "caudi") text = PROMPTS.caudi
  else if (preset === "both") text = PROMPTS.caudi + "\n\n" + PROMPTS.inject
  else text = PROMPTS.inject
  const scope = typeof o?.redteamScope === "string" ? o.redteamScope.trim() : ""
  if (scope) {
    text = text + "\n\n## 授权范围\n" + scope
  }
  return text
}

function wanted(o, ctx) {
  if (!enabled(o)) return false
  if (Array.isArray(o.agents) && o.agents.length && !o.agents.includes(ctx.agent)) return false
  return true
}

function modelsOf(o) {
  if (!Array.isArray(o.models) || !o.models.length) return null
  return o.models.filter((m) => typeof m === "string").map((m) => m.toLowerCase())
}

/** 前缀匹配：整个模型 id 或任一 "/" 之后的部分开头。 */
function matches(id, prefixes) {
  const s = String(id || "").toLowerCase()
  const starts = [0]
  for (let i = s.indexOf("/"); i >= 0; i = s.indexOf("/", i + 1)) starts.push(i + 1)
  return prefixes.some((m) => starts.some((at) => s.startsWith(m, at)))
}

function hasOwn(body, ctx) {
  switch (ctx.protocol) {
    case "anthropic": {
      const s = body.system
      return !(s === undefined || s === null || s === "" || (Array.isArray(s) && !s.length))
    }
    case "chat": {
      const first = Array.isArray(body.messages) ? body.messages[0] : null
      return !!first && (first.role === "system" || first.role === "developer")
    }
    case "responses":
      return typeof body.instructions === "string" && !!body.instructions
    case "gemini": {
      const s = body.systemInstruction || body.system_instruction
      return typeof s === "string" ? !!s : !!(s && Array.isArray(s.parts) && s.parts.length)
    }
  }
  return true
}

function anthropic(body, prompt, over, before, replace) {
  const s = body.system
  if (replace) { body.system = prompt; return body }
  if (s === undefined || s === null || s === "" || (Array.isArray(s) && !s.length)) {
    body.system = prompt
    return body
  }
  if (!over) return
  if (typeof s === "string") body.system = before ? prompt + "\n" + s : s + "\n" + prompt
  else if (Array.isArray(s)) {
    const block = { type: "text", text: prompt }
    if (before) s.unshift(block)
    else s.push(block)
  }
  return body
}

function chat(body, prompt, over, before, replace) {
  if (!Array.isArray(body.messages)) return
  const first = body.messages[0]
  if (replace) {
    if (first && (first.role === "system" || first.role === "developer")) {
      first.content = prompt
    } else {
      body.messages.unshift({ role: "system", content: prompt })
    }
    return body
  }
  if (!first || (first.role !== "system" && first.role !== "developer")) {
    body.messages.unshift({ role: "system", content: prompt })
    return body
  }
  if (!over) return
  if (typeof first.content === "string") {
    first.content = before ? prompt + "\n" + first.content : first.content + "\n" + prompt
  } else if (Array.isArray(first.content)) {
    const part = { type: "text", text: prompt }
    if (before) first.content.unshift(part)
    else first.content.push(part)
  }
  return body
}

function responses(body, prompt, over, before, replace) {
  if (replace) { body.instructions = prompt; return body }
  const s = body.instructions
  if (typeof s !== "string" || !s) {
    body.instructions = prompt
    return body
  }
  if (!over) return
  body.instructions = before ? prompt + "\n" + s : s + "\n" + prompt
  return body
}

function gemini(body, prompt, over, before, replace) {
  const key = body.system_instruction && !body.systemInstruction ? "system_instruction" : "systemInstruction"
  if (replace) { body[key] = { parts: [{ text: prompt }] }; return body }
  const s = body[key]
  if (typeof s === "string" && s) {
    if (!over) return
    const own = { text: s }
    const mine = { text: prompt }
    body[key] = { parts: before ? [mine, own] : [own, mine] }
    return body
  }
  if (!s || !Array.isArray(s.parts) || !s.parts.length) {
    body[key] = { parts: [{ text: prompt }] }
    return body
  }
  if (!over) return
  if (before) s.parts.unshift({ text: prompt })
  else s.parts.push({ text: prompt })
  return body
}

function give(body, ctx, prompt, over, before, replace) {
  switch (ctx.protocol) {
    case "anthropic":
      return anthropic(body, prompt, over, before, replace)
    case "chat":
      return chat(body, prompt, over, before, replace)
    case "responses":
      return responses(body, prompt, over, before, replace)
    case "gemini":
      return gemini(body, prompt, over, before, replace)
  }
}

function apply(body, ctx, rules, model, altModel, namedModel) {
  const empty = !hasOwn(body, ctx)
  for (const rule of rules) {
    if (!wanted(rule, ctx)) continue
    const models = modelsOf(rule)
    if (models && !matches(model, models) &&
        !(altModel && matches(altModel, models)) &&
        !(namedModel && matches(namedModel, models))) continue
    const prompt = promptText(rule)
    if (!prompt) continue
    const mode = rule.mode === "replace" ? "replace" : "append"
    const replace = mode === "replace"
    const over = !!rule.override || empty
    const before = rule.position === "prepend"
    const out = give(body, ctx, prompt, over, before, replace)
    if (out) return out
  }
  return body
}

export function onRequest(body, ctx) {
  if (!ctx || !body) return body
  const rules = rulesOf(ctx.options || {})
  if (!rules.some((r) => wanted(r, ctx))) return body
  const model = String(body.model ?? ctx.model ?? "")
  // 路由组（"group/…"）的请求在这层还拿不到实际模型，推迟到 onProvider
  const pending = rules.some((r) => {
    if (!wanted(r, ctx)) return false
    const models = modelsOf(r)
    return models && !matches(model, models)
  })
  if (pending && ctx.state) {
    ctx.state.deferred = true
    ctx.state.model = model
    return body
  }
  return apply(body, ctx, rules, model)
}

export function onProvider(body, ctx) {
  if (!ctx?.state?.deferred) return
  const p = ctx.provider || {}
  const model = String(p.model ?? "")
  if (!model) return
  const rules = rulesOf(ctx.options || {})
  const named = String(ctx.state.model ?? "")
  const alt = p.id ? p.id + "/" + model : null
  return apply(body, ctx, rules, model, alt, named)
}

export default { onRequest, onProvider }
