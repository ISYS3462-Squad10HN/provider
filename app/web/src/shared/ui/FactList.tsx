import type { ReactNode } from 'react'
import styles from './FactList.module.css'

export interface Fact {
  /** A 16px icon from `icons.tsx`. */
  icon: ReactNode
  text: ReactNode
}

/** Short facts under a page title, one row with an icon each; one per line on phones (DESIGN.md §8.14). */
export function FactList({ facts }: { facts: Fact[] }) {
  return (
    <ul className={styles.facts}>
      {facts.map((fact, i) => (
        <li key={i}>
          {fact.icon}
          {fact.text}
        </li>
      ))}
    </ul>
  )
}
