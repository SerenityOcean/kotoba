import { useId } from 'react'

const W = 104
const H = 40

/** 中日文名字不用斜体：汉字假名斜过去不好看 */
const CJK = /[぀-ヿ㐀-鿿]/

/**
 * 「复习过」戳：用户名签在一道手写的下划线上，朱色，稍微歪一点。
 * 边上抖一抖、墨色缺几块，像真按在纸上的，不像图标。
 * 名字越长字越小，横着总放得下。fresh 为假时淡下去：盖完又做了一遍，这一遍还没复习。
 */
export default function ReviewedStamp({
  name,
  fresh = true,
  animate = false,
}: {
  name: string
  fresh?: boolean
  animate?: boolean
}) {
  const id = useId()
  const cjk = CJK.test(name)
  const fontSize = Math.min(cjk ? 18 : 22, 150 / Math.max([...name].length * (cjk ? 1.6 : 1), 4))
  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      className={`reviewed-stamp text-shu ${fresh ? '' : 'reviewed-stamp-stale'} ${animate ? 'reviewed-stamp-in' : ''}`}
    >
      <defs>
        <filter id={`${id}-edge`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="1.4" />
        </filter>
        <filter id={`${id}-ink`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.55" seed="8" result="noise" />
          <feColorMatrix
            in="noise"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 2.05"
            result="holes"
          />
          <feComposite in="SourceGraphic" in2="holes" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id}-ink)`}>
        <g filter={`url(#${id}-edge)`} stroke="currentColor" fill="none" strokeLinecap="round">
          <path d="M8 33C30 29 62 28 98 31" strokeWidth="2.2" />
          <path d="M60 37C72 35 84 35 96 36" strokeWidth="1" />
          <text
            x={W / 2}
            y={25}
            textAnchor="middle"
            fill="currentColor"
            strokeWidth={0.5}
            fontSize={fontSize}
            fontStyle={cjk ? 'normal' : 'italic'}
            fontWeight={500}
            letterSpacing={1}
            fontFamily={
              cjk
                ? 'var(--font-mincho)'
                : '"Baskerville", "Hiragino Mincho ProN", "Noto Serif JP", serif'
            }
          >
            {name}
          </text>
        </g>
      </g>
    </svg>
  )
}
