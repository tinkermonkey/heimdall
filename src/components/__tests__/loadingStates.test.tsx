// Icon `spin`, Skeleton and Button `loading` (#672). Markup by server render; clicks by calling the
// rendered handlers with a synthetic event, as the other link-form tests do (no DOM is needed).
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { create, type ReactTestInstance } from 'react-test-renderer'
import type React from 'react'
import { Icon } from '../Icon'
import { Skeleton } from '../Skeleton'
import { Button } from '../Button'

const event = () =>
  ({ preventDefault: vi.fn(), defaultPrevented: false }) as unknown as React.MouseEvent<HTMLElement>
const root = (element: React.ReactElement) => create(element).root
const only = (r: ReactTestInstance, type: string) => r.findAllByType(type as never)[0]

describe('Icon spin', () => {
  it('adds the spin class, next to the caller\'s own', () => {
    expect(renderToStaticMarkup(<Icon name="spinner" spin />)).toContain('class="icon--spin"')
    expect(renderToStaticMarkup(<Icon name="spinner" spin className="mine" />)).toContain('class="icon--spin mine"')
  })

  it('leaves the class off without it', () => {
    expect(renderToStaticMarkup(<Icon name="spinner" />)).not.toContain('icon--spin')
  })
})

describe('Skeleton', () => {
  it('is hidden from assistive technology', () => {
    const html = renderToStaticMarkup(<Skeleton />)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('class="skeleton"')
  })

  it('width and height: a number is px, a string is any CSS length', () => {
    expect(renderToStaticMarkup(<Skeleton width={120} height={16} />)).toContain('style="width:120px;height:16px"')
    expect(renderToStaticMarkup(<Skeleton width="50%" height="2rem" />)).toContain('style="width:50%;height:2rem"')
  })

  it('aspectRatio sets the ratio and lets the height follow the width', () => {
    expect(renderToStaticMarkup(<Skeleton width={160} aspectRatio="16 / 9" />)).toContain('style="width:160px;height:auto;aspect-ratio:16 / 9"')
    expect(renderToStaticMarkup(<Skeleton width={160} aspectRatio={1.5} />)).toContain('aspect-ratio:1.5')
    // An explicit height is kept.
    expect(renderToStaticMarkup(<Skeleton height={20} aspectRatio={2} />)).toContain('height:20px')
  })

  it('radius sets the corner radius', () => {
    expect(renderToStaticMarkup(<Skeleton radius={8} />)).toContain('border-radius:8px')
    expect(renderToStaticMarkup(<Skeleton radius="50%" />)).toContain('border-radius:50%')
  })

  it('takes a class name, a style and other attributes onto the block', () => {
    const html = renderToStaticMarkup(<Skeleton className="mine" style={{ margin: 4 }} data-testid="s" />)
    expect(html).toContain('class="skeleton mine"')
    expect(html).toContain('margin:4px')
    expect(html).toContain('data-testid="s"')
  })
})

describe('Button loading', () => {
  it('draws a spinning icon over the label, and marks the button busy and aria-disabled', () => {
    const html = renderToStaticMarkup(<Button loading>Save</Button>)
    expect(html).toContain('btn--loading')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('class="btn__spinner" aria-hidden="true"')
    expect(html).toContain('icon--spin')
    // The label stays in the markup (so it still names the button and holds the width).
    expect(html).toContain('<span class="btn__content">Save</span>')
    // Not natively disabled: the button keeps focus when it starts loading.
    expect(html).not.toMatch(/ disabled[ =>]/)
  })

  it('draws the label as it did without it', () => {
    const html = renderToStaticMarkup(<Button>Save</Button>)
    expect(html).not.toContain('btn__spinner')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('aria-disabled')
    expect(html).toContain('>Save</button>')
  })

  it('does not call onClick, and cancels the click (so a submit button does not submit)', () => {
    const onClick = vi.fn()
    const button = only(root(<Button loading onClick={onClick}>Save</Button>), 'button')
    const e = event()
    button.props.onClick(e)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('calls onClick again when loading ends', () => {
    const onClick = vi.fn()
    const button = only(root(<Button loading={false} onClick={onClick}>Save</Button>), 'button')
    expect(button.props.onClick).toBe(onClick)
  })

  it('keeps every variant, size and the icon form', () => {
    const html = renderToStaticMarkup(<Button loading variant="danger" size="sm" icon aria-label="Delete"><Icon name="x" size={14} /></Button>)
    expect(html).toContain('btn btn--danger btn--sm btn--icon btn--loading')
    expect(html).toContain('aria-label="Delete"')
  })

  it('leaves disabled in charge: a disabled loading button is natively disabled, and busy', () => {
    const html = renderToStaticMarkup(<Button loading disabled>Save</Button>)
    expect(html).toMatch(/ disabled/)
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('aria-disabled')
  })

  describe('link form', () => {
    it('is busy, aria-disabled, out of the tab order and has no href to follow', () => {
      const html = renderToStaticMarkup(<Button href="/x" loading>Go</Button>)
      expect(html).toContain('aria-busy="true"')
      expect(html).toContain('aria-disabled="true"')
      expect(html).toContain('tabindex="-1"')
      expect(html).toContain('role="link"')
      expect(html).not.toContain('href=')
      expect(html).toContain('btn__spinner')
    })

    it('does not navigate and does not call onClick', () => {
      const onClick = vi.fn()
      const a = only(root(<Button href="/x" loading onClick={onClick}>Go</Button>), 'a')
      const e = event()
      a.props.onClick(e)
      expect(e.preventDefault).toHaveBeenCalled()
      expect(onClick).not.toHaveBeenCalled()
    })

    it('is an ordinary link again when loading ends', () => {
      const html = renderToStaticMarkup(<Button href="/x">Go</Button>)
      expect(html).toContain('href="/x"')
      expect(html).not.toContain('aria-busy')
      expect(html).not.toContain('role=')
    })

    it('a disabled link has no href either', () => {
      const html = renderToStaticMarkup(<Button href="/x" disabled>Go</Button>)
      expect(html).not.toContain('href=')
      expect(html).toContain('role="link"')
      expect(html).toContain('aria-disabled="true"')
    })
  })
})
