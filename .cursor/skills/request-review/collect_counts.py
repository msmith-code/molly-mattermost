#!/usr/bin/env python3
"""Reads every count for a review summary straight from the run output in an artifacts folder.

Prints Markdown: one line per log with its counts, the ticket's own tests (matched by the name filter),
and every journey check with PASS or FAIL. Paste numbers from this output, never from memory.

Usage: collect_counts.py temp-docs/<TICKET ID>-artifacts [name filter regex matching the ticket's test names, for example 'Feature|feature_name']
"""
import os
import re
import sys

root = sys.argv[1]
name_filter = re.compile(sys.argv[2]) if len(sys.argv) > 2 else None


def read(name):
    return open(os.path.join(root, name), encoding='utf-8', errors='ignore').read()


def count(pattern, text):
    return len(re.findall(pattern, text, re.M))


print(f'# Counts from {os.path.abspath(root)}\n')
for name in sorted(os.listdir(root)):
    path = os.path.join(root, name)
    if not name.endswith('.log') or not os.path.isfile(path):
        continue
    text = read(name)
    if re.search(r'^(=== RUN|--- (PASS|FAIL|SKIP)|ok[ \t]|FAIL[ \t])', text, re.M):
        result = re.findall(r'^(ok|FAIL)[ \t]+(\S+)', text, re.M)
        print(f'- `{path}` (Go): top-level run {count(r"^=== RUN   Test[^/\n]*$", text)}, '
              f'passed {count(r"^--- PASS", text)}, failed {count(r"^--- FAIL", text)}, skipped {count(r"^--- SKIP", text)}; '
              f'subtests passed {count(r"^ +--- PASS", text)}, failed {count(r"^ +--- FAIL", text)}, skipped {count(r"^ +--- SKIP", text)}; '
              f'package result: {", ".join(" ".join(r) for r in result) or "none (not run with -v or no tests)"}')
        for status, test in re.findall(r'^--- (FAIL|SKIP): (\S+)', text, re.M):
            print(f'  - {status}: `{test}`')
        if name_filter:
            for status, test in re.findall(r'^--- (PASS|FAIL|SKIP): (\S+)', text, re.M):
                if name_filter.search(test):
                    print(f'  - ticket test {status}: `{test}`')
    elif re.search(r'^Tests:\s', text, re.M):
        print(f'- `{path}` (Jest): {re.findall(r"^Test Suites:.*$", text, re.M)[-1].strip()}; {re.findall(r"^Tests:.*$", text, re.M)[-1].strip()}')
        for test in re.findall(r'^\s*✕ (.+?)(?: \(\d+ ms\))?$', text, re.M):
            print(f'  - FAIL: {test}')
    elif re.search(r'\d+ (passed|failed|flaky|skipped) \(', text):
        print(f'- `{path}` (Playwright): {", ".join(re.findall(r"^\s*(\d+ (?:passed|failed|flaky|skipped)).*$", text, re.M))}')
        for mark, test in re.findall(r'^\s*([✓✘-])\s+\d+ (.+?)(?: \(\d+(?:\.\d+)?m?s\))?$', text, re.M):
            print(f'  - {"PASS" if mark == "✓" else "FAIL" if mark == "✘" else "SKIP"}: {test}')
    elif re.search(r'^=> (PASS|FAIL): ', text, re.M):
        checks = re.findall(r'^=> (PASS|FAIL): (.+?): expected', text, re.M)
        result = re.findall(r'^# Result: (.+)$', text, re.M)
        print(f'- `{path}` (journey): {len(checks)} checks, {sum(s == "PASS" for s, _ in checks)} passed, '
              f'{sum(s == "FAIL" for s, _ in checks)} failed; log result line: {result[-1] if result else "missing"}')
        for i, (status, label) in enumerate(checks, 1):
            print(f'  {i}. {status}: {label}')
    else:
        problems = re.findall(r'✖ (\d+) problems? \((\d+) errors?, (\d+) warnings?\)', text)
        issues = re.findall(r'^(\d+) issues?[\.:]', text, re.M)
        exits = re.findall(r'^(?:.*\s)?exit (\d+)', text, re.M)
        detail = []
        if problems:
            detail.append('ESLint ' + '; '.join(f'{p} problems ({e} errors, {w} warnings)' for p, e, w in problems))
        if issues:
            detail.append('golangci-lint issues: ' + ', '.join(issues))
        if exits:
            detail.append('exit codes: ' + ', '.join(exits))
        print(f'- `{path}`: {"; ".join(detail) or "no counts recognized; read it"}')
