import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  EMPTY_LIST,
  hasMore,
  loadMore,
  type PaintingList,
} from '@/api/artworks'
import { ArtworkGrid, ArtworkGridSkeleton } from '@/components/ArtworkGrid'
import { SearchForm } from '@/components/SearchForm'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type State = PaintingList & { status: 'loading' | 'error' | 'ready' }

type Search = State & { query: string }

export default function App() {
  const [catalog, setCatalog] = useState<State>({
    ...EMPTY_LIST,
    status: 'loading',
  })
  // The list that the current catalog request continues.
  const [catalogStart, setCatalogStart] = useState<PaintingList>(EMPTY_LIST)
  const [search, setSearch] = useState<Search | null>(null)
  const searchController = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadMore(catalogStart, controller.signal).then(({ list, failed }) => {
      if (!controller.signal.aborted) {
        setCatalog({ ...list, status: failed ? 'error' : 'ready' })
      }
    })
    return () => controller.abort()
  }, [catalogStart])

  function continueCatalog() {
    setCatalog({ ...catalog, status: 'loading' })
    setCatalogStart(catalog)
  }

  function continueSearch(start: PaintingList, query: string) {
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearch({ ...start, status: 'loading', query })
    loadMore(start, controller.signal, query).then(({ list, failed }) => {
      if (!controller.signal.aborted) {
        setSearch({ ...list, status: failed ? 'error' : 'ready', query })
      }
    })
  }

  function clearSearch() {
    searchController.current?.abort()
    setSearch(null)
  }

  function handleContinue(event: MouseEvent<HTMLButtonElement>) {
    if (state.status === 'loading') return
    // Some browsers leave the focus in the search field after a tap, and then
    // ArtworkGrid would think that someone is typing.
    event.currentTarget.focus({ preventScroll: true })
    if (search) continueSearch(search, search.query)
    else continueCatalog()
  }

  const state = search ?? catalog
  const isLoading = state.status === 'loading'
  const count = state.batches.flat().length
  // False until the first response, when there is nothing to continue yet.
  const hasStarted = state.checked > 0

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
        <SearchForm
          onSearch={(query) => continueSearch(EMPTY_LIST, query)}
          onClear={clearSearch}
        />
        {hasStarted && (
          // The key keeps a switch between the lists from looking like new cards.
          <ArtworkGrid
            key={search ? 'search' : 'catalog'}
            batches={state.batches}
            isLoading={isLoading}
            // Scroll only after a successful load.
            revealNew={state.status === 'ready'}
          />
        )}
        {isLoading && !hasStarted && <ArtworkGridSkeleton />}
        {search?.status === 'ready' && count === 0 && (
          <p
            role="status"
            className="text-center font-heading text-xl wrap-anywhere"
          >
            {hasMore(search)
              ? `No matches for “${search.query}” yet`
              : `No paintings found for “${search.query}”`}
          </p>
        )}
        <div className="mt-6 flex flex-col items-center gap-3 text-center">
          {count > 0 && (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Showing {count} {count === 1 ? 'painting' : 'paintings'}
            </p>
          )}
          {search && hasStarted && search.checked < search.total && (
            <p className="text-sm text-muted-foreground">
              Checked {search.checked} of {search.total} results
            </p>
          )}
          {state.status === 'error' && (
            <Alert className="mx-auto max-w-md justify-items-center gap-2 p-8 text-center">
              <AlertTitle className="font-heading text-xl">
                {count > 0
                  ? 'We couldn’t load more paintings'
                  : 'We couldn’t load the paintings'}
              </AlertTitle>
              <AlertDescription>
                Check your connection and try again.
              </AlertDescription>
              <Button className="mt-4" size="lg" onClick={handleContinue}>
                Try again
              </Button>
            </Alert>
          )}
          {hasStarted && state.status !== 'error' && hasMore(state) && (
            // Not "disabled", because that would drop the keyboard focus.
            <Button
              variant="outline"
              size="lg"
              className="px-6 aria-disabled:cursor-default aria-disabled:opacity-50"
              aria-disabled={isLoading}
              onClick={handleContinue}
            >
              Load more
            </Button>
          )}
        </div>
      </main>
    </div>
  )
}
