import type { ReactNode } from 'react'
import { ImageOff } from 'lucide-react'
import type { Artwork } from '@/api/artworks'
import { RichText } from '@/components/RichText'
import {
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'

interface ArtworkDetailsProps {
  artwork: Artwork
  imageFailed: boolean
  onImageError: () => void
  /** Runs when the dialog closes and has to return the focus. */
  onCloseAutoFocus: (event: Event) => void
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs tracking-[0.15em] text-gold uppercase">{label}</dt>
      <dd className="mt-2 leading-relaxed">{children}</dd>
    </div>
  )
}

/** The dialog content for one painting. Render it inside a Dialog. */
export function ArtworkDetails({
  artwork,
  imageFailed,
  onImageError,
  onCloseAutoFocus,
}: ArtworkDetailsProps) {
  return (
    <DialogContent
      className="block overflow-hidden rounded-sm p-0 sm:max-w-[min(64rem,calc(100%-2rem))]"
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {/* On phones everything scrolls together, on wide screens only the text.
          The close button is outside, so it always stays in view. */}
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <div className="flex shrink-0 items-center justify-center bg-muted p-4 md:w-1/2">
          {artwork.imageUrl && !imageFailed ? (
            <img
              src={artwork.imageUrl}
              alt={artwork.title}
              style={{ aspectRatio: artwork.aspectRatio ?? undefined }}
              className="max-h-[60dvh] w-full object-contain md:max-h-[calc(100dvh-4rem)]"
              onError={onImageError}
            />
          ) : (
            <div className="flex min-h-60 flex-col items-center justify-center gap-2 text-muted-foreground">
              <ImageOff aria-hidden="true" className="size-8" strokeWidth={1} />
              <span className="text-xs tracking-wide">Image unavailable</span>
            </div>
          )}
        </div>
        {/* Focusable, so that arrow keys and Page Down scroll the details.
            On phones they scroll the container around it. */}
        <div
          role="region"
          aria-label="Painting details"
          tabIndex={0}
          className="p-6 wrap-anywhere outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset md:min-w-0 md:flex-1 md:overflow-y-auto md:p-8"
        >
          <DialogTitle className="pr-8 text-2xl leading-snug">
            {artwork.title}
          </DialogTitle>
          <DialogDescription className="mt-3">{artwork.artist}</DialogDescription>
          <p className="mt-1 tracking-wide text-gold">{artwork.date}</p>
          <dl className="mt-6 space-y-6 border-t pt-6">
            <Detail label="Description">
              {artwork.description ? (
                <RichText html={artwork.description} />
              ) : (
                'No description available'
              )}
            </Detail>
            <Detail label="Technique and materials">
              {artwork.technique ?? 'Technique not specified'}
            </Detail>
            {artwork.funFact && (
              <Detail label="Did you know?">
                <RichText html={artwork.funFact} />
              </Detail>
            )}
          </dl>
        </div>
      </div>
    </DialogContent>
  )
}
