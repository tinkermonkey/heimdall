import { useState } from 'react'
import { TextInput, TextArea, NumberInput, Select, TriState, Checkbox, RadioGroup, Radio, Chip, Field } from '@tinkermonkey/heimdall-ui'
import { PageHeader, ShowcaseSection, DemoRow, DemoGrid, DemoCard, PropsTable, PropRow } from '../components/ShowcaseSection'

/** Portal section shared by the dropdown pages (behaviour change in 0.11). */
function DropdownPortalSection({ panelClass, example }: { panelClass: string; example: string }) {
  return (
    <ShowcaseSection
      label="Portal"
      description={`Changed in 0.11: the panel renders in a portal on document.body, positioned from the trigger with position: fixed, so a scrolling or overflow: hidden ancestor can't clip it; it flips to the other side when there's no room, follows the trigger on scroll and resize, and keeps focus handling and keyboard navigation. The panel is no longer a DOM descendant of the component, so CSS that reached it by position stops matching: target ${panelClass} directly, or pass portal={false} to render it in place as before. Document-level outside-click handlers see a click in the panel as outside their container; containsAcrossPortals(container, target) counts it as inside the trigger's container.`}
    >
      <pre style={{ margin: 0, padding: '10px 12px', background: 'rgb(var(--canvas-bg-2))', border: '1px solid rgb(var(--canvas-border))', borderRadius: 6, fontFamily: 'var(--font-mono, monospace)', fontSize: 11.5, lineHeight: 1.6, color: 'rgb(var(--canvas-fg-2))', overflowX: 'auto' }}>
        {`// Render the panel in place, as before 0.11
${example}

// Outside-click handler that ignores clicks in a portalled panel
import { containsAcrossPortals } from '@tinkermonkey/heimdall-ui'

if (!containsAcrossPortals(containerRef.current, event.target as Node)) close()`}
      </pre>
    </ShowcaseSection>
  )
}

