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

    /** Damaged files are refused as a bad file, whatever the decoder trips over. */
    @Test void damagedFilesNeverCauseAnInternalError() throws Exception {
        var random = new java.util.Random(7);
        for (String format : new String[] {"png", "jpeg"}) {
            var output = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(600, 60, BufferedImage.TYPE_INT_RGB), format, output);
            for (int i = 0; i < 200; i++) {
                byte[] damaged = output.toByteArray();
                for (int j = 0; j <= i % 4; j++) damaged[8 + random.nextInt(Math.min(damaged.length - 8, 700))] = (byte) random.nextInt(256);
                if (i % 5 == 0) damaged = java.util.Arrays.copyOf(damaged, 8 + random.nextInt(damaged.length - 8));
                try {
                    AccountDirectoryServiceImpl.resizeLogo(damaged, "image/" + format);
                } catch (FieldValidationException | IllegalArgumentException refused) {
                    // Both are answered with 400.
                } catch (RuntimeException other) {
                    throw new AssertionError(format + " no. " + i + ": " + other, other);
                }
            }
        }
    }
}
