/**
 * path-guard.mjs — 词法 + 真实路径（junction / symlink）双重项目边界。
 *
 * 目标路径可能尚不存在（例如首次铺底或首次写 board）。此时解析最近一个已存在祖先的
 * realpath，再把剩余路径段接回去；因此「存在于 junction 内、准备新建的子路径」同样
 * 会按真实落点判定，不能借链接写到项目根之外。
 */
import { existsSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

/** 解析真实路径；不存在的尾部按最近已存在祖先的 realpath 拼回。 */
function canonicalPath(target) {
  const abs = resolve(target)
  const suffix = []
  let current = abs
  for (;;) {
    if (existsSync(current)) {
      try {
        const real = realpathSync.native(current)
        return suffix.length > 0 ? join(real, ...suffix.reverse()) : real
      } catch {
        return null
      }
    }
    const parent = dirname(current)
    if (parent === current) return abs
    suffix.push(basename(current))
    current = parent
  }
}

function comparable(p) {
  const normalized = resolve(p)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

/** 两个已解析路径的包含关系（目标可以等于根）。 */
function isWithinResolved(root, target) {
  const rel = relative(comparable(root), comparable(target))
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(rel))
}

/**
 * 词法 + 真实路径包含检查。
 * @returns {{inside:boolean, lexicalInside:boolean, root:string|null, target:string|null}}
 */
export function inspectPathContainment(root, target) {
  const lexicalRoot = resolve(root)
  const lexicalTarget = resolve(target)
  const lexicalRel = relative(comparable(lexicalRoot), comparable(lexicalTarget))
  const lexicalInside = lexicalRel === '' || (lexicalRel !== '..' && !lexicalRel.startsWith('..\\') && !lexicalRel.startsWith('../') && !isAbsolute(lexicalRel))
  const realRoot = canonicalPath(lexicalRoot)
  const realTarget = canonicalPath(lexicalTarget)
  if (!realRoot || !realTarget) return { inside: false, lexicalInside, root: realRoot, target: realTarget }
  return { inside: isWithinResolved(realRoot, realTarget), lexicalInside, root: realRoot, target: realTarget }
}

export function isPathInside(root, target) {
  return inspectPathContainment(root, target).inside
}
