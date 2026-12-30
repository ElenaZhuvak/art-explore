import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const fetchMock = vi.fn<typeof fetch>()
const scrollMock = vi.fn<Element['scrollIntoView']>()

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  // jsdom has no layout, so it does not provide these.
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = scrollMock
  scrollMock.mockReset()
})

function painting(id: number, overrides = {}) {
  return {
    id,
    title: `Painting ${id}`,
    creators: [{ description: `Artist ${id}` }],
    creation_date: `${1800 + id}`,
    images: {
      web: { url: `https://cdn.test/${id}.jpg`, width: '400', height: '300' },
    },
    ...overrides,
  }
}

function apiResponse(data: unknown[], total = data.length) {
  return Response.json({ info: { total }, data })
}

test('requests twenty paintings from the API', async () => {
  fetchMock.mockResolvedValue(apiResponse([painting(1)]))
  render(<App />)
  await screen.findByText('Painting 1')

  const url = new URL(String(fetchMock.mock.calls[0][0]))
  expect(url.origin + url.pathname).toBe(
    'https://openaccess-api.clevelandart.org/api/artworks/',
  )
  expect(url.searchParams.get('type')).toBe('Painting')
  expect(url.searchParams.get('has_image')).toBe('1')
  expect(url.searchParams.get('limit')).toBe('20')
})

test('shows a loading indicator, then twenty cards', async () => {
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
  render(<App />)
  expect(screen.getByRole('status', { name: 'Loading paintings' })).toBeVisible()

  resolve(apiResponse(Array.from({ length: 20 }, (_, i) => painting(i + 1))))

  expect(await screen.findAllByRole('listitem')).toHaveLength(20)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.getByText('Painting 1')).toBeVisible()
  expect(screen.getByText('Artist 1')).toBeVisible()
  expect(screen.getByText('1801')).toBeVisible()
  expect(screen.getByAltText('Painting 1')).toHaveAttribute(
    'src',
    'https://cdn.test/1.jpg',
  )
})

test.each([
  ['an error status', () => Promise.resolve(new Response(null, { status: 500 }))],
  ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
])('shows an error after %s and recovers with Try again', async (_, fail) => {
  fetchMock.mockImplementationOnce(fail)
  fetchMock.mockResolvedValueOnce(apiResponse([painting(1)]))
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We couldn’t load the paintings',
  )

  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('Painting 1')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('shows an error when the request times out', async () => {
  const timeout = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
  fetchMock.mockImplementation(
    (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')))
      }),
  )
  render(<App />)
  expect(screen.getByRole('status')).toBeVisible()

  timeout.abort()

  expect(await screen.findByRole('alert')).toBeVisible()
})

test('shows fallback text and a placeholder when data is missing', async () => {
  fetchMock.mockResolvedValue(
    apiResponse([
      painting(1, { title: null, creators: [], creation_date: null, images: {} }),
    ]),
  )
  render(<App />)

  expect(await screen.findByText('Unknown title')).toBeVisible()
  expect(screen.getByText('Unknown artist')).toBeVisible()
  expect(screen.getByText('Date unknown')).toBeVisible()
  expect(screen.getByText('Image unavailable')).toBeVisible()
})

test('replaces an image that fails to load with a placeholder', async () => {
  fetchMock.mockResolvedValue(apiResponse([painting(1)]))
  render(<App />)

  fireEvent.error(await screen.findByAltText('Painting 1'))

  expect(screen.getByText('Image unavailable')).toBeVisible()
  expect(screen.queryByAltText('Painting 1')).not.toBeInTheDocument()
  expect(screen.getByText('Artist 1')).toBeVisible()
})