export function TextInputShowcase() {
  return (
    <div>
      <PageHeader name="TextInput" description="Single-line text input. Extends the native <input> element with design system styling." />
      <ShowcaseSection label="States">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="Default">
            <TextInput placeholder="Enter value…" />
          </DemoCard>
          <DemoCard label="With value">
            <TextInput value="example content" onChange={() => {}} />
          </DemoCard>
          <DemoCard label="Error">
            <TextInput placeholder="Invalid value" error />
          </DemoCard>
          <DemoCard label="Disabled">
            <TextInput placeholder="Not editable" disabled />
          </DemoCard>
          <DemoCard label="Mono font">
            <TextInput placeholder="cls_4f3a" mono />
          </DemoCard>
          <DemoCard label="Mono + value">
            <TextInput value="life.organism" mono onChange={() => {}} />
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="mono" type="boolean" def="false" description="Renders with JetBrains Mono font — for identifiers and code" />
          <PropRow name="error" type="boolean" def="false" description="Error state — rose border + focus ring" />
          <PropRow name="...InputHTMLAttributes" type="" description="All native input attributes (value, onChange, placeholder, disabled, etc.)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function TextAreaShowcase() {
  return (
    <div>
      <PageHeader name="TextArea" description="Multi-line text input. Extends the native <textarea> element." />
      <ShowcaseSection label="States">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="Default">
            <TextArea placeholder="Enter notes…" rows={3} />
          </DemoCard>
          <DemoCard label="With value">
            <TextArea defaultValue="Line one&#10;Line two" rows={3} />
          </DemoCard>
          <DemoCard label="Error">
            <TextArea placeholder="Too long" error rows={3} />
          </DemoCard>
          <DemoCard label="Disabled">
            <TextArea placeholder="Not editable" disabled rows={3} />
          </DemoCard>
          <DemoCard label="Mono font">
            <TextArea placeholder="SELECT * FROM entities&#10;WHERE active = true" mono rows={3} />
          </DemoCard>
          <DemoCard label="Mono + value">
            <TextArea defaultValue="life.organism&#10;cls_4f3a" mono rows={3} />
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="mono" type="boolean" def="false" description="Renders with JetBrains Mono font — for code and identifiers" />
          <PropRow name="error" type="boolean" def="false" description="Error state — rose border + focus ring" />
          <PropRow name="...TextareaHTMLAttributes" type="" description="All native textarea attributes (rows, cols, value, onChange, etc.)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function NumberInputShowcase() {
  return (
    <div>
      <PageHeader name="NumberInput" description="Numeric input with design system styling. Extends the native <input type=number> element with step/min/max support." />
      <ShowcaseSection label="States">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="Default">
            <NumberInput placeholder="0" />
          </DemoCard>
          <DemoCard label="With value">
            <NumberInput defaultValue={42} />
          </DemoCard>
          <DemoCard label="With step">
            <NumberInput defaultValue={10} step={5} min={0} max={100} />
          </DemoCard>
          <DemoCard label="Error">
            <NumberInput placeholder="-1" error />
          </DemoCard>
          <DemoCard label="Disabled">
            <NumberInput defaultValue={0} disabled />
          </DemoCard>
          <DemoCard label="Mono font">
            <NumberInput defaultValue={1024} mono />
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="mono" type="boolean" def="false" description="Renders with JetBrains Mono font — for numeric identifiers and code" />
          <PropRow name="error" type="boolean" def="false" description="Error state — rose border + focus ring" />
          <PropRow name="step" type="number" description="Step increment for up/down controls" />
          <PropRow name="min / max" type="number" description="Clamp the valid range" />
          <PropRow name="...InputHTMLAttributes" type="" description="All native input attributes (value, onChange, placeholder, disabled, etc.)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function SelectShowcase() {
  const [multi, setMulti] = useState<string[]>(['a'])
  return (
    <div>
      <PageHeader name="Select" description="Custom dropdown styled to match the design system. Supports single and multi modes, item icons, descriptions, separators, section titles, disabled and danger states." />
      <ShowcaseSection label="States">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="Default">
            <Select placeholder="Choose…">
              <Select.Item value="a">Option A</Select.Item>
              <Select.Item value="b">Option B</Select.Item>
              <Select.Item value="c">Option C</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="With selected value">
            <Select defaultValue="b">
              <Select.Item value="a">Option A</Select.Item>
              <Select.Item value="b">Option B</Select.Item>
              <Select.Item value="c">Option C</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="Error">
            <Select error placeholder="Required">
              <Select.Item value="a">Option A</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="Disabled">
            <Select disabled defaultValue="a">
              <Select.Item value="a">Locked value</Select.Item>
            </Select>
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Item variants">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="With icons">
            <Select placeholder="Pick a status" defaultValue="ok">
              <Select.Item value="ok" icon="check">Healthy</Select.Item>
              <Select.Item value="warn" icon="alert">Warning</Select.Item>
              <Select.Item value="err" icon="x">Failed</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="With descriptions">
            <Select placeholder="Choose a tier">
              <Select.Item value="free" description="No cost. Public projects only.">Free</Select.Item>
              <Select.Item value="pro" description="$10/mo. Private projects.">Pro</Select.Item>
              <Select.Item value="team" description="$25/mo. Includes seats.">Team</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="With separator + section titles">
            <Select placeholder="Choose action">
              <Select.SectionTitle>Recent</Select.SectionTitle>
              <Select.Item value="open" icon="folder">Open project…</Select.Item>
              <Select.Item value="recent" icon="clock">Recent</Select.Item>
              <Select.Separator />
              <Select.SectionTitle>Other</Select.SectionTitle>
              <Select.Item value="settings" icon="settings">Settings</Select.Item>
              <Select.Item value="archive" icon="hardDrive" disabled>Archive (disabled)</Select.Item>
            </Select>
          </DemoCard>
          <DemoCard label="Multi-select (checkbox items)">
            <Select
              multiple
              values={multi}
              onValuesChange={setMulti}
              placeholder="None selected"
            >
              <Select.CheckboxItem value="a">Option A</Select.CheckboxItem>
              <Select.CheckboxItem value="b">Option B</Select.CheckboxItem>
              <Select.CheckboxItem value="c">Option C</Select.CheckboxItem>
              <Select.CheckboxItem value="d" description="With a description">Option D</Select.CheckboxItem>
            </Select>
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Empty choice" description="An item with value '' is a choice of its own: selected when the value is '', its label shows in the trigger. Without such an item, '' still means nothing is selected and the trigger shows the placeholder.">
        <DemoGrid cols={2} gap={12}>
          <DemoCard label="None item">
            <Select
              placeholder="Choose…"
              data-testid="verdict"
              aria-label="Verdict"
              defaultValue=""
            >
              <Select.Item value="">None</Select.Item>
              <Select.Item value="accept">Accept</Select.Item>
              <Select.Item value="reject">Reject</Select.Item>
            </Select>
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <DropdownPortalSection panelClass=".select__panel" example="<Select portal={false}>…</Select>" />
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="value" type="string" description="Controlled single value" />
          <PropRow name="defaultValue" type="string" description="Uncontrolled single value" />
          <PropRow name="onChange" type="(value: string) => void" description="Single-mode value change" />
          <PropRow name="multiple" type="boolean" def="false" description="Enable multi-select" />
          <PropRow name="values" type="string[]" description="Controlled multi values" />
          <PropRow name="defaultValues" type="string[]" description="Uncontrolled multi values" />
          <PropRow name="onValuesChange" type="(values: string[]) => void" description="Multi-mode values change" />
          <PropRow name="placeholder" type="string" def='"Select…"' description="Trigger text when no value" />
          <PropRow name="aria-*" type="string | boolean" description="aria-describedby, aria-labelledby, aria-errormessage, aria-required and the rest are set on the trigger. Those Select sets itself (role, aria-haspopup, aria-expanded, aria-controls) stay as they are." />
          <PropRow name="trigger role" type="combobox" description="The trigger is a button with role=combobox (the select-only combobox pattern), which is what allows aria-required, aria-invalid and aria-errormessage on it. Name it with aria-label, aria-labelledby or a label (Field htmlFor); find it with getByRole('combobox')." />
          <PropRow name="open" type="boolean" description="Controlled open state, so a shortcut or long-press can open the panel. A disabled Select stays closed." />
          <PropRow name="defaultOpen" type="boolean" def="false" description="Starting state when open is not given." />
          <PropRow name="onOpenChange" type="(open: boolean) => void" description="Called with the next state when the trigger, Escape, an outside click or a single-mode pick asks to open or close the panel, once per change. Controlled, the panel waits for the new open." />
          <PropRow name="required" type="boolean" def="false" description="Sets aria-required on the trigger. A Select has no native form validation." />
          <PropRow name="onBlur / onFocus" type="(event: FocusEvent) => void" description="Called when focus leaves or enters the trigger from outside the open panel; opening the panel and choosing an item don't call them. What a form library needs to mark the field touched." />
          <PropRow name="data-testid" type="string" description="Test id of the root; the trigger is <id>-trigger, the panel <id>-panel and each item <id>-item-<value>, unless an item sets its own data-testid" />
          <PropRow name="error" type="boolean" def="false" description="Error state — rose border + aria-invalid" />
          <PropRow name="disabled" type="boolean" def="false" description="Disable the trigger" />
          <PropRow name="portal" type="boolean" def="true" description="Render the panel in a portal on document.body (position: fixed) so scrolling or overflow: hidden ancestors can't clip it. false renders it in place." />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="Select.Item and Select.CheckboxItem props">
        <PropsTable>
          <PropRow name="value" type="string" description="The item's value. '' makes it the empty choice (see above)." required />
          <PropRow name="className" type="string" description="Added to the item's row" />
          <PropRow name="data-*" type="string" description="Data attributes, such as data-testid, set on the item's row" />
          <PropRow name="icon / description / disabled" type="" description="As in the examples above (icon is on Select.Item only)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function TriStateShowcase() {
  const [checked, setChecked] = useState(false)
  const [indeterminate] = useState(false)
  const mono = 'var(--font-mono, monospace)'
  const fg2 = 'rgb(var(--canvas-fg-2, 55 65 81))'

  return (
    <div>
      <PageHeader name="TriState" description="Checkbox with three visual states: unchecked, indeterminate (–), and checked. Used for select-all rows in tables." />
      <ShowcaseSection label="All three states">
        <DemoRow gap={24}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <TriState defaultChecked={false} readOnly />
            <span style={{ fontSize: 13, color: fg2 }}>Unchecked</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <TriState indeterminate readOnly />
            <span style={{ fontSize: 13, color: fg2 }}>Indeterminate</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <TriState defaultChecked readOnly />
            <span style={{ fontSize: 13, color: fg2 }}>Checked</span>
          </label>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Disabled">
        <DemoRow gap={24}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TriState defaultChecked={false} disabled />
            <span style={{ fontSize: 13, color: fg2 }}>Unchecked</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TriState indeterminate disabled />
            <span style={{ fontSize: 13, color: fg2 }}>Indeterminate</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TriState defaultChecked disabled />
            <span style={{ fontSize: 13, color: fg2 }}>Checked</span>
          </label>
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Interactive">
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <TriState checked={checked} indeterminate={indeterminate} onChange={e => setChecked(e.target.checked)} />
          <span style={{ fontSize: 13, color: fg2 }}>
            State: <span style={{ fontFamily: mono }}>{indeterminate ? 'indeterminate' : checked ? 'checked' : 'unchecked'}</span>
          </span>
        </label>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="indeterminate" type="boolean" def="false" description="Shows the minus/dash indeterminate state" />
          <PropRow name="...InputHTMLAttributes" type="" description="All native checkbox input attributes (checked, onChange, disabled, etc.)" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function CheckboxShowcase() {
  const [notify, setNotify] = useState(true)
  const [selected, setSelected] = useState<string[]>(['a'])
  const rows = ['a', 'b', 'c']
  return (
    <div>
      <PageHeader name="Checkbox" description="Labelled checkbox. Draws TriState's box inside a label, so a click on the text toggles it. checked, defaultChecked and onChange are the native input's." />
      <ShowcaseSection label="States">
        <DemoRow gap={24}>
          <Checkbox label="Unchecked" />
          <Checkbox label="Checked" defaultChecked />
          <Checkbox label="Indeterminate" indeterminate />
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Disabled">
        <DemoRow gap={24}>
          <Checkbox label="Unchecked" disabled />
          <Checkbox label="Checked" disabled defaultChecked />
          <Checkbox label="Indeterminate" disabled indeterminate />
        </DemoRow>
      </ShowcaseSection>
      <ShowcaseSection label="Controlled">
        <Checkbox label="Notify on failure" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
      </ShowcaseSection>
      <ShowcaseSection label="Select all" description="indeterminate is derived from the selection.">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Checkbox
            label="Select all"
            checked={selected.length === rows.length}
            indeterminate={selected.length > 0 && selected.length < rows.length}
            onChange={(e) => setSelected(e.target.checked ? rows : [])}
          />
          {rows.map((r) => (
            <div key={r} style={{ paddingLeft: 22 }}>
              <Checkbox
                label={`row_${r}`}
                checked={selected.includes(r)}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r] : s.filter((x) => x !== r)))}
              />
            </div>
          ))}
        </div>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="label" type="ReactNode" description="Text beside the box. Without one, pass aria-label." />
          <PropRow name="checked" type="boolean" description="Controlled state; pair with onChange." />
          <PropRow name="defaultChecked" type="boolean" description="Initial state when uncontrolled." />
          <PropRow name="onChange" type="ChangeEventHandler<HTMLInputElement>" description="Called with the native change event: read event.target.checked." />
          <PropRow name="disabled" type="boolean" def="false" description="Dims the box and the label and blocks clicks." />
          <PropRow name="indeterminate" type="boolean" def="false" description="Shows the dash; sets aria-checked to mixed." />
          <PropRow name="className" type="string" description="Class names for the wrapping label." />
          <PropRow name="...InputHTMLAttributes" type="" description="Everything else goes onto the input (name, value, id, aria-*)." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function RadioGroupShowcase() {
  const [policy, setPolicy] = useState('plan')
  const [definition, setDefinition] = useState('c1')
  return (
    <div>
      <PageHeader name="RadioGroup" description="A choose-one group of native radio inputs in a fieldset with a legend, drawn like Checkbox. The options share one name, so the browser does the keyboard work: Tab enters at the selected option, and the arrow keys move to the next enabled option and select it." />
      <ShowcaseSection label="Controlled" description="value and onValueChange; label and description take any content. A disabled option is skipped by the arrow keys.">
        <RadioGroup legend="When a change conflicts" value={policy} onValueChange={setPolicy}>
          <Radio value="model" label="Keep the model's version" description="The plan's change is dropped." />
          <Radio value="plan" label="Take the plan's version" description="The model is overwritten on landing." />
          <Radio value="ask" label="Ask each time" description="Needs a reviewer on the changeset." disabled />
        </RadioGroup>
        <div style={{ marginTop: 8, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgb(var(--canvas-fg-2))' }}>policy: {policy}</div>
      </ShowcaseSection>
      <ShowcaseSection label="Uncontrolled and horizontal" description="defaultValue leaves the state to the group; name is what a plain form submits.">
        <RadioGroup legend="Density" orientation="horizontal" defaultValue="cozy" name="density">
          <Radio value="compact" label="Compact" />
          <Radio value="cozy" label="Cozy" />
          <Radio value="roomy" label="Roomy" />
        </RadioGroup>
      </ShowcaseSection>
      <ShowcaseSection label="Disabled and error" description="error is a flag or a message; a message is linked to the group with aria-describedby.">
        <DemoGrid cols={2} gap={24}>
          <RadioGroup legend="Disabled group" defaultValue="b" disabled>
            <Radio value="a" label="Option A" />
            <Radio value="b" label="Option B" />
          </RadioGroup>
          <RadioGroup legend="With an error" error="Choose one before landing.">
            <Radio value="a" label="Option A" />
            <Radio value="b" label="Option B" />
          </RadioGroup>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label='variant="card"' description="Each option is a bordered card that selects on a click anywhere in it, with an amber border when selected. The label can hold badges.">
        <RadioGroup legend="Definition for cls_organism" variant="card" value={definition} onValueChange={setDefinition}>
          <Radio
            value="c1"
            label={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>Candidate 1 <Chip>0.91</Chip> <Chip>wikidata</Chip></span>}
            description="Any individual living thing: a plant, animal, fungus or microbe."
          />
          <Radio
            value="c2"
            label={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>Candidate 2 <Chip>0.74</Chip> <Chip>source text</Chip></span>}
            description="A form of life considered as an entity, an animal, plant, fungus or micro-organism."
          />
        </RadioGroup>
      </ShowcaseSection>
      <ShowcaseSection label="RadioGroup props">
        <PropsTable>
          <PropRow name="legend" type="ReactNode" description="The group's visible name, drawn as the legend. Without one, pass aria-label." />
          <PropRow name="value" type="string" description="The selected option's value (controlled); pair with onValueChange." />
          <PropRow name="defaultValue" type="string" description="Initial selection when uncontrolled." />
          <PropRow name="onValueChange" type="(value: string) => void" description="Called with the new value when the selection changes, by click or arrow key." />
          <PropRow name="name" type="string" description="The inputs' shared name, so a plain form submits the choice. Default: generated." />
          <PropRow name="error" type="ReactNode" description="true draws the error state; any other content is shown under the options and linked with aria-describedby." />
          <PropRow name="disabled" type="boolean" def="false" description="Disables every option, through the fieldset." />
          <PropRow name="orientation" type="'vertical' | 'horizontal'" def="'vertical'" description="Which way the options run." />
          <PropRow name="variant" type="'default' | 'card'" def="'default'" description="card draws each option as a bordered card." />
          <PropRow name="...FieldsetHTMLAttributes" type="" description="Everything else, className included, goes onto the fieldset." />
        </PropsTable>
      </ShowcaseSection>
      <ShowcaseSection label="Radio props">
        <PropsTable>
          <PropRow name="value" type="string" description="What the group's value becomes when this option is selected." />
          <PropRow name="label" type="ReactNode" description="The option's text; clicking it selects the option. Without one, pass aria-label." />
          <PropRow name="description" type="ReactNode" description="A second line under the label; linked with aria-describedby." />
          <PropRow name="disabled" type="boolean" def="false" description="Disables this option." />
          <PropRow name="className" type="string" description="Class names for the wrapping label." />
          <PropRow name="...InputHTMLAttributes" type="" description="Everything else goes onto the input: data-testid, id, aria-*, onClick." />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}

export function FieldShowcase() {
  return (
    <div>
      <PageHeader name="Field" description="Layout wrapper that adds a label, required marker, hint text, and error message to any input, and links them to it: the control gets an id, aria-describedby, aria-invalid and aria-required with no extra props." />
      <ShowcaseSection label="Variants">
        <DemoGrid cols={2} gap={16}>
          <DemoCard label="With label">
            <Field label="Display name">
              <TextInput placeholder="Enter name…" />
            </Field>
          </DemoCard>
          <DemoCard label="Required">
            <Field label="Email" required>
              <TextInput placeholder="user@example.com" type="email" />
            </Field>
          </DemoCard>
          <DemoCard label="With hint">
            <Field label="Identifier" hint="Cannot be changed after creation">
              <TextInput placeholder="my_identifier" mono />
            </Field>
          </DemoCard>
          <DemoCard label="With error">
            <Field label="Email" required error="This field is required">
              <TextInput placeholder="user@example.com" error />
            </Field>
          </DemoCard>
          <DemoCard label="With Select">
            <Field label="Status">
              <Select placeholder="Choose…">
                <Select.Item value="active">Active</Select.Item>
                <Select.Item value="paused">Paused</Select.Item>
              </Select>
            </Field>
          </DemoCard>
          <DemoCard label="With TextArea">
            <Field label="Notes" hint="Optional">
              <TextArea placeholder="Add a description…" rows={3} />
            </Field>
          </DemoCard>
          <DemoCard label="Disabled">
            <Field label="Identifier" hint="Cannot be changed after creation" disabled>
              <TextInput placeholder="my_identifier" mono disabled />
            </Field>
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection
        label="Linking"
        description="Field gives its single element child an id (the label's htmlFor points at it), aria-describedby naming the hint and the error, aria-invalid with an error and aria-required with required. A prop the control sets itself wins; its own aria-describedby is kept ahead of Field's. The hint sits outside the label, so it is not part of the control's name, and the error is a polite live region."
      >
        <DemoGrid cols={2} gap={16}>
          <DemoCard label="Labelled, described, invalid">
            <Field label="Name" hint="40 characters" required error="Required">
              <TextInput error placeholder="cls_organism" />
            </Field>
          </DemoCard>
        </DemoGrid>
      </ShowcaseSection>
      <ShowcaseSection label="Props">
        <PropsTable>
          <PropRow name="label" type="ReactNode" description="Label text rendered above the input" />
          <PropRow name="htmlFor" type="string" description="The control's id, which the label points at. Default: the child's own id, else a generated one" />
          <PropRow name="required" type="boolean" def="false" description="Shows a red asterisk after the label (hidden from assistive technology) and sets aria-required on the control" />
          <PropRow name="disabled" type="boolean" def="false" description="Dims label, hint, and error text at 45% opacity" />
          <PropRow name="hint" type="ReactNode" description="Secondary text shown beside the label, outside it; named by the control's aria-describedby" />
          <PropRow name="error" type="ReactNode" description="Error message shown below the input in rose color, as a polite live region; sets aria-invalid on the control" />
          <PropRow name="errorId" type="string" description="id of the error element, which the control's aria-describedby names. Default: generated" />
          <PropRow name="children" type="ReactNode" description="The control. A single element child is linked; other children are drawn as they are" />
        </PropsTable>
      </ShowcaseSection>
    </div>
  )
}
