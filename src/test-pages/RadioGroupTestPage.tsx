import { useState } from 'react'
import { RadioGroup, Radio } from '../components/RadioGroup'
import { Chip } from '../components/Chip'

// RadioGroup and Radio (#662), in the sections the Playwright spec screenshots in both canvases.

const mono = 'var(--font-mono)'
const eyebrow = { fontFamily: mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgb(var(--canvas-fg-3))' } as const
const section = { display: 'flex', flexDirection: 'column', gap: 12, padding: 16, width: 440, boxSizing: 'border-box', background: 'rgb(var(--canvas-bg))' } as const

export default function RadioGroupTestPage() {
  const [policy, setPolicy] = useState('plan')
  const [picked, setPicked] = useState<string | undefined>('b')

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh', display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
      <div id="radio-states" style={section}>
        <div style={eyebrow}>RadioGroup · states</div>
        <RadioGroup legend="When a change conflicts" value={policy} onValueChange={setPolicy} data-testid="rg-policy">
          <Radio value="model" label="Keep the model's version" description="The plan's change is dropped." data-testid="rg-model" />
          <Radio value="plan" label="Take the plan's version" description="The model is overwritten on landing." data-testid="rg-plan" />
          <Radio value="ask" label="Ask each time" description="Needs a reviewer on the changeset." disabled data-testid="rg-ask" />
        </RadioGroup>
        <div data-testid="rg-policy-value" style={{ fontFamily: mono, fontSize: 11, color: 'rgb(var(--canvas-fg-2))' }}>policy: {policy}</div>
        <RadioGroup legend="Disabled group" defaultValue="b" disabled>
          <Radio value="a" label="Option A" />
          <Radio value="b" label="Option B" />
        </RadioGroup>
        <RadioGroup legend="With an error" error="Choose one before landing." data-testid="rg-error">
          <Radio value="a" label="Option A" />
          <Radio value="b" label="Option B" />
        </RadioGroup>
      </div>

      <div id="radio-horizontal" style={section}>
        <div style={eyebrow}>RadioGroup · horizontal and form</div>
        <RadioGroup legend="Density" orientation="horizontal" defaultValue="cozy" name="density" data-testid="rg-density">
          <Radio value="compact" label="Compact" />
          <Radio value="cozy" label="Cozy" />
          <Radio value="roomy" label="Roomy" />
        </RadioGroup>
        <form data-testid="rg-form" onSubmit={(e) => e.preventDefault()}>
          <RadioGroup legend="Uncontrolled" onValueChange={setPicked} aria-label="Pick one">
            <Radio value="a" label="Option A" data-testid="rg-a" />
            <Radio value="b" label="Option B" data-testid="rg-b" />
            <Radio value="c" label="Option C" data-testid="rg-c" />
          </RadioGroup>
        </form>
        <div data-testid="rg-picked" style={{ fontFamily: mono, fontSize: 11, color: 'rgb(var(--canvas-fg-2))' }}>picked: {picked}</div>
      </div>

      <div id="radio-card" style={{ ...section, width: 520 }}>
        <div style={eyebrow}>RadioGroup · variant card</div>
        <RadioGroup legend={<>Definition for <code>cls_organism</code></>} variant="card" defaultValue="c1" data-testid="rg-card">
          <Radio
            value="c1"
            label={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>Candidate 1 <Chip>0.91</Chip> <Chip>wikidata</Chip></span>}
            description="Any individual living thing: a plant, animal, fungus or microbe."
            data-testid="rg-c1"
          />
          <Radio
            value="c2"
            label={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>Candidate 2 <Chip>0.74</Chip> <Chip>source text</Chip></span>}
            description="A form of life considered as an entity, an animal, plant, fungus or micro-organism."
            data-testid="rg-c2"
          />
          <Radio value="c3" label="Candidate 3" description="Not available for this class." disabled data-testid="rg-c3" />
        </RadioGroup>
        <RadioGroup legend="Card with an error" variant="card" error="Choose one definition." orientation="horizontal">
          <Radio value="a" label="Keep" description="Leave the class as it is." />
          <Radio value="b" label="Replace" description="Use the new definition." />
        </RadioGroup>
      </div>
    </div>
  )
}
