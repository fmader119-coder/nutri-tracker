const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Drizzle-Migrationen (*.sql) und SQLite-WebAssembly (Web: sql.js)
config.resolver.sourceExts.push('sql');
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

module.exports = config;
