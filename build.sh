#!/usr/bin/env bash
set -o errexit
set -o pipefail
set -o nounset

echo "==> Installing frontend dependencies..."
npm --prefix frontend install

echo "==> Building React + Vite frontend..."
npm --prefix frontend run build

echo "==> Installing Python backend dependencies..."
python -m pip install --upgrade pip
pip install -r requirements.txt

echo "==> Build completed successfully."
