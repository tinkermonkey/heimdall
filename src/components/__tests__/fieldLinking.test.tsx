// Field links its label, hint and error to the control inside it (#661). Markup by server render.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Field } from '../Field'
import { TextInput } from '../TextInput'
import { TextArea } from '../TextArea'
import { NumberInput } from '../NumberInput'
import { Select } from '../Select'

const attr = (html: string, tag: string, name: string) => {
  const m = html.match(new RegExp(`<${tag}\\b[^>]*?\\s${name}="([^"]*)"`))
  return m?.[1]
}
const tagOf = (html: string, tag: string) => html.match(new RegExp(`<${tag}\\b[^>]*>`))?.[0] ?? ''

describe('Field linking', () => {
  it('<Field label="Name" error="Required"><TextInput /></Field>: labelled, described by the error, aria-invalid', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" error="Required">
        <TextInput />
      </Field>,
    )
    const id = attr(html, 'input', 'id')
    expect(id).toBeTruthy()
    // The label points at the input.
    expect(attr(html, 'label', 'for')).toBe(id)
    // The input is described by the error, and invalid.
    const errorId = html.match(/class="field__error" id="([^"]+)"/)?.[1]
    expect(errorId).toBeTruthy()
    expect(attr(html, 'input', 'aria-describedby')).toBe(errorId)
    expect(attr(html, 'input', 'aria-invalid')).toBe('true')
    expect(attr(html, 'input', 'aria-required')).toBeUndefined()
  })

  it.each([
    ['TextInput', <TextInput key="a" />, 'input'],
    ['NumberInput', <NumberInput key="b" />, 'input'],
    ['TextArea', <TextArea key="c" />, 'textarea'],
  ])('%s picks it up', (_name, control, tag) => {
    const html = renderToStaticMarkup(
      <Field label="L" hint="h" error="e" required>
        {control}
      </Field>,
    )
    const id = attr(html, tag, 'id')
    expect(attr(html, 'label', 'for')).toBe(id)
    expect(attr(html, tag, 'aria-describedby')?.split(' ')).toHaveLength(2)
    expect(attr(html, tag, 'aria-invalid')).toBe('true')
    expect(attr(html, tag, 'aria-required')).toBe('true')
  })

  it('describes the control by the hint, then the error, each by the id of its element', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" hint="Up to 40 characters" error="Required">
        <TextInput />
      </Field>,
    )
    const [hintId, errorId] = attr(html, 'input', 'aria-describedby')!.split(' ')
    expect(html).toContain(`<span class="field__hint" id="${hintId}">Up to 40 characters</span>`)
    expect(html).toContain(`<div class="field__error" id="${errorId}" aria-live="polite">Required</div>`)
  })

  it('draws the hint outside the label, so it is not part of the control\'s name', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" hint="Up to 40 characters" required>
        <TextInput />
      </Field>,
    )
    const label = html.match(/<label[\s\S]*?<\/label>/)![0]
    expect(label).toContain('Name')
    expect(label).not.toContain('Up to 40 characters')
    // The required star is not read as part of the name either: `aria-required` says it.
    expect(label).toContain('<span class="field__required" aria-hidden="true">*</span>')
  })

  it('describes by the hint alone without an error, and marks nothing invalid', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" hint="Up to 40 characters">
        <TextInput />
      </Field>,
    )
    const input = tagOf(html, 'input')
    expect(attr(input, 'input', 'aria-describedby')).toMatch(/-hint$/)
    expect(input).not.toContain('aria-invalid')
    expect(input).not.toContain('aria-required')
  })

  it('adds nothing without a hint or an error', () => {
    const input = tagOf(renderToStaticMarkup(<Field label="Name"><TextInput /></Field>), 'input')
    expect(input).not.toContain('aria-describedby')
    expect(input).not.toContain('aria-invalid')
  })

  it('announces the error politely, and not before there is one', () => {
    expect(renderToStaticMarkup(<Field label="N" error="Required"><TextInput /></Field>)).toContain('aria-live="polite"')
    expect(renderToStaticMarkup(<Field label="N"><TextInput /></Field>)).not.toContain('field__error')
  })

  it('htmlFor sets the control\'s id and errorId the error\'s', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" htmlFor="name-input" errorId="name-error" error="Required">
        <TextInput />
      </Field>,
    )
    expect(attr(html, 'label', 'for')).toBe('name-input')
    expect(attr(html, 'input', 'id')).toBe('name-input')
    expect(attr(html, 'input', 'aria-describedby')).toBe('name-error')
    expect(html).toContain('id="name-error"')
  })

  it('takes the id the control already has', () => {
    const html = renderToStaticMarkup(
      <Field label="Name">
        <TextInput id="mine" />
      </Field>,
    )
    expect(attr(html, 'label', 'for')).toBe('mine')
    expect(attr(html, 'input', 'id')).toBe('mine')
  })

  it('keeps the control\'s own aria-describedby, aria-invalid and aria-required', () => {
    const html = renderToStaticMarkup(
      <Field label="Name" error="Required" required>
        <TextInput aria-describedby="note" aria-invalid={false} aria-required={false} />
      </Field>,
    )
    expect(attr(html, 'input', 'aria-describedby')).toMatch(/^note .+-error$/)
    expect(attr(html, 'input', 'aria-invalid')).toBe('false')
    expect(attr(html, 'input', 'aria-required')).toBe('false')
  })

  it('gives every Field its own ids', () => {
    const html = renderToStaticMarkup(
      <>
        <Field label="A"><TextInput /></Field>
        <Field label="B"><TextInput /></Field>
      </>,
    )
    const ids = [...html.matchAll(/<input[^>]*?\sid="([^"]+)"/g)].map((m) => m[1])
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  it('draws a hint without a label', () => {
    const html = renderToStaticMarkup(
      <Field hint="Optional">
        <TextInput />
      </Field>,
    )
    expect(html).toContain('field__hint')
    expect(attr(html, 'input', 'aria-describedby')).toMatch(/-hint$/)
    expect(html).not.toContain('<label')
  })

  it('leaves children that are not one element as they are', () => {
    const html = renderToStaticMarkup(
      <Field label="Pair" htmlFor="first" error="Required">
        <TextInput id="first" />
        <TextInput id="second" />
      </Field>,
    )
    expect(attr(html, 'label', 'for')).toBe('first')
    expect(html).not.toContain('aria-invalid')
    expect(html).not.toContain('aria-describedby')
  })

  it('does not point the label at anything when there is no control to link', () => {
    const html = renderToStaticMarkup(
      <Field label="Plain">
        {'text'}
      </Field>,
    )
    expect(html).not.toContain('for=')
  })

  describe('Select', () => {
    const select = (props: Record<string, unknown> = {}) =>
      renderToStaticMarkup(
        <Field label="Verdict" hint="Pick one" error="Required" required {...props}>
          <Select>
            <Select.Item value="a">A</Select.Item>
          </Select>
        </Field>,
      )

    it('takes the id and the description on its trigger, and the label points at it', () => {
      const html = select()
      const trigger = tagOf(html, 'button')
      expect(attr(trigger, 'button', 'id')).toBeTruthy()
      expect(attr(html, 'label', 'for')).toBe(attr(trigger, 'button', 'id'))
      expect(attr(trigger, 'button', 'aria-describedby')?.split(' ')).toHaveLength(2)
    })

    it('is given aria-invalid and aria-required, which its combobox trigger can carry (#690)', () => {
      const trigger = tagOf(select(), 'button')
      expect(trigger).toContain('role="combobox"')
      expect(trigger).toContain('aria-invalid="true"')
      expect(trigger).toContain('aria-required="true"')
    })

    it('still sets them itself from its own `error` and `required` props when Field has neither', () => {
      const trigger = tagOf(
        renderToStaticMarkup(
          <Field label="Verdict">
            <Select error required>
              <Select.Item value="a">A</Select.Item>
            </Select>
          </Field>,
        ),
        'button',
      )
      expect(trigger).toContain('aria-invalid="true"')
      expect(trigger).toContain('aria-required="true"')
    })
  })
})
