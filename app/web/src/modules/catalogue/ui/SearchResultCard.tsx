import { Link } from 'react-router'
import { countryName } from '@/shared/config/countries'
import { formatMoney, plural } from '@/shared/format'
import { BedIcon, BuildingIcon, DoorIcon, PinIcon } from '@/shared/ui'
import type { ProviderRatings, SearchResult } from '../services/catalogueService'
import { amenities, bedTypeLabel, categoryLabel } from './options'
import { ProviderLogo } from './ProviderLogo'
import styles from './SearchResultCard.module.css'

interface SearchResultCardProps {
  result: SearchResult
  /** Null when it couldn't be read, which is not the same as nobody having rated yet. */
  rating: ProviderRatings | 'loading' | null
  /** The signed-in provider's own result, marked "You". */
  isYou: boolean
  to: string
}

/**
 * One provider in one city (round 28 1A): who they are on top, then what they offer in two labelled rows,
 * each piece with its icon. The whole card opens W-13: the name is the link, stretched over the card
 * (DESIGN.md §8.5).
 */
export function SearchResultCard({ result, rating, isYou, to }: SearchResultCardProps) {
  const offered = amenities.filter((option) => result.amenities.includes(option.value))
  return (
    <article className={styles.card}>
      <ProviderLogo name={result.providerName} logoUrl={result.logoUrl} />
      <div className={styles.who}>
        <h3 className={styles.name}>
          <Link className={styles.open} to={to}>
            {result.providerName}
          </Link>
          {isYou ? <span className={styles.you}>You</span> : null}
        </h3>
        <div className={styles.facts}>
          <span className={styles.fact}>
            <BuildingIcon />
            {categoryLabel(result.category)}
          </span>
          <span className={styles.fact}>
            <PinIcon />
            {result.city}, {countryName(result.countryCode)}
          </span>
          <Rating rating={rating} />
        </div>
      </div>
      <p className={styles.price}>
        <span className={styles.from}>From</span>
        <span className={styles.amount}>{formatMoney(result.fromPrice, result.currency)}</span>
        <span className={styles.night}>/ night</span>
      </p>

      <dl className={styles.offer}>
        <div className={styles.row}>
          <dt>Rooms</dt>
          <dd className={styles.values}>
            {result.roomTypes.map((type) => (
              <span key={type} className={styles.fact}>
                <BedIcon />
                {bedTypeLabel(type)}
              </span>
            ))}
          </dd>
          <dd className={styles.free}>
            <DoorIcon />
            {plural(result.roomsFree, 'room')} free
          </dd>
        </div>
        {offered.length > 0 ? (
          <div className={styles.row}>
            <dt>Amenities</dt>
            <dd className={styles.values}>
              {offered.map((option) => (
                <span key={option.value} className={`${styles.fact} ${styles.amenity}`}>
                  {option.icon}
                  {option.label}
                </span>
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
    </article>
  )
}

function Rating({ rating }: Pick<SearchResultCardProps, 'rating'>) {
  if (rating === 'loading') return <span className={styles.noRating}>Loading rating…</span>
  if (!rating) return <span className={styles.noRating}>Rating unavailable</span>
  if (rating.overall === null || rating.count === 0)
    return <span className={styles.noRating}>No reviews yet</span>
  return (
    <span className={styles.rating}>
      <span className={styles.star} aria-hidden="true">
        ★
      </span>
      <span className="sr-only">Rated </span>
      <strong>{rating.overall.toFixed(1)}</strong>
      <span className="sr-only"> out of 5,</span>
      <span className={styles.count}>({plural(rating.count, 'review')})</span>
    </span>
  )
}
