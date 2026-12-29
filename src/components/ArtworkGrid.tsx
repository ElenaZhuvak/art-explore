import type { Artwork } from '@/api/artworks'
import { ArtworkCard } from '@/components/ArtworkCard'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const GRID_CLASS = 'columns-1 gap-6 sm:columns-2 lg:columns-3 xl:columns-4'
const ITEM_CLASS = 'mb-6 break-inside-avoid'
const SKELETON_RATIOS = [4 / 5, 5 / 4, 1, 3 / 4, 4 / 3, 5 / 6, 6 / 5, 2 / 3]

export function ArtworkGrid({ artworks }: { artworks: Artwork[] }) {
  return (
    <ul className={GRID_CLASS}>
      {artworks.map((artwork) => (
        <li key={artwork.id} className={ITEM_CLASS}>
          <ArtworkCard artwork={artwork} />
        </li>
      ))}
    </ul>
  )
}

export function ArtworkGridSkeleton() {
  return (
    <div role="status" aria-label="Loading paintings" className={GRID_CLASS}>
      {SKELETON_RATIOS.map((aspectRatio) => (
        <div key={aspectRatio} className={ITEM_CLASS}>
          <Card className="gap-3 rounded-sm p-3">
            <Skeleton className="w-full rounded-none" style={{ aspectRatio }} />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </Card>
        </div>
      ))}
    </div>
  )
}
