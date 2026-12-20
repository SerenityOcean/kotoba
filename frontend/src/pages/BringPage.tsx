import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * 带进来：站里挑好的只是一部分，自己感兴趣的也能放进来读。
 * 带进来的都只有自己看得到。
 *
 * 眼下能带的：书（阅读页的「我的书」）、文章（存进阅读）。
 * 订阅网站、播客、拍照识别要后端帮忙取内容、识别声音和文字，还没做，先写在这里。
 */
export default function BringPage() {
  return (
    <div>
      <Link to="/tadoku" className="text-xs text-hai transition hover:text-sumi">
        ← 多読
      </Link>
      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-mincho text-2xl tracking-[0.08em]">带进来</h1>
        <p className="text-xs text-hai">站里的是挑好的一部分；你自己感兴趣的，也能放进来读。带进来的只有你看得到。</p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Source glyph="書" title="电子书" tag="在阅读页">
          EPUB、PDF、TXT、青空文库 ZIP。在浏览器里解析，只存在这台设备上。
          <Go to="/reading">去阅读页的「我的书」→</Go>
        </Source>
        <Source glyph="頁" title="网页文章" tag="存成一篇文章">
          在网页上选中正文复制，贴进来存成一篇文章，保存时自动加上振假名，读的时候一样能拆解、翻译、提问。
          <Go to="/reading?add=1">贴一篇进来 →</Go>
        </Source>
        <Source glyph="報" title="订阅网站" tag="还没做" later>
          订一个日文网站或博客，有新文章时出现在多読里。要后端定时去取，下一步做。
        </Source>
        <Source glyph="聴" title="播客" tag="还没做" later>
          贴播客地址，没有文字稿的用语音识别生成字幕。要后端识别声音，下一步做。
        </Source>
        <Source glyph="写" title="拍照识字" tag="还没做" later>
          拍下菜单、告示、包装上的字，识别出来存进生の日本語。要识别图片里的日文，下一步做。
        </Source>
      </div>
    </div>
  )
}

function Source({ glyph, title, tag, later = false, children }: { glyph: string; title: string; tag: string; later?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-2 rounded-[10px] border border-usu px-5 py-5 ${later ? 'bg-washi/60' : 'bg-kami'}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={`grid h-10 w-10 place-items-center rounded-[8px] border border-usu font-mincho text-xl ${later ? 'text-hai' : 'text-ai'}`}>
          {glyph}
        </span>
        <h2 className={`font-mincho text-base tracking-[0.06em] ${later ? 'text-hai' : ''}`}>{title}</h2>
        <span className={`ml-auto text-[11px] ${later ? 'text-hai/70' : 'text-hai'}`}>{tag}</span>
      </div>
      <div className={`flex flex-1 flex-col gap-3 text-xs leading-relaxed ${later ? 'text-hai' : 'text-sumi/75'}`}>{children}</div>
    </div>
  )
}

function Go({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mt-auto text-ai hover:underline">
      {children}
    </Link>
  )
}
