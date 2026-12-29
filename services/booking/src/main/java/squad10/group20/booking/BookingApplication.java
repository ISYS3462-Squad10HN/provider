package squad10.group20.booking;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@org.springframework.scheduling.annotation.EnableScheduling
@SpringBootApplication
public class BookingApplication {
    public static void main(String[] args) { SpringApplication.run(BookingApplication.class, args); }
}
