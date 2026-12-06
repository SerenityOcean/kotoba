import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  GITHUB_LINK_URL,
  changePassword,
  deleteAccount,
  downloadExport,
  fetchAccount,
  fetchAuthFeatures,
  fetchSessions,
  removeEmail,
  requestEmailChange,
  revokeOtherSessions,
  revokeSession,
  unlinkGithub,
} from '../api'
import type { Account, AuthFeatures, LoginSession } from '../api'
import { useAuth } from '../auth-context'
import { Field, PasswordInput, SubmitButton, TextInput } from '../components/AuthFields'
import Loading from '../components/Loading'
import { PaperSwatch } from '../components/PaperLayer'
import { PAPERS, usePaper } from '../paper'

/** 绑定 GitHub 是整页跳走再跳回来的，结果放在 ?github= 上带回来。 */
const GITHUB_RESULT: Record<string, { text: string; ok: boolean }> = {
  linked: { text: 'GitHub 绑好了', ok: true },
  taken: { text: '这个 GitHub 账号已经绑定了别的用户，或者你已经绑了另一个', ok: false },
  failed: { text: 'GitHub 授权没有完成，可以再试一次', ok: false },
}

export default function AccountPage() {
  const [params] = useSearchParams()
  const [account, setAccount] = useState<Account | null>(null)
  const [features, setFeatures] = useState<AuthFeatures>({ email: false, github: false, demo: false })
  const [error, setError] = useState<string | null>(null)

  async function load() {
    try {
      setAccount(await fetchAccount())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    }
  }

  useEffect(() => {
    load()
    fetchAuthFeatures()
      .then(setFeatures)
      .catch(() => {})
  }, [])

  if (!account) {
    return error ? <p className="text-sm text-shu">{error}</p> : <Loading />
  }

  const githubResult = GITHUB_RESULT[params.get('github') ?? '']

  return (
    <div className="space-y-12">
      <div>
        <p className="font-mincho text-2xl text-sumi">{account.username}</p>
        <p className="mt-1 text-xs tracking-wider text-hai">账号</p>
      </div>

      <PasswordSection account={account} onChanged={load} />

      {(features.email || account.email) && (
        <EmailSection account={account} enabled={features.email} onChanged={load} />
      )}

      {(features.github || account.githubLogin) && (
        <GithubSection account={account} result={githubResult} onChanged={load} />
      )}

      <PaperSection />

      <SessionsSection />

      <DataSection />

      <DeleteSection account={account} />
    </div>
  )
}

// ---- 密码 -----------------------------------------------------------------

