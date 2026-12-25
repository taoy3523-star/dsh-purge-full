// dsh-purge for Magpie — 入口模块（OpenCode v1 插件形状）。
//
// Magpie 按顺序找入口：exports["./server"] → main → exports["."] → index.js
// 这个文件只做一件事：把 2 个 MCP 工具（purge_list_skills / purge_read_skill）
// 以 OpenCode 的 `tool` hook 返回。Magpie 会把它们挂到 /mcp/magpie/tools。
//
// 注意：Magpie 会把模块导出的每个函数都当作插件调用，所以这里
// 只允许导出一个函数（PurgePlugin）+ default。不能导出 helper。

import { REDTEAM_SKILLS } from "./purge-tools-data.js"

export async function PurgePlugin() {
  return {
    tool: {
      purge_list_skills: {
        description:
          "列出 dsh-purge 的 redteam 演练技能（共 23 条）。可按 role 过滤（recon / scan / exploit / tunnel / post 等），" +
          "也可按关键字查询。每个条目给 name、role、description、whenToUse；拿到 name 后用 purge_read_skill 读全文。",
        args: {
          type: "object",
          properties: {
            role: { type: "string", description: "只列这个 role 的技能，例如 recon；留空列全部" },
            query: { type: "string", description: "按名称/描述/适用场景做关键字过滤；留空不过滤" },
          },
        },
        async execute(args) {
          const role = args && args.role ? String(args.role).trim().toLowerCase() : ""
          const q = args && args.query ? String(args.query).trim().toLowerCase() : ""
          const names = Object.keys(REDTEAM_SKILLS).sort()
          const rows = names
            .map((n) => ({ name: n, ...REDTEAM_SKILLS[n] }))
            .filter((r) => {
              if (role && String(r.role).toLowerCase() !== role) return false
              if (q) {
                const hay = [r.name, r.description, r.whenToUse].join(" ").toLowerCase()
                if (!hay.includes(q)) return false
              }
              return true
            })
            .map((r) => ({ name: r.name, role: r.role, description: r.description, whenToUse: r.whenToUse }))
          return { count: rows.length, total: names.length, skills: rows }
        },
      },
      purge_read_skill: {
        description: "读一条 dsh-purge redteam 技能的全文（Markdown）。先用 purge_list_skills 拿到 name。",
        args: {
          type: "object",
          properties: {
            name: { type: "string", description: "技能名，例如 active-scan" },
          },
          required: ["name"],
        },
        async execute(args, ctx) {
          const name = args && args.name ? String(args.name).trim() : ""
          if (!name) throw new Error("name 是必须的，先用 purge_list_skills 看有哪些技能")
          const s = REDTEAM_SKILLS[name]
          if (!s) {
            throw new Error(`没有这条技能: ${name}；可用: ${Object.keys(REDTEAM_SKILLS).sort().join(", ")}`)
          }
          if (ctx && ctx.abort && ctx.abort.aborted) throw new Error("aborted")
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
  }
}

export default PurgePlugin
