#!/usr/bin/env bash
set -e

# Change directory to project root
cd "$(dirname "$0")/.."

# Detect local LAN IP address
LOCAL_IP=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{print $7}' || hostname -I 2>/dev/null | awk '{print $1}' || echo "127.0.0.1")

echo "========================================================"
echo " Tamil Digital Khata — Local Mobile & Web Development"
echo "========================================================"
echo "💻 PC / Localhost:    http://localhost:3000"
echo "📱 Mobile (Same WiFi): http://${LOCAL_IP}:3000"
echo "⚙️ Backend API:       http://${LOCAL_IP}:8000/docs"
echo "========================================================"
echo ""

# Trap CTRL+C and kill background processes
trap 'kill 0' SIGINT SIGTERM EXIT

# Start backend on 0.0.0.0
echo "Starting Backend API on 0.0.0.0:8000 ..."
.venv/bin/uvicorn app.main:app --reload --app-dir backend --host 0.0.0.0 --port 8000 &

# Start frontend on 0.0.0.0:3000
echo "Starting Frontend UI on 0.0.0.0:3000 ..."
(cd frontend && npm run dev) &

# Wait for both processes
wait
