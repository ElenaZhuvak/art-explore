import { useEffect, useRef } from 'react'
import type { Artwork } from '@/api/artworks'
import { ArtworkCard } from '@/components/ArtworkCard'
import { Masonry, MASONRY_ITEM_CLASS } from '@/components/Masonry'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const SKELETON_RATIOS = [4 / 5, 5 / 4, 1, 3 / 4, 4 / 3, 5 / 6, 6 / 5, 2 / 3]

/** Scrolls to the first new card and moves the focus to it. */
function revealCard(card: Element) {
  // Do not disturb someone who is typing or reading the details of a painting.
  if (
    document.activeElement instanceof HTMLInputElement ||
    document.querySelector('[role="dialog"]')
  ) {
    return
  }
  card.querySelector('button')?.focus({ preventScroll: true })
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  card.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  })
}

function SkeletonItems() {
  return SKELETON_RATIOS.map((aspectRatio) => (
    <li key={aspectRatio} aria-hidden="true" className={MASONRY_ITEM_CLASS}>
      <Card className="gap-3 rounded-sm p-3">
        <Skeleton className="w-full rounded-none" style={{ aspectRatio }} />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </Card>
    </li>
  ))
}

function LoadingStatus() {
  return <div role="status" aria-label="Loading paintings" className="sr-only" />
}

interface ArtworkGridProps {
  batches: Artwork[][]
  /** Shows skeletons after the cards. */
  isLoading: boolean
  /** Scrolls to batches added after the first render. */
  revealNew: boolean
}

export function ArtworkGrid({
  batches,
  isLoading,
  revealNew,
}: ArtworkGridProps) {
  const firstNewCardRef = useRef<HTMLLIElement>(null)
  const revealedCount = useRef(batches.length)
  const artworks = batches.flat()
  const firstNewIndex = artworks.length - (batches.at(-1)?.length ?? 0)

  useEffect(() => {
    const hasNew = batches.length > revealedCount.current
    if (hasNew && revealNew && firstNewCardRef.current) {
      revealCard(firstNewCardRef.current)
    }
    revealedCount.current = batches.length
  }, [batches.length, revealNew])

  return (
    <>
      <Masonry>
        {artworks.map((artwork, index) => (
          <li
            key={artwork.id}
            ref={index === firstNewIndex ? firstNewCardRef : undefined}
            className={`${MASONRY_ITEM_CLASS} scroll-mt-6`}
          >
            <ArtworkCard artwork={artwork} />
          </li>
        ))}
        {isLoading && <SkeletonItems />}
      </Masonry>
      {isLoading && <LoadingStatus />}
    </>
  )
}

export function ArtworkGridSkeleton() {
  return (
    <>
      <Masonry>
        <SkeletonItems />
      </Masonry>
      <LoadingStatus />
    </>
  )
}