test.each([
  [
    'puts the qualifier before the name',
    [{ qualifier: 'workshop of', description: 'Hans Memling', role: 'artist' }],
    'workshop of Hans Memling',
  ],
  [
    'joins artists linked by "and"',
    [
      { qualifier: null, description: 'Charles Willson Peale', role: 'artist' },
      { qualifier: 'and', description: 'Workshop', role: 'artist' },
    ],
    'Charles Willson Peale and Workshop',
  ],
  [
    'separates artists that are not linked',
    [
      { qualifier: 'possibly by', description: 'Joni', role: 'artist' },
      { qualifier: 'workshop of', description: 'Sano di Pietro', role: 'artist' },
    ],
    'possibly by Joni; workshop of Sano di Pietro',
  ],
  [
    'leaves out people with another role',
    [
      { qualifier: null, description: 'Yamaguchi Sekkei', role: 'artist' },
      { qualifier: null, description: 'Nanyuan Xingpai', role: 'inscription by' },
    ],
    'Yamaguchi Sekkei',
  ],
  [
    'drops "and" when the person before it is left out',
    [
      { qualifier: null, description: 'Designer', role: 'designed by' },
      { qualifier: 'and', description: 'Painter', role: 'artist' },
    ],
    'Painter',
  ],
  [
    'keeps people without a role',
    [{ qualifier: null, description: 'Basavana', role: null }],
    'Basavana',
  ],
  [
    'keeps people with the painter role',
    [{ qualifier: null, description: 'Song Xu', role: 'painter' }],
    'Song Xu',
  ],
  [
    'falls back when nobody is an artist',
    [{ qualifier: null, description: 'Calligrapher', role: 'calligraphy by' }],
    'Unknown artist',
  ],
])('artist name: %s', async (_, creators, expected) => {
  fetchMock.mockResolvedValue(apiResponse([painting(1, { creators })]))
  render(<App />)

  expect(await screen.findByText(expected)).toBeVisible()
})

test('does not force a ratio on an image of unknown size', async () => {
  const web = { url: 'https://cdn.test/1.jpg', width: '', height: '' }
  fetchMock.mockResolvedValue(apiResponse([painting(1, { images: { web } })]))
  render(<App />)

  const image = await screen.findByAltText('Painting 1')
  expect(image.style.aspectRatio).toBe('')
})

const vanGogh = painting(101, {
  title: 'Adeline Ravoux',
  creators: [{ description: 'Vincent van Gogh (Dutch, 1853–1890)' }],
})
const vanDyck = painting(102, {
  title: 'A Genoese Lady with Her Child',
  creators: [{ description: 'Anthony van Dyck (Flemish, 1599–1641)' }],
})

async function renderCatalog() {
  fetchMock.mockResolvedValueOnce(apiResponse([painting(1)]))
  render(<App />)
  await screen.findByText('Painting 1')
  return screen.getByPlaceholderText('Search by title or artist')
}

function requestUrl(call: number) {
  return new URL(String(fetchMock.mock.calls[call][0]))
}

test('searches the API with a clean query and shows only matching cards', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh, vanDyck]))

  await userEvent.type(input, '  van   gogh {Enter}')

  expect(await screen.findByText('Adeline Ravoux')).toBeVisible()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(input).toHaveValue('van gogh')
  expect(fetchMock).toHaveBeenCalledTimes(2)
  const { searchParams } = requestUrl(1)
  expect(searchParams.get('q')).toBe('van gogh')
  expect(searchParams.get('type')).toBe('Painting')
  expect(searchParams.get('has_image')).toBe('1')
  expect(searchParams.get('limit')).toBe('100')
})

test.each([
  ['a title', 'genoese LADY', 1],
  ['accented text', 'Adéline', 1],
  ['title and artist together', 'ravoux vincent', 1],
  ['the start of a word', 'rav', 1],
  ['the middle of a word', 'avoux', 0],
  ['punctuation only', '!!!', 0],
])('matches %s with the Search button', async (_, query, count) => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh, vanDyck]))

  await userEvent.type(input, query)
  await userEvent.click(screen.getByRole('button', { name: 'Search' }))

  await waitFor(() =>
    expect(screen.queryByText('Painting 1')).not.toBeInTheDocument(),
  )
  await waitFor(() =>
    expect(
      screen.queryByRole('status', { name: 'Loading paintings' }),
    ).not.toBeInTheDocument(),
  )
  expect(screen.queryAllByRole('listitem')).toHaveLength(count)
})

test('does not send an empty query', async () => {
  const input = await renderCatalog()
  const button = screen.getByRole('button', { name: 'Search' })
  expect(button).toBeDisabled()

  await userEvent.type(input, '   {Enter}')
  fireEvent.submit(screen.getByRole('search'))

  expect(button).toBeDisabled()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Painting 1')).toBeVisible()
})

