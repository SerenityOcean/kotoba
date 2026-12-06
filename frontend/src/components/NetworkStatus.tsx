import { useEffect, useState } from 'react'

/**
 * 断网了在页面顶上挂一枚小签：这时候存卡、对答案都会失败，先说一声，
 * 免得以为是自己点错了。连回来以后换成「又连上了」，两秒后收起。
 *
 * 只认浏览器自己的 online / offline：它说在线不一定真能连上服务器，
 * 但它说断了就一定是断了 —— 只在有把握的时候开口。
 */
export default function NetworkStatus() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [justBack, setJustBack] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    const goOffline = () => {
      window.clearTimeout(timer)
      setJustBack(false)
      setOnline(false)
    }
    const goOnline = () => {
      setOnline(true)
      setJustBack(true)
      timer = window.setTimeout(() => setJustBack(false), 2000)
    }
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (online && !justBack) return null

  return (
    <div
      role="status"
      className="animate-rise-sm fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-usu bg-kami px-3.5 py-1.5 text-xs whitespace-nowrap text-sumi shadow-[0_6px_20px_-8px_rgb(0_0_0/0.25)]"
    >
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-ai' : 'bg-shu'}`} />
      {online ? '又连上了' : '网络断开了，连上之前改动存不下来'}
    </div>
  )
}
