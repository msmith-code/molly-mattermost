#!/usr/bin/env python3
"""Check that every leaf Go subtest in `go test -v` output failed on a testify assertion.

Usage: check_go_failures.py /tmp/run-model.txt [/tmp/run-app.txt ...]
Exits 1 if any leaf test passed, failed without a testify "Test:" line, or a panic occurred.
"""
import re
import sys

ok = True
for path in sys.argv[1:]:
    text = open(path, encoding='utf-8', errors='replace').read()
    results = re.findall(r'^\s*--- (PASS|FAIL): (\S+)', text, re.M)
    names = [n for _, n in results]
    leaves = [(s, n) for s, n in results if not any(o.startswith(n + '/') for o in names)]
    asserted = set(re.findall(r'^\s+Test:\s+(\S+)', text, re.M))
    passed = [n for s, n in leaves if s == 'PASS']
    no_assert = [n for s, n in leaves if s == 'FAIL' and n not in asserted]
    panics = len(re.findall(r'^panic:', text, re.M))
    build = 'build failed' in text or re.search(r'^# \S+\n.*\.go:\d+', text, re.M)
    print(f'{path}: {len(leaves)} leaf tests, {len(leaves) - len(passed)} failed, '
          f'{len(leaves) - len(passed) - len(no_assert)} on a testify assertion, panics={panics}')
    for n in passed:
        print(f'  PASSED: {n}')
    for n in no_assert:
        print(f'  FAILED WITHOUT ASSERTION: {n}')
    if build:
        print('  BUILD FAILED')
    if passed or no_assert or panics or build or not leaves:
        ok = False
sys.exit(0 if ok else 1)
