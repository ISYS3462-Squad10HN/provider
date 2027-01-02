import { useId, useState, type FormEvent } from 'react'
import { Combobox } from '@/headless/Combobox'
import { MultiSelect } from '@/headless/MultiSelect'
import { Button, FiltersIcon, SearchIcon, TextField } from '@/shared/ui'
import type { CityGroup } from '../hooks/useRoomSearch'
import { amenities, bedTypes, categories } from './options'
import styles from './RoomSearchForm.module.css'
import {
  addDays,
  filterCount,
  NIGHTS_MAX,
  searchSummary,
  validateSearch,
  type SearchDraft,
  type SearchErrors,
} from './searchRules'

interface RoomSearchFormProps {
  /** The search in the URL; the form starts again from it when it changes (Back, a new search). */
  initial: SearchDraft
  cityGroups: CityGroup[]
  citiesPending: boolean
  today: string
  onSearch: (draft: SearchDraft) => void
}

/**
 * W-12's search: term, city, dates, guests and rooms, then the three filters, shown by default (any of the
 * chosen values match).
 * Phones fold everything under the term into one summary button (lo-fi W-12).
 */
export function RoomSearchForm({
  initial,
  cityGroups,
  citiesPending,
  today,
  onSearch,
}: RoomSearchFormProps) {
  const [draft, setDraft] = useState(initial)
  // A search from the URL with a problem (an old or hand-edited link) shows what to fix straight away.
  const [errors, setErrors] = useState<SearchErrors>(() =>
    initial.cityId ? validateSearch(initial, today) : {},
  )
  // Filters show by default (round 28 3B); phones start with them folded unless some are chosen.
  const [filtersOpen, setFiltersOpen] = useState(
    () => filterCount(initial) > 0 || !window.matchMedia?.('(max-width: 760px)').matches,
  )
  // Phones only: the details under the term start folded once a search has run.
  const [detailsOpen, setDetailsOpen] = useState(
    () => !initial.cityId || Object.keys(validateSearch(initial, today)).length > 0,
  )
  const detailsId = useId()
  const filterPanelId = useId()
  const filtersId = useId()

  const set = <K extends keyof SearchDraft>(key: K, value: SearchDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }))
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const cityName = cityGroups
    .flatMap((group) => group.cities)
    .find((city) => city.id === draft.cityId)?.name

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found = validateSearch(draft, today)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setDetailsOpen(true)
      const first = Object.keys(found)[0]
      document.getElementById(`search-${first}`)?.focus()
      return
    }
    setDetailsOpen(false)
    onSearch(draft)
  }

  const count = filterCount(draft)

  return (
    <form className={styles.form} onSubmit={submit} noValidate role="search">
      <TextField
        id="search-q"
        className={styles.term}
        type="search"
        label="Search"
        placeholder="homestay free wifi"
        hint="Matches property names, room types, categories and amenities."
        value={draft.q}
        error={errors.q}
        onChange={(e) => set('q', e.target.value)}
      />

      <button
        type="button"
        className={styles.summary}
        aria-expanded={detailsOpen}
        aria-controls={`${detailsId} ${filterPanelId}`}
        onClick={() => setDetailsOpen((open) => !open)}
      >
        <span className={styles.summaryText}>{searchSummary(draft, cityName)}</span>
        <span aria-hidden="true" className={styles.summaryChevron}>
          ▾
        </span>
      </button>

      <div id={detailsId} className={styles.details} data-open={detailsOpen}>
        <div className={styles.stayRow}>
          <Combobox
            id="search-cityId"
            label="City"
            many="cities"
            required
            options={cityGroups.flatMap((group) =>
              group.cities.map((city) => ({
                value: city.id,
                label: city.name,
                detail: group.countryName,
              })),
            )}
            value={draft.cityId}
            error={errors.cityId}
            disabled={citiesPending}
            placeholder={citiesPending ? 'Loading cities…' : 'Type to find a city'}
            onChange={(cityId) => set('cityId', cityId)}
          />
          <TextField
            id="search-checkIn"
            type="date"
            label="Check-in"
            required
            min={today}
            value={draft.checkIn}
            error={errors.checkIn}
            onChange={(e) => set('checkIn', e.target.value)}
          />
          <TextField
            id="search-checkOut"
            type="date"
            label="Check-out"
            required
            min={draft.checkIn || today}
            max={draft.checkIn ? addDays(draft.checkIn, NIGHTS_MAX) : undefined}
            value={draft.checkOut}
            error={errors.checkOut}
            onChange={(e) => set('checkOut', e.target.value)}
          />
          <TextField
            id="search-adults"
            className={styles.count}
            type="number"
            inputMode="numeric"
            label="Adults"
            min={1}
            value={draft.adults}
            error={errors.adults}
            onChange={(e) => set('adults', e.target.value)}
          />
          <TextField
            id="search-children"
            className={styles.count}
            type="number"
            inputMode="numeric"
            label="Children"
            min={0}
            value={draft.children}
            error={errors.children}
            onChange={(e) => set('children', e.target.value)}
          />
          <TextField
            id="search-rooms"
            className={styles.count}
            type="number"
            inputMode="numeric"
            label="Rooms"
            min={1}
            value={draft.rooms}
            error={errors.rooms}
            onChange={(e) => set('rooms', e.target.value)}
          />
        </div>
      </div>

      <div className={styles.actions}>
        <Button type="submit" variant="accent">
          <SearchIcon />
          Search rooms
        </Button>
      </div>
      <div id={filterPanelId} className={styles.details} data-open={detailsOpen}>
        <div className={styles.filterBar}>
          <Button
            variant="quiet"
            size="small"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <FiltersIcon />
            {filtersOpen ? 'Hide filters' : 'Show filters'}
            {count > 0 ? ` (${count})` : null}
          </Button>
          {count > 0 ? (
            <Button
              variant="ghost"
              size="small"
              onClick={() =>
                setDraft((d) => ({ ...d, categories: [], roomTypes: [], amenities: [] }))
              }
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        <div id={filtersId} className={styles.filters} hidden={!filtersOpen}>
          <MultiSelect
            label="Category"
            options={categories}
            value={draft.categories}
            onChange={(value) => set('categories', value)}
          />
          <MultiSelect
            label="Room type"
            options={bedTypes}
            value={draft.roomTypes}
            onChange={(value) => set('roomTypes', value)}
          />
          <MultiSelect
            label="Amenities"
            options={amenities}
            value={draft.amenities}
            onChange={(value) => set('amenities', value)}
          />
        </div>
      </div>
    </form>
  )
}
