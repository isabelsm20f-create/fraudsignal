"""Step 99 — Delete temporary raw downloads after a successful validation run.

Only files inside data_raw/ are removed. The published Parquet files in data/ are kept.
run_all.sh calls this only when 90_validate.py exits without failures.
"""
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import RAW  # noqa: E402


def main():
    if not RAW.exists():
        print("Nothing to clean.")
        return
    freed = sum(f.stat().st_size for f in RAW.rglob("*") if f.is_file())
    for child in RAW.iterdir():
        shutil.rmtree(child) if child.is_dir() else child.unlink()
    print(f"Deleted temporary raw data in {RAW} ({freed/1e6:.0f} MB freed).")


if __name__ == "__main__":
    main()
