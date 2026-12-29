const ARTWORKS_URL = 'https://openaccess-api.clevelandart.org/api/artworks/'
const REQUEST_TIMEOUT_MS = 60_000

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
}

export interface Artwork {
  id: number
  title: string
  artist: string
  date: string
  imageUrl: string | null
  /** Width divided by height, when the API knows the image size. */
  aspectRatio: number | null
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
  }
}

export async function fetchPaintings(signal: AbortSignal): Promise<Artwork[]> {
  const params = new URLSearchParams({
    type: 'Painting',
    has_image: '1',
    limit: '20',
    fields: 'id,title,creators,creation_date,images',
  })
  const response = await fetch(`${ARTWORKS_URL}?${params}`, {
    // The API sometimes hangs, so give up and let the user retry.
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
  })
  if (!response.ok) {
    throw new Error(`Artworks request failed with status ${response.status}`)
  }
  const { data } = (await response.json()) as { data: ApiArtwork[] }
  if (data.length === 0) {
    throw new Error('Artworks request returned no paintings')
  }
  return data.map(toArtwork)
}
