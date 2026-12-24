package squad10.group20.account.model;

import com.fasterxml.jackson.annotation.JsonAnySetter;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ProviderProfileUpdateRequest(
		@NotBlank @Size(max = 200) String companyName,
		@NotBlank @Pattern(regexp = "^\\+[1-9][0-9]{1,14}$") String phone,
		@NotBlank @Size(max = 500) String address,
		@Pattern(regexp = "RESORT|HOTEL|MOTEL_HOSTEL|HOMESTAY") String category) {

	@JsonAnySetter
	public void rejectNonEditableField(String field, Object value) {
		throw new IllegalArgumentException("Profile field is not editable: " + field);
	}
}
