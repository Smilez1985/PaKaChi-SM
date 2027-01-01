#!/usr/bin/env python3
"""Hold an OS-managed, crash-released exclusive lock for PaKaChi inventory refresh."""
import os
import sys


def main():
    path = os.path.abspath(sys.argv[1])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a+b") as handle:
        if os.name == "nt":
            import msvcrt
            handle.seek(0, os.SEEK_END)
            if handle.tell() == 0:
                handle.write(b"\\0")
                handle.flush()
            handle.seek(0)
            try:
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                print("BUSY", flush=True)
                return 73
            unlock = lambda: (handle.seek(0), msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1))
        else:
            import fcntl
            try:
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print("BUSY", flush=True)
                return 73
            unlock = lambda: fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        print("LOCKED", flush=True)
        try:
            sys.stdin.buffer.read(1)
        finally:
            unlock()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print("ERROR:" + str(error), flush=True)
        raise SystemExit(1)
