/**
 * Camera barcode scanning using ZXing for JS (vendor/zxing-browser.min.js,
 * loaded as a classic script so it is cached for offline use).
 * Works in iPhone Safari, where the built-in BarcodeDetector API is missing.
 * The camera needs the app to be served over HTTPS (or localhost).
 */

let controls = null;
let pendingReject = null;

export function scannerAvailable() {
  return !!(window.ZXingBrowser && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

/**
 * Start scanning into a <video> element. Resolves with the barcode text
 * the first time one is read; rejects if the camera cannot be opened.
 */
export function scanOnce(videoEl) {
  return new Promise(async (resolve, reject) => {
    pendingReject = reject;
    try {
      const Z = window.ZXingBrowser;
      const reader = new Z.BrowserMultiFormatReader(undefined, {
        delayBetweenScanAttempts: 150,
        delayBetweenScanSuccess: 500
      });
      controls = await reader.decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        videoEl,
        (result) => {
          if (result) {
            pendingReject = null;
            stopScanning();
            if (navigator.vibrate) navigator.vibrate(60);
            resolve(result.getText());
          }
          // Errors between frames ("no barcode in view") are normal; keep scanning.
        }
      );
    } catch (err) {
      stopScanning();
      reject(err);
    }
  });
}

/** Stop the camera. With cancel = true, a scan in progress rejects with 'cancelled'. */
export function stopScanning(cancel = false) {
  try { if (controls) controls.stop(); } catch { /* already stopped */ }
  controls = null;
  if (cancel && pendingReject) pendingReject(new Error('cancelled'));
  pendingReject = null;
}

/** Human message for a camera failure. */
export function cameraErrorMessage(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError') return 'Camera permission was refused. Allow camera access for this site in Settings › Safari › Camera, or type the barcode number instead.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found. Type the barcode number instead.';
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return 'The camera only works when the app is opened over https://. Type the barcode number instead.';
  return 'The camera could not be started. Type the barcode number instead.';
}
