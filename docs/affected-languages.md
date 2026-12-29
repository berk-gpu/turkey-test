# Affected languages

Output of [`scripts/measure.sh`](../scripts/measure.sh) on Ubuntu 24.04 (glibc 2.39, Java 21, Node.js 22, Python 3.13, PHP 8.3, Ruby 3.3) with `LC_ALL=tr_TR.UTF-8`.
.NET 8 was measured with a small console program.

## Letter case

| Expression | English | Turkish |
| --- | --- | --- |
| Java `"TITLE".toLowerCase()` | `title` | `tıtle` |
| Java `"title".toUpperCase()`, `String.format("%S", "title")` | `TITLE` | `TİTLE` |
| Java `"TITLE".equalsIgnoreCase("title")` | `true` | `true` |
| .NET `"TITLE".ToLower()`, `char.ToLower('I')` | `title`, `i` | `tıtle`, `ı` |
| .NET `"TITLE".Equals("title", StringComparison.CurrentCultureIgnoreCase)` | `True` | `False` |
| .NET `Regex.IsMatch("TITLE", "^title$", RegexOptions.IgnoreCase)` | `True` | `False` |
| .NET the same with `RegexOptions.CultureInvariant` | `True` | `True` |
| Node.js `"TITLE".toLowerCase()`, `/title/i` | not affected | not affected |
| Node.js `"TITLE".toLocaleLowerCase()` | `title` | `title` (V8 ignores the default locale here) |
| Node.js `"TITLE".toLocaleLowerCase([])` | `title` | `tıtle` |
| Node.js `"TITLE".localeCompare("title", undefined, { sensitivity: "base" })` | `0` | `-1` |
| bash `${x,,}`, `declare -l`, zsh `${(L)x}` | `title` | `tıtle` |
| `tr '[:upper:]' '[:lower:]'` (GNU) | `title` | `tItle` |
| `grep -i title`, bash `nocasematch` on `TITLE` | match | **no match** |
| awk `tolower("TITLE")` | `title` | `tıtle` (gawk), `tItle` (mawk) |
| C `tolower('I')` | `i` | `I` |
| C `strcasecmp("TITLE", "title")` | `0` | not `0` |
| Python `"TITLE".lower()` | not affected | not affected |
| PHP 8.2+ `strtolower`, `strcasecmp` | not affected | not affected |
| Ruby `"TITLE".downcase` | not affected | not affected |

C, Python and PHP programs only follow the system locale after they call `setlocale(LC_ALL, "")`.

## Decimal comma

| Expression | English | Turkish |
| --- | --- | --- |
| .NET `double.Parse("1.5")` | `1.5` | `15`, without an error |
| .NET `1.5.ToString()`, `$"{1.5}"` | `1.5` | `1,5` |
| Java `String.format("%.1f", 1.5)` | `1.5` | `1,5` |
| Node.js `(1.5).toLocaleString()` | `1.5` | `1,5` |
| bash `printf %.1f 1.5` | `1.5` | error, prints `1,0` |
| C `printf("%.1f", 1.5)` | `1.5` | `1,5` |

The decimal comma is not only Turkish: German, French, Spanish and many other locales have it too.

## Not measured yet

Swift, Dart, R, Lua, Perl modules, databases (`lower()` in PostgreSQL follows the database locale), F# and VB.NET.
A measurement for any of these is a very welcome pull request.
