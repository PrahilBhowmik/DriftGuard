"""Provision a private database password for a fresh DriftGuard stack."""
from pathlib import Path
import os
import secrets


def initialize(path):
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return False
    with os.fdopen(fd, "w", encoding="ascii") as config:
        config.write(f"DRIFTGUARD_DB_PASSWORD={secrets.token_hex(32)}\n")
    return True


if __name__ == "__main__":
    created = initialize(Path(__file__).resolve().with_name(".env"))
    print("Created local .env" if created else "Using existing .env")
