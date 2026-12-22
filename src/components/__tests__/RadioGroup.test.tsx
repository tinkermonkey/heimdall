// RadioGroup and Radio (#662): native radio inputs in a fieldset. Arrow-key movement and Tab entry are the
// browser's, given one shared `name`, so the unit tests pin the markup that earns them and Playwright
// (tests/radio-group.spec.ts) presses the keys in a real browser. react-test-renderer drives the props.
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { RadioGroup, Radio } from '../RadioGroup'

const inputs = (r: ReactTestRenderer) => r.root.findAllByType('input')

const three = (props: Partial<React.ComponentProps<typeof RadioGroup>> = {}) => (
  <RadioGroup legend="Policy" {...props}>
    <Radio value="a" label="Alpha" data-testid="opt-a" />
    <Radio value="b" label="Bravo" data-testid="opt-b" />
    <Radio value="c" label="Charlie" data-testid="opt-c" />
  </RadioGroup>
)

describe('RadioGroup', () => {
  it('draws a radiogroup fieldset with a legend over native radio inputs', () => {
    const html = renderToStaticMarkup(three())
    expect(html).toMatch(/^<fieldset role="radiogroup" class="radio-group radio-group--vertical">/)
    expect(html).toContain('<legend class="radio-group__legend">Policy</legend>')
    expect(html.match(/<input type="radio"/g)).toHaveLength(3)
    // No legend, no <legend>: the caller names the group with aria-label.
    const bare = renderToStaticMarkup(<RadioGroup aria-label="Policy"><Radio value="a" label="A" /></RadioGroup>)
    expect(bare).not.toContain('<legend')
    expect(bare).toContain('aria-label="Policy"')
  })

  it('keys: the options share one name and carry no key handler, so the browser moves and selects', () => {
    let r!: ReactTestRenderer
    act(() => {
      r = create(three({ defaultValue: 'b' }))
    })
    const names = new Set(inputs(r).map((i) => i.props.name))
    expect(names.size).toBe(1)
    expect([...names][0]).toBeTruthy()
    for (const i of inputs(r)) {
      expect(i.props.onKeyDown).toBeUndefined()
      expect(i.props.type).toBe('radio')
      expect(i.props.tabIndex).toBeUndefined()
    }
    // A caller's name is the one the inputs share, so a plain form submits the choice.
    act(() => r.update(three({ name: 'policy' })))
    expect(inputs(r).map((i) => i.props.name)).toEqual(['policy', 'policy', 'policy'])
  })

  it('two groups get different names', () => {
    let r!: ReactTestRenderer
    act(() => {
      r = create(<>{three()}{three()}</>)
    })
    const [first, , , fourth] = inputs(r)
    expect(first.props.name).not.toBe(fourth.props.name)
  })

  it('uncontrolled: defaultValue selects, a change moves the selection and reports it', () => {
    const onValueChange = vi.fn()
    let r!: ReactTestRenderer
    act(() => {
      r = create(three({ defaultValue: 'b', onValueChange }))
    })
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, true, false])
    act(() => inputs(r)[2].props.onChange({ target: { value: 'c' } }))
    expect(onValueChange).toHaveBeenCalledWith('c')
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, true])
  })

  it('controlled: value decides, onValueChange reports, and a refused change leaves the selection', () => {
    const onValueChange = vi.fn()
    let r!: ReactTestRenderer
    act(() => {
      r = create(three({ value: 'a', onValueChange }))
    })
    expect(inputs(r).map((i) => i.props.checked)).toEqual([true, false, false])
    act(() => inputs(r)[1].props.onChange({ target: { value: 'b' } }))
    expect(onValueChange).toHaveBeenCalledWith('b')
    expect(inputs(r).map((i) => i.props.checked)).toEqual([true, false, false])
    act(() => r.update(three({ value: 'b', onValueChange })))
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, true, false])
  })

  it('controlled: value null is controlled with nothing selected, and a group can return to it', () => {
    const onValueChange = vi.fn()
    let r!: ReactTestRenderer
    act(() => {
      r = create(three({ value: null, defaultValue: 'b', onValueChange }))
    })
    // null is a value, so the defaultValue is not used: nothing is selected.
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, false])
    // A pick is reported and, the owner not having changed `value`, does not select.
    act(() => inputs(r)[1].props.onChange({ target: { value: 'b' } }))
    expect(onValueChange).toHaveBeenCalledWith('b')
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, false])
    act(() => r.update(three({ value: 'b', onValueChange })))
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, true, false])
    // Back to null: empty again, and still the owner's. The group did not slip into its own state.
    act(() => r.update(three({ value: null, onValueChange })))
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, false])
    act(() => inputs(r)[2].props.onChange({ target: { value: 'c' } }))
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, false])
    expect(onValueChange).toHaveBeenLastCalledWith('c')
  })

  it('value undefined stays uncontrolled and keeps its own selection', () => {
    const onValueChange = vi.fn()
    let r!: ReactTestRenderer
    act(() => {
      r = create(three({ value: undefined, defaultValue: 'a', onValueChange }))
    })
    expect(inputs(r).map((i) => i.props.checked)).toEqual([true, false, false])
    act(() => inputs(r)[2].props.onChange({ target: { value: 'c' } }))
    expect(onValueChange).toHaveBeenCalledWith('c')
    expect(inputs(r).map((i) => i.props.checked)).toEqual([false, false, true])
  })

  it('nothing is selected without a value or defaultValue', () => {
    const html = renderToStaticMarkup(three())
    expect(html).not.toContain('checked')
  })

  it('disabled: the group disables the fieldset and every option; one option can be disabled alone', () => {
    const group = renderToStaticMarkup(three({ disabled: true }))
    expect(group).toContain('<fieldset role="radiogroup" disabled=""')
    expect(group).toContain('radio-group--disabled')
    expect(group.match(/disabled=""/g)!.length).toBeGreaterThanOrEqual(4)
    expect(group.match(/class="radio radio--disabled"/g)).toHaveLength(3)

    const one = renderToStaticMarkup(
      <RadioGroup legend="P">
        <Radio value="a" label="A" />
        <Radio value="b" label="B" disabled />
      </RadioGroup>
    )
    expect(one.match(/class="radio radio--disabled"/g)).toHaveLength(1)
    expect(one).not.toContain('radio-group--disabled')
  })

  it('error: true marks the group; any other content is a message linked with aria-describedby', () => {
    const flag = renderToStaticMarkup(three({ error: true }))
    expect(flag).toContain('radio-group--error')
    expect(flag).toContain('aria-invalid="true"')
    expect(flag).not.toContain('radio-group__error')

    const html = renderToStaticMarkup(three({ error: 'Choose one before landing.', 'aria-describedby': 'hint' }))
    const id = /id="([^"]+)" class="radio-group__error"/.exec(html)![1]
    expect(html).toContain('Choose one before landing.')
    expect(html).toContain(`aria-describedby="hint ${id}"`)

    const none = renderToStaticMarkup(three())
    expect(none).not.toContain('aria-invalid')
    expect(none).not.toContain('radio-group--error')
    // `error={missing && 'Choose one.'}` and an empty message are no error.
    for (const empty of [false, '', undefined, null]) {
      expect(renderToStaticMarkup(three({ error: empty }))).not.toContain('radio-group--error')
    }
  })

  it('orientation and variant add their classes', () => {
    expect(renderToStaticMarkup(three({ orientation: 'horizontal' }))).toContain('radio-group--horizontal')
    const card = renderToStaticMarkup(three({ variant: 'card' }))
    expect(card).toContain('radio-group radio-group--vertical radio-group--card')
    expect(renderToStaticMarkup(three())).not.toContain('radio-group--card')
  })

  it('className and the rest of the props go on the fieldset; the ref is the fieldset', () => {
    const ref = createRef<HTMLFieldSetElement>()
    const node = {}
    act(() => {
      create(<RadioGroup ref={ref} className="mine" data-testid="grp"><Radio value="a" label="A" /></RadioGroup>, { createNodeMock: () => node })
    })
    expect(ref.current).toBe(node)
    const html = renderToStaticMarkup(<RadioGroup className="mine" data-testid="grp"><Radio value="a" label="A" /></RadioGroup>)
    expect(html).toContain('class="radio-group radio-group--vertical mine"')
    expect(html).toContain('data-testid="grp"')
  })
})

