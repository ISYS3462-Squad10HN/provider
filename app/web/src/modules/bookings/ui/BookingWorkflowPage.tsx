import { useState } from 'react'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable } from '@/headless/PagedTable'
import { useBookingActions } from '../hooks/useBookingActions'
import { useBookingList } from '../hooks/useBookingList'
import type { Booking, BookingTab } from '../services/bookingService'
import { BookingDetailPanel } from './BookingDetailPanel'
import { BookingRow } from './BookingRow'

const tabs: { id: BookingTab; label: string; empty: string }[] = [
  { id: 'PENDING', label: 'Pending', empty: 'No bookings waiting for approval.' },
  { id: 'CONFIRMED', label: 'Confirmed', empty: 'No confirmed bookings.' },
  { id: 'CANCELLED', label: 'Cancelled', empty: 'No cancelled bookings.' },
  { id: 'ARCHIVED', label: 'Archived', empty: 'No archived bookings.' },
]

export function BookingWorkflowPage() {
  const [tab, setTab] = useState<BookingTab>('PENDING')
  const [selected, setSelected] = useState<Booking | null>(null)
  const list = useBookingList(tab)
  const runAction = useBookingActions()
  const confirm = useConfirmDialog()
  const current = tabs.find((t) => t.id === tab)!

  const onAction = async (action: Parameters<typeof runAction>[0], id: string) => {
    await runAction(action, id)
    setSelected(null)
  }

  return (
    <div className="bookings">
      <h1>Bookings</h1>

      <div role="tablist" aria-label="Booking status" className="tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="booking-panel"
            className="tabs__tab"
            onClick={() => {
              setTab(t.id)
              setSelected(null)
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={`bookings__layout${selected ? ' has-detail' : ''}`}>
        <div id="booking-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          <PagedTable
            label={`${current.label} bookings`}
            queryKey={list.queryKey}
            loadPage={list.loadPage}
            getRowKey={(b) => b.id}
            emptyMessage={current.empty}
            renderRow={(b) => (
              <BookingRow booking={b} selected={selected?.id === b.id} onSelect={setSelected} />
            )}
          />
        </div>
        {selected ? (
          <BookingDetailPanel
            booking={selected}
            onAction={onAction}
            askConfirm={confirm.open}
            onClose={() => setSelected(null)}
          />
        ) : null}
      </div>

      <ConfirmDialog state={confirm} />
    </div>
  )
}