test('says when nothing is found, then restores the catalog without a request', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse([]))
  await userEvent.type(input, 'zzz{Enter}')
  expect(await screen.findByText('No paintings found for “zzz”')).toBeVisible()
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument()

  await userEvent.clear(input)

  expect(screen.getByText('Painting 1')).toBeVisible()
  expect(screen.queryByText(/No paintings found/)).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('clearing the field cancels a search in progress', async () => {
  const input = await renderCatalog()
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  await userEvent.type(input, 'gogh{Enter}')
  expect(screen.getByRole('status', { name: 'Loading paintings' })).toBeVisible()

  await userEvent.clear(input)
  expect(fetchMock.mock.calls[1][1]?.signal?.aborted).toBe(true)
  await act(async () => resolve(apiResponse([vanGogh])))

  expect(screen.getByText('Painting 1')).toBeVisible()
  expect(screen.queryByText('Adeline Ravoux')).not.toBeInTheDocument()
})

test('a new search replaces the one in progress', async () => {
  const input = await renderCatalog()
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh, vanDyck]))
  await userEvent.type(input, 'van{Enter}')
  await userEvent.type(input, ' dyck{Enter}')
  expect(await screen.findByText('A Genoese Lady with Her Child')).toBeVisible()

  await act(async () => resolve(apiResponse([vanGogh, vanDyck])))

  expect(screen.getAllByRole('listitem')).toHaveLength(1)
})

test('Try again repeats a failed search', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  await userEvent.type(input, 'gogh{Enter}')

  await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('Adeline Ravoux')).toBeVisible()
  expect(requestUrl(2).searchParams.get('q')).toBe('gogh')
})

test('shows the matches after the first twenty without a new request', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(200, 21)))
  await userEvent.type(input, 'painting{Enter}')
  expect(await screen.findByText('Showing 20 paintings')).toBeVisible()

  await userEvent.click(loadMoreButton()!)

  expect(await screen.findByText('Showing 21 paintings')).toBeVisible()
  expect(loadMoreButton()).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test.each(['art', 'unknown', 'title'])(
  'does not match the fallback texts for missing data: %s',
  async (query) => {
    const input = await renderCatalog()
    fetchMock.mockResolvedValueOnce(
      apiResponse([painting(300, { title: null, creators: [] })]),
    )
    await userEvent.type(input, `${query}{Enter}`)

    expect(
      await screen.findByText(`No paintings found for “${query}”`),
    ).toBeVisible()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  },
)

test.each([
  ['okeeffe', 'Georgia O\'Keeffe'],
  ['o\'keeffe', 'Georgia O’Keeffe'],
  ['o’keeffe', 'Georgia O\'Keeffe'],
  ['keeffe', 'Georgia O\'Keeffe'],
  ['abd', 'ʿAbd al-Samad'],
  ['kobke', 'Christen Købke'],
  ['KØBKE', 'Christen Købke'],
  ['wladyslaw', 'Władysław Podkowiński'],
  ['aelst', 'Willem van Ælst'],
  ['grossmann', 'Rudolf Großmann'],
])('"%s" finds %s and keeps the name on the card', async (query, artist) => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(
    apiResponse([painting(300, { creators: [{ description: artist }] })]),
  )
  await userEvent.type(input, `${query}{Enter}`)

  expect(await screen.findByText(artist)).toBeVisible()
})

test('checks up to 500 results at once and continues from there', async () => {
  const input = await renderCatalog()
  mockPages(620, (id) => (id === 555 ? { title: 'Paper Moon' } : {}))
  await userEvent.type(input, 'paper{Enter}')

  expect(await screen.findByText('No matches for “paper” yet')).toBeVisible()
  expect(screen.getByText('Checked 500 of 620 results')).toBeVisible()
  expect(screen.queryByText(/No paintings found/)).not.toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(6)

  await userEvent.click(loadMoreButton()!)

  expect(await screen.findByText('Paper Moon')).toBeVisible()
  expect(screen.getByText('Showing 1 painting')).toBeVisible()
  expect(screen.queryByText(/^Checked/)).not.toBeInTheDocument()
  expect(loadMoreButton()).not.toBeInTheDocument()
  expect(skips()).toEqual([0, 0, 100, 200, 300, 400, 500, 600])
})

