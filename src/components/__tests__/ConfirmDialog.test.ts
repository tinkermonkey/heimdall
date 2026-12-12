import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import { ConfirmDialog } from '../ConfirmDialog'

describe('ConfirmDialog', () => {
  it('passes remaining props on to the dialog div', () => {
    const html = renderToString(
      h(ConfirmDialog, {
        isOpen: true,
        onClose: () => {},
        onConfirm: () => {},
        message: 'Sure?',
        className: 'my-dialog',
        'data-testid': 'confirm-delete',
        'aria-describedby': 'why',
      } as React.ComponentProps<typeof ConfirmDialog>)
    )
    expect(html).toContain('data-testid="confirm-delete"')
    expect(html).toContain('aria-describedby="why"')
    expect(html).toMatch(/class="modal modal--md my-dialog"/)
  })
})
