import { useEffect, useState } from 'react'
import { fetchPaintings, type Artwork } from '@/api/artworks'
import { ArtworkGrid, ArtworkGridSkeleton } from '@/components/ArtworkGrid'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; artworks: Artwork[] }

export default function App() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchPaintings(controller.signal).then(
      (artworks) => {
        if (!controller.signal.aborted) setState({ status: 'ready', artworks })
      },
      () => {
        if (!controller.signal.aborted) setState({ status: 'error' })
      },
    )
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      <header className="mb-12 text-center">
        <p className="text-xs tracking-[0.25em] text-gold uppercase">
          Cleveland Museum of Art
        </p>
        <h1 className="mt-3 font-heading text-4xl sm:text-5xl">Art Explore</h1>
      </header>
      <main>
        {state.status === 'loading' && <ArtworkGridSkeleton />}
        {state.status === 'error' && (
          <Alert className="mx-auto max-w-md justify-items-center gap-2 p-8 text-center">
            <AlertTitle className="font-heading text-xl">
              We couldn’t load the paintings
            </AlertTitle>
            <AlertDescription>
              Check your connection and try again.
            </AlertDescription>
            <Button className="mt-4" size="lg" onClick={retry}>
              Try again
            </Button>
          </Alert>
        )}
        {state.status === 'ready' && <ArtworkGrid artworks={state.artworks} />}
      </main>
    </div>
  )
}
