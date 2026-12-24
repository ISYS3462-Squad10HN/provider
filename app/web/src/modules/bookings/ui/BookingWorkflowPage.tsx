import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { Button, PageHeader, RoomThumb, SearchField, SelectField, Tabs } from '@/shared/ui'
import { useBookingCounts } from '../hooks/useBookingCounts'
import { bookingKeys, useBookingList } from '../hooks/useBookingList'
import { useBranches } from '../hooks/useBranches'
import type { Booking, BookingListFilter, BookingTab } from '../services/bookingService'
import { BookingDetailPanel } from './BookingDetailPanel'
import styles from './BookingWorkflowPage.module.css'
import {
  formatMoney,
  formatStay,
  formatWhen,
  guestInitials,
  roomLabel,
  shortBookingId,
} from './format'
import { bookingStatus, paymentStatus } from './status'

const tabs: { id: BookingTab; label: string; empty: string }[] = [
  {
    id: 'PENDING',
    label: 'Pending',
    empty: 'No bookings waiting for approval. New requests from RoomScanner customers appear here.',
  },
  { id: 'CONFIRMED', label: 'Confirmed', empty: 'No confirmed bookings yet.' },
  { id: 'CANCELLED', label: 'Cancelled', empty: 'No cancelled bookings.' },
  { id: 'ARCHIVED', label: 'Archived', empty: 'No archived bookings.' },
]

const isTab = (value: string | null): value is BookingTab => tabs.some((t) => t.id === value)

// Search starts from 2 characters, a moment after typing stops.
const SEARCH_MIN = 2
const SEARCH_DELAY_MS = 250

