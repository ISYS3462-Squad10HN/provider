package squad10.group20.account.service.directory;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import squad10.group20.account.service.FieldValidationException;
import static org.junit.jupiter.api.Assertions.*;

class LogoResizeTest {
    @Test void resizesAndRejectsSmallImages() throws Exception {
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(800, 400, BufferedImage.TYPE_INT_RGB), "png", bytes);
        var result = ImageIO.read(new ByteArrayInputStream(AccountDirectoryServiceImpl.resizeLogo(bytes.toByteArray())));
        assertEquals(512, result.getWidth());
        assertEquals(256, result.getHeight());
        bytes.reset();
        ImageIO.write(new BufferedImage(47, 100, BufferedImage.TYPE_INT_RGB), "png", bytes);
        assertThrows(FieldValidationException.class, () -> AccountDirectoryServiceImpl.resizeLogo(bytes.toByteArray()));
    }
}
