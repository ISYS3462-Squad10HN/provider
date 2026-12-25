package squad10.group20.account.model;

/**
 * The one rule for phone numbers (PP-REG-M03): an international calling code, then 4 to 12 digits. Calling codes have a
 * known length for each start (+1, +81, +886), so the digits after them can be counted.
 */
public final class PhoneNumber {
	public static final String PATTERN = "^\\+(?:[17]|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]"
			+ "|(?:2[1-69]|3[578]|42|5[09]|6[7-9]|8[0578]|9[679])[0-9])[0-9]{4,12}$";

	private PhoneNumber() {
	}
}
