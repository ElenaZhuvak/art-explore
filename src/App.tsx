import { useEffect, useRef, useState } from 'react'
import {
  fetchPaintings,
  PAGE_SIZE,
  SEARCH_LIMIT,
  type PaintingsResult,
} from '@/api/artworks'
import { ArtworkGrid, ArtworkGridSkeleton } from '@/components/ArtworkGrid'
import { SearchForm } from '@/components/SearchForm'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | ({ status: 'ready' } & PaintingsResult)

type Search = State & { query: string }

export default function App() {
  const [catalog, setCatalog] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState<Search | null>(null)
  const searchController = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchPaintings(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setCatalog({ status: 'ready', ...result })
      },
      () => {
        if (!controller.signal.aborted) setCatalog({ status: 'error' })
      },
    )
    return () => controller.abort()
  }, [attempt])

  function retryCatalog() {
    setCatalog({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  function runSearch(query: string) {
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearch({ status: 'loading', query })
    fetchPaintings(controller.signal, query).then(
      (result) => {
        if (!controller.signal.aborted) {
          setSearch({ status: 'ready', ...result, query })
        }
      },
      () => {
        if (!controller.signal.aborted) setSearch({ status: 'error', query })
      },
    )
  }

  function clearSearch() {
    searchController.current?.abort()
    setSearch(null)
  }

  const state = search ?? catalog

  return (
    <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
      <ThemeToggle />
      <header className="mb-12 text-center">
        <p className="text-xs tracking-[0.25em] text-gold uppercase">
          Cleveland Museum of Art
        </p>
        <h1 className="mt-3 font-heading text-4xl sm:text-5xl">Art Explore</h1>
      </header>
      <main>
        <SearchForm onSearch={runSearch} onClear={clearSearch} />
        {state.status === 'loading' && <ArtworkGridSkeleton />}
        {state.status === 'error' && (
          <Alert className="mx-auto max-w-md justify-items-center gap-2 p-8 text-center">
            <AlertTitle className="font-heading text-xl">
              We couldn’t load the paintings
            </AlertTitle>
            <AlertDescription>
              Check your connection and try again.
            </AlertDescription>
            <Button
              className="mt-4"
              size="lg"
              onClick={() => (search ? runSearch(search.query) : retryCatalog())}
            >
              Try again
            </Button>
          </Alert>
        )}
        {search?.status === 'ready' && search.artworks.length === 0 && (
          <p
            role="status"
            className="text-center font-heading text-xl wrap-anywhere"
          >
            {search.isComplete
              ? `No paintings found for “${search.query}”`
              : `No matches for “${search.query}” in the first ${SEARCH_LIMIT} results`}
          </p>
        )}
        {search?.status === 'ready' && search.artworks.length > PAGE_SIZE && (
          <p className="mb-6 text-center text-sm text-muted-foreground">
            Showing the first {PAGE_SIZE} matches
          </p>
        )}
        {search?.status === 'ready' && !search.isComplete && (
          <p className="mx-auto mt-3 mb-6 max-w-xl text-center text-sm text-balance text-muted-foreground">
            This search is too broad to check the whole collection, so some
            matches may be missing. Try a more specific title or artist.
          </p>
        )}
        {state.status === 'ready' && state.artworks.length > 0 && (
          <ArtworkGrid artworks={state.artworks.slice(0, PAGE_SIZE)} />
        )}
      </main>
    </div>
  )
}
