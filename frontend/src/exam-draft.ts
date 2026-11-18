import type { ExamProgress } from './api'

/**
 * 一份卷子这一遍做到哪儿了：答案、用时，recorded 是做完一遍后记下的那次成绩，有了就不再重复记。
 *
 * 进度存在后端，换台设备打开接着做；这台设备上也留一份，不小心关了页面、
 * 或者断网时存不上，回来还在。
 *
 * 不靠"谁的时间新"比新旧：页面开着计时就在走，一台放着没动的设备也会显得最新，
 * 拿手里的旧答案把另一台刚做的盖掉。改成记住每份是在后端哪一版上接着做的（base），
 * 后端只收在它眼下那一版上改的；对不上就按题合并 —— 哪台设备动过的题用哪台的，
 * 两边都没动的照旧，用时把两边各自走的加起来。
 */
export interface Draft {
  answers: Record<number, number>
  elapsed: number
  recorded: number | null
}

/** 后端存着的一版。version 是后端给的 updatedAt，原样带回去当版本号，不转成数字（会丢精度） */
export interface Saved extends Draft {
  version: string
}

/**
 * 本机留的那份：眼下这一遍，和它是在后端哪一版上接着做的（后端那时还没有是 null）。
 * base 是 undefined 的是老版本留下的草稿，不知道从哪版来的。
 */
export interface Stored {
  draft: Draft
  base: Saved | null | undefined
  /** 老草稿最后改的时间（毫秒），新的没有 */
  legacyUpdatedAt?: number
}

export function draftKey(userId: number | undefined, examId: number): string {
  return `kotoba:exam-draft:${userId}:${examId}`
}

function asDraft(value: unknown): Draft | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.elapsed !== 'number' || !v.answers || typeof v.answers !== 'object') return null
  const answers: Record<number, number> = {}
  for (const [number, choice] of Object.entries(v.answers as Record<string, unknown>)) {
    if (typeof choice === 'number') answers[Number(number)] = choice
  }
  return {
    answers,
    elapsed: v.elapsed,
    recorded: typeof v.recorded === 'number' ? v.recorded : null,
  }
}

export function readDraft(key: string): Stored | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null')
    const draft = asDraft(raw)
    if (!draft) return null
    if (!('base' in raw)) {
      return {
        draft,
        base: undefined,
        legacyUpdatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
      }
    }
    const base = asDraft(raw.base)
    const version = raw.base?.version
    return {
      draft,
      base: base && typeof version === 'string' ? { ...base, version } : null,
    }
  } catch {
    // 读不出来就当没有
  }
  return null
}

export function writeDraft(key: string, stored: { draft: Draft; base: Saved | null } | null) {
  try {
    if (stored) localStorage.setItem(key, JSON.stringify({ ...stored.draft, base: stored.base }))
    else localStorage.removeItem(key)
  } catch {
    // 无痕窗口之类存不了，这次照样能做
  }
}

/** 后端那份进度换成草稿的样子。题号在 JSON 里是字符串键，这里转回数字 */
export function fromProgress(progress: ExamProgress): Saved {
  const answers: Record<number, number> = {}
  for (const [number, choice] of Object.entries(progress.answers)) answers[Number(number)] = choice
  return {
    answers,
    elapsed: progress.elapsedSeconds,
    recorded: progress.recordedAttemptId,
    version: progress.updatedAt,
  }
}

/**
 * 这台设备在 base 上改成了 local，后端那边已经变成 remote：合起来。
 * 每道题，这台改过（和 base 不一样，包括撤回）就用这台的，没改过就用后端的；
 * 记下的成绩同理；用时是后端的加上这台在 base 之后多走的。
 */
export function merge(base: Draft | null, local: Draft, remote: Draft | null): Draft {
  const before = base?.answers ?? {}
  const theirs = remote?.answers ?? {}
  const numbers = new Set([before, local.answers, theirs].flatMap((a) => Object.keys(a).map(Number)))
  const answers: Record<number, number> = {}
  for (const number of numbers) {
    const mine = local.answers[number]
    const choice = mine !== before[number] ? mine : theirs[number]
    if (choice !== undefined) answers[number] = choice
  }
  const recorded =
    local.recorded !== (base?.recorded ?? null) ? local.recorded : (remote?.recorded ?? null)
  const elapsed = Math.max(0, (remote?.elapsed ?? 0) + local.elapsed - (base?.elapsed ?? 0))
  return { answers, elapsed, recorded }
}

/**
 * 打开卷子时，本机那份和后端那份合成眼下这一遍。
 * 本机的就是在后端这一版上接着做的：直接用本机的（没存上的改动随后会存上去）。
 * 后端已经被别的设备改过：按题合并。
 * 老草稿不知道从哪版来：两边的题都要，同一题两边不一样听后改的那边，用时取长的。
 */
export function reconcile(local: Stored | null, remote: Saved | null): Draft | null {
  if (!local) return remote
  const { draft, base } = local
  if (base === undefined) {
    if (!remote) return draft
    const localFirst = (local.legacyUpdatedAt ?? 0) > Date.parse(remote.version)
    const answers = localFirst
      ? { ...remote.answers, ...draft.answers }
      : { ...draft.answers, ...remote.answers }
    return {
      answers,
      elapsed: Math.max(draft.elapsed, remote.elapsed),
      recorded: localFirst ? (draft.recorded ?? remote.recorded) : (remote.recorded ?? draft.recorded),
    }
  }
  if ((base?.version ?? null) === (remote?.version ?? null)) return draft
  return merge(base, draft, remote)
}

/**
 * 列表页做到几题：本机这份是在后端眼下那版上接着做的（可能还有没存上去的），就数本机的；
 * 后端已经被别的设备改过、或者是不知道来历的老草稿，就是 null，看后端的。
 */
export function answeredLocally(local: Stored, serverVersion: string | null): number | null {
  if (local.base === undefined) return null
  if ((local.base?.version ?? null) !== serverVersion) return null
  return Object.keys(local.draft.answers).length
}

/** 内容一样吗：一样就不用再存一遍 */
export function sameDraft(a: Draft | null, b: Draft | null): boolean {
  if (a === null || b === null) return a === b
  const keys = Object.keys(a.answers)
  return (
    a.elapsed === b.elapsed &&
    a.recorded === b.recorded &&
    keys.length === Object.keys(b.answers).length &&
    keys.every((k) => a.answers[Number(k)] === b.answers[Number(k)])
  )
}
