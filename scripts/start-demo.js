#!/usr/bin/env node
/**
 * NEXUS Live Demo Server Launcher
 * Launches Core API + Web PWA on port 3000 and outputs network access URLs.
 */
import os from 'node:os';
import { server } from '../apps/core-api/src/index.js';

const PORT = process.env.PORT || 3000;

function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

server.listen(PORT, '0.0.0.0', () => {
  const localIps = getLocalIpAddresses();
  console.log('===============================================================');
  console.log('  NEXUS — PERSONAL COMMAND CENTER (LIVE ENGINE)');
  console.log('===============================================================');
  console.log(`  Local Access:      http://localhost:${PORT}`);
  localIps.forEach(ip => {
    console.log(`  iPad / LAN Access: http://${ip}:${PORT}`);
  });
  console.log('---------------------------------------------------------------');
  console.log('  Kiosk Security PIN: 1337');
  console.log('  Stream Deck:        Interactive 3x4 Allowlisted Actions');
  console.log('  PWA Manifest:       http://localhost:' + PORT + '/manifest.webmanifest');
  console.log('  API Health Check:   http://localhost:' + PORT + '/api/v1/health');
  console.log('===============================================================');
  console.log('  Press Ctrl+C to stop demo server.\n');
});
