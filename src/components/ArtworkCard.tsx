import { useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import type { Artwork } from '@/api/artworks'
import { ArtworkDetails } from '@/components/ArtworkDetails'
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from '@/components/ui/card'
import { Dialog, DialogTrigger } from '@/components/ui/dialog'

const DEFAULT_ASPECT_RATIO = 4 / 5

export function ArtworkCard({ artwork }: { artwork: Artwork }) {
  const [imageFailed, setImageFailed] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // The title can be off screen, and a plain focus would scroll the page to it.
  function returnFocus(event: Event) {
    event.preventDefault()
    triggerRef.current?.focus({ preventScroll: true })
  }

  return (
    <Card className="relative gap-0 rounded-sm p-3 shadow-sm transition-shadow duration-300 hover:shadow-lg">
      {artwork.imageUrl && !imageFailed ? (
        // The wrapper keeps Card from removing the padding above a direct child image.
        <div>
          <img
            src={artwork.imageUrl}
            alt={artwork.title}
            style={{ aspectRatio: artwork.aspectRatio ?? undefined }}
            loading="lazy"
            className="w-full bg-muted object-cover"
            onError={() => setImageFailed(true)}
          />
        </div>
      ) : (
        <div
          style={{ aspectRatio: artwork.aspectRatio ?? DEFAULT_ASPECT_RATIO }}
          className="flex w-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground"
        >
          <ImageOff aria-hidden="true" className="size-8" strokeWidth={1} />
          <span className="text-xs tracking-wide">Image unavailable</span>
        </div>
      )}
      <CardContent className="px-1 pt-4 pb-2">
        <CardTitle role="heading" aria-level={2} className="text-lg">
          <Dialog>
            {/* The ::after layer makes the whole card clickable. */}
            <DialogTrigger
              ref={triggerRef}
              className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset"
            >
              {artwork.title}
            </DialogTrigger>
            <ArtworkDetails
              artwork={artwork}
              imageFailed={imageFailed}
              onImageError={() => setImageFailed(true)}
              onCloseAutoFocus={returnFocus}
            />
          </Dialog>
        </CardTitle>
        <CardDescription className="mt-2">{artwork.artist}</CardDescription>
        <p className="mt-1 text-xs tracking-wide text-gold">{artwork.date}</p>
      </CardContent>
    </Card>
  )
}
