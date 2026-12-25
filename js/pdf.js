// Reads the text of a PDF and where it sits on the page, using Mozilla's PDF.js. All on this device.
// PDF.js is large, so it is only loaded when a PDF is chosen.

export const isPdf = buffer => String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength))).includes('%PDF-');

/**
 * Resolves to a list of pages, each a list of { s, x, y, w, h } with y going down the page.
 * `askPassword(wrong)` resolves to the password, or null to stop, in which case this resolves to null.
 */
export async function readPdf(buffer, askPassword) {
  const pdfjs = await import('./vendor/pdf.js');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.js', import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), disableFontFace: true, useSystemFonts: false, useWorkerFetch: false, useWasm: false, verbosity: 0 });
  let stopped = false;
  task.onPassword = async (answer, reason) => {
    const password = await askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    if (password !== null) { answer(password); return; }
    stopped = true;
    task.destroy();
  };
  try {
    const doc = await task.promise;
    if (doc.numPages > 200) throw new Error('This PDF is too long to be a statement.');
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push(items.filter(i => i.str?.trim()).map(i => {
        const [a, b, , , x, y] = pdfjs.Util.transform(view.transform, i.transform);
        return { s: i.str, x, y, w: i.width, h: i.height || Math.hypot(a, b), font: i.fontName, upright: a > 0 && Math.abs(b) < a / 10 };
      }).filter(i => i.upright));
    }
    if (!pages.some(p => p.length)) throw new Error('This PDF holds pictures of pages instead of text, so Nexus cannot read it. Download it from your bank again, or use a CSV file.');
    return pages;
  } catch (error) {
    if (stopped) return null;
    if (error?.name === 'InvalidPDFException') throw new Error('This PDF is damaged. Try downloading it again.');
    throw error;
  } finally {
    task.destroy();
  }
}