test('continues a failed search from the failed request', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(
    apiResponse([vanGogh, ...paintings(200, 99)], 101),
  )
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
  fetchMock.mockResolvedValueOnce(apiResponse([vanDyck], 101))
  await userEvent.type(input, 'van{Enter}')

  const retry = await screen.findByRole('button', { name: 'Try again' })
  expect(screen.getByText('Adeline Ravoux')).toBeVisible()
  expect(screen.getByText('Showing 1 painting')).toBeVisible()
  await userEvent.click(retry)

  expect(await screen.findByText('Showing 2 paintings')).toBeVisible()
  expect(screen.getByText('Adeline Ravoux')).toBeVisible()
  expect(screen.getByText('A Genoese Lady with Her Child')).toBeVisible()
  expect(skips()).toEqual([0, 0, 100, 100])
})

test('shows the matches found before Load more fails, without scrolling', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(
    apiResponse([...paintings(200, 25), ...others(300, 75)], 300),
  )
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
  await userEvent.type(input, 'painting{Enter}')
  await screen.findByText('Showing 20 paintings')

  await userEvent.click(loadMoreButton()!)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We couldn’t load more paintings',
  )
  expect(screen.getByText('Showing 25 paintings')).toBeVisible()
  expect(screen.getByText('Painting 224')).toBeVisible()
  expect(scrollMock).not.toHaveBeenCalled()
})

function others(firstId: number, count: number) {
  return paintings(firstId, count).map((item) => ({ ...item, title: 'Other' }))
}

function paintings(firstId: number, count: number) {
  return Array.from({ length: count }, (_, i) => painting(firstId + i))
}

function loadMoreButton() {
  return screen.queryByRole('button', { name: 'Load more' })
}

function skips() {
  return fetchMock.mock.calls.map((_, call) =>
    Number(requestUrl(call).searchParams.get('skip')),
  )
}

/** Answers like the API, with paintings numbered from 1 to total. */
function mockPages(total: number, overrides: (id: number) => object = () => ({})) {
  fetchMock.mockImplementation(async (url) => {
    const { searchParams } = new URL(String(url))
    const skip = Number(searchParams.get('skip'))
    const count = Math.min(Number(searchParams.get('limit')), total - skip)
    return apiResponse(
      Array.from({ length: count }, (_, i) =>
        painting(skip + i + 1, overrides(skip + i + 1)),
      ),
      total,
    )
  })
}

test('Load more adds cards below the old ones until none are left', async () => {
  mockPages(45)
  render(<App />)
  expect(await screen.findByText('Showing 20 paintings')).toBeVisible()
  const firstCard = screen.getByText('Painting 1')

  await userEvent.click(loadMoreButton()!)
  expect(await screen.findByText('Showing 40 paintings')).toBeVisible()
  await userEvent.click(loadMoreButton()!)
  expect(await screen.findByText('Showing 45 paintings')).toBeVisible()

  expect(screen.getByText('Painting 1')).toBe(firstCard)
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
  ).toEqual(paintings(1, 45).map(({ title }) => title))
  expect(loadMoreButton()).not.toBeInTheDocument()
  expect(skips()).toEqual([0, 20, 40])
})

test('leaves out paintings that the API repeats', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 22))
  fetchMock.mockResolvedValueOnce(apiResponse([painting(20), painting(21)], 22))
  render(<App />)
  await screen.findByText('Painting 1')

  await userEvent.click(loadMoreButton()!)

  expect(await screen.findByText('Showing 21 paintings')).toBeVisible()
  expect(screen.getAllByText('Painting 20')).toHaveLength(1)
})

test('stops when the API sends an empty page', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 99))
  fetchMock.mockResolvedValueOnce(apiResponse([], 99))
  render(<App />)
  await screen.findByText('Painting 1')

  await userEvent.click(loadMoreButton()!)

  await waitFor(() => expect(loadMoreButton()).not.toBeInTheDocument())
  expect(screen.getByText('Showing 20 paintings')).toBeVisible()
  expect(scrollMock).not.toHaveBeenCalled()
})

test('shows skeletons under the cards and ignores clicks while loading', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 40))
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  render(<App />)
  const lastCard = await screen.findByText('Painting 20')

  await userEvent.click(loadMoreButton()!)
  await userEvent.click(loadMoreButton()!)

  const skeleton = screen.getByRole('status', { name: 'Loading paintings' })
  expect(
    lastCard.compareDocumentPosition(skeleton) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  await act(async () => resolve(apiResponse(paintings(21, 20), 40)))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.getByText('Showing 40 paintings')).toBeVisible()
})

