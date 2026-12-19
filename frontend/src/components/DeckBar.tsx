import { useState } from 'react'
import { createDeck, deleteDeck, renameDeck } from '../api'
import type { Deck } from '../api'
import { Chip, Count, InlineForm } from './chips'

/**
 * 包的选择条 + 管理。选中某个包时，新建和导入的卡片都会进这个包；
 * 「全部」只是一个浏览视角，此时新卡进默认包。
 */
export default function DeckBar({
  decks,
  deckId,
  onSelect,
  onChanged,
  onError,
  vertical = false,
  allDue,
}: {
  decks: Deck[]
  deckId: number | null
  onSelect: (id: number | null) => void
  onChanged: () => void
  onError: (message: string) => void
  /**
   * 竖着排（卡片页左栏）：一行一个包，右边是今天到期几张 —— 原来首页的「按包复习」。
   * 横排时只写总张数。
   */
  vertical?: boolean
  /** 「全部」那行的到期数。新词每天限量是全局的，各包加起来会比实际多，所以由外面给 */
  allDue?: number
}) {
  const [renaming, setRenaming] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  const selected = decks.find((d) => d.id === deckId) ?? null
  const totalCards = decks.reduce((sum, d) => sum + d.cardCount, 0)

  function reset() {
    setRenaming(false)
    setConfirmingDelete(false)
    setCreating(false)
    setNewName('')
  }

  async function run(action: () => Promise<unknown>, fallback: string) {
    try {
      await action()
      reset()
      onChanged()
    } catch (e) {
      onError(e instanceof Error ? e.message : fallback)
    }
  }

  const totalDue = allDue ?? decks.reduce((sum, d) => sum + d.dueCount, 0)
  const toggleCreate = () => {
    setCreating(!creating)
    setRenaming(false)
    setConfirmingDelete(false)
  }

  return (
    <div className={vertical ? '' : 'mb-6'}>
      {vertical ? (
        <ul className="text-sm">
          <DeckRow
            name="全部"
            cards={totalCards}
            due={totalDue}
            active={deckId === null}
            onClick={() => {
              onSelect(null)
              reset()
            }}
          />
          {decks.map((deck) => (
            <DeckRow
              key={deck.id}
              name={deck.name}
              cards={deck.cardCount}
              due={deck.dueCount}
              active={deck.id === deckId}
              onClick={() => {
                onSelect(deck.id)
                reset()
              }}
            />
          ))}
          <li>
            <button onClick={toggleCreate} className="py-2.5 text-hai transition hover:text-sumi">
              ＋ 新建包
            </button>
          </li>
        </ul>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
          <Chip
            active={deckId === null}
            onClick={() => {
              onSelect(null)
              reset()
            }}
          >
            全部 <Count>{totalCards}</Count>
          </Chip>

          {decks.map((deck) => (
            <Chip
              key={deck.id}
              active={deck.id === deckId}
              onClick={() => {
                onSelect(deck.id)
                reset()
              }}
            >
              {deck.name} <Count>{deck.cardCount}</Count>
            </Chip>
          ))}

          <button
            onClick={() => {
              setCreating(!creating)
              setRenaming(false)
              setConfirmingDelete(false)
            }}
            className="text-sm text-hai transition hover:text-sumi"
            title="新建一个空包"
            aria-label="新建一个空包"
          >
            ＋
          </button>
        </div>
      )}

      {creating && (
        <InlineForm
          value={newName}
          onChange={setNewName}
          placeholder="新包名"
          submitLabel="新建"
          onSubmit={() =>
            run(async () => {
              const deck = await createDeck(newName)
              onSelect(deck.id)
            }, '新建失败')
          }
          onCancel={reset}
        />
      )}

      {selected && !creating && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          {renaming ? (
            <InlineForm
              value={draftName}
              onChange={setDraftName}
              placeholder="新的包名"
              submitLabel="保存"
              onSubmit={() => run(() => renameDeck(selected.id, draftName), '改名失败')}
              onCancel={reset}
            />
          ) : confirmingDelete ? (
            <>
              <span className="text-shu">
                删除「{selected.name}」连同里面 {selected.cardCount} 张卡片？不可撤销
              </span>
              <button
                onClick={() =>
                  run(async () => {
                    await deleteDeck(selected.id)
                    onSelect(null)
                  }, '删除失败')
                }
                className="rounded-sm bg-shu px-3 py-1 text-washi transition hover:opacity-85"
              >
                确认删除
              </button>
              <button onClick={reset} className="text-hai transition hover:text-sumi">
                取消
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  setDraftName(selected.name)
                  setRenaming(true)
                }}
                className="text-hai transition hover:text-ai"
              >
                重命名
              </button>
              <button
                onClick={() => setConfirmingDelete(true)}
                className="text-hai transition hover:text-shu"
              >
                删除这个包
              </button>
              <span className="text-hai">新卡片和导入都会进「{selected.name}」</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** 竖排时的一行：包名、总张数，右边是今天到期几张（清空了就不写）。 */
function DeckRow({
  name,
  cards,
  due,
  active,
  onClick,
}: {
  name: string
  cards: number
  due: number
  active: boolean
  onClick: () => void
}) {
  return (
    <li className="border-b border-usu">
      <button
        onClick={onClick}
        aria-pressed={active}
        aria-label={`${name}，${cards} 张${due > 0 ? `，今天到期 ${due} 张` : ''}`}
        className={`flex w-full items-baseline gap-2 py-2.5 text-left transition ${
          active ? 'text-sumi' : 'text-hai hover:text-sumi'
        }`}
      >
        <span className={`min-w-0 flex-1 truncate ${active ? 'font-medium' : ''}`}>{name}</span>
        <span className="text-xs tabular-nums opacity-60">{cards}</span>
        <span className="w-8 text-right text-xs tabular-nums text-ai">{due > 0 ? due : ''}</span>
      </button>
    </li>
  )
}
