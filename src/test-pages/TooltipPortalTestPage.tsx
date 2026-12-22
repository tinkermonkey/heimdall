import { Button } from '../components/Button'
import { Tooltip } from '../components/Tooltip'

// Tooltip in the places that used to clip or misplace it (#665): an overflow:hidden panel, a scrolling
// list, the viewport corner, a trigger with its own aria-describedby, the inline portal={false} card, and a card
// with text and a link to press while the trigger holds focus (#757).
export default function TooltipPortalTestPage() {
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 32 }}>
      <div
        data-testid="clip"
        style={{ width: 260, height: 60, overflow: 'hidden', border: '1px solid rgb(var(--canvas-border))', padding: 8 }}
      >
        <Tooltip content="Delete cls_organism and unlink its 47 individuals." delay={0} data-testid="clipped-card">
          <Button variant="secondary" size="sm">Clipped</Button>
        </Tooltip>
      </div>

      <div
        data-testid="scroller"
        style={{ width: 260, height: 90, overflow: 'auto', border: '1px solid rgb(var(--canvas-border))', padding: 8 }}
      >
        <div style={{ height: 200 }}>
          <Tooltip content="Follows the trigger when the list scrolls." delay={0} data-testid="scroll-card" placement="right">
            <Button variant="secondary" size="sm">Scrolling</Button>
          </Tooltip>
        </div>
      </div>

      <div>
        <p id="own-hint" style={{ margin: 0 }}>Own hint on the trigger.</p>
        <Tooltip content="Appended to the trigger's own description." delay={0} data-testid="described-card">
          <Button variant="secondary" size="sm" aria-describedby="own-hint">Described</Button>
        </Tooltip>
      </div>

      <div data-testid="inline-clip" style={{ width: 260, height: 60, overflow: 'hidden', border: '1px solid rgb(var(--canvas-border))', padding: 8 }}>
        <Tooltip content="Inline card, clipped as before." delay={0} portal={false} data-testid="inline-card">
          <Button variant="secondary" size="sm">Inline</Button>
        </Tooltip>
      </div>

      <div>
        <Tooltip
          content={
            <span>
              <span data-testid="press-text">Select this text</span>
              {' or '}
              <a href="#pressed" data-testid="press-link">open the guide</a>
            </span>
          }
          delay={0}
          data-testid="press-card"
        >
          <Button variant="secondary" size="sm">Pressable</Button>
        </Tooltip>
      </div>

      <div
        data-testid="layered"
        style={{ position: 'fixed', top: 220, left: 320, zIndex: 1000, width: 220, padding: 24, background: 'rgb(var(--canvas-bg))', border: '1px solid rgb(var(--canvas-border))' }}
      >
        <Tooltip content="Above a portalled panel at z-index 1000." delay={0} placement="bottom" data-testid="layered-card">
          <Button variant="secondary" size="sm">Layered</Button>
        </Tooltip>
        <div style={{ height: 60 }} />
      </div>

      <div style={{ position: 'fixed', top: 4, right: 4 }}>
        <Tooltip content="A card that would run off the right edge of the viewport." delay={0} placement="right" data-testid="corner-card">
          <Button variant="secondary" size="sm">Corner</Button>
        </Tooltip>
      </div>
    </div>
  )
}
