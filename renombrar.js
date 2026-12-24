// Ejecutar una vez desde la carpeta del proyecto: node renombrar.js
const fs = require('fs');
const leer = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const guardar = (f, j) => fs.writeFileSync(f, JSON.stringify(j, null, 2) + '\n');

const app = leer('app.json');
const e = app.expo;
if (e.slug !== 'tokenator' && e.extra?.eas) delete e.extra.eas; // proyecto EAS antiguo
e.name = 'Tokenator';
e.slug = 'tokenator';
e.icon = './assets/icon.png';
e.userInterfaceStyle = 'dark';
e.backgroundColor = '#000000';
e.ios = { ...e.ios, bundleIdentifier: 'com.arahejidev.tokenator' };
e.android = {
  ...e.android,
  package: 'com.arahejidev.tokenator',
  adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#000000' },
};
e.web = { ...e.web, favicon: './assets/favicon.png' };
delete e.splash;
e.plugins = (e.plugins || []).filter(p => (Array.isArray(p) ? p[0] : p) !== 'expo-splash-screen');
e.plugins.push(['expo-splash-screen', { image: './assets/splash-icon.png', backgroundColor: '#000000', imageWidth: 260 }]);
guardar('app.json', app);

const pkg = leer('package.json');
pkg.name = 'tokenator';
guardar('package.json', pkg);
console.log('Listo: ahora es Tokenator');
