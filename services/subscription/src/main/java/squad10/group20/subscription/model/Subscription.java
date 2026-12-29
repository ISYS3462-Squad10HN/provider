package squad10.group20.subscription.model;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A provider's Partner network subscription.
 *
 * @param startedOn first day of the unbroken run of paid years; null when never paid
 * @param validUntil last paid day; null when never paid
 */
public record Subscription(UUID id, LocalDate startedOn, LocalDate validUntil) {
	public boolean isActiveOn(LocalDate day) {
		return validUntil != null && !validUntil.isBefore(day);
	}
}
