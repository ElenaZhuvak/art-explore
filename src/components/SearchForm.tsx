import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface SearchFormProps {
  onSearch: (query: string) => void
  onClear: () => void
}

function normalizeQuery(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

export function SearchForm({ onSearch, onClear }: SearchFormProps) {
  const [text, setText] = useState('')
  const query = normalizeQuery(text)

  function handleChange(value: string) {
    setText(value)
    if (!normalizeQuery(value)) onClear()
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!query) return
    setText(query)
    onSearch(query)
  }

  return (
    <form
      role="search"
      className="mx-auto mb-12 flex max-w-xl gap-2"
      onSubmit={handleSubmit}
    >
      <Input
        type="search"
        aria-label="Search by title or artist"
        placeholder="Search by title or artist"
        className="h-9 bg-card"
        value={text}
        onChange={(event) => handleChange(event.target.value)}
      />
      <Button type="submit" size="lg" className="px-4" disabled={!query}>
        Search
      </Button>
    </form>
  )
}
