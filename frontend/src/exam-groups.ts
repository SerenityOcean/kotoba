import type { ExamSummary } from './api'

/**
 * 应试列表按「考期」分组：「JLPT N2 2015年7月 読解（問題10–14）」和同一期的言語知識
 * 归在「2015.07」底下，行里只写剩下的「読解（問題10–14）」—— 一期两三份，不用每行重复一遍考期。
 *
 * 考期从标题里认「2015年7月」这样的写法，前面的（JLPT N2）当作这一组的名字，
 * 所以同一个月的 N1 和 N2 分在两组。认不出考期的放进最后的「其他」，行里照写全名。
 */
export interface ExamGroup {
  key: string
  /** 「2015.07」；其他组是 null */
  period: string | null
  /** 考期前面那截，比如「JLPT N2」；没有是空串 */
  series: string
  /** 按年月排的值，越新越大；其他组是 -1 */
  order: number
  items: { exam: ExamSummary; label: string }[]
}

const PERIOD = /(\d{4})\s*年\s*(\d{1,2})\s*月/

const byTitle = new Intl.Collator('zh-CN', { numeric: true })

/** 同一期里按考场上的顺序排：言語知識（文字・語彙・文法）、読解、聴解，别的跟在后面 */
const SECTIONS = [/言語知識|文字|語彙|文法/, /読解/, /聴解/]

function section(label: string): number {
  const at = SECTIONS.findIndex((pattern) => pattern.test(label))
  return at < 0 ? SECTIONS.length : at
}

export function groupBySession(exams: ExamSummary[]): ExamGroup[] {
  const groups = new Map<string, ExamGroup>()
  for (const exam of exams) {
    const match = PERIOD.exec(exam.title)
    if (!match) {
      const other = groups.get('') ?? { key: '', period: null, series: '', order: -1, items: [] }
      other.items.push({ exam, label: exam.title })
      groups.set('', other)
      continue
    }
    const [whole, year, month] = match
    const series = exam.title.slice(0, match.index).trim()
    const label = exam.title.slice(match.index + whole.length).trim() || exam.title
    const key = `${series}|${year}-${month}`
    const group = groups.get(key) ?? {
      key,
      period: `${year}.${month.padStart(2, '0')}`,
      series,
      order: Number(year) * 100 + Number(month),
      items: [],
    }
    group.items.push({ exam, label })
    groups.set(key, group)
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => section(a.label) - section(b.label) || byTitle.compare(a.label, b.label))
  }
  // 新的考期在前；同一期按系列名排；其他放最后
  return [...groups.values()].sort(
    (a, b) => b.order - a.order || byTitle.compare(a.series, b.series),
  )
}

export type ExamSort = 'session' | 'imported' | 'practiced'

export const SORTS: [ExamSort, string][] = [
  ['session', '按考期'],
  ['imported', '最近导入'],
  ['practiced', '最近做过'],
]
