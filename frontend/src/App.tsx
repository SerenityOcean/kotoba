import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import LandingPage from './pages/LandingPage'
import ErrorBoundary from './components/ErrorBoundary'
import Loading from './components/Loading'
import NetworkStatus from './components/NetworkStatus'
import PaperLayer from './components/PaperLayer'
import { useAuth } from './auth-context'
import { useGoal } from './goal-context'
import { countdown } from './goal-time'
import { lazyPage } from './lazy-page'
import { paperColor, usePaper } from './paper'
import { KOTOBA_THEME_KEY, syncThemeColor, useThemeState } from './theme'
import type { Theme } from './theme'
import { sectionTitle, useSectionTitle } from './title'
import { track } from './track'

/*
 * 主包里只放第一屏要的：页头、展示页、登录页。别的页面点到了才下载（lazyPage），
 * 发版后旧页面拿不到旧分包时会自己刷新一次。
 */
const ReviewPage = lazyPage(() => import('./pages/ReviewPage'))
const CardsPage = lazyPage(() => import('./pages/CardsPage'))
const AnalyzePage = lazyPage(() => import('./pages/AnalyzePage'))
const TadokuPage = lazyPage(() => import('./pages/TadokuPage'))
const TadokuArticlePage = lazyPage(() => import('./pages/TadokuArticlePage'))
const BookPage = lazyPage(() => import('./pages/BookPage'))
const ListenPage = lazyPage(() => import('./pages/ListenPage'))
const RealPage = lazyPage(() => import('./pages/RealPage'))
const WatchPage = lazyPage(() => import('./pages/WatchPage'))
const BringPage = lazyPage(() => import('./pages/BringPage'))
const DictPage = lazyPage(() => import('./pages/DictPage'))
const ArticlesPage = lazyPage(() => import('./pages/ArticlesPage'))
const ArticlePage = lazyPage(() => import('./pages/ArticlePage'))
const ArticleEditPage = lazyPage(() => import('./pages/ArticleEditPage'))
const ExamsPage = lazyPage(() => import('./pages/ExamsPage'))
const ExamPage = lazyPage(() => import('./pages/ExamPage'))
const HiganPage = lazyPage(() => import('./pages/HiganPage'))
const ForgotPasswordPage = lazyPage(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage'))
const VerifyEmailPage = lazyPage(() => import('./pages/VerifyEmailPage'))
const AccountPage = lazyPage(() => import('./pages/AccountPage'))
const LibraryPage = lazyPage(() => import('./pages/LibraryPage'))
const StatsPage = lazyPage(() => import('./pages/StatsPage'))
const PackPage = lazyPage(() => import('./pages/PackPage'))
const EssayPage = lazyPage(() => import('./pages/EssayPage'))
const PackTrialPage = lazyPage(() => import('./pages/EssayPage').then((m) => ({ default: m.PackTrialPage })))

/** self 是另一个地方，按需加载，Kotoba 的包里不带它。 */
const SelfApp = lazy(() => import('./self/SelfApp'))

/** 没登录时用的那几页：只有一块表单，收窄居中。 */
const SIGNED_OUT_PAGES = ['/login', '/forgot-password', '/reset-password', '/verify-email']

/** 导航：宽屏排在页头右边，手机上是钉在底下的一排（TabBar） */
// 没有单独的「首页」了：登录后的「/」就是辞書（见路由），复习统计并进了卡片页
const SECTIONS: { to: string; label: string; end?: boolean }[] = [
  { to: '/reading', label: '阅读' },
  { to: '/exam', label: '应试' },
  { to: '/tadoku', label: '多読' },
  { to: '/dict', label: '辞書' },
  { to: '/cards', label: '卡片' },
  { to: '/higan', label: '彼岸' },
  { to: '/library', label: '资料' },
]

export default function App() {
  usePageviews()
  useScrollToTop()
  return (
    <>
      <NetworkStatus />
      <Routes>
        {/* self 不要 Kotoba 的页头和导航，也不用等登录态 —— 谁都能看 */}
        <Route
          path="/self/*"
          element={
            <Suspense fallback={null}>
              <SelfApp />
            </Suspense>
          }
        />
        {/* 资料里的随笔、试读：沉浸着读，也不要 Kotoba 的页头。谁都能读的随笔没登录也能打开 */}
        <Route
          path="/essay/:slug"
          element={
            <Suspense fallback={<StandaloneLoading />}>
              <EssayPage />
            </Suspense>
          }
        />
        <Route
          path="/library/:slug/trial"
          element={
            <AfterAuth>
              <RequireAuth>
                <Suspense fallback={<StandaloneLoading />}>
                  <PackTrialPage />
                </Suspense>
              </RequireAuth>
            </AfterAuth>
          }
        />
        <Route path="*" element={<Kotoba />} />
      </Routes>
    </>
  )
}

/**
 * 每到一个页面记一次访问，self 和随笔阅读器也算。
 *
 * 等问清「我是谁」之后再记：后端要靠登没登录分开展示页和首页（都是「/」），
 * 而且头一个请求回来之前 CSRF 的 cookie 还没发下来，POST 会被拒。
 * 只看路径，查询串变了（翻页、搜索）不算换了一页。
 */
function usePageviews() {
  const { ready } = useAuth()
  const { pathname } = useLocation()
  // 开发时 StrictMode 会把 effect 跑两遍，同一页别记两次
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || last.current === pathname) return
    last.current = pathname
    track('pageview', pathname)
  }, [ready, pathname])
}

