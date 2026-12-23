package squad10.group20.account.service.directory;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import squad10.group20.account.service.FieldValidationException;
import static org.junit.jupiter.api.Assertions.*;

class LogoResizeTest {
    private byte[] image(int width, int height, String format) throws Exception {
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, bytes);
        return bytes.toByteArray();
    }

    @Test void preservesSmallImagesAndResizesLargeImagesInTheirOriginalFormat() throws Exception {
        for (String format : new String[]{"jpeg", "png"}) {
            String type = "image/" + format;
            byte[] small = image(200, 100, format);
            var unchanged = AccountDirectoryServiceImpl.resizeLogo(small, type);
            assertArrayEquals(small, unchanged.content());
            assertEquals(type, unchanged.contentType());

            var resized = AccountDirectoryServiceImpl.resizeLogo(image(800, 400, format), type);
            var result = ImageIO.read(new ByteArrayInputStream(resized.content()));
            assertEquals(type, resized.contentType());
            assertEquals(512, result.getWidth());
            assertEquals(256, result.getHeight());
        }
    }

    @Test void rejectsSmallOrInvalidImages() throws Exception {
        assertThrows(FieldValidationException.class, () -> AccountDirectoryServiceImpl.resizeLogo(image(47, 100, "png"), "image/png"));
        assertThrows(FieldValidationException.class, () -> AccountDirectoryServiceImpl.resizeLogo(new byte[]{1, 2}, "image/png"));
    }
}
