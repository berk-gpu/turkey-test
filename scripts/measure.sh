#!/usr/bin/env bash
# Prints what each installed language really does under US English and Turkish.
# Every claim in docs/affected-languages.md comes from this script.
set -uo pipefail

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for l in tr_TR en_US; do localedef -i "$l" -f UTF-8 "$work/$l.UTF-8" 2>/dev/null; done
export LOCPATH="$work:/usr/lib/locale" LANGUAGE=en
java_options=${JAVA_TOOL_OPTIONS:-}

have() { command -v "$1" >/dev/null; }

cat > "$work/T.java" <<'JAVA'
public class T {
    public static void main(String[] a) {
        System.out.printf("Java        lower=%s upper=%s %%S=%S equalsIgnoreCase=%s 1.5=%.1f%n", "TITLE".toLowerCase(), "title".toUpperCase(), "title", "TITLE".equalsIgnoreCase("title"), 1.5);
    }
}
JAVA
cat > "$work/t.c" <<'C'
#include <ctype.h>
#include <locale.h>
#include <stdio.h>
#include <strings.h>
int main(void) {
    setlocale(LC_ALL, "");
    printf("C (glibc)   tolower(I)=%c strcasecmp equal=%s 1.5=%.1f\n", tolower('I'), strcasecmp("TITLE", "title") ? "no" : "yes", 1.5);
}
C
have cc && cc -o "$work/t" "$work/t.c"

for l in en_US tr_TR; do
  export LC_ALL="$l.UTF-8" LANG="$l.UTF-8"
  export JAVA_TOOL_OPTIONS="$java_options -Duser.language=${l%_*} -Duser.country=${l#*_} -Dstdout.encoding=UTF-8"
  echo "== $l"
  bash -c 'x=TITLE; y=title; printf "bash        lower=%s upper=%s printf %%.1f 1.5=%s\n" "${x,,}" "${y^^}" "$(printf %.1f 1.5 2>/dev/null)"'
  echo "tr          lower=$(echo TITLE | tr '[:upper:]' '[:lower:]')"
  echo "grep -i     matches=$(echo TITLE | grep -ci title)"
  echo "awk         lower=$(echo TITLE | awk '{print tolower($0)}')"
  [ -x "$work/t" ] && "$work/t"
  have java && java "$work/T.java" 2>/dev/null
  have node && node -e '
    const base = { sensitivity: "base" };
    console.log("Node.js     toLowerCase=" + "TITLE".toLowerCase(), "toLocaleLowerCase()=" + "TITLE".toLocaleLowerCase(),
      "localeCompare base equal=" + ("TITLE".localeCompare("title", undefined, base) === 0), "1.5=" + (1.5).toLocaleString());'
  have python3 && python3 -c 'import locale; locale.setlocale(locale.LC_ALL, ""); print("Python      lower=" + "TITLE".lower(), "locale.str(1.5)=" + locale.str(1.5))'
  have php && php -r 'setlocale(LC_ALL, ""); echo "PHP ", PHP_VERSION, "   lower=", strtolower("TITLE"), " strcasecmp equal=", strcasecmp("TITLE", "title") ? "no" : "yes", " sprintf=", sprintf("%.1f", 1.5), "\n";'
  have ruby && ruby -e 'puts "Ruby        lower=" + "TITLE".downcase'
done
