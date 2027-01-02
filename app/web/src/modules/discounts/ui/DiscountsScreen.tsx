import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import { ConfirmDialog, useConfirmDialog } from '@/headless/ConfirmDialog'
import { PagedTable, type Column } from '@/headless/PagedTable'
import { countryName } from '@/shared/config/countries'
import { formatDate, plural } from '@/shared/format'
import { Button, EmptyState, PageHeader, PlusIcon, PriceTagPicture } from '@/shared/ui'
import { useHasPackages, usePackageList } from '../hooks/useDiscountPackages'
import type { DiscountPackage } from '../services/discountService'
import styles from './DiscountsScreen.module.css'
import { PackagePanel } from './PackagePanel'
import { DiscountTile, StatusWord } from './parts'

const NEW = 'new'
const pathOf = (id: string) => `/discounts/${encodeURIComponent(id)}`

/** W-07: Premium discount packages and the rooms that use each (PP-DISCOUNT-S01). */
export function DiscountsScreen() {
  const { packageId } = useParams()
  const navigate = useNavigate()
  const list = usePackageList()
  const hasPackages = useHasPackages()
  const confirm = useConfirmDialog()
  // Which package is in edit mode; any other package opens read-only.
  const [editingId, setEditingId] = useState<string | null>(null)
  // The form reports unsaved typing here, so leaving the panel can ask first (DESIGN.md §9).
  const dirty = useRef(false)
  const added = useRef(false)
  const onDirtyChange = useCallback((value: boolean, isAdded = false) => {
    dirty.current = value
    added.current = isAdded
  }, [])

  // Closing the panel gives the focus back to what opened it, or to the list when that is gone.
  const openers = useRef(new Map<string, HTMLElement>())
  const listArea = useRef<HTMLDivElement>(null)
  const lastOpen = useRef(packageId)
  const opener = (id: string) => (element: HTMLElement | null) => {
    if (element) openers.current.set(id, element)
    else openers.current.delete(id)
  }
  useEffect(() => {
    if (!packageId && lastOpen.current)
      (openers.current.get(lastOpen.current) ?? listArea.current)?.focus()
    lastOpen.current = packageId
  }, [packageId])

  const { open: openConfirm } = confirm
  const isNew = packageId === NEW
  const askDiscard = useCallback(
    (go: () => void, stay?: () => void) =>
      openConfirm({
        title: 'Discard your changes?',
        message: isNew
          ? added.current
            ? 'The package is added, but the rooms you chose stay out of it.'
            : 'The new package is not added.'
          : 'The package stays as it was before you started editing.',
        confirmLabel: 'Discard changes',
        cancelLabel: 'Keep editing',
        danger: true,
        onConfirm: () => {
          dirty.current = false
          go()
        },
        onCancel: stay,
      }),
    [openConfirm, isNew],
  )
  // Leaving through this screen's own buttons and links.
  const leave = (go: () => void) => (dirty.current ? askDiscard(go) : go())

  // Leaving any other way: the menu, Back, or closing and reloading the tab.
  const blocker = useBlocker(() => dirty.current)
  const blockerRef = useRef(blocker)
  useEffect(() => {
    blockerRef.current = blocker
  })
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    askDiscard(
      () => {
        setEditingId(null)
        blockerRef.current.proceed?.()
      },
      () => blockerRef.current.reset?.(),
    )
  }, [blocker.state, askDiscard])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const open = (id: string) =>
    leave(() => {
      setEditingId(null)
      navigate(pathOf(id))
    })
  const close = () =>
    leave(() => {
      setEditingId(null)
      navigate('/discounts')
    })
  const startNew = () =>
    leave(() => {
      setEditingId(null)
      navigate(pathOf(NEW))
    })

  const panelOpen = Boolean(packageId)
  const selected = packageId === NEW ? null : (packageId ?? null)

  // One line per cell, status last (review 13 Dec). The room count is left-aligned like its neighbours, so no
  // right-aligned column sits beside a left-aligned one.
  const columns: Column<DiscountPackage>[] = [
    {
      id: 'package',
      header: 'Package',
      cell: (p) => (
        <span className={styles.packageCell}>
          <DiscountTile percentage={p.percentage} status={p.status} />
          <Link
            ref={opener(p.id)}
            className={styles.name}
            to={pathOf(p.id)}
            onClick={(e) => {
              e.preventDefault()
              open(p.id)
            }}
          >
            {p.name}
          </Link>
        </span>
      ),
    },
    {
      id: 'country',
      header: 'Country',
      cell: (p) => countryName(p.countryCode),
    },
    {
      id: 'started',
      header: 'First day',
      hideOnPhone: true,
      cell: (p) => <span className={styles.date}>{formatDate(p.startedAt)}</span>,
    },
    {
      id: 'rooms',
      header: 'Rooms using it',
      cell: (p) =>
        p.status === 'ENDED' ? (
          <span className={styles.none}>None</span>
        ) : p.status === 'ACTIVE' && p.rooms.length === 0 ? (
          'No rooms assigned'
        ) : (
          plural(p.rooms.length, 'room')
        ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (p) => <StatusWord status={p.status} endedAt={p.endedAt} />,
    },
  ]

  const newButton = (
    <Button ref={opener(NEW)} onClick={startNew}>
      <PlusIcon />
      New package
    </Button>
  )

  return (
    <div className={styles.page}>
      <PageHeader
        title="Premium discounts"
        description="Packages give Premium customers a lower price on the rooms you choose. A room can have one package."
        actions={hasPackages ? newButton : null}
      />

      <div className={[styles.layout, panelOpen && styles.withPanel].filter(Boolean).join(' ')}>
        <div ref={listArea} className={styles.list} tabIndex={-1}>
          <PagedTable
            label="Discount packages"
            queryKey={list.queryKey}
            loadPage={list.loadPage}
            columns={columns}
            getRowKey={(p) => p.id}
            isSelected={(p) => p.id === packageId}
            onRowClick={(p) => open(p.id)}
            empty={
              <EmptyState
                picture={<PriceTagPicture />}
                title="No discount packages"
                action={newButton}
              >
                Create one to give Premium customers a lower price on the rooms you choose.
              </EmptyState>
            }
          />
        </div>
        {panelOpen ? (
          <PackagePanel
            key={packageId}
            packageId={selected}
            editing={editingId !== null && editingId === packageId}
            onEdit={() => setEditingId(packageId ?? null)}
            onStopEditing={() => leave(() => setEditingId(null))}
            onSaved={(saved) => {
              setEditingId(null)
              navigate(pathOf(saved.id), { replace: packageId === NEW })
            }}
            onClose={close}
            onDirtyChange={onDirtyChange}
            askConfirm={confirm.open}
          />
        ) : null}
      </div>

      <ConfirmDialog state={confirm} />
    </div>
  )
}
