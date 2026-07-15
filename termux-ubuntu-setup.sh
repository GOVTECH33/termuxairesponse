#!/bin/bash
echo "================================================="
echo " Termux Ubuntu PRoot Installer for Scraper"
echo "================================================="

echo "[1/3] Installing PRoot and Ubuntu..."
pkg update -y
pkg install proot-distro -y
proot-distro install ubuntu

echo "[2/3] Creating Ubuntu setup and launch script..."
cat << 'EOF' > start_ubuntu_server.sh
#!/bin/bash
echo "Inside Ubuntu: Updating packages and installing NodeJS + Chromium..."
apt update -y
# Install software-properties-common for apt-add-repository if needed, but standard repo usually has node and chromium
apt install -y curl
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs chromium-browser

echo "Installing project dependencies..."
export PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
export PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
npm install

echo "Starting Server..."
npm start
EOF
chmod +x start_ubuntu_server.sh

echo "[3/3] Launching Ubuntu Environment..."
echo "This will take a few minutes the first time to install Chromium..."
proot-distro login ubuntu --bind "$PWD:/root/app" -- bash -c "cd /root/app && ./start_ubuntu_server.sh"
