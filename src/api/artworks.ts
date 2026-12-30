const ARTWORKS_URL = 'https://openaccess-api.clevelandart.org/api/artworks/'
const REQUEST_TIMEOUT_MS = 60_000
/** The most cards to add at once. */
const PAGE_SIZE = 20
// The API also searches descriptions, so ask for extra results to filter.
const SEARCH_LIMIT = 100
/** Keeps a search with few matches from checking everything at once. */
const MAX_SEARCH_REQUESTS = 5

interface ApiCreator {
  /** For example "workshop of", or "and" to link to the previous creator. */
  qualifier?: string | null
  description: string | null
  role?: string | null
}

interface ApiArtwork {
  id: number
  title: string | null
  creators: ApiCreator[] | null
  creation_date: string | null
  images: {
    web?: { url: string; width: string; height: string }
  } | null
  /** May contain HTML, such as <br> and <em>. */
  description: string | null
  technique: string | null
  /** May contain HTML, such as <br> and <em>. */
  did_you_know: string | null
}

export interface Artwork {
  id: number
  title: string
  artist: string
  date: string
  imageUrl: string | null
  /** Width divided by height, when the API knows the image size. */
  aspectRatio: number | null
  /** Museum HTML. Show it with RichText. */
  description: string | null
  technique: string | null
  /** Museum HTML. Show it with RichText. */
  funFact: string | null
}

/** The paintings loaded so far, and where to continue. */
export interface PaintingList {
  /** The cards to show, one group for each load. */
  batches: Artwork[][]
  /** Matches that are already found but wait for the next load. */
  pending: Artwork[]
  /** How many API results are already checked. */
  checked: number
  /** How many results the API has. Infinity before the first response. */
  total: number
}

export const EMPTY_LIST: PaintingList = {
  batches: [],
  pending: [],
  checked: 0,
  total: Infinity,
}

export function hasMore(list: PaintingList): boolean {
  return list.pending.length > 0 || list.checked < list.total
}

function formatArtists(creators: ApiCreator[]): string {
  return creators
    // The API also lists other people, such as authors of inscriptions.
    // Some painters have no role.
    .filter(({ role }) => !role || role === 'artist' || role === 'painter')
    .reduce((text, { qualifier, description }) => {
      if (!description) return text
      const isLinked = /^and\b/i.test(qualifier ?? '')
      if (!text && isLinked) return description
      const name = qualifier ? `${qualifier} ${description}` : description
      if (!text) return name
      return `${text}${isLinked ? ' ' : '; '}${name}`
    }, '')
}

/** Returns null for text that would look empty on the page. */
function textOrNull(html: string | null | undefined): string | null {
  return html?.replace(/<[^>]*>|&nbsp;/g, '').trim() ? html : null
}

function toArtwork(item: ApiArtwork): Artwork {
  const image = item.images?.web

  return {
    id: item.id,
    title: item.title || 'Unknown title',
    artist: formatArtists(item.creators ?? []) || 'Unknown artist',
    date: item.creation_date || 'Date unknown',
    imageUrl: image?.url || null,
    // The API sends image sizes as strings.
    aspectRatio: Number(image?.width) / Number(image?.height) || null,
    description: textOrNull(item.description),
    technique: textOrNull(item.technique),
    funFact: textOrNull(item.did_you_know),
  }
}

// Straight and curly apostrophes, and similar marks used in transliteration.
const APOSTROPHES = /['‘’‛`´′\u02B9-\u02BF]/g

/** Letters that Unicode does not split into a base letter and an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  ı: 'i',
}

/** Splits text into plain lowercase words. Use it only to compare texts. */
function toWords(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[øłđðþæœßı]/g, (letter) => PLAIN_LETTERS[letter])
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}

/** Checks that every query word starts a word of the title or the artist. */
function matchesQuery(item: ApiArtwork, query: string): boolean {
  // Compare museum data only, not the fallback texts that toArtwork adds.
  const text = `${item.title ?? ''} ${formatArtists(item.creators ?? [])}`
  const queryWords = toWords(query.replace(APOSTROPHES, ''))
  // "O'Keeffe" must match both "okeeffe" and "keeffe".
  const artworkWords = [
    ...toWords(text.replace(APOSTROPHES, '')),
    ...toWords(text.replace(APOSTROPHES, ' ')),
  ]
  return (
    queryWords.length > 0 &&
    queryWords.every((queryWord) =>
      artworkWords.some((word) => word.startsWith(queryWord)),
    )
  )
}

async function fetchResults(
  signal: AbortSignal,
  skip: number,
  query?: string,
): Promise<{ data: ApiArtwork[]; total: number }> {
  const params = new URLSearchParams({
    type: 'Painting',
    has_image: '1',
    limit: String(query ? SEARCH_LIMIT : PAGE_SIZE),
    skip: String(skip),
    fields:
      'id,title,creators,creation_date,images,description,technique,did_you_know',
  })
  if (query) params.set('q', query)
  const response = await fetch(`${ARTWORKS_URL}?${params}`, {
    // The API sometimes hangs, so give up and let the user retry.
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
  })
  if (!response.ok) {
    throw new Error(`Artworks request failed with status ${response.status}`)
  }
  const { info, data } = (await response.json()) as {
    info: { total: number }
    data: ApiArtwork[]
  }
  if (!query && skip === 0 && data.length === 0) {
    throw new Error('Artworks request returned no paintings')
  }
  return { data, total: info.total }
}

/**
 * Adds up to PAGE_SIZE new paintings to the list. With a query, adds matches
 * from the whole collection, possibly none, and stops after
 * MAX_SEARCH_REQUESTS. When a request fails, the returned list still has the
 * matches found before it, and the next call continues from there.
 */
export async function loadMore(
  list: PaintingList,
  signal: AbortSignal,
  query?: string,
): Promise<{ list: PaintingList; failed: boolean }> {
  const { batches } = list
  const found = [...list.pending]
  // The API can repeat a painting on another page.
  const seenIds = new Set([...batches.flat(), ...found].map(({ id }) => id))
  let { checked, total } = list
  const maxRequests = query ? MAX_SEARCH_REQUESTS : 1
  let failed = false

  try {
    for (
      let request = 0;
      request < maxRequests && found.length < PAGE_SIZE && checked < total;
      request++
    ) {
      const results = await fetchResults(signal, checked, query)
      for (const item of results.data) {
        if (seenIds.has(item.id) || (query && !matchesQuery(item, query))) {
          continue
        }
        seenIds.add(item.id)
        found.push(toArtwork(item))
      }
      checked += results.data.length
      // An empty page means the end, whatever the API says about the total.
      total = results.data.length > 0 ? results.total : checked
    }
  } catch {
    failed = true
  }

  const batch = found.slice(0, PAGE_SIZE)
  return {
    list: {
      batches: batch.length > 0 ? [...batches, batch] : batches,
      pending: found.slice(PAGE_SIZE),
      checked,
      total,
    },
    failed,
  }
}
