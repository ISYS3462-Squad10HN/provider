import styles from './Lattice.module.css'

interface LatticeProps {
  /** header: top-right of a page header, on the light page. sidebar: foot of the dark sidebar. */
  placement: 'header' | 'sidebar'
  /** Whole panes across and down. */
  columns: number
  rows: number
  /** Measured by the layout so a line lands on the tab underline or the sidebar divider. */
  rowHeight: number
  /** Pane width in px; matches --lattice-pane. */
  paneWidth?: number
  /** Sidebar only: distance from the sidebar's bottom to the account divider, so the grid's bottom edge sits on it. */
  offset?: number
}

// A frame bar every 4 panes, as in a real shoji / changhoji window.
const PANES_PER_FRAME = 4

/** Paper-window lattice: plain hairlines in whole panes with closed outer edges. Decorative only. */
export function Lattice({
  placement,
  columns,
  rows,
  rowHeight,
  paneWidth = 30,
  offset = 0,
}: LatticeProps) {
  const width = columns * paneWidth
  const height = rows * rowHeight
  const lines: { key: string; x1: number; y1: number; x2: number; y2: number; frame: boolean }[] =
    []

  for (let c = 0; c <= columns; c++) {
    // Count frames from the anchored edge so the outer edge is always a frame bar.
    const fromEdge = placement === 'header' ? columns - c : c
    const frame = fromEdge % PANES_PER_FRAME === 0 || c === 0 || c === columns
    lines.push({ key: `v${c}`, x1: c * paneWidth, y1: 0, x2: c * paneWidth, y2: height, frame })
  }
  for (let r = 0; r <= rows; r++) {
    lines.push({
      key: `h${r}`,
      x1: 0,
      y1: r * rowHeight,
      x2: width,
      y2: r * rowHeight,
      frame: r === 0 || r === rows,
    })
  }

  return (
    <svg
      className={[styles.lattice, styles[placement], placement === 'sidebar' && styles.onDark]
        .filter(Boolean)
        .join(' ')}
      width={width + 2}
      height={height + 2}
      viewBox={`-1 -1 ${width + 2} ${height + 2}`}
      style={placement === 'sidebar' && offset ? { bottom: offset - 1 } : undefined}
      aria-hidden="true"
      focusable="false"
    >
      {lines.map((l) => (
        <line
          key={l.key}
          className={l.frame ? styles.frame : styles.minor}
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
        />
      ))}
    </svg>
  )
}
