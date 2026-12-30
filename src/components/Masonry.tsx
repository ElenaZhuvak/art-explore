import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Use it on every direct child. It sets how many columns fit in a row. */
export const MASONRY_ITEM_CLASS =
  'absolute w-full sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)] xl:w-[calc((100%-4.5rem)/4)]'

interface Layout {
  columnCount: number
  /** The column of each item. Items keep it until the column count changes. */
  columns: WeakMap<Element, number>
}

function placeItems(list: HTMLElement, layout: Layout) {
  const items = [...list.children] as HTMLElement[]
  // Read all sizes first, so that the browser calculates the layout only once.
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0
  const listWidth = list.getBoundingClientRect().width
  const sizes = items.map((item) => item.getBoundingClientRect())
  const itemWidth = sizes[0]?.width ?? 0
  const columnCount = Math.max(1, Math.round(listWidth / itemWidth) || 1)

  if (columnCount !== layout.columnCount) {
    layout.columnCount = columnCount
    layout.columns = new WeakMap()
  }

  // Where the next item of each column starts.
  const nextTops = Array<number>(columnCount).fill(0)
  items.forEach((item, index) => {
    const column =
      layout.columns.get(item) ?? nextTops.indexOf(Math.min(...nextTops))
    layout.columns.set(item, column)
    item.style.left = `${column * (itemWidth + gap)}px`
    item.style.top = `${nextTops[column]}px`
    nextTops[column] += sizes[index].height + gap
  })
  list.style.height = `${Math.max(0, Math.max(...nextTops) - gap)}px`
}

/**
 * A list that puts every new item under the shortest column. The items before
 * it stay where they are, and the gaps are the same everywhere.
 */
export function Masonry({ children }: { children: ReactNode }) {
  const listRef = useRef<HTMLUListElement>(null)
  const layoutRef = useRef<Layout>({ columnCount: 0, columns: new WeakMap() })

  // Runs after every render, because the items may have changed.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    placeItems(list, layoutRef.current)

    // Sizes also change with the window width, the fonts and the images.
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => placeItems(list, layoutRef.current))
    })
    for (const item of list.children) observer.observe(item)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  })

  return (
    <ul ref={listRef} className="relative gap-6">
      {children}
    </ul>
  )
}
