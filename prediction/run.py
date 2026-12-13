#!/usr/bin/env python
"""Run the MatchRoom offline prediction evaluation.

From the outer workspace:

    python prediction/run.py --rebuild

The script reads the local SQL handoff in streaming mode, writes only under
prediction/, and never modifies the source dump.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

PREDICTION_DIR = Path(__file__).resolve().parent
if str(PREDICTION_DIR) not in sys.path:
    sys.path.insert(0, str(PREDICTION_DIR))

from matchroom_prediction.pipeline import run  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", help="path to nb3clean_handoff.sql")
    parser.add_argument(
        "--rebuild",
        action="store_true",
        help="ignore the audit/cache and re-read the source SQL",
    )
    parser.add_argument(
        "--epochs",
        type=int,
        default=700,
        help="maximum full-batch epochs per logistic candidate (default 700)",
    )
    parser.add_argument(
        "--audit-only",
        action="store_true",
        help="write source-audit.json and stop before model fitting",
    )
    args = parser.parse_args()
    run(
        source=args.source,
        rebuild=args.rebuild,
        epochs=args.epochs,
        audit_only=args.audit_only,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
