# turkey-test

[![CI](https://github.com/berk-gpu/turkey-test/actions/workflows/ci.yml/badge.svg)](https://github.com/berk-gpu/turkey-test/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Find the bugs that only appear on Turkish computers.** [Türkçe](README.tr.md)

Turkish has two letters i: dotted `i / İ` and dotless `ı / I`. On a computer set to Turkish, many languages therefore turn `"TITLE"` into `"tıtle"`, and your header lookup, enum parser or login check breaks. It works on your machine and in CI, because both run in English.

`turkey-test` runs your existing tests twice, in US English and then in Turkish, and shows what differs. If something fails only in Turkish, it runs English once more to rule out flaky tests.

```console
$ npx github:berk-gpu/turkey-test run --report '**/surefire-reports/*.xml' -- mvn test
...
FAIL: 1 test fails only under the Turkish locale.
  - example.HeadersTest.findsTitle
      expected:<Untitled> but was:<null>
```

No dependencies, no changes to your code, no root access.

## GitHub Action

```yaml
- uses: berk-gpu/turkey-test@main
  with:
    run: mvn -B test
    report: '**/surefire-reports/*.xml'
```

Set up your language and dependencies first, as you would for a normal test job. Without `run`, the action only scans the code and adds warnings to the pull request.

| Input | Meaning | Default |
| --- | --- | --- |
| `run` | Test command; runs twice, and a third time to confirm a failure | |
| `report` | JUnit XML or `.trx` globs, one per line; names the exact tests | |
| `scan` | Static scan: `warn`, `fail` or `off` | `warn` |
| `paths`, `exclude` | What to scan, one per line | working directory |
| `numbers` | Also report decimal comma problems | `false` |
| `working-directory` | Where to run the command | repository root |

Outputs: `verdict` (`pass`, `fail`, `inconclusive`, `skipped`) and `findings`.

## Command line

Needs Node.js 20 or newer, whatever language your project is written in.

```sh
npx github:berk-gpu/turkey-test run -- npm test     # run the tests in both locales
npx github:berk-gpu/turkey-test scan src            # look for risky code
npx github:berk-gpu/turkey-test doctor              # what switches to Turkish on this machine?
```

| Test tool | Command |
| --- | --- |
| Maven | `run --report '**/surefire-reports/*.xml' -- mvn test` |
| Gradle | `run --report '**/test-results/**/*.xml' -- ./gradlew test --rerun` |
| .NET | `run --report '**/*.trx' -- dotnet test --logger trx` |
| pytest | `run --report report.xml -- pytest --junitxml report.xml` |
| Node.js | `run -- npm test` |
| Shell | `run -- ./test.sh` |

Exit codes: `0` nothing found, `1` problems found, `2` could not tell.

## Which languages are affected?

Measured, not assumed. Run [`scripts/measure.sh`](scripts/measure.sh) to check for yourself.

| | What goes wrong in Turkish | Safe version |
| --- | --- | --- |
| Java, Scala, Groovy | `"TITLE".toLowerCase()` is `"tıtle"` | `toLowerCase(Locale.ROOT)` |
| Kotlin | the deprecated `toLowerCase()`, `capitalize()` | `lowercase()` |
| C# / .NET | `ToLower()`, `RegexOptions.IgnoreCase`; `double.Parse("1.5")` is `15` | `ToLowerInvariant()`, `CultureInvariant`, `InvariantCulture` |
| JavaScript | `a.localeCompare(b, undefined, { sensitivity: 'base' })` finds `TITLE` and `title` different | pass `'en'` |
| Shell | `grep -i title` misses `TITLE`; `${x,,}`; `printf %.1f 1.5` prints `1,0` | `LC_ALL=C` |
| C (glibc) | `strcasecmp("TITLE", "title")` is not `0` after `setlocale(LC_ALL, "")` | compare ASCII yourself |

Plain `toLowerCase()` in JavaScript, `lower()` in Python and `downcase` in Ruby are **not** affected. More in [docs/affected-languages.md](docs/affected-languages.md).

## A green result means it really ran

A locale test can easily pass without testing anything, so `turkey-test` reports `INCONCLUSIVE` and fails the job when it cannot be sure:

- **Missing locale.** Most Linux machines have no Turkish locale, and programs quietly fall back to English. `turkey-test` builds one in a temporary folder and asks each runtime whether it really switched.
- **Cached tests.** Gradle, Go, Turborepo and Nx skip tests whose code did not change, and do not notice that the language did. Cached results are detected.
- **Tests that already fail.** Tests that fail in both languages are listed separately and never blamed on Turkish.

## Limits

- Linux is the main target. On Windows only Java can be switched. Alpine Linux (musl) has no Turkish locale for shell tools and C.
- It can only find what your tests exercise. The scan helps with the rest, but it works on text, not types: some findings are harmless, and it can miss code.

To silence a harmless finding, put `turkey-test-ignore` in a comment on the same line or the line above.

## Related tools

If you only use one language, these go deeper: [forbidden-apis](https://github.com/policeman-tools/forbidden-apis) and [Error Prone](https://errorprone.info/bugpattern/StringCaseLocaleUsage) for Java, [CA1304](https://learn.microsoft.com/dotnet/fundamentals/code-analysis/quality-rules/ca1304) and [TurkishI.Analyzers](https://github.com/Anilduz/TurkishI.Analyzers) for .NET. They read code; `turkey-test` also runs it.

## Contributing

Help is welcome, especially new languages and bugs you met in real projects. See [CONTRIBUTING.md](CONTRIBUTING.md).

MIT licensed.
