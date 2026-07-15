#!/bin/bash
echo "======================================"
echo " Termux Installer for API Broker"
echo "======================================"

echo "[1/4] Updating Termux packages..."
pkg update -y && pkg upgrade -y

echo "[2/4] Installing Repositories, Node.js and Chromium..."
pkg install tur-repo x11-repo -y
pkg update -y
pkg install nodejs chromium -y

echo "[3/4] Installing project dependencies..."
# We set this just in case they decide to install puppeteer later, though we use puppeteer-core
export PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
export PUPPETEER_EXECUTABLE_PATH=/data/data/com.termux/files/usr/bin/chromium-browser
npm install

echo "[4/4] Setup complete!"
echo "You can now run the server using:"
echo "  npm start"
echo ""
echo "To access it from another device on your WiFi, find your IP using 'ifconfig'"
echo "and go to http://YOUR_IP:4001"
echo "======================================"