/**
 * 点链接去了另一页就从顶上看起：单页应用换页不会自己回顶，从长列表底下点进一篇文章，
 * 会停在新页面的半中间。前进后退（POP）不管，交给浏览器和各页自己记的位置（多読的列表）。
 * 用 layout effect：在页面自己的 effect（比如恢复位置）之前跑，不会把它们盖掉。
 */
function useScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  // 只跟着路径走：同一页里改查询串（翻页、筛选）不算换页，各页自己定要不要回顶。
  // navigationType 故意不放进依赖 —— 只要「换到这一页的那一次」是怎么来的
  useLayoutEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
}

/** Kotoba 的壳外面没有「加载中」那一道：问清是谁之前先别渲染，免得闪一下登录页 */
function AfterAuth({ children }: { children: React.ReactNode }) {
  const { ready } = useAuth()
  return ready ? children : null
}

/** 没有页头的那几页（随笔阅读器、试读）等分包时用的：居中一行 */
function StandaloneLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-washi">
      <Loading />
    </div>
  )
}

function Kotoba() {
  const { user, ready } = useAuth()
  const location = useLocation()
  const { theme, toggle } = useThemeState(KOTOBA_THEME_KEY)

  // 挂在 <html> 上，弹层、body 也一起换色。去 self 时摘掉 —— 那边有自己的昼夜
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') root.dataset.theme = 'dark'
    else delete root.dataset.theme
    return () => {
      delete root.dataset.theme
    }
  }, [theme])

  useSectionTitle(sectionTitle(location.pathname, location.search, !!user), location.pathname)

  // 读书的纸：登录以后整站都铺着选的那张纸。展示页、登录页不铺 —— 那几页是给还没用过的人看的。
  // 浅色的纸到了夜里换成夜色版（墨色的底上落着同样的花纹，夜桜），雪夜本来就是夜里的纸
  const { paper } = usePaper()
  const papered = !!user && paper !== 'washi'
  const dark = theme === 'dark'
  // layout effect：在浏览器画第一帧之前就换好纸，不会先闪一下默认的和紙
  useLayoutEffect(() => {
    if (!papered) return
    const root = document.documentElement
    root.dataset.paper = paper
    return () => {
      delete root.dataset.paper
    }
  }, [papered, paper])

  // 手机浏览器顶栏的颜色：铺了纸跟着纸走，没铺跟着昼夜走
  useEffect(() => {
    syncThemeColor(theme, papered ? paperColor(paper, dark) : null)
    return () => syncThemeColor(null)
  }, [theme, papered, paper, dark])

  // 读文章、做卷子时给宽屏留出第二栏放拆解面板；其余页面维持易读的窄栏宽度
  const wide =
    /^\/(?:reading|exam|tadoku)\/(?!bring$)[^/]+$|^\/(?:reading|tadoku)\/books\/[^/]+$|^\/tadoku\/(?:listen|real|watch)\/[^/]+$/.test(
      location.pathname,
    )
  // 登录页只有一块内容，没有导航在右边配重，靠左排会明显偏心 —— 单独收窄居中
  // 找回密码、邮件链接落地页同理；但已登录的人点开邮件链接时照常显示导航
  const centered = !user && SIGNED_OUT_PAGES.includes(location.pathname)
  // 没登录时的首页是展示页：舞台和下面那排功能要宽一些
  const landing = ready && !user && location.pathname === '/'

  // 资料页的卡片两列排，和展示页一样宽一些；卡片页左边多一栏「今日」，也要这么宽
  const library = /^\/(?:library(?:\/[^/]+)?|tadoku|tadoku\/bring|reading|exam|cards)$/.test(location.pathname)

  const width = centered ? 'max-w-sm' : wide ? 'max-w-6xl' : landing || library ? 'max-w-5xl' : 'max-w-3xl'
  // 页头在所有登录后的页面都是同一个宽度（和多読一样）：点哪一块、打开哪篇，狐狸和导航都待在原地
  const headerWidth = centered ? 'max-w-sm' : 'max-w-5xl'

  // 手机底下那排导航：读文章、做卷子、复习、拆解时收起来 —— 这几页底下有自己的东西
  // （拆解的弹层、题号条、打字框），而且读的时候屏幕越干净越好
  const immersive =
    wide || /^\/reading\/[^/]+\/edit$/.test(location.pathname) || ['/review', '/analyze'].includes(location.pathname)
  const tabBar = !!user && !immersive

  return (
    // 铺了纸时这一层不涂底色：纸的颜色在 body 上（--color-washi 换成了纸色），
    // 花纹钉在视口里、z-index 是负的，正好夹在 body 的底色和所有内容之间。
    // 不在内容那层垫 z-index：那样会建出层叠上下文，页面里的弹层就被底部导航盖住了
    <div className={`min-h-screen font-ui text-sumi ${papered ? '' : 'bg-washi'}`}>
      {papered && <PaperLayer paper={paper} dark={dark} />}
      <a
        href="#main"
        className="sr-only rounded-sm bg-sumi px-3 py-2 text-sm text-washi focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        跳到正文
      </a>
      <div className={`px-4 pt-8 sm:px-8 sm:py-16 ${tabBar ? 'pb-28' : 'pb-10'}`}>
        {/* 页头的宽度不跟着正文变：正文窄的页面（阅读、卡片……）以前页头也跟着窄，
            导航挤到狐狸下面一行，在几页之间切换时整排导航上下左右地跳 */}
        <header
          className={`mx-auto mb-9 flex flex-wrap items-end gap-x-8 gap-y-5 sm:mb-16 ${headerWidth} ${
            centered ? 'justify-center text-center' : 'justify-between'
          }`}
        >
          <Link to="/" className="group flex items-center gap-4 sm:gap-5" aria-label="言葉 · 回首页">
            {/* 读书的狐狸 */}
            <span aria-hidden className="relative h-14 w-14 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]">
              <span className="logo-fox absolute inset-0 bg-current transition group-hover:text-ai" />
              <span className="logo-leaf absolute inset-0 bg-shu" />
            </span>
            <div className="text-left">
              <h1 className="font-mincho text-4xl leading-none tracking-[0.35em] transition group-hover:text-ai sm:text-5xl">
                言葉
              </h1>
              <p className="mt-3 text-[0.65rem] tracking-[0.55em] text-hai">KOTOBA</p>
            </div>
          </Link>

          {user && (
            <div className="ml-auto flex min-w-0 flex-col items-end gap-3 sm:gap-4">
              <GoalCountdown />
              <nav
                aria-label="主导航"
                className="hidden flex-wrap items-baseline gap-x-6 gap-y-3 text-sm sm:flex"
              >
                {SECTIONS.map((section) => (
                  <NavItem key={section.to} to={section.to} end={section.end}>
                    {section.label}
                  </NavItem>
                ))}
                <UserMenu theme={theme} onToggleTheme={toggle} />
              </nav>
              {/* 手机上导航挪到了底下，这一行只剩账号、昼夜、登出 */}
              <div className="text-sm sm:hidden">
                <UserMenu theme={theme} onToggleTheme={toggle} />
              </div>
            </div>
          )}

          {landing && (
            <nav className="flex items-baseline gap-5 text-sm">
              <Link to="/login" className="text-hai transition hover:text-sumi">
                登录
              </Link>
              <Link to="/login?mode=register" className="text-hai transition hover:text-sumi">
                注册
              </Link>
              <ThemeButton theme={theme} onToggle={toggle} />
            </nav>
          )}
        </header>

        <div className={`mx-auto ${width}`}>
          {user?.demo && <DemoBanner />}

          <main id="main" tabIndex={-1} className="outline-none">
            {/* 某一页渲染出错时只换掉这一块，页头和导航还在，点去别页就恢复 */}
            <ErrorBoundary resetKey={location.pathname}>
              {/* 还没问出"我是谁"之前先别渲染路由，否则会闪一下登录页 */}
              {!ready ? (
                <Loading />
              ) : (
                <Suspense fallback={<Loading />}>
                  <Routes>
                    <Route path="/login" element={<LoginRoute />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    {/* 这两个是邮件链接的落地页，登没登录都能打开 */}
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/verify-email" element={<VerifyEmailPage />} />
                    <Route
                      path="/account"
                      element={
                        <RequireAuth>
                          {/* 体验账号大家共用，账号设置一概不开放（后端也拦着） */}
                          {user?.demo ? <DemoAccountNotice /> : <AccountPage />}
                        </RequireAuth>
                      }
                    />
                    {/* 没登录的人看到的首页是展示页，不再直接跳去登录 */}
                    <Route
                      path="/"
                      element={user ? <Navigate to="/dict" replace /> : <LandingPage />}
                    />
                    <Route
                      path="/review"
                      element={
                        <RequireAuth>
                          <ReviewPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/reading"
                      element={
                        <RequireAuth>
                          <ArticlesPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/reading/books/:id"
                      element={
                        <RequireAuth>
                          <BookPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/reading/:id"
                      element={
                        <RequireAuth>
                          <ArticlePage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/reading/:id/edit"
                      element={
                        <RequireAuth>
                          <ArticleEditPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/exam"
                      element={
                        <RequireAuth>
                          <ExamsPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/exam/:id"
                      element={
                        <RequireAuth>
                          <ExamPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku"
                      element={
                        <RequireAuth>
                          <TadokuPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku/:id"
                      element={
                        <RequireAuth>
                          <TadokuArticlePage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku/bring"
                      element={
                        <RequireAuth>
                          <BringPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku/listen/:slug"
                      element={
                        <RequireAuth>
                          <ListenPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku/real/:slug"
                      element={
                        <RequireAuth>
                          <RealPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/tadoku/watch/:id"
                      element={
                        <RequireAuth>
                          <WatchPage />
                        </RequireAuth>
                      }
                    />
                    {/* 书以前放在多読里，旧链接、书签还能打开 */}
                    <Route path="/tadoku/books/:id" element={<OldBookLink />} />
                    <Route
                      path="/dict"
                      element={
                        <RequireAuth>
                          <DictPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/dict/:id"
                      element={
                        <RequireAuth>
                          <DictPage />
                        </RequireAuth>
                      }
                    />
                    {/* 拆解页不在导航里了（读的时候选中就能拆），旧链接还打得开 */}
                    <Route
                      path="/analyze"
                      element={
                        <RequireAuth>
                          <AnalyzePage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/cards"
                      element={
                        <RequireAuth>
                          <CardsPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/higan"
                      element={
                        <RequireAuth>
                          <HiganPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/library"
                      element={
                        <RequireAuth>
                          <LibraryPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/library/:slug"
                      element={
                        <RequireAuth>
                          <PackPage />
                        </RequireAuth>
                      }
                    />
                    {/* 访问统计：导航里没有入口，主人自己敲地址进来；别人看到的是「这里什么也没有」 */}
                    <Route
                      path="/stats"
                      element={
                        <RequireAuth>
                          <StatsPage notFound={<NotFound />} />
                        </RequireAuth>
                      }
                    />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              )}
            </ErrorBoundary>
          </main>
        </div>
      </div>

      {tabBar && <TabBar />}
    </div>
  )
}

/**
 * 登录页。已经登录就别停在这儿了 —— 回到被拦下来的那一页。
 *
 * 跳转只在这里做：LoginPage 里再 navigate 一次的话，两边会抢，
 * 而登录成功引起的这次重渲染总是先到，结果永远落在首页。
 */
function LoginRoute() {
  const { user } = useAuth()
  const location = useLocation()

  if (user) {
    const from = (location.state as { from?: string } | null)?.from ?? '/'
    return <Navigate to={from} replace />
  }
  // ?mode=register 变了就换一个新的登录页：已经停在 /login 时点「注册」也能切过去
  return <LoginPage key={location.search} />
}

/**
 * 没登录就送去登录页，并记住本来要去哪儿。查询串一起记：
 * 会话过期时停在 /reading?page=3&q=nhk，重新登录后回到的还是第 3 页、还搜着 nhk。
 */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}

/**
 * 导航上方那一行：离彼岸还有几周几天。每个页面都看得到，所以要足够轻 ——
 * 没立目标、或者目标日已经过了，就什么都不显示，也不催人去立。
 */
function GoalCountdown() {
  const { goal } = useGoal()
  if (!goal) return null

  const { days, weeks } = countdown(goal)
  if (days < 0) return null

  return (
    <NavLink
      to="/higan"
      title={`目标日 ${goal.targetDate}`}
      className="group flex min-w-0 items-baseline gap-3 text-hai transition hover:text-sumi"
    >
      <span className="max-w-[12em] truncate text-xs tracking-wider">{goal.title}</span>
      {days === 0 ? (
        <span className="font-mincho text-lg whitespace-nowrap text-ai">就是今天</span>
      ) : (
        <span className="text-xs whitespace-nowrap">
          <span className="font-mincho text-lg tabular-nums text-sumi">{weeks}</span> 周
          <span className="mx-1.5 text-usu group-hover:text-hai">·</span>
          <span className="font-mincho text-lg tabular-nums text-sumi">{days}</span> 天
        </span>
      )}
    </NavLink>
  )
}

function UserMenu({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const { user, logout } = useAuth()

  return (
    // 宽屏跟在导航后面，用竖线隔开；手机上单独一行，靠右
    <span className="flex items-baseline gap-3 whitespace-nowrap sm:gap-2 sm:border-l sm:border-usu sm:pl-5">
      <NavLink
        to="/account"
        title="账号设置"
        className={({ isActive }) =>
          `max-w-[9em] truncate ${isActive ? 'text-sumi' : 'text-hai transition hover:text-sumi'}`
        }
      >
        {user?.username}
      </NavLink>
      <ThemeButton theme={theme} onToggle={onToggleTheme} />
      <button
        onClick={() => logout()}
        className="text-xs text-hai transition hover:text-shu"
      >
        登出
      </button>
    </span>
  )
}

/** 昼夜切换。显示的是点了会切到的那一边 */
function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      title={theme === 'dark' ? '切到日间模式' : '切到夜间模式'}
      aria-label={theme === 'dark' ? '切到日间模式' : '切到夜间模式'}
      className="font-mincho text-xs text-hai transition hover:text-ai"
    >
      {theme === 'dark' ? '昼' : '夜'}
    </button>
  )
}

/**
 * 手机上钉在屏幕底下的导航。页头那一排挤在小屏上要占三四行，每一页都得先滑过它才看得到内容；
 * 放到底下，拇指够得着，页头也只剩一行。宽屏不显示，照旧用页头里的。
 * 当前这一页的字是墨色，下面一道短线 —— 和宽屏导航的下划线是同一个意思。
 */
function TabBar() {
  return (
    <nav aria-label="主导航" className="tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-usu sm:hidden">
      <ul className="mx-auto flex max-w-md">
        {SECTIONS.map((section) => (
          <li key={section.to} className="flex-1">
            <NavLink
              to={section.to}
              end={section.end}
              className={({ isActive }) =>
                `relative flex h-14 items-center justify-center text-[0.8rem] tracking-wider transition-colors ${
                  isActive ? 'text-sumi' : 'text-hai active:text-sumi'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {section.label}
                  <span
                    aria-hidden
                    className={`absolute bottom-2.5 h-px w-4 bg-sumi transition-opacity duration-300 ${
                      isActive ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * 体验账号登着的时候，页头下面一直挂着这一行。
 *
 * 「注册一个」要先登出：注册页只给没登录的人看。登出前先回首页 —— 停在要登录的页上登出的话，
 * 那一页的 <Navigate to="/login"> 会在 effect 里晚一步跳，把后面去注册页的这一跳盖掉。
 */
function DemoBanner() {
  const { logout } = useAuth()
  const navigate = useNavigate()

  return (
    <p className="-mt-3 mb-10 border-l-2 border-ai pl-4 text-xs leading-relaxed text-hai sm:-mt-8 sm:mb-14">
      这是大家共用的体验账号：随便看，改动不会存下来，复习的评分也不存。
      <button
        onClick={async () => {
          navigate('/')
          await logout()
          navigate('/login?mode=register')
        }}
        className="ml-1 text-ai underline-offset-4 hover:underline"
      >
        注册一个自己的 →
      </button>
    </p>
  )
}

function DemoAccountNotice() {
  return (
    <div className="py-20 text-center">
      <p className="font-mincho text-2xl">体验账号没有账号设置</p>
      <p className="mt-4 text-sm leading-relaxed text-hai">
        大家共用这一个号，改密码、绑邮箱、管登录设备都不开放。
      </p>
    </div>
  )
}

function NavItem({
  to,
  end = false,
  children,
}: {
  to: string
  end?: boolean
  children: React.ReactNode
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        isActive
          ? 'whitespace-nowrap border-b border-sumi pb-0.5 text-sumi'
          : 'whitespace-nowrap border-b border-transparent pb-0.5 text-hai transition hover:text-sumi'
      }
    >
      {children}
    </NavLink>
  )
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="font-mincho text-2xl">这里什么也没有</p>
      <NavLink to="/" className="mt-6 inline-block text-sm text-ai hover:underline">
        回首页
      </NavLink>
    </div>
  )
}

/** /tadoku/books/:id → /reading/books/:id */
function OldBookLink() {
  const { id } = useParams()
  return <Navigate to={`/reading/books/${id}`} replace />
}
