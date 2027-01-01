const fs = require('fs');

// Adds Google's file for phone alerts to app.json. It is kept out of GitHub: EAS builds read it
// from the GOOGLE_SERVICES_JSON file variable, and local builds from this folder.
module.exports = ({ config }) => {
  const local = './google-services.json';
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(`${__dirname}/google-services.json`) ? local : undefined);
  return googleServicesFile ? { ...config, android: { ...config.android, googleServicesFile } } : config;
};
