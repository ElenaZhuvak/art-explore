import { Fragment } from 'react'

interface TextPart {
  text: string
  isItalic: boolean
}

const BREAKING_TAGS = new Set(['BR', 'P', 'DIV', 'OL', 'UL', 'LI'])

/** Splits museum HTML into paragraphs and drops all formatting but italics. */
function parseParagraphs(html: string): TextPart[][] {
  const paragraphs: TextPart[][] = [[]]

  function visit(node: Node, isItalic: boolean) {
    if (node.nodeType === Node.TEXT_NODE) {
      paragraphs[paragraphs.length - 1].push({
        text: node.textContent ?? '',
        isItalic,
      })
      return
    }
    const isBreaking = BREAKING_TAGS.has(node.nodeName)
    if (isBreaking) paragraphs.push([])
    node.childNodes.forEach((child) =>
      visit(child, isItalic || node.nodeName === 'EM' || node.nodeName === 'I'),
    )
    if (isBreaking) paragraphs.push([])
  }

  // The parsed document is inert: its scripts do not run.
  visit(new DOMParser().parseFromString(html, 'text/html').body, false)
  return paragraphs.filter((parts) => parts.some(({ text }) => text.trim()))
}

export function RichText({ html }: { html: string }) {
  return (
    <div className="space-y-3">
      {parseParagraphs(html).map((parts, index) => (
        <p key={index}>
          {parts.map(({ text, isItalic }, partIndex) =>
            isItalic ? (
              <em key={partIndex}>{text}</em>
            ) : (
              <Fragment key={partIndex}>{text}</Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  )
}
