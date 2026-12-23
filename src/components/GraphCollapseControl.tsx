import React, { useCallback } from 'react';
import { Icon } from './Icon';
import './GraphCollapseControl.css';

export interface GraphCollapseControlProps {
  nodeId: string;
  label: string;
  collapsed: boolean;
  hiddenDescendantCount: number;
  onToggleCollapse: () => void;
  /** World-space x coordinate (center of node) */
  x: number;
  /** World-space y coordinate (center of node) */
  y: number;
  /** Node width for positioning offset */
  nodeWidth: number;
  /** @deprecated No effect. The control draws no hit area beside the node: GraphCanvas keeps it open with a
   *  pointer-move check over the corridor (`collapseControlCorridor`), so nothing here takes pointer events (#798). */
  bridgeGap?: boolean;
}

const CONTROL_SIZE = 24;
const CONTROL_OFFSET = 4;

export interface CollapseControlCorridor {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The corridor GraphCanvas keeps a node's collapse control open over while the pointer crosses from the node to the
 * control: the node's full height (never under the control's own), from the node's right edge to the control's far
 * edge, in the same space as `node`. Any straight path from a point on the node's right side onto the control lies
 * inside it. It is geometry only: nothing is drawn or hit-tested, so edges and the canvas under it keep the pointer.
 */
export function collapseControlCorridor(node: { x: number; y: number; width: number; height: number }): CollapseControlCorridor {
  const half = Math.max(node.height, CONTROL_SIZE) / 2;
  const left = node.x + node.width / 2;
  return { left, right: left + CONTROL_OFFSET + CONTROL_SIZE, top: node.y - half, bottom: node.y + half };
}

export function pointInCollapseControlCorridor(c: CollapseControlCorridor, x: number, y: number): boolean {
  return x >= c.left && x <= c.right && y >= c.top && y <= c.bottom;
}

export const GraphCollapseControl = React.forwardRef<
  HTMLButtonElement,
  GraphCollapseControlProps
>(
  (
    {
      nodeId,
      label,
      collapsed,
      hiddenDescendantCount,
      onToggleCollapse,
      x,
      y,
      nodeWidth,
    },
    ref,
  ) => {
    const handleClick = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        try { onToggleCollapse(); } catch (err) { console.error('onToggleCollapse failed:', err); }
      },
      [onToggleCollapse],
    );

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
    }, []);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          try { onToggleCollapse(); } catch (err) { console.error('onToggleCollapse failed:', err); }
        }
      },
      [onToggleCollapse],
    );

    const accessibleLabel = `${collapsed ? 'Expand' : 'Collapse'} ${label}`;

    // Position at the right edge of the node, vertically centered
    // x, y are the center of the node, so:
    // - controlX places the foreignObject at the right edge (center_x + half_width + offset)
    // - controlY centers the 24px control vertically (center_y - half_control_size)
    const controlX = x + nodeWidth / 2 + CONTROL_OFFSET;
    const controlY = y - CONTROL_SIZE / 2;

    return (
      <>
        <foreignObject
          x={controlX}
          y={controlY}
          width={CONTROL_SIZE}
          height={CONTROL_SIZE}
          overflow="visible"
          className="graph-collapse-control-container"
        >
          <button
            ref={ref}
            type="button"
            className="graph-collapse-control"
            aria-label={accessibleLabel}
            aria-expanded={!collapsed}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
            onKeyDown={handleKeyDown}
            data-testid={`graph-collapse-control-${nodeId}`}
          >
            {collapsed && hiddenDescendantCount > 0 && (
              <span className="graph-collapse-control__badge">
                {hiddenDescendantCount}
              </span>
            )}
            <Icon
              name={collapsed ? 'chevronRight' : 'chevronDown'}
              size={12}
            />
          </button>
        </foreignObject>
      </>
    );
  },
);

GraphCollapseControl.displayName = 'GraphCollapseControl';

export default GraphCollapseControl;
