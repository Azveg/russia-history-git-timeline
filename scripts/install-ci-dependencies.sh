#!/usr/bin/env bash
set -euo pipefail

# Verify that every package in package-lock.json has a pinned registry tarball and SHA-512 integrity hash.
# CI must never mutate package-lock.json or fetch unpinned metadata on the fly.
npm run sync:lock-integrity -- --check
npm ci
npm audit --audit-level=high