test('keeps the cards when Load more fails and recovers with Try again', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 40))
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(21, 20), 40))
  render(<App />)
  await screen.findByText('Painting 1')

  await userEvent.click(loadMoreButton()!)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'We couldn’t load more paintings',
  )
  expect(screen.getAllByRole('listitem')).toHaveLength(20)
  expect(loadMoreButton()).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('Showing 40 paintings')).toBeVisible()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(skips()).toEqual([0, 20, 20])
})

test.each([
  [false, 'smooth'],
  [true, 'auto'],
])('reveals the new cards, reduced motion: %s', async (matches, behavior) => {
  vi.stubGlobal('matchMedia', () => ({ matches }))
  mockPages(40)
  render(<App />)
  await screen.findByText('Painting 1')
  expect(scrollMock).not.toHaveBeenCalled()

  await userEvent.click(loadMoreButton()!)

  const newCard = await screen.findByRole('button', { name: 'Painting 21' })
  // The scroll starts just after the cards appear.
  await waitFor(() =>
    expect(scrollMock.mock.calls).toEqual([[{ behavior, block: 'start' }]]),
  )
  expect(scrollMock.mock.contexts[0]).toBe(newCard.closest('li'))
  expect(newCard).toHaveFocus()
})

test('puts new cards under the shortest column and leaves the old ones', async () => {
  const heights = [100, 300, 50, 80]
  // Two columns of 300 px. jsdom has no styles, so there is no gap here.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const index = [...(this.parentElement?.children ?? [])].indexOf(this)
      return this.tagName === 'UL'
        ? new DOMRect(0, 0, 600, 0)
        : new DOMRect(0, 0, 300, heights[index] ?? 10)
    },
  )
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 2), 4))
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(3, 2), 4))
  render(<App />)
  await screen.findByText('Painting 1')
  const positions = () =>
    screen
      .getAllByRole('listitem')
      .map(({ style }) => `${style.left} ${style.top}`)
  expect(positions()).toEqual(['0px 0px', '300px 0px'])

  await userEvent.click(loadMoreButton()!)
  await screen.findByText('Painting 4')

  expect(positions()).toEqual([
    '0px 0px',
    '300px 0px',
    '0px 100px',
    '0px 150px',
  ])
  expect(screen.getByRole('list').style.height).toBe('300px')
})

// Some touch browsers keep the focus in the field when a button is tapped.
// fireEvent.click does not move the focus either.
test('reveals the new cards when the tap leaves the focus in the field', async () => {
  mockPages(40)
  render(<App />)
  await screen.findByText('Painting 1')
  screen.getByRole('searchbox').focus()

  fireEvent.click(loadMoreButton()!)

  const newCard = await screen.findByRole('button', { name: 'Painting 21' })
  // The scroll starts just after the cards appear.
  await waitFor(() => expect(scrollMock).toHaveBeenCalledTimes(1))
  expect(newCard).toHaveFocus()
})

test('does not scroll away from someone who is typing', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 40))
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  render(<App />)
  await screen.findByText('Painting 1')
  await userEvent.click(loadMoreButton()!)
  const input = screen.getByRole('searchbox')
  await userEvent.type(input, 'go')

  await act(async () => resolve(apiResponse(paintings(21, 20), 40)))

  expect(screen.getByText('Showing 40 paintings')).toBeVisible()
  expect(scrollMock).not.toHaveBeenCalled()
  expect(input).toHaveFocus()
})

test('a new search drops the results of the previous one', async () => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(200, 21)))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  await userEvent.type(input, 'painting{Enter}')
  await screen.findByText('Showing 20 paintings')
  await userEvent.click(loadMoreButton()!)
  await screen.findByText('Showing 21 paintings')
  scrollMock.mockClear()

  fireEvent.change(input, { target: { value: 'gogh' } })
  fireEvent.submit(screen.getByRole('search'))

  expect(await screen.findByText('Showing 1 painting')).toBeVisible()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(skips()).toEqual([0, 0, 0])
  expect(scrollMock).not.toHaveBeenCalled()
})

