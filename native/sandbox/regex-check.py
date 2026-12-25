#!/usr/bin/env python3
"""Android matches with ICU, not the JVM's engine the other checks run on (Decision 912). Every pattern of the native app is
compiled with ICU. Needs python3-icu. Run: python3 native/sandbox/regex-check.py"""
import pathlib, re, sys
import icu

src = pathlib.Path(__file__).resolve().parent.parent / 'app/src/main/java'
STRING = r'"(?:[^"\\\n]|\\.)*"'


def text(literal, consts):
    body = re.sub(r'\\(.)', lambda m: {'n': '\n', 't': '\t'}.get(m.group(1), m.group(1)), literal[1:-1])
    return re.sub(r'\$\{?(\w+)\}?', lambda m: consts.get(m.group(1), m.group(0)), body)


failed = count = 0
for path in sorted(src.rglob('*.kt')):
    code = path.read_text()
    consts = {}
    for name, literal in re.findall(r'const val (\w+) = (' + STRING + ')', code):
        consts[name] = text(literal, consts)
    literals = re.findall(r'Regex\(\s*(' + STRING + ')', code)
    for block in re.findall(r'listOf\(\s*((?:' + STRING + r',\s*)+)\)\.map \{ Regex\(', code):
        literals += re.findall(STRING, block)
    for literal in literals:
        pattern = text(literal, consts)
        count += 1
        try:
            icu.RegexPattern.compile(pattern)
        except Exception as error:
            failed += 1
            print(f'FAIL {path.name}: {pattern!r}: {error.args[0]}')
    if 'Regex(' in code and '[:' in code:
        failed += 1
        print(f'FAIL {path.name}: "[:" in a pattern; put ":" last in the set')
print(f'{count} patterns, {failed} failed')
sys.exit(1 if failed else 0)