function PasswordSection({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (account.hasPassword && current === '') {
      setError('要先填当前密码')
      return
    }
    if (next.length < 8) {
      setError('新密码至少 8 位')
      return
    }
    if (next !== confirm) {
      setError('两次输入的新密码不一样')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changePassword(account.hasPassword ? current : null, next)
      setOpen(false)
      setCurrent('')
      setNext('')
      setConfirm('')
      setNotice(account.hasPassword ? '密码已修改，其他设备都已退出登录' : '密码设好了')
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : '修改失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section
      title="密码"
      status={account.hasPassword ? '已设置' : '还没有密码，目前只能用 GitHub 登录'}
      action={
        <ToggleButton open={open} onClick={() => setOpen(!open)}>
          {account.hasPassword ? '修改' : '设置密码'}
        </ToggleButton>
      }
      notice={notice}
    >
      {open && (
        <form onSubmit={handleSubmit} className="mt-6 max-w-sm space-y-5">
          {account.hasPassword && (
            <Field label="当前密码">
              <PasswordInput
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
              />
            </Field>
          )}
          <Field label="新密码" hint="至少 8 位">
            <PasswordInput
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="再输一遍">
            <PasswordInput
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          {error && <p className="text-sm text-shu">{error}</p>}
          <SubmitButton busy={busy}>确认</SubmitButton>
        </form>
      )}
    </Section>
  )
}

// ---- 邮箱 -----------------------------------------------------------------

function EmailSection({
  account,
  enabled,
  onChanged,
}: {
  account: Account
  enabled: boolean
  onChanged: () => void
}) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (email.trim() === '') {
      setError('填一下邮箱')
      return
    }
    if (account.hasPassword && password === '') {
      setError('换绑邮箱要先验证当前密码')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await requestEmailChange(email.trim(), account.hasPassword ? password : null)
      setOpen(false)
      setPassword('')
      setNotice(`验证邮件已发到 ${email.trim()}，点里面的链接才算绑上（24 小时内有效）`)
      setEmail('')
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败')
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove() {
    if (!window.confirm('解绑之后，忘了密码就没法自己找回了。确定吗？')) return
    try {
      await removeEmail()
      setNotice(null)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : '解绑失败')
    }
  }

  return (
    <Section
      title="邮箱"
      status={account.email ?? '未绑定 —— 绑了才能在忘记密码时找回'}
      action={
        <span className="flex gap-4">
          {enabled && (
            <ToggleButton open={open} onClick={() => setOpen(!open)}>
              {account.email ? '更换' : '绑定'}
            </ToggleButton>
          )}
          {account.email && <DangerButton onClick={handleRemove}>解绑</DangerButton>}
        </span>
      }
      notice={notice}
      error={open ? null : error}
    >
      {open && (
        <form onSubmit={handleSubmit} className="mt-6 max-w-sm space-y-5">
          <Field label="邮箱">
            <TextInput
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </Field>
          {account.hasPassword && (
            <Field label="当前密码">
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </Field>
          )}
          {error && <p className="text-sm text-shu">{error}</p>}
          <SubmitButton busy={busy}>发送验证邮件</SubmitButton>
        </form>
      )}
    </Section>
  )
}

// ---- GitHub ---------------------------------------------------------------

function GithubSection({
  account,
  result,
  onChanged,
}: {
  account: Account
  result?: { text: string; ok: boolean }
  onChanged: () => void
}) {
  const [error, setError] = useState<string | null>(null)

  async function handleUnlink() {
    if (!window.confirm('解绑之后就不能用这个 GitHub 账号登录了。确定吗？')) return
    try {
      await unlinkGithub()
      setError(null)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : '解绑失败')
    }
  }

  return (
    <Section
      title="GitHub"
      status={account.githubLogin ? `已绑定 @${account.githubLogin}` : '未绑定'}
      action={
        account.githubLogin ? (
          <DangerButton onClick={handleUnlink}>解绑</DangerButton>
        ) : (
          // 整页跳转：先到后端记一笔"这次是绑定"，再去 GitHub 授权
          <a href={GITHUB_LINK_URL} className="text-xs text-ai transition hover:underline">
            绑定
          </a>
        )
      }
      notice={result?.ok ? result.text : null}
      error={error ?? (result && !result.ok ? result.text : null)}
    />
  )
}

// ---- 登录设备 ---------------------------------------------------------------

