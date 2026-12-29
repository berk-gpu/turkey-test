# Examples

Each folder is a tiny project whose tests **pass in English and fail in Turkish, on purpose**.
CI runs `turkey-test` on all of them and checks that it finds the bug, so these are also our end-to-end tests.

| Folder | The bug |
| --- | --- |
| [maven](maven), [gradle](gradle) | `toLowerCase()` builds a map key, so `"TITLE"` is not found |
| [dotnet](dotnet) | `double.Parse("1.5")` returns `15`; `ToUpper()` turns `title` into `TİTLE` |
| [node](node) | `localeCompare(..., { sensitivity: 'base' })` says `TITLE` and `title` differ |
| [shell](shell) | `grep -i title` does not find `TITLE` |
