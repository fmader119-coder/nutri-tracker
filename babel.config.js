module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Drizzle-Migrationen (*.sql) als String in das Bundle einbetten
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
