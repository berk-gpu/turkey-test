package example;

import java.util.Map;

public class Headers {
    private static final Map<String, String> DEFAULTS = Map.of("title", "Untitled", "body", "");

    public static String defaultFor(String name) {
        return DEFAULTS.get(name.toLowerCase()); // Bug: should be toLowerCase(Locale.ROOT)
    }
}