export function BookingWorkflowPage() {
  const { bookingId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const confirm = useConfirmDialog()

  const tabParam = params.get('tab')
  const tab: BookingTab = isTab(tabParam) ? tabParam : 'PENDING'
  const search = params.get('q') ?? ''
  const branchId = params.get('branch')
  const filter = useMemo<BookingListFilter>(
    () => ({ tab, search, branchId }),
    [tab, search, branchId],
  )

  const list = useBookingList(filter)
  const counts = useBookingCounts(branchId).data
  const branches = useBranches().data ?? []
  const [committedSearch, setCommittedSearch] = useState(search)
  const [draft, setDraft] = useState(search)
  const previousBooking = useRef(bookingId)
  const bookingLinks = useRef(new Map<string, HTMLAnchorElement>())
  const listPanel = useRef<HTMLDivElement>(null)

  // Back and Forward restore the URL filter, so an old draft cannot overwrite it.
  if (committedSearch !== search) {
    setCommittedSearch(search)
    setDraft(search)
  }

  useEffect(() => {
    if (!bookingId && previousBooking.current) {
      const opener = bookingLinks.current.get(previousBooking.current) ?? listPanel.current
      opener?.focus()
    }
    previousBooking.current = bookingId
  }, [bookingId])

  // Keeps tab, search and branch in the URL so Back, refresh and shared links keep the same view.
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    navigate({ pathname: '/bookings', search: next.toString() })
  }

  useEffect(() => {
    const term = draft.trim()
    if (term === search || (term.length > 0 && term.length < SEARCH_MIN)) return
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params)
      if (term) next.set('q', term)
      else next.delete('q')
      setParams(next, { replace: true })
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, search, params, setParams])

  const open = (booking: Booking) => {
    queryClient.setQueryData(bookingKeys.one(booking.id), booking)
    navigate({ pathname: `/bookings/${encodeURIComponent(booking.id)}`, search: params.toString() })
  }
  const close = useCallback(
    () => navigate({ pathname: '/bookings', search: params.toString() }),
    [navigate, params],
  )

  const panelOpen = Boolean(bookingId)

  const columns: Column<Booking>[] = [
    ...(panelOpen
      ? []
      : [
          {
            id: 'id',
            header: 'Booking ID',
            hideOnTablet: true,
            cell: (b: Booking) => (
              <span className={styles.id} title={b.id}>
                {shortBookingId(b.id)}
              </span>
            ),
          },
        ]),
    {
      id: 'guest',
      header: 'Guest',
      cell: (b) => (
        <span className={styles.guestCell}>
          <span className={styles.initials} aria-hidden="true">
            {guestInitials(b.guestName)}
          </span>
          <span>
            <Link
              className={styles.guest}
              to={{ pathname: `/bookings/${encodeURIComponent(b.id)}`, search: params.toString() }}
              ref={(element) => {
                if (element) bookingLinks.current.set(b.id, element)
                else bookingLinks.current.delete(b.id)
              }}
              onClick={() => queryClient.setQueryData(bookingKeys.one(b.id), b)}
            >
              {b.guestName}
            </Link>
            {b.premiumMember ? <span className={styles.premium}>Premium</span> : null}
          </span>
        </span>
      ),
    },
    { id: 'branch', header: 'Branch', cell: (b) => b.branchName },
    {
      id: 'room',
      header: 'Room',
      cell: (b) => (
        <span className={styles.roomCell}>
          <RoomThumb url={b.roomPhotoUrl} />
          {roomLabel(b)}
        </span>
      ),
    },
    {
      id: 'dates',
      header: 'Dates',
      cell: (b) => <span className={styles.nowrap}>{formatStay(b.checkIn, b.checkOut)}</span>,
    },
    ...(tab === 'CANCELLED'
      ? [
          {
            id: 'refund',
            header: 'Refund',
            cell: (b: Booking) => (
              <span className={b.paymentStatus === 'FAILED' ? styles.failed : undefined}>
                {paymentStatus[b.paymentStatus].label}
              </span>
            ),
          },
        ]
      : []),
    ...(tab === 'ARCHIVED'
      ? [{ id: 'status', header: 'Status', cell: (b: Booking) => bookingStatus[b.status].short }]
      : []),
    {
      id: 'total',
      header: 'Total',
      numeric: true,
      cell: (b) => formatMoney(b.totalPrice, b.currency),
    },
    ...(panelOpen
      ? []
      : [
          {
            id: 'requested',
            header: 'Requested',
            hideOnTablet: true,
            sorted: 'descending' as const,
            cell: (b: Booking) => <span className={styles.when}>{formatWhen(b.createdAt)}</span>,
          },
        ]),
  ]

  const current = tabs.find((t) => t.id === tab)!

  return (
    <div className={styles.page}>
      <PageHeader title="Bookings">
        <Tabs
          label="Booking status"
          panelId="booking-list"
          value={tab}
          onChange={(id) => update({ tab: id === 'PENDING' ? null : id })}
          items={tabs.map((t) => ({
            id: t.id,
            label: t.label,
            // Only Pending needs action, so only Pending shows a number.
            count: t.id === 'PENDING' ? counts?.PENDING : undefined,
          }))}
        />
      </PageHeader>

      <div className={styles.tools}>
        <SearchField
          className={styles.search}
          label="Search bookings"
          placeholder="Search guest name or booking ID"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onClear={() => {
            setDraft('')
            update({ q: null })
          }}
        />
        <SelectField
          className={styles.branch}
          label="Branch"
          hideLabel
          value={branchId ?? ''}
          onChange={(e) => update({ branch: e.target.value || null })}
        >
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </SelectField>
      </div>

      <div className={[styles.layout, panelOpen && styles.withPanel].filter(Boolean).join(' ')}>
        <div
          ref={listPanel}
          id="booking-list"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          tabIndex={-1}
          className={styles.list}
        >
          <PagedTable
            label={`${current.label} bookings`}
            queryKey={list.queryKey}
            loadPage={list.loadPage}
            columns={columns}
            getRowKey={(b) => b.id}
            isSelected={(b) => b.id === bookingId}
            onRowClick={open}
            empty={
              search ? (
                <div className={styles.noMatch}>
                  <p>No bookings match ‘{search}’.</p>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                      setDraft('')
                      update({ q: null })
                    }}
                  >
                    Clear search
                  </Button>
                </div>
              ) : (
                current.empty
              )
            }
          />
        </div>
        {bookingId ? (
          <BookingDetailPanel
            key={bookingId}
            id={bookingId}
            askConfirm={confirm.open}
            onClose={close}
          />
        ) : null}
      </div>

      <ConfirmDialog state={confirm} />
    </div>
  )
}
