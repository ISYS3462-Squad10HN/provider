import { Link } from 'react-router'
import { formatMoney, plural } from '@/shared/format'
import type { RatingSummary, SearchResult } from '../services/catalogueService'
import { amenityLabel, bedTypeLabel, categoryLabel, countryName } from './options'
import { ProviderLogo } from './ProviderLogo'
import styles from './SearchResultCard.module.css'

interface SearchResultCardProps {
  result: SearchResult
  /** The signed-in provider's own result, marked "You". */
  isYou: boolean
  to: string
}

/**
 * One provider in one city (lo-fi W-12). The whole card opens W-13: the name is the link, stretched over the
 * card (DESIGN.md §8.5).
 */
export function SearchResultCard({ result, isYou, to }: SearchResultCardProps) {
  const offer = [
    result.roomTypes.map(bedTypeLabel).join(', '),
    result.amenities.map(amenityLabel).join(', '),
  ].filter(Boolean)
  return (
    <article className={styles.card}>
      <ProviderLogo name={result.providerName} logoUrl={result.logoUrl} />
      <div className={styles.body}>
        <h3 className={styles.name}>
          <Link className={styles.open} to={to}>
            {result.providerName}
          </Link>
          {isYou ? <span className={styles.you}>You</span> : null}
        </h3>
        <p className={styles.place}>
          {categoryLabel(result.category)} · {result.city}, {countryName(result.countryCode)}
        </p>
        <Rating rating={result.rating} />
        {offer.length > 0 ? <p className={styles.offer}>{offer.join(' · ')}</p> : null}
        <p className={styles.free}>{plural(result.roomsFree, 'room')} free</p>
      </div>
      <p className={styles.price}>
        <span className={styles.from}>From</span>
        <span className={styles.amount}>{formatMoney(result.fromPrice, result.currency)}</span>
        <span className={styles.night}>/ night</span>
      </p>
    </article>
  )
}

export function Rating({ rating }: { rating: RatingSummary | null }) {
  if (!rating) return <p className={styles.rating}>No reviews yet</p>
  return (
    <p className={styles.rating}>
      <span className={styles.star} aria-hidden="true">
        ★
      </span>
      <span className="sr-only">Rated </span>
      <strong>{rating.overall.toFixed(1)}</strong>
      <span className="sr-only"> out of 5,</span> ({plural(rating.count, 'review')})
    </p>
  )
}
