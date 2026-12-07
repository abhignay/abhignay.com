"""Copy a hopper flight log, keeping only the columns the build log graphs use.

Usage (Windows):  py tools\\trim_flight.py FLT33.CSV docs\\assets\\flights\\ift-2.csv
Usage (Linux):    python3 tools/trim_flight.py FLT33.CSV docs/assets/flights/ift-2.csv

Keeping only these columns makes the files smaller and keeps things like GNSS
latitude/longitude off the public website.
"""
import csv
import sys

COLUMNS = [
    "On Time", "Flight Time", "State",
    "Ori_X_degree", "Ori_Y_degree", "Ori_Z_degree",
    "LiDAR_Alt_m", "LiDAR_Vel_ms",
    "Upper_ESC_Throttle_%", "Lower_ESC_Throttle_%",
    "Pos_ServoX+", "Pos_ServoX-", "Pos_ServoY+", "Pos_ServoY-",
]

if len(sys.argv) != 3:
    sys.exit(__doc__)
src, dst = sys.argv[1], sys.argv[2]
with open(src, newline="") as f:
    rows = list(csv.DictReader(f))
missing = [c for c in COLUMNS if c not in rows[0]]
if missing:
    sys.exit(f"{src} has no column(s): {', '.join(missing)}")
with open(dst, "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(COLUMNS)
    for r in rows:
        w.writerow([r[c].strip() for c in COLUMNS])
print(f"Wrote {len(rows)} rows to {dst}")
