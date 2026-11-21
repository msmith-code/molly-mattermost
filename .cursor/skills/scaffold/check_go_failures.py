#!/usr/bin/env python3
"""Check that every leaf Go subtest in `go test -v` output failed on a testify assertion.

Usage: check_go_failures.py /tmp/run-model.txt [/tmp/run-app.txt ...]
       [--allow-passed-file NAMES.txt]

NAMES.txt lists leaf subtest names (one per line) that may PASS because step 6 proved
they fail under a bug variant (later rounds or environment-dependent tests).

Exits 1 if any other leaf test passed, failed without a testify "Test:" line, or a panic occurred.
"""
import re
import sys

paths = []
allowed_passed = set()
args = sys.argv[1:]
i = 0
while i < len(args):
    if args[i] == '--allow-passed-file' and i + 1 < len(args):
        with open(args[i + 1], encoding='utf-8') as f:
            allowed_passed.update(line.strip() for line in f if line.strip())
        i += 2
    else:
        paths.append(args[i])
        i += 1

ok = True
for path in paths:
    text = open(path, encoding='utf-8', errors='replace').read()
    results = re.findall(r'^\s*--- (PASS|FAIL): (\S+)', text, re.M)
    names = [n for _, n in results]
    leaves = [(s, n) for s, n in results if not any(o.startswith(n + '/') for o in names)]
    asserted = set(re.findall(r'^\s+Test:\s+(\S+)', text, re.M))
    passed = [n for s, n in leaves if s == 'PASS']
    unexpected_passed = [n for n in passed if n not in allowed_passed]
    allowed_pass = [n for n in passed if n in allowed_passed]
    no_assert = [n for s, n in leaves if s == 'FAIL' and n not in asserted]
    panics = len(re.findall(r'^panic:', text, re.M))
    build = 'build failed' in text or re.search(r'^# \S+\n.*\.go:\d+', text, re.M)
    print(f'{path}: {len(leaves)} leaf tests, {len(leaves) - len(unexpected_passed) - len(allowed_pass)} failed, '
          f'{len(leaves) - len(unexpected_passed) - len(allowed_pass) - len(no_assert)} on a testify assertion, panics={panics}')
    for n in allowed_pass:
        print(f'  PASSED (allowed): {n}')
    for n in unexpected_passed:
        print(f'  PASSED: {n}')
    for n in no_assert:
        print(f'  FAILED WITHOUT ASSERTION: {n}')
    if build:
        print('  BUILD FAILED')
    if unexpected_passed or no_assert or panics or build or not leaves:
        ok = False
sys.exit(0 if ok else 1)
