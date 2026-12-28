import { useId, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { BranchDialog } from '@/modules/catalogue'
import { Button, buttonClassName, ChecklistPicture, StatusMark } from '@/shared/ui'
import { useGettingStarted, type GettingStartedState } from '../hooks/useGettingStarted'
import styles from './GettingStarted.module.css'

interface Step {
  title: string
  text: string
  done: boolean
  action: ReactNode
}

/**
 * W-01 first use: the three steps a new provider needs before a booking can arrive. It can't be dismissed and goes
 * away when they are done. The steps open in order: the service refuses a branch until there is a category, and
 * rooms need a branch.
 */
export function GettingStarted() {
  const state = useGettingStarted()
  const navigate = useNavigate()
  const [addingBranch, setAddingBranch] = useState(false)

  return (
    <>
      {state ? <StepList state={state} onAddBranch={() => setAddingBranch(true)} /> : null}
      {/* Beside the list, not in it: a colleague may finish the steps while someone is still typing here. */}
      <BranchDialog
        open={addingBranch}
        onClose={() => setAddingBranch(false)}
        onSaved={(branch) => {
          // Closed first: the branch's page may still have to load, and a second press would add it twice.
          setAddingBranch(false)
          navigate(`/branches/${encodeURIComponent(branch.id)}`)
        }}
      />
    </>
  )
}

interface StepListProps {
  state: GettingStartedState
  onAddBranch: () => void
}

function StepList({ state, onAddBranch }: StepListProps) {
  const titleId = useId()
  const { category, hasLogo, firstBranchId } = state
  const steps: Step[] = [
    {
      title: 'Choose your category',
      text: category ?? 'Customers can filter rooms by it.',
      done: category !== null,
      action: (
        <Link className={buttonClassName('primary')} to="/profile#category">
          Choose category
        </Link>
      ),
    },
    {
      title: 'Add your first branch',
      text: 'One property at one address in Japan or South Korea.',
      done: firstBranchId !== null,
      action: <Button onClick={onAddBranch}>Add branch</Button>,
    },
    {
      title: 'Add rooms to the branch',
      text: 'Customers can book once a branch has rooms.',
      // With rooms and a category there is no list any more.
      done: false,
      action: (
        <Link
          className={buttonClassName('primary')}
          to={`/branches/${encodeURIComponent(firstBranchId ?? '')}/rooms/new`}
        >
          Add rooms
        </Link>
      ),
    },
  ]
  const next = steps.find((step) => !step.done)

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <ChecklistPicture />
        <h2 id={titleId}>Get ready for your first booking</h2>
        <span className={styles.count}>
          {steps.filter((step) => step.done).length} of {steps.length} done
        </span>
      </div>

      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.title} className={styles.step}>
            <StatusMark kind={step.done ? 'done' : 'none'} size={24} />
            <div className={styles.text}>
              <b>{step.title}</b>
              {step.done ? <span className="sr-only">, done</span> : null}
              <span>{step.text}</span>
            </div>
            {step === next ? step.action : null}
          </li>
        ))}
      </ol>

      {hasLogo ? null : (
        <p className={styles.optional}>
          <span>Optional: add your logo. Customers see it next to your name in search.</span>
          <Link className="tap-area" to="/profile">
            Add logo
          </Link>
        </p>
      )}
    </section>
  )
}
