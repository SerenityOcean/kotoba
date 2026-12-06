/**
 * 等数据、等分包时的那一行「加载中」。
 *
 * 晚 0.3 秒才浮出来：大多数时候数据一两百毫秒就到了，一出现马上又消失，只是闪一下，
 * 比什么都不显示还难受。真慢的时候才看得到，三个点轮流亮一下，表示还在等，不是卡死了。
 * 读屏一开始就能读到（role=status），不受这 0.3 秒影响。
 */
export default function Loading({ label = '加载中', className = '' }: { label?: string; className?: string }) {
  return (
    <p role="status" className={`loading-delayed flex items-baseline gap-1 text-sm text-hai ${className}`}>
      {label}
      <span aria-hidden className="loading-dots">
        <span>·</span>
        <span>·</span>
        <span>·</span>
      </span>
    </p>
  )
}
