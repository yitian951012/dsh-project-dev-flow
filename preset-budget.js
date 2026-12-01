/**
 * preset-budget — 预设内工具预算（J3）。
 *
 * 机制（按 DSH 0.2.3-alpha.3 源码复核，非推断）：
 * - `mountPreset` 在挂载前强制要求 scoped ctx（dsh-agent-preset-registry lib/index.js:218-219），
 *   所以预设行**必然**拿得到作用域，unscoped 不可达。
 * - 该作用域是 **preset revision 作用域**（同文件 :516-518 的 createScope(this.owner, key)），
 *   一次挂载覆盖这个 revision 下的全部 agent，含 subagent。
 * - `restrict({ deny })` 过滤 agent 继承来的候选；运行态契约原文是「本作用域自己的注册与
 *   inclusion 不受影响」，`deny` 接受尚无提供者的名字，因此可以先声明预算。
 *
 * 现实边界（重要，别把它当"修宿主缺陷"）：
 * - **web / desktop**：`dsh-web-app/cordis.patch.yml:649-662` 已在 profile 根把
 *   tool-subagent-control / tool-subagent / tool-subagent-fork / workflow-ptc / tool-workflow
 *   逐个 disabled，再由各 preset 自行声明。本 preset 不声明 → 这两簇对它的 agent 本来就不存在
 *   → 本行当前是**空操作**。
 * - **只装 `dsh-base` 的 profile（headless / tui / 自建）**：这些行留在全局层，每个 agent 都继承
 *   → 本行**真正生效**。
 * 保留它是防未来编排变化的护栏，价值在那半边。
 *
 * 降级：预算属优化，不是不可退让项，但只对「unscoped」这一条已知原因降级并走 logger；
 * 其余错误照常抛出——否则宿主将来新增的校验会被永久静默，测试也锁不住。
 */
export const name = 'project-dev-flow-budget'
export const inject = ['tools']

/** 本模式用不到的成簇工具名。 */
export const DENIED = ['subagent_fork', 'workflow']

/** 唯一允许降级的错误原因：宿主要求 scoped context。 */
const UNSCOPED = /requires a scoped context/i

export function apply(ctx) {
  ctx.effect(() => {
    try {
      return ctx.tools.restrict({ deny: DENIED })
    } catch (error) {
      const message = String(error?.message ?? error)
      if (!UNSCOPED.test(message)) throw error
      // 降级必须可见：宿主对非致命信息统一走 logger，不裸写 console。
      const warn = typeof ctx.logger?.warn === 'function' ? ctx.logger.warn.bind(ctx.logger) : console.error
      warn(`[dsh-project-dev-flow] 工具预算未生效（restrict 要求 scoped context）：${message}`)
      return () => {}
    }
  }, 'project-dev-flow: preset budget')
}
