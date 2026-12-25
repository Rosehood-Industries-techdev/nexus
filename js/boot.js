// Entry point. In the phone app, first bring back the data saved on the device, then start Nexus.
// In a browser this goes straight to the app.
import { isNative, restoreFromDevice } from './native.js';
import { STORAGE_KEY } from './store-key.js';

if (isNative) {
  document.documentElement.classList.add('native');
  await restoreFromDevice(STORAGE_KEY);
}
await import('./app.js');
