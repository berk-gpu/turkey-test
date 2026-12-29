import assert from 'node:assert/strict';
import { test } from 'node:test';

// Bug: undefined means "the locale of this computer". Pass 'en' instead.
const sameWord = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0;

test('search ignores case', () => assert.ok(sameWord('TITLE', 'title')));
test('search tells words apart', () => assert.ok(!sameWord('title', 'table')));
