const ARTWORKS_URL = 'https://openaccess-api.clevelandart.org/api/artworks/'
const REQUEST_TIMEOUT_MS = 60_000
/** The most cards to show at once. */
export const PAGE_SIZE = 20
// The API also searches descriptions, so ask for extra results to filter.
export const SEARCH_LIMIT = 100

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

export interface PaintingsResult {
  artworks: Artwork[]
  /** False when a search has more API results than one request can check. */
  isComplete: boolean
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

/**
 * Loads the first paintings of the catalog. With a query, searches the whole
 * collection instead and returns the matches among the first API results,
 * possibly none.
 */
export async function fetchPaintings(
  signal: AbortSignal,
  query?: string,
): Promise<PaintingsResult> {
  const params = new URLSearchParams({
    type: 'Painting',
    has_image: '1',
    limit: String(query ? SEARCH_LIMIT : PAGE_SIZE),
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
  if (query) {
    return {
      artworks: data.filter((item) => matchesQuery(item, query)).map(toArtwork),
      isComplete: info.total <= data.length,
    }
  }
  if (data.length === 0) {
    throw new Error('Artworks request returned no paintings')
  }
  return { artworks: data.map(toArtwork), isComplete: true }
}