test('clearing the search restores the whole loaded catalog', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 60))
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(21, 20), 60))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  render(<App />)
  await screen.findByText('Painting 1')
  await userEvent.click(loadMoreButton()!)
  await screen.findByText('Showing 40 paintings')
  scrollMock.mockClear()
  const input = screen.getByRole('searchbox')
  await userEvent.type(input, 'gogh{Enter}')
  await screen.findByText('Adeline Ravoux')

  await userEvent.clear(input)

  expect(screen.getByText('Showing 40 paintings')).toBeVisible()
  expect(screen.getByText('Painting 40')).toBeVisible()
  expect(loadMoreButton()).toBeVisible()
  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(scrollMock).not.toHaveBeenCalled()
})

test('the catalog finishes loading in the background during a search', async () => {
  fetchMock.mockResolvedValueOnce(apiResponse(paintings(1, 20), 40))
  let resolve!: (response: Response) => void
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  render(<App />)
  await screen.findByText('Painting 1')
  await userEvent.click(loadMoreButton()!)
  const input = screen.getByRole('searchbox')
  await userEvent.type(input, 'gogh{Enter}')
  await screen.findByText('Adeline Ravoux')

  await act(async () => resolve(apiResponse(paintings(21, 20), 40)))
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  await userEvent.clear(input)

  expect(screen.getByText('Showing 40 paintings')).toBeVisible()
  expect(scrollMock).not.toHaveBeenCalled()
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

function themeButton(name: 'Light theme' | 'Dark theme') {
  return screen.getByRole('button', { name })
}

test('switches the theme both ways and saves the choice', async () => {
  await renderCatalog()
  expect(themeButton('Light theme')).toHaveAttribute('aria-pressed', 'true')

  await userEvent.click(themeButton('Dark theme'))

  expect(document.documentElement).toHaveClass('dark')
  expect(themeButton('Dark theme')).toHaveAttribute('aria-pressed', 'true')
  expect(themeButton('Light theme')).toHaveAttribute('aria-pressed', 'false')
  expect(localStorage.getItem('theme')).toBe('dark')

  await userEvent.click(themeButton('Light theme'))

  expect(document.documentElement).not.toHaveClass('dark')
  expect(themeButton('Light theme')).toHaveAttribute('aria-pressed', 'true')
  expect(localStorage.getItem('theme')).toBe('light')
})

test('starts with the theme that is already on the page', async () => {
  document.documentElement.classList.add('dark')
  await renderCatalog()

  expect(themeButton('Dark theme')).toHaveAttribute('aria-pressed', 'true')
})

test('keeps the theme after a search and the search after a theme change', async () => {
  const input = await renderCatalog()
  await userEvent.click(themeButton('Dark theme'))
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  await userEvent.type(input, 'gogh{Enter}')
  expect(await screen.findByText('Adeline Ravoux')).toBeVisible()
  expect(document.documentElement).toHaveClass('dark')

  await userEvent.click(themeButton('Light theme'))

  expect(screen.getByText('Adeline Ravoux')).toBeVisible()
  expect(input).toHaveValue('gogh')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('switches the theme when storage is blocked', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError')
  })
  await renderCatalog()

  await userEvent.click(themeButton('Dark theme'))

  expect(setItem).toHaveBeenCalled()
  expect(document.documentElement).toHaveClass('dark')
  expect(themeButton('Dark theme')).toHaveAttribute('aria-pressed', 'true')
})

const detailed = painting(1, {
  description: 'First <em>Water Lilies</em> &amp; more.<br><br>Second <a href="https://x.test">link</a>.',
  technique: 'oil on canvas',
  did_you_know: 'A <em>curious</em> fact.',
})

async function openDetails(item: unknown) {
  fetchMock.mockResolvedValueOnce(apiResponse([item]))
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Painting 1' }))
  return screen.getByRole('dialog', { name: 'Painting 1' })
}

test('requests the fields for the details together with the list', async () => {
  await renderCatalog()

  expect(requestUrl(0).searchParams.get('fields')?.split(',')).toEqual(
    expect.arrayContaining(['description', 'technique', 'did_you_know']),
  )
})

test('opens the details of a painting without a new request', async () => {
  const dialog = await openDetails(detailed)

  const details = within(dialog)
  expect(details.getByAltText('Painting 1')).toHaveAttribute(
    'src',
    'https://cdn.test/1.jpg',
  )
  expect(details.getByText('Artist 1')).toBeVisible()
  expect(details.getByText('1801')).toBeVisible()
  expect(details.getByText('oil on canvas')).toBeVisible()
  expect(details.getByText('Did you know?')).toBeVisible()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('shows museum HTML as paragraphs and italics only', async () => {
  const dialog = await openDetails(detailed)

  const paragraphs = [...dialog.querySelectorAll('dd p')]
  expect(paragraphs.map((p) => p.textContent)).toEqual([
    'First Water Lilies & more.',
    'Second link.',
    'A curious fact.',
  ])
  expect(within(dialog).getByText('Water Lilies').tagName).toBe('EM')
  expect(within(dialog).queryByRole('link')).not.toBeInTheDocument()
})

test.each([
  ['null', null],
  ['undefined', undefined],
  ['an empty string', ''],
  ['blank HTML', ' <br>&nbsp; '],
])('leaves no empty details when the API sends %s', async (_, value) => {
  const dialog = await openDetails(
    painting(1, { description: value, technique: value, did_you_know: value }),
  )

  const details = within(dialog)
  expect(details.getByText('No description available')).toBeVisible()
  expect(details.getByText('Technique not specified')).toBeVisible()
  expect(details.queryByText('Did you know?')).not.toBeInTheDocument()
  expect(dialog).not.toHaveTextContent(/undefined|null/)
})

test('shows a placeholder in the details when the image fails', async () => {
  const dialog = await openDetails(detailed)

  fireEvent.error(within(dialog).getByAltText('Painting 1'))

  expect(within(dialog).getByText('Image unavailable')).toBeVisible()
})

test.each([
  ['the close button', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
  ['Escape', () => userEvent.keyboard('{Escape}')],
  [
    'a click outside',
    () =>
      userEvent.click(document.querySelector('[data-slot="dialog-overlay"]')!),
  ],
])('closes the details with %s and keeps the search', async (_, close) => {
  const input = await renderCatalog()
  fetchMock.mockResolvedValueOnce(apiResponse([vanGogh]))
  await userEvent.type(input, 'gogh{Enter}')
  await userEvent.click(
    await screen.findByRole('button', { name: 'Adeline Ravoux' }),
  )
  expect(screen.getByRole('dialog')).toBeVisible()

  await close()

  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  expect(screen.getByText('Adeline Ravoux')).toBeVisible()
  expect(input).toHaveValue('gogh')
  await userEvent.clear(input)
  expect(screen.getByText('Painting 1')).toBeVisible()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

test.each(['{Enter}', ' '])(
  'opens the details with the key "%s" and returns the focus',
  async (key) => {
    await renderCatalog()
    const card = screen.getByRole('button', { name: 'Painting 1' })
    card.focus()

    await userEvent.keyboard(key)
    expect(screen.getByRole('dialog')).toBeVisible()
    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(card).toHaveFocus())
  },
)

test('lets the keyboard reach the text of the details', async () => {
  const dialog = await openDetails(detailed)
  const text = within(dialog).getByRole('region', { name: 'Painting details' })
  const closeButton = within(dialog).getByRole('button', { name: 'Close' })

  expect(text).toContainElement(within(dialog).getByText('oil on canvas'))
  expect(text).toHaveFocus()
  await userEvent.tab()
  expect(closeButton).toHaveFocus()
  await userEvent.tab()
  expect(text).toHaveFocus()
})

// jsdom has no layout, so this checks the class only, not the real margin.
test('keeps the side margin of the details on tablets', async () => {
  const dialog = await openDetails(detailed)

  const widths = [...dialog.classList].filter((name) => name.includes('max-w-'))
  expect(widths.length).toBeGreaterThan(0)
  widths.forEach((name) => expect(name).toContain('calc(100%-2rem)'))
})

test('does not scroll the page when the details return the focus', async () => {
  await openDetails(detailed)
  const focus = vi.spyOn(HTMLElement.prototype, 'focus')

  await userEvent.keyboard('{Escape}')

  const card = screen.getByRole('button', { name: 'Painting 1' })
  await waitFor(() => expect(card).toHaveFocus())
  const cardCalls = focus.mock.calls.filter(
    (_, index) => focus.mock.contexts[index] === card,
  )
  expect(cardCalls).toEqual([[{ preventScroll: true }]])
})
