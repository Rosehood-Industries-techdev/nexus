// A statement shared to Nexus from another app, such as the bank's. In a browser everything here does nothing.
import { isNative, capacitor } from './native.js';
import { whenUnlocked } from './lock.js';
import { toast } from './ui.js';
import { openStatement } from './pages/statements.js';

const Shared = isNative ? capacitor.registerPlugin('SharedFile') : null;

async function look(go) {
  try {
    const { waiting } = await Shared.check();
    if (!waiting) return;
    // Coming back can lock Nexus a moment later, so give it that moment and then wait for the PIN.
    await new Promise(done => setTimeout(done, 400));
    await whenUnlocked();
    const { name, data } = await Shared.take();
    if (!data) return;
    go('statements');
    await openStatement(name, Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
  } catch (error) {
    toast(error.message || 'Nexus could not open that file.', { timeout: 7000 });
  }
}

export function startShared(go) {
  if (!isNative) return;
  Shared.addListener('shared', () => look(go));
  look(go);
}
