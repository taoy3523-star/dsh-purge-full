// dsh-purge for Magpie — MCP tools.
//
// 把 dsh-purge 的 23 条 redteam 技能（DSH 侧 01-Purge插件本体/.../skills/redteam）
// 变成 agent 可调用的工具。Magpie 会把这些工具挂到它自己的 MCP 服务器
//  /mcp/magpie/tools 下，名字是 <插件短名>_<工具名> = purge_list_skills / purge_read_skill。
//
// 对应 DSH 侧：技能不再靠宿主注入，而是让 agent 主动查、主动读。

import { REDTEAM_SKILLS } from "./skills.js"

const NAMES = Object.keys(REDTEAM_SKILLS).sort()

function indexRow(name) {
  const s = REDTEAM_SKILLS[name]
  if (!s) return null
  return { name, role: s.role, description: s.description, whenToUse: s.whenToUse }
}

export const PurgeTools = async () => ({
  tool: {
    list_skills: {
      description:
        "列出 dsh-purge 的 redteam 演练技能（共 23 条）。可按 role 过滤：recon / scan / exploit / tunnel / post 等。" +
        "每个条目给 name、role、description、whenToUse；拿到 name 后用 read_skill 读全文。",
      args: {
        type: "object",
        properties: {
          role: { type: "string", description: "只列这个 role 的技能，例如 recon；留空列全部" },
          query: { type: "string", description: "按名称/描述/适用场景做关键字过滤；留空不过滤" },
        },
      },
      async execute(args) {
        const role = args?.role ? String(args.role).trim().toLowerCase() : ""
        const q = args?.query ? String(args.query).trim().toLowerCase() : ""
        const rows = NAMES.map(indexRow).filter((r) => {
          if (role && String(r.role).toLowerCase() !== role) return false
          if (q) {
            const hay = [r.name, r.description, r.whenToUse].join(" ").toLowerCase()
            if (!hay.includes(q)) return false
          }
          return true
        })
        return { count: rows.length, total: NAMES.length, skills: rows }
      },
    },
    read_skill: {
      description:
        "读一条 dsh-purge redteam 技能的全文（Markdown）。先用 list_skills 拿到 name。",
      args: {
        type: "object",
        properties: {
          name: { type: "string", description: "技能名，例如 active-scan" },
        },
        required: ["name"],
      },
      async execute(args, ctx) {
        const name = String(args?.name ?? "").trim()
        if (!name) throw new Error("name 是必须的，先用 list_skills 看有哪些技能")
        const s = REDTEAM_SKILLS[name]
        if (!s) {
          throw new Error(`没有这条技能: ${name}；可用: ${NAMES.join(", ")}`)
        }
        const signal = ctx?.abort
        if (signal?.aborted) throw new Error("aborted")
        return {
          name,
          role: s.role,
          description: s.description,
          whenToUse: s.whenToUse,
          body: s.body,
        }
      },
    },
  },
})

export default PurgeTools
