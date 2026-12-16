"""Benchmark the local diagnostics service. Never print host inspection data."""
from statistics import median
from time import perf_counter, sleep
from urllib.request import Request, urlopen


def sample(path, body=None):
    request = Request(
        f"http://127.0.0.1:8000/v1/center/{path}",
        headers={"X-Vyron": "1", "Content-Type": "text/plain"},
        data=body,
    )
    start = perf_counter()
    with urlopen(request, timeout=10) as response:
        response.read()
    return 1000 * (perf_counter() - start)


if __name__ == "__main__":
    for name in ("metrics", "cached metrics", "inspection", "source"):
        elapsed = []
        for _ in range(5):
            if name == "metrics":
                sleep(1.1)
            elapsed.append(
                sample(name.split()[-1], b"print(1)" if name == "source" else None)
            )
        print(f"{name}: median {median(elapsed):.2f} ms, max {max(elapsed):.2f} ms")
