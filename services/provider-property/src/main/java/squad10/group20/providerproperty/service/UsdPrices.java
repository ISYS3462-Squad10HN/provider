package squad10.group20.providerproperty.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.stereotype.Component;

@Component
public class UsdPrices {
    private final BigDecimal jpyPerUsd;
    private final BigDecimal krwPerUsd;

    public UsdPrices(@Value("${property.prices.jpy-per-usd:0}") BigDecimal jpyPerUsd,
                     @Value("${property.prices.krw-per-usd:0}") BigDecimal krwPerUsd) {
        if (jpyPerUsd == null || jpyPerUsd.signum() <= 0 || krwPerUsd == null || krwPerUsd.signum() <= 0)
            throw new IllegalArgumentException("Set positive PROPERTY_JPY_PER_USD and PROPERTY_KRW_PER_USD exchange rates.");
        this.jpyPerUsd = jpyPerUsd;
        this.krwPerUsd = krwPerUsd;
    }

    public BigDecimal convert(BigDecimal amount, String currency) {
        BigDecimal rate = switch (currency) {
            case "USD" -> BigDecimal.ONE;
            case "JPY" -> jpyPerUsd;
            case "KRW" -> krwPerUsd;
            default -> throw new DataAccessResourceFailureException("Unsupported price currency");
        };
        if (rate.signum() <= 0) throw new DataAccessResourceFailureException("Exchange rate is unavailable");
        return amount.divide(rate, 2, RoundingMode.HALF_UP);
    }
}
