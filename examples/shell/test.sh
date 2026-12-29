#!/usr/bin/env bash
set -euo pipefail

# Bug: should be "LC_ALL=C grep -qi".
has_title() { grep -qi '^title:'; }

printf 'TITLE: Hello\n' | has_title && echo 'ok: finds TITLE'
