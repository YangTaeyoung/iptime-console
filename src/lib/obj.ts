export type Path = string | (string | number)[]

function toKeys(path: Path): (string | number)[] {
  if (Array.isArray(path)) return path
  return path.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k))
}

export function getIn<T = unknown>(obj: unknown, path: Path): T {
  let cur: any = obj
  for (const k of toKeys(path)) {
    if (cur == null) return undefined as T
    cur = cur[k]
  }
  return cur as T
}

export function setIn<T>(obj: T, path: Path, value: unknown): T {
  const keys = toKeys(path)
  const walk = (node: any, i: number): any => {
    if (i === keys.length) return value
    const k = keys[i]
    const base = node ?? (typeof k === 'number' ? [] : {})
    const copy: any = Array.isArray(base) ? [...base] : { ...base }
    copy[k] = walk(base[k], i + 1)
    return copy
  }
  return walk(obj, 0)
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a == null || b == null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ak = Object.keys(a as object)
  const bk = Object.keys(b as object)
  if (ak.length !== bk.length) return false
  return ak.every((k) => deepEqual((a as any)[k], (b as any)[k]))
}

/** 원본 대비 바뀐 최상위 키만 담은 객체 */
export function diffTop<T extends object>(base: T, next: T): Partial<T> {
  const out: Partial<T> = {}
  for (const k of Object.keys(next) as (keyof T)[]) {
    if (!deepEqual(base[k], next[k])) out[k] = next[k]
  }
  return out
}
