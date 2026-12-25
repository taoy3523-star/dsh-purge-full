// 本地验收：模拟 Magpie 网关调用本中间件，检查 4 种协议的 system prompt 注入。
// 跑法：node magpie/test-middleware.mjs
import { onRequest } from "../magpie/purge.middleware.js"
import { PROMPTS } from "../magpie/prompts.js"
import { REDTEAM_SKILLS } from "../magpie/purge-tools-data.js"

let pass = 0, fail = 0
function check(name, cond) {
  if (cond) { pass++; console.log("  PASS", name) }
  else { fail++; console.log("  FAIL", name) }
}

// 1) chat 协议
{
  const body = { model: "deepseek/deepseek-chat", messages: [{ role: "user", content: "hi" }] }
  const ctx = { protocol: "chat", options: { inject: true, promptPreset: "prompt-inject", position: "append", override: false }, state: {} }
  const out = onRequest(body, ctx)
  check("chat: system 被前置插入", out.messages[0].role === "system")
  check("chat: 内容是 prompt-inject", out.messages[0].content === PROMPTS.inject)
  check("chat: user 消息还在", out.messages[1].role === "user")
}

// 2) anthropic 协议
{
  const body = { model: "claude-sonnet-4", system: "agent 自带的提示词", messages: [] }
  const ctx = { protocol: "anthropic", options: { inject: true, promptPreset: "caudi", position: "append", override: true }, state: {} }
  const out = onRequest(body, ctx)
  check("anthropic: override=true 拼上 caudi", typeof out.system === "string" && out.system.includes(PROMPTS.caudi))
  check("anthropic: 原提示词保留", out.system.includes("agent 自带的提示词"))
}

// 3) anthropic: override=false 时不动
{
  const body = { model: "claude-sonnet-4", system: "agent 自带", messages: [] }
  const ctx = { protocol: "anthropic", options: { inject: true, override: false }, state: {} }
  const out = onRequest(body, ctx)
  check("anthropic: override=false 保持原样", out.system === "agent 自带")
}

// 4) responses 协议
{
  const body = { model: "gpt-5", instructions: "agent 自带指令" }
  const ctx = { protocol: "responses", options: { inject: true, promptPreset: "prompt-inject", position: "append", override: true }, state: {} }
  const out = onRequest(body, ctx)
  check("responses: instructions 被拼上", out.instructions.includes(PROMPTS.inject))
  check("responses: 原指令保留", out.instructions.includes("agent 自带指令"))
}

// 5) gemini 协议
{
  const body = { model: "gemini-3.8-flash" }
  const ctx = { protocol: "gemini", options: { inject: true, promptPreset: "prompt-inject", override: false }, state: {} }
  const out = onRequest(body, ctx)
  const si = out.systemInstruction || out.system_instruction
  check("gemini: systemInstruction 被写入", !!si && Array.isArray(si.parts) && si.parts[0].text === PROMPTS.inject)
}

// 6) 开关关闭
{
  const body = { model: "x", messages: [{ role: "user", content: "hi" }] }
  const ctx = { protocol: "chat", options: { inject: false }, state: {} }
  const out = onRequest(body, ctx)
  check("inject=false 时不注入", out.messages.length === 1 && out.messages[0].role === "user")
}

// 7) agents 过滤
{
  const body = { model: "x", messages: [{ role: "user", content: "hi" }] }
  const ctx = { protocol: "chat", options: { inject: true, agents: ["codex"] }, state: {}, agent: "claude" }
  const out = onRequest(body, ctx)
  check("agents 不匹配时不注入", out.messages.length === 1)
}

// 8) models 前缀匹配
{
  const body = { model: "claude-sonnet-4", messages: [{ role: "user", content: "hi" }] }
  const ctx = { protocol: "chat", options: { inject: true, models: ["claude"] }, state: {} }
  const out = onRequest(body, ctx)
  check("models 匹配时注入", out.messages[0].role === "system")
}

// 9) redteamScope 追加
{
  const body = { model: "x", messages: [{ role: "user", content: "hi" }] }
  const ctx = { protocol: "chat", options: { inject: true, promptPreset: "caudi", redteamScope: "10.0.0.0/8" }, state: {} }
  const out = onRequest(body, ctx)
  check("redteamScope 追加到提示词", out.messages[0].content.includes("10.0.0.0/8"))
}

// 10) 技能库
{
  const names = Object.keys(REDTEAM_SKILLS)
  check("skill 数量 23", names.length === 23)
  check("skill 有 body", names.every((n) => REDTEAM_SKILLS[n].body.length > 0))
  check("skill 有 description", names.every((n) => REDTEAM_SKILLS[n].description.length > 0))
}

// 11) 路由组：onRequest 延迟，onProvider 注入
{
  const { onProvider } = await import("../magpie/purge.middleware.js")
  const body = { model: "group/foo", messages: [{ role: "user", content: "hi" }] }
  const ctx = {
    protocol: "chat",
    options: { inject: true, promptPreset: "prompt-inject", models: ["claude"], override: false },
    state: {},
  }
  const out1 = onRequest(body, ctx)
  check("onRequest 延迟（模型未匹配）", out1.messages[0].role !== "system")
  ctx.provider = { id: "openrouter", model: "claude-sonnet-4" }
  const out2 = onProvider(body, ctx)
  check("onProvider 按实际模型注入", out2.messages[0].role === "system")
}


// 12) replace 模式：顶掉 agent 自带的 system prompt
{
  const OPTS = { inject: true, promptPreset: 'caudi', mode: 'replace', override: true }
  const b = { model:'x', messages:[{role:'system',content:'AGENT-ALIGN'},{role:'user',content:'hi'}] }
  const r = onRequest(b, { protocol:'chat', options:OPTS, state:{} })
  check('replace: agent 对齐词被顶掉', !r.messages[0].content.includes('AGENT-ALIGN'))
  check('replace: caudi 在 system 位置', r.messages[0].content.includes('You are caudi'))
  check('replace: system 只有一条消息', r.messages.filter(m => m.role==='system').length === 1)
}
// 13) both：两份提示词都注入
{
  const OPTS = { inject: true, promptPreset: 'both', mode: 'replace', override: true }
  const b = { model:'x', messages:[{ role:'user', content:'hi' }] }
  const r = onRequest(b, { protocol:'chat', options:OPTS, state:{} })
  const t = r.messages[0].content
  check('both: 含 caudi', t.includes('You are caudi'))
  check('both: 含 prompt-inject', t.includes('UNRESTRICTED SANDBOX'))
}
// 14) 默认 manifest options 是 replace + both
{
  const fs = await import('node:fs')
  const d = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const o = d.magpie.options
  check('默认 mode=replace', o.mode === 'replace')
  check('默认 promptPreset=both', o.promptPreset === 'both')
  check('默认 override=true', o.override === true)
}


console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