function SessionsSection() {
  const [sessions, setSessions] = useState<LoginSession[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    try {
      setSessions(await fetchSessions())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function handleRevoke(id: string) {
    try {
      await revokeSession(id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }

  async function handleRevokeOthers() {
    try {
      await revokeOtherSessions()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    }
  }

  const others = sessions?.filter((s) => !s.current).length ?? 0

  return (
    <Section
      title="登录设备"
      status={sessions ? `${sessions.length} 台设备登录着` : '加载中…'}
      action={
        others > 0 && <DangerButton onClick={handleRevokeOthers}>退出其他所有设备</DangerButton>
      }
      error={error}
    >
      {sessions && (
        <ul className="mt-4 divide-y divide-usu">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm text-sumi">
                  {describeUserAgent(s.userAgent)}
                  {s.current && <span className="ml-2 text-xs text-ai">当前设备</span>}
                </p>
                <p className="mt-0.5 truncate text-xs text-hai">
                  {s.ip ?? '未知 IP'} · 最近活动 {formatTime(s.lastAccessedAt)} · 登录于{' '}
                  {formatTime(s.createdAt)}
                </p>
              </div>
              {!s.current && <DangerButton onClick={() => handleRevoke(s.id)}>退出</DangerButton>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/** 粗略认个浏览器和系统就够了，不值得为这个引一个 UA 解析库。 */
function describeUserAgent(ua: string | null): string {
  if (!ua) return '未知设备'
  const browser = /MicroMessenger/.test(ua)
    ? '微信'
    : /Edg\//.test(ua)
      ? 'Edge'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : '浏览器'
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : null
  return os ? `${browser} · ${os}` : browser
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ---- 读书的纸 ---------------------------------------------------------------

/**
 * 铺在整个网站底下的那张纸。选一张，或者交给四季：春桜、夏青海波、秋紅葉、冬雪夜。
 * 点下去整页马上换上，这一页就是预览。只记在这台设备上。
 */
function PaperSection() {
  const { paper, chosen, seasonal, choose, setSeasonal } = usePaper()
  const current = PAPERS.find((p) => p.id === paper)

  return (
    <Section
      title="读书的纸"
      status={seasonal ? `随四季换，现在铺着「${current?.name}」` : `现在铺着「${current?.name}」`}
    >
      {/* 左右各让出一点：选中那张的描边伸出去 4px，不留空就被横向滚动裁掉 */}
      <div role="radiogroup" aria-label="读书的纸" className="-mx-1.5 mt-4 flex gap-4 overflow-x-auto px-1.5 pt-1.5 pb-2">
        {PAPERS.map((p) => {
          const on = !seasonal && chosen === p.id
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${p.name}（${p.season}）`}
              onClick={() => choose(p.id)}
              className="shrink-0 text-left"
            >
              <span
                className={`block rounded-xl transition ${
                  on ? 'ring-2 ring-ai ring-offset-2 ring-offset-washi' : 'opacity-90 hover:opacity-100'
                }`}
              >
                <PaperSwatch paper={p.id} />
              </span>
              <span lang="ja" className="mt-2 block font-mincho text-sm text-sumi">
                {p.name}
              </span>
              <span className="block text-xs text-hai">{p.season}</span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-hai">
        整个网站都铺着这张纸。夜里切到「夜」，桜、青海波、紅葉会换成夜里的样子。
      </p>
      <label className="mt-4 flex cursor-pointer items-center justify-between gap-4">
        <span>
          <span className="block text-sm text-sumi">随四季换纸</span>
          <span className="block text-xs text-hai">春桜 · 夏青海波 · 秋紅葉 · 冬雪夜</span>
        </span>
        <input
          type="checkbox"
          aria-label="随四季换纸"
          checked={seasonal}
          onChange={(e) => setSeasonal(e.target.checked)}
          className="h-5 w-5 accent-[var(--color-ai)]"
        />
      </label>
    </Section>
  )
}

// ---- 我的数据 ---------------------------------------------------------------

/**
 * 导出：卡片、文章、真题、复习记录都是用的人自己的，随时能整份带走。
 * 卡片另给一份 Anki 直接认的 TSV —— 想换去 Anki 手机版复习，导进去就能用。
 */
function DataSection() {
  const [busy, setBusy] = useState<'all' | 'cards' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleExport(kind: 'all' | 'cards') {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      await downloadExport(kind)
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Section title="我的数据" status="卡片、文章、真题、复习记录，随时整份带走" error={error}>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-3 text-sm">
        <button
          type="button"
          onClick={() => handleExport('all')}
          disabled={busy !== null}
          className="rounded-sm border border-sumi px-4 py-1.5 transition hover:bg-sumi hover:text-washi disabled:opacity-40"
        >
          {busy === 'all' ? '正在打包…' : '导出全部'}
        </button>
        <button
          type="button"
          onClick={() => handleExport('cards')}
          disabled={busy !== null}
          className="text-ai transition hover:underline disabled:opacity-40"
        >
          {busy === 'cards' ? '正在导出…' : '只导卡片（Anki 能直接导入）'}
        </button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-hai">
        全部是一个 JSON 文件：包和卡片连同复习进度、文章、真题卷和每次的作答、目标。
        卡片那份在 Anki 里用「文件 → 导入」打开，包名会变成牌组名。
      </p>
    </Section>
  )
}

// ---- 注销 -----------------------------------------------------------------

/**
 * 注销放在最底下，要先点开、再验密码（没有密码的号手打一遍用户名）才删得掉。
 * 删之前提醒一句先导出 —— 删了就真没了，后端不留备份。
 */
function DeleteSection({ account }: { account: Account }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmName, setConfirmName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const ready = account.hasPassword ? password !== '' : confirmName.trim().toLowerCase() === account.username

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(account.hasPassword ? { password } : { confirmUsername: confirmName.trim() })
      // 会话在后端已经作废了；先回首页再清本地的登录态，免得停在要登录的页上被送去登录页
      navigate('/', { replace: true })
      await logout()
    } catch (err) {
      setError(err instanceof Error ? err.message : '注销失败')
      setBusy(false)
    }
  }

  return (
    <Section
      title="注销账号"
      status="删掉这个号和里面的一切，删了找不回来"
      action={
        <ToggleButton open={open} onClick={() => setOpen(!open)} danger>
          注销…
        </ToggleButton>
      }
    >
      {open && (
        <form onSubmit={handleSubmit} className="mt-6 max-w-sm space-y-5">
          <p className="border-l-2 border-shu pl-3 text-xs leading-relaxed text-hai">
            卡片和复习进度、文章、真题卷和作答记录、目标会一起删掉，解锁过的资料包也会失去，
            所有设备马上退出登录。舍不得的话，先在上面「导出全部」留一份。
          </p>
          {account.hasPassword ? (
            <Field label="当前密码">
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </Field>
          ) : (
            <Field label={`输入用户名「${account.username}」确认`}>
              <TextInput
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
          )}
          {error && <p className="text-sm text-shu">{error}</p>}
          <button
            type="submit"
            disabled={busy || !ready}
            className="w-full rounded-sm bg-shu px-8 py-3 text-sm text-washi transition hover:opacity-85 disabled:opacity-35"
          >
            {busy ? '正在注销…' : '永久注销这个账号'}
          </button>
        </form>
      )}
    </Section>
  )
}

// ---- 零件 -----------------------------------------------------------------

function Section({
  title,
  status,
  action,
  notice,
  error,
  children,
}: {
  title: string
  status: string
  action?: React.ReactNode
  notice?: string | null
  error?: string | null
  children?: React.ReactNode
}) {
  return (
    <section className="border-t border-usu pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xs tracking-wider text-hai">{title}</h2>
          <p className="mt-1 text-sm break-all text-sumi">{status}</p>
        </div>
        <div className="shrink-0">{action}</div>
      </div>
      {notice && <p className="mt-3 text-sm text-ai">{notice}</p>}
      {error && <p className="mt-3 text-sm text-shu">{error}</p>}
      {children}
    </section>
  )
}

function ToggleButton({
  open,
  onClick,
  danger = false,
  children,
}: {
  open: boolean
  onClick: () => void
  /** 注销那种：平时是灰的，指上去才变朱色，别在页面上一直扎眼 */
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={`text-xs transition ${danger && !open ? 'text-hai hover:text-shu' : 'text-ai hover:underline'}`}
    >
      {open ? '取消' : children}
    </button>
  )
}

function DangerButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="text-xs text-hai transition hover:text-shu">
      {children}
    </button>
  )
}
