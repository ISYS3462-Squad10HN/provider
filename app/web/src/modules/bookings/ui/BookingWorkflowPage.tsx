import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { countries, countryName } from '@/shared/config/countries'
import {
  Button,
  PageHeader,
  RoomThumb,
  SearchField,
  SelectField,
  Tabs,
  TextField,
  buttonClassName,
} from '@/shared/ui'
import { useBookingCounts } from '../hooks/useBookingCounts'
import { bookingKeys, useBookingList } from '../hooks/useBookingList'
import { useBranches } from '../hooks/useBranches'
import type {
  Booking,
  BookingListFilter,
  BookingSort,
  BookingTab,
} from '../services/bookingService'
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

function validCheckIn(value: string | null): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) < '2000') return
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return value
}

function CheckInFilter({
  label,
  value,
  error,
  commit,
}: {
  label: string
  value?: string
  error?: string
  commit: (value: string | null) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  // The native control owns incomplete dates, which can have an empty value while the user is typing.
  useEffect(() => {
    if (input.current && input.current.value !== (value ?? '')) input.current.value = value ?? ''
  }, [value])
  return (
    <TextField
      ref={input}
      label={label}
      type="date"
      defaultValue={value ?? ''}
      min="2000-01-01"
      error={error}
      onChange={({ currentTarget }) => {
        const date = validCheckIn(currentTarget.value)
        if (date && date !== value) commit(date)
      }}
      onBlur={({ currentTarget }) => {
        const date = validCheckIn(currentTarget.value)
        if (date !== value) commit(date ?? null)
        if (!date && currentTarget.value) currentTarget.value = ''
      }}
    />
  )
}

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
  const country = countries.find((option) => option.code === params.get('country'))?.code
  const from = tab === 'CONFIRMED' ? validCheckIn(params.get('from')) : undefined
  const to = tab === 'CONFIRMED' ? validCheckIn(params.get('to')) : undefined
  const datesInvalid = !!(from && to && from > to)
  const selectedSort = params.get('sort')
  const sort: BookingSort | undefined =
    selectedSort === 'check-in-desc' ||
    selectedSort === 'check-in-asc' ||
    selectedSort === 'requested-asc' ||
    selectedSort === 'requested-desc'
      ? selectedSort
      : undefined
  const shownSort = sort ?? 'requested-desc'
  const hasFilters = Boolean(branchId || country || from || to)
  const filter = useMemo<BookingListFilter>(
    () => ({
      tab,
      search,
      branchId,
      country,
      from: datesInvalid ? undefined : from,
      to: datesInvalid ? undefined : to,
      sort,
    }),
    [tab, search, branchId, country, from, to, sort, datesInvalid],
  )

  const list = useBookingList(filter)
  const counts = useBookingCounts(branchId, country).data
  const branches = useBranches().data ?? []
  const [committedSearch, setCommittedSearch] = useState(search)
  const [draft, setDraft] = useState(search)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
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
  const update = (changes: Record<string, string | null>, replace = false) => {
    clearTimeout(searchTimer.current)
    const next = new URLSearchParams(params)
    const term = draft.trim()
    if (!term) next.delete('q')
    else if (term.length >= SEARCH_MIN) next.set('q', term)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    navigate({ pathname: '/bookings', search: next.toString() }, { replace })
  }

  useEffect(() => {
    const term = draft.trim()
    if (term === search || (term.length > 0 && term.length < SEARCH_MIN)) return
    searchTimer.current = setTimeout(() => {
      const next = new URLSearchParams(params)
      if (term) next.set('q', term)
      else next.delete('q')
      setParams(next, { replace: true })
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(searchTimer.current)
  }, [draft, search, params, setParams])

  const open = (booking: Booking) => {
    queryClient.setQueryData(bookingKeys.one(booking.id), booking)
    navigate(bookingLink(booking.id))
  }
  const close = useCallback(() => {
    const next = new URLSearchParams(params)
    next.delete('detail')
    navigate({ pathname: '/bookings', search: next.toString() })
  }, [navigate, params])

  const panelOpen = Boolean(bookingId)
  const sortBy = (column: 'check-in' | 'requested', initial: 'asc' | 'desc') => {
    const direction =
      shownSort === `${column}-asc` ? 'desc' : shownSort === `${column}-desc` ? 'asc' : initial
    update({ sort: `${column}-${direction}` })
  }
  const orderOf = (column: 'check-in' | 'requested') =>
    shownSort === `${column}-asc`
      ? ('ascending' as const)
      : shownSort === `${column}-desc`
        ? ('descending' as const)
        : undefined
  const bookingLink = (id: string, refund = false) => {
    const next = new URLSearchParams(params)
    if (refund) next.set('detail', 'refund')
    else next.delete('detail')
    return { pathname: `/bookings/${encodeURIComponent(id)}`, search: next.toString() }
  }

  const columns: Column<Booking>[] = [
    ...(panelOpen
      ? []
      : [
          {
            id: 'id',
            header: 'Booking ID',
            hideOnTablet: true,
            cell: (b: Booking) => (
              <Link
                className={styles.id}
                title={b.id}
                aria-label={`Booking ID ${b.id}`}
                to={bookingLink(b.id)}
              >
                {shortBookingId(b.id)}
              </Link>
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
              to={bookingLink(b.id)}
              ref={(element) => {
                if (element) bookingLinks.current.set(b.id, element)
                else bookingLinks.current.delete(b.id)
              }}
              onClick={() => queryClient.setQueryData(bookingKeys.one(b.id), b)}
            >
              {b.guestName}
            </Link>
            {b.premiumMember ? <span className={styles.premium}>Premium</span> : null}
            <span className={styles.compactId} title={b.id}>
              {shortBookingId(b.id)}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: 'branch',
      header: 'Branch',
      cell: (b) => {
        const code =
          b.countryCode ?? branches.find((branch) => branch.id === b.branchId)?.countryCode
        return (
          <>
            {b.branchName}
            {code ? <span className={styles.country}>{countryName(code)}</span> : null}
          </>
        )
      },
    },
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
      header: 'Check-in / out',
      sorted: orderOf('check-in'),
      onSort: () => sortBy('check-in', 'asc'),
      cell: (b) => <span className={styles.nowrap}>{formatStay(b.checkIn, b.checkOut)}</span>,
    },
    ...(tab === 'CANCELLED'
      ? [
          {
            id: 'refund',
            header: 'Refund',
            cell: (b: Booking) =>
              b.paymentStatus === 'FAILED' ? (
                <Link className={styles.failed} to={bookingLink(b.id, true)}>
                  {paymentStatus[b.paymentStatus].label}
                </Link>
              ) : (
                <span>{paymentStatus[b.paymentStatus].label}</span>
              ),
          },
        ]
      : []),
    ...(tab === 'ARCHIVED'
      ? [{ id: 'status', header: 'Status', cell: (b: Booking) => bookingStatus[b.status].short }]
      : []),
    {
      id: 'total',
      header: 'Booking total',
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
            sorted: orderOf('requested'),
            onSort: () => sortBy('requested', 'desc'),
            cell: (b: Booking) => <span className={styles.when}>{formatWhen(b.createdAt)}</span>,
          },
        ]),
    ...(tab === 'PENDING'
      ? [
          {
            id: 'review',
            header: 'Review',
            hideHeader: true,
            cell: (b: Booking) => (
              <Link
                className={buttonClassName('secondary', 'small')}
                to={bookingLink(b.id)}
                aria-label={`Review booking for ${b.guestName}`}
              >
                Review
              </Link>
            ),
          },
        ]
      : []),
  ]

  const current = tabs.find((t) => t.id === tab)!

  return (
    <div className={styles.page}>
      <PageHeader title="Bookings">
        <Tabs
          label="Booking status"
          panelId="booking-list"
          value={tab}
          onChange={(id) =>
            update({
              tab: id === 'PENDING' ? null : id,
              sort: null,
              from: null,
              to: null,
              detail: null,
            })
          }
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
          label="Booking country"
          hideLabel
          value={country ?? ''}
          onChange={(e) => update({ country: e.target.value || null, branch: null })}
        >
          <option value="">All countries</option>
          {countries.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          className={styles.branch}
          label="Branch"
          hideLabel
          value={branchId ?? ''}
          onChange={(e) => update({ branch: e.target.value || null })}
        >
          <option value="">All branches</option>
          {countries
            .filter((item) => !country || item.code === country)
            .map((item) => {
              const group = branches.filter((b) => b.countryCode === item.code)
              return group.length ? (
                <optgroup key={item.code} label={item.name}>
                  {group.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              ) : null
            })}
          {branches
            .filter((b) => !b.countryCode)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </SelectField>
        <SelectField
          className={styles.sortPicker}
          label="Sort bookings"
          hideLabel
          value={shownSort}
          onChange={(e) => update({ sort: e.target.value })}
        >
          <option value="check-in-asc">Check-in: earliest first</option>
          <option value="check-in-desc">Check-in: latest first</option>
          <option value="requested-desc">Requested: newest first</option>
          <option value="requested-asc">Requested: oldest first</option>
        </SelectField>
        {tab === 'CONFIRMED' ? (
          <div className={styles.checkInFilters}>
            <CheckInFilter
              label="Check-in from"
              value={from}
              commit={(date) => update({ from: date }, true)}
            />
            <CheckInFilter
              label="Check-in through"
              value={to}
              commit={(date) => update({ to: date }, true)}
              error={datesInvalid ? 'Choose an end date on or after the start date.' : undefined}
            />
          </div>
        ) : null}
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
              hasFilters ? (
                <div className={styles.noMatch}>
                  <p>No bookings match these filters.</p>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => {
                      setDraft('')
                      update({ q: null, branch: null, country: null, from: null, to: null })
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : search ? (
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
            showRefund={params.get('detail') === 'refund'}
          />
        ) : null}
      </div>

      <ConfirmDialog state={confirm} />
    </div>
  )
}
