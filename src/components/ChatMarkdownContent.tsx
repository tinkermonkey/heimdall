import React, { memo, useMemo, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import './ChatMarkdownContent.css'

export type ChatMarkdownLinkTarget = '_blank' | '_self'

/**
 * Whether a link stays in the app: a relative path (`/x`, `./x`, `x/y`), a `#hash` or `?query` link, or an absolute URL
 * on the page's own origin. Anything else (another origin, `mailto:`, a protocol-relative URL to another host) is external.
 * Where there is no `window` (server rendering) an absolute URL has nothing to compare with and counts as external.
 */
function isInternalHref(href: string | undefined): boolean {
  if (!href) return true
  const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')
  if (!isAbsolute) return true
  if (typeof window === 'undefined' || !window.location) return false
  try {
    return new URL(href, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

export interface ChatMarkdownContentProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'content'> {
  content: string
  isStreaming?: boolean
  className?: string
  /** Where a link opens. Left out, an internal link (a relative path, a `#hash`, or an absolute URL on the page's own origin)
   *  opens in the same tab with no `target`, and an external link opens a new tab with `rel="noopener noreferrer"`.
   *  `'_blank'` or `'_self'` applies to every link, or pass a function of the link's `href` to choose per link,
   *  e.g. `(href) => (href?.startsWith('/docs') ? '_self' : '_blank')`. */
  linkTarget?: ChatMarkdownLinkTarget | ((href: string | undefined) => ChatMarkdownLinkTarget)
  /** Optional syntax highlighter. Receives the raw code string and detected language.
   *  Return a React node — typically a SyntaxHighlighter element.
   *  When omitted, code blocks render as plain pre/code with Heimdall token styling. */
  syntaxHighlighter?: (code: string, language: string) => React.ReactNode
}

export const ChatMarkdownContent = memo<ChatMarkdownContentProps>(
  ({ content, isStreaming = false, className, syntaxHighlighter, linkTarget, ...rest }) => {
    // Read through a ref so an inline `linkTarget` function (a new identity every render) doesn't rebuild the renderer map,
    // which would remount the whole document on every parent render, a streamed token included.
    const linkTargetRef = useRef(linkTarget)
    linkTargetRef.current = linkTarget
    const components = useMemo<Components>(
      () => ({
        p: ({ children }) => <p className="chat-markdown__p">{children}</p>,

        h1: ({ children }) => <h1 className="chat-markdown__h1">{children}</h1>,
        h2: ({ children }) => <h2 className="chat-markdown__h2">{children}</h2>,
        h3: ({ children }) => <h3 className="chat-markdown__h3">{children}</h3>,

        ul: ({ children }) => <ul className="chat-markdown__ul">{children}</ul>,
        ol: ({ children }) => <ol className="chat-markdown__ol">{children}</ol>,
        li: ({ children }) => <li className="chat-markdown__li">{children}</li>,

        blockquote: ({ children }) => (
          <blockquote className="chat-markdown__blockquote">{children}</blockquote>
        ),

        a: ({ children, href }) => {
          const choose = linkTargetRef.current
          const target =
            typeof choose === 'function' ? choose(href) : choose ?? (isInternalHref(href) ? undefined : '_blank')
          return (
            <a
              href={href}
              target={target}
              rel={target === '_blank' ? 'noopener noreferrer' : undefined}
              className="chat-markdown__link"
            >
              {children}
            </a>
          )
        },

        table: ({ children }) => (
          <div className="chat-markdown__table-wrapper">
            <table className="chat-markdown__table">{children}</table>
          </div>
        ),
        thead: ({ children }) => <thead className="chat-markdown__thead">{children}</thead>,
        tbody: ({ children }) => <tbody className="chat-markdown__tbody">{children}</tbody>,
        tr: ({ children }) => <tr className="chat-markdown__tr">{children}</tr>,
        th: ({ children }) => <th className="chat-markdown__th">{children}</th>,
        td: ({ children }) => <td className="chat-markdown__td">{children}</td>,

        // Transparent passthrough — the code component owns the <pre> wrapper
        // so that a consumer-supplied syntaxHighlighter can render its own <pre>
        // without producing nested <pre> elements.
        pre: ({ children }) => <>{children}</>,

        code: ({ children, className }) => {
          const match = /language-(\w+)/.exec(className ?? '')

          if (!match) {
            return <code className="chat-markdown__code-inline">{children}</code>
          }

          const language = match[1]
          const codeString = String(children).replace(/\n$/, '')

          if (syntaxHighlighter) {
            return <>{syntaxHighlighter(codeString, language)}</>
          }

          return (
            <pre className="chat-markdown__pre">
              <code className="chat-markdown__code-block">{children}</code>
            </pre>
          )
        },

        hr: () => <hr className="chat-markdown__hr" />,

        strong: ({ children }) => (
          <strong className="chat-markdown__strong">{children}</strong>
        ),
        em: ({ children }) => <em className="chat-markdown__em">{children}</em>,
      }),
      [syntaxHighlighter]
    )

    const rootClass = [
      'chat-markdown',
      isStreaming && 'chat-markdown--streaming',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <div {...rest} className={rootClass} aria-busy={isStreaming || undefined}>
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {content}
        </ReactMarkdown>
      </div>
    )
  }
)

ChatMarkdownContent.displayName = 'ChatMarkdownContent'

export default ChatMarkdownContent
