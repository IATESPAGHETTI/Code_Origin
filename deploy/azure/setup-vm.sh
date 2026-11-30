#!/usr/bin/env bash
# One-time preparation of a new Ubuntu 24.04 VM. Then copy the code and the two .env files and run up.sh.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -qq
sudo apt-get install -y -qq docker.io docker-compose-v2 docker-buildx
sudo usermod -aG docker "$USER"
if [ ! -f /swapfile ]; then  # 8 GB of memory is enough to run, but image builds can spike past it
  sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap -q /swapfile && sudo swapon /swapfile
  echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
fi
# On Azure, large TLS packets from containers were dropped (pip downloads timed out) until the packet size was lowered.
echo '{ "mtu": 1400, "default-network-opts": { "bridge": { "com.docker.network.driver.mtu": "1400" } } }' | sudo tee /etc/docker/daemon.json >/dev/null
sudo systemctl restart docker
echo "ready: log out and in again so the docker group applies"