describe('Radio', () => {
  it('draws the input in a label with the label text; the selected option is marked', () => {
    const html = renderToStaticMarkup(
      <RadioGroup legend="P" defaultValue="a">
        <Radio value="a" label="Alpha" />
        <Radio value="b" label="Bravo" />
      </RadioGroup>
    )
    expect(html).toContain('<label class="radio radio--on"><input type="radio" class="radio__input"')
    expect(html).toContain('<label class="radio"><input')
    expect(html).toMatch(/<span id="[^"]+" class="radio__label">Alpha<\/span>/)
    expect(html).toContain('value="a"')
  })

  it('label and description take any content, and the input is named and described by them', () => {
    const html = renderToStaticMarkup(
      <RadioGroup legend="P">
        <Radio value="a" label={<b data-x="1">Alpha</b>} description={<em>Second line</em>} />
      </RadioGroup>
    )
    expect(html).toContain('<b data-x="1">Alpha</b>')
    expect(html).toContain('<em>Second line</em>')
    const labelId = /aria-labelledby="([^"]+)"/.exec(html)![1]
    const descId = /aria-describedby="([^"]+)"/.exec(html)![1]
    expect(html).toContain(`id="${labelId}" class="radio__label"`)
    expect(html).toContain(`id="${descId}" class="radio__description"`)
    // Without a label or description, nothing dangles.
    const bare = renderToStaticMarkup(<RadioGroup aria-label="P"><Radio value="a" aria-label="Alpha" /></RadioGroup>)
    expect(bare).not.toContain('aria-labelledby')
    expect(bare).not.toContain('aria-describedby')
    expect(bare).not.toContain('radio__label')
    expect(bare).toContain('aria-label="Alpha"')
  })

  it('data-testid, the ref and other props go on the input; className goes on the label', () => {
    const ref = createRef<HTMLInputElement>()
    const node = {}
    let r!: ReactTestRenderer
    act(() => {
      r = create(
        <RadioGroup legend="P">
          <Radio ref={ref} value="a" label="A" className="mine" data-testid="opt-a" id="the-id" />
        </RadioGroup>,
        { createNodeMock: () => node }
      )
    })
    expect(ref.current).toBe(node)
    const input = inputs(r)[0]
    expect(input.props['data-testid']).toBe('opt-a')
    expect(input.props.id).toBe('the-id')
    const html = renderToStaticMarkup(
      <RadioGroup legend="P">
        <Radio value="a" label="A" className="mine" data-testid="opt-a" />
      </RadioGroup>
    )
    expect(html).toContain('<label class="radio mine">')
    expect(html).toMatch(/<input[^>]*data-testid="opt-a"/)
  })

  it('card variant: each option is a label the card styles hang on; the selected one is marked', () => {
    const html = renderToStaticMarkup(
      <RadioGroup legend="P" variant="card" defaultValue="b">
        <Radio value="a" label="Alpha" description="First" />
        <Radio value="b" label="Bravo" description="Second" />
      </RadioGroup>
    )
    expect(html).toContain('radio-group--card')
    expect(html).toContain('<label class="radio"><input')
    expect(html).toContain('<label class="radio radio--on"><input')
    expect(html.match(/radio__description/g)).toHaveLength(2)
  })

  it('must be inside a RadioGroup', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => renderToStaticMarkup(<Radio value="a" label="A" />)).toThrow('inside a RadioGroup')
    spy.mockRestore()
  })
})
