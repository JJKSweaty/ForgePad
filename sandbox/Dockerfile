FROM debian:trixie-slim
LABEL dev.bitready.toolchain="trixie-asan-v1"
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc g++ clang libclang-rt-19-dev libc6-dev libstdc++-14-dev \
    && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /work /src /build /program
USER 65534:65534
# Legacy x86-64 ASan allocators overlapped high-entropy PIE placements (LLVM D148280).
# Force that collision only in this trusted build probe, never in a submission.
RUN set -eu; \
    if [ "$(dpkg --print-architecture)" = amd64 ]; then \
        probe="$(mktemp -d)"; \
        for cc in gcc clang; do \
            echo 'int main(void) { return 0; }' | \
                "$cc" -x c -std=c11 -O1 -g -fsanitize=address,undefined -fno-omit-frame-pointer \
                -Wl,-Ttext-segment=0x620000000000 -o "$probe/check" -; \
            ASAN_OPTIONS=detect_leaks=0:abort_on_error=1 "$probe/check"; \
        done; \
        rm "$probe/check"; rmdir "$probe"; \
    fi
WORKDIR /work
CMD ["/usr/bin/gcc", "--version"]
