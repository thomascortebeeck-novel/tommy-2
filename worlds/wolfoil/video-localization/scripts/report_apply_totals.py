"""Pull the numbers that say whether the new fit rule worked, out of an apply log.

The log is written by PowerShell's `*>` redirection, which is UTF-16LE -- read
as UTF-8 it looks like a file full of NULs and every pattern misses, which is
how a silent no-op reads as a clean run.  So the encoding is sniffed, not
assumed.

Reports per project-language: layers applied, overflow, and -- the one that
matters under R9.3 -- frame-clipped, which must be zero.

    python scripts/report_apply_totals.py <apply.log>
"""
import os
import re
import sys


def read_text(path):
    with open(path, "rb") as fh:
        raw = fh.read()
    for bom, enc in ((b"\xff\xfe", "utf-16-le"), (b"\xfe\xff", "utf-16-be"),
                     (b"\xef\xbb\xbf", "utf-8-sig")):
        if raw.startswith(bom):
            return raw.decode(enc, "replace")
    if len(raw) > 1 and raw[1] == 0:
        return raw.decode("utf-16-le", "replace")
    return raw.decode("utf-8", "replace")


def main():
    if len(sys.argv) < 2 or not os.path.exists(sys.argv[1]):
        sys.exit("usage: report_apply_totals.py <apply.log>")
    text = read_text(sys.argv[1])

    rows, totals, problems = [], {}, []
    for line in text.splitlines():
        s = line.strip()
        m = re.match(r"^(CH_\S+)\s+(NL|FR|ES|IT|DE|RU)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)", s)
        if m:
            rows.append(m.groups())
        if s.startswith("totals:"):
            for k, v in re.findall(r"([a-z\-_]+)=(\d+)", s):
                totals[k] = totals.get(k, 0) + int(v)
        if "PROBLEM" in s or "frame edge" in s:
            problems.append(s[:150])

    print("%-28s %-3s %8s %9s" % ("project", "lg", "applied", "overflow"))
    for proj, lang, applied, missed, overflow, _subst in rows:
        print("%-28s %-3s %8s %9s" % (proj[:28], lang, applied, overflow))

    if totals:
        print("\ntotals across the run:")
        for k in sorted(totals):
            print("   %-22s %d" % (k, totals[k]))
        fc = totals.get("frame-clipped", 0)
        print("\nframe-clipped = %d  %s" % (fc, "-- R9.3 clean" if fc == 0
                                            else "-- BLOCKING, these must be held"))
    if problems:
        print("\nproblem lines (%d):" % len(problems))
        for p in problems[:12]:
            print("   ", p)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
