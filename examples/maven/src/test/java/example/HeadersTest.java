package example;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class HeadersTest {
    @Test
    public void findsTitle() {
        assertEquals("Untitled", Headers.defaultFor("TITLE"));
    }

    @Test
    public void findsBody() {
        assertEquals("", Headers.defaultFor("BODY"));
    }
}
