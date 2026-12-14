package squad10.group20.template;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.kafka.test.context.EmbeddedKafka;

@SpringBootTest
@EmbeddedKafka(partitions = 1, topics = "greetings")
class TemplateApplicationTests {

	@Test
	void contextLoads() {
	}

}
