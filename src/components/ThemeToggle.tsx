import { useState } from 'react'
import { Sparkles, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Theme = 'light' | 'dark'

const OPTIONS = [
  { theme: 'light', label: 'Light theme', Icon: Sun },
  { theme: 'dark', label: 'Dark theme', Icon: Sparkles },
] as const

// The script in index.html sets the initial class before the first paint.
function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme)

  function selectTheme(next: Theme) {
    document.documentElement.classList.toggle('dark', next === 'dark')
    setTheme(next)
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Storage can be blocked. The theme still applies until the page reloads.
    }
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className="absolute top-2 right-2 flex gap-0.5 rounded-xl border bg-card p-0.5 sm:top-4 sm:right-4"
    >
      {OPTIONS.map(({ theme: option, label, Icon }) => (
        <Button
          key={option}
          type="button"
          size="icon"
          variant={theme === option ? 'default' : 'ghost'}
          className={theme === option ? undefined : 'text-muted-foreground'}
          aria-label={label}
          aria-pressed={theme === option}
          title={label}
          onClick={() => selectTheme(option)}
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
    </div>
  )
}
