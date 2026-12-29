import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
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

function apiResponse(data: unknown[]) {
  return Response.json({ data })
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
