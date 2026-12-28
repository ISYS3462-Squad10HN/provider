import { Link } from 'react-router'
import styles from './Breadcrumbs.module.css'

export interface Crumb {
  label: string
  to: string
}

/** Trail of parent pages above a title; on phones only a "‹ parent" link (DESIGN.md §14). */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const parent = items[items.length - 1]
  return (
    <>
      <nav aria-label="Breadcrumb" className={styles.crumbs}>
        <ol>
          {items.map((item) => (
            <li key={item.to}>
              <Link to={item.to}>{item.label}</Link>
            </li>
          ))}
        </ol>
      </nav>
      <Link to={parent.to} className={`${styles.back} tap-area`}>
        ‹ {parent.label}
      </Link>
    </>
  )
}
