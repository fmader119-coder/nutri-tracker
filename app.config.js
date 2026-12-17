/**
 * Ergänzt app.json um Werte aus Umgebungsvariablen.
 * EXPO_BASE_URL: Unterpfad der Web-App, z. B. "/nutri-tracker" für GitHub Pages.
 */
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}),
  },
});
