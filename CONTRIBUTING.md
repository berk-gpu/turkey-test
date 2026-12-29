# Contributing

Thanks for helping. Issues in English or Turkish are both fine.

## Good places to start

- **Measure a language** that is missing from [docs/affected-languages.md](docs/affected-languages.md) and add it to `scripts/measure.sh`.
- **Report a false alarm** or a missed bug with the smallest code that shows it.
- **Tell us about a real bug** `turkey-test` found in your project.
- **Teach it another test cache**, see `CACHE_SIGNS` in `src/run.js`.

## Set up

You need Node.js 20 or newer. There is nothing to install.

```sh
npm test
node src/cli.js --help
```

## Adding a scan rule

1. Measure it first. A rule needs an output that differs between English and Turkish, not just a suspicion.
2. Add the rule to `src/rules.js`. `code` has comments and strings blanked out; `text` is the original.
3. Add one bad and one good example to `test/scan.test.js`.

## House rules

- No runtime dependencies.
- When unsure, report `inconclusive`. A check that did not run must never look green.
- One topic per pull request. If you used an AI assistant, please check its work and be ready to explain it.
