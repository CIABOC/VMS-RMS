import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, Field } from './ui.jsx';
import { fmtDate } from '../utils/format.js';
import { parseIdText, splitNameAddress } from '../utils/idParse.js';

const SCAN_EVERY_MS = 250;
const NATIVE_FORMATS = ['pdf417', 'qr_code', 'code_128', 'code_39', 'data_matrix', 'aztec'];

/**
 * Camera ID scanner. Reads the barcode on an identity card (NIC, driving licence, ...) and
 * optionally captures a photo of the card to store as the visitor's identity scan.
 *
 * onResult receives { idType, idNumber, fullName, nic, raw, photo } where photo is a JPEG File or null.
 * The receptionist always confirms (and can correct) the values before they are used.
 */
export default function IdScanner({ open, onClose, onResult, title = 'Scan identity document', photoRequired = false, confirmLabel = 'Use these details' }) {
  return (
    <Dialog open={open} title={title} onClose={onClose} className="wide">
      {open && <ScannerPanel onClose={onClose} onResult={onResult} photoRequired={photoRequired} confirmLabel={confirmLabel} />}
    </Dialog>
  );
}

function ScannerPanel({ onClose, onResult, photoRequired, confirmLabel }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const [scanMode, setScanMode] = useState('handheld');
  const [scannerText, setScannerText] = useState('');
  const [cameras, setCameras] = useState([]);
  const [deviceId, setDeviceId] = useState('');       // camera shown in the picker
  const [requestedId, setRequestedId] = useState(''); // camera the receptionist chose ('' = default)
  const [camError, setCamError] = useState('');
  const [ready, setReady] = useState(false);
  const [scanning, setScanning] = useState(true);
  const [details, setDetails] = useState(null);
  const [photo, setPhoto] = useState(null); // { file, url }

  // ---- camera start / stop
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setCamError('');

    if (scanMode !== 'camera') return undefined;

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCamError('The camera can only be used when the system is opened over HTTPS (or on localhost). Ask the administrator to enable HTTPS.');
      return undefined;
    }

    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: requestedId
        ? { deviceId: { exact: requestedId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    }).then(async (stream) => {
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play().catch(() => {});
      setReady(true);
      // Labels are only available once permission has been granted.
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!cancelled) {
        setCameras(devices.filter((d) => d.kind === 'videoinput'));
        setDeviceId(stream.getVideoTracks()[0]?.getSettings().deviceId || requestedId);
      }
    }).catch((e) => {
      if (cancelled) return;
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
        setCamError('Camera access was blocked. Click the camera icon in the browser address bar, allow the camera for this site, then try again.');
      } else if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') {
        setCamError('No camera was found. Connect a camera or document scanner camera and try again.');
      } else if (e.name === 'NotReadableError') {
        setCamError('The camera is being used by another application. Close it and try again.');
      } else {
        setCamError(`The camera could not be started (${e.message || e.name}).`);
      }
    });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [requestedId, scanMode]);

  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  // ---- barcode decoding loop
  const handleDecoded = useCallback((text) => {
    setDetails(parseIdText(text));
    setScanning(false);
  }, []);

  useEffect(() => {
    if (scanMode !== 'camera' || !ready || !scanning) return undefined;
    let busy = false;
    let native = null;
    let zxing = null;

    const setup = async () => {
      if ('BarcodeDetector' in window) {
        try {
          const supported = await window.BarcodeDetector.getSupportedFormats();
          const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
          if (formats.includes('pdf417')) native = new window.BarcodeDetector({ formats });
        } catch { /* fall back to zxing */ }
      }
      if (!native) {
        // Loaded on demand so the decoder is not part of the main bundle.
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'), import('@zxing/library'),
        ]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.PDF_417, BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39, BarcodeFormat.DATA_MATRIX, BarcodeFormat.AZTEC,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        zxing = new BrowserMultiFormatReader(hints);
      }
    };
    const ready$ = setup();

    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (busy || !video || video.readyState < 2) return;
      busy = true;
      try {
        await ready$;
        let text = null;
        if (native) {
          const found = await native.detect(video);
          text = found.find((b) => b.rawValue)?.rawValue || null;
        } else {
          const canvas = canvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0);
          try { text = zxing.decodeFromCanvas(canvas).getText(); } catch { /* nothing in this frame */ }
        }
        if (text) handleDecoded(text);
      } catch { /* ignore a failed frame */ } finally {
        busy = false;
      }
    }, SCAN_EVERY_MS);

    return () => clearInterval(timer);
  }, [ready, scanning, scanMode, handleDecoded]);

  // ---- photo capture
  const capture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `id-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setPhoto({ file, url: URL.createObjectURL(blob) });
    }, 'image/jpeg', 0.9);
  };

  const rescan = () => { setDetails(null); setScannerText(''); setScanning(true); };
  // Keyboard-mode scanners type field separators as Enter (CR/LF), Tab or Ctrl+] (GS). Keep them as
  // line breaks instead of submitting early; the scan is read once the scanner stops typing (below).
  const handleDeviceKeyDown = (event) => {
    if (event.key === 'Tab' || event.key === 'Unidentified' || (event.ctrlKey && (event.key === ']' || event.code === 'BracketRight'))) {
      event.preventDefault();
      setScannerText((t) => `${t}\n`);
    }
  };

  useEffect(() => {
    if (scanMode !== 'handheld' || !scannerText.trim() || details) return undefined;
    const timer = setTimeout(() => {
      handleDecoded(scannerText);
      setScannerText('');
    }, 500);
    return () => clearTimeout(timer);
  }, [details, handleDecoded, scanMode, scannerText]);

  // The scanner ran the name into the address; the receptionist marks where the name ends.
  const splitRef = useRef(null);
  const applySplit = () => {
    const input = splitRef.current;
    const { run, rest } = details.nameSplit;
    const at = input?.selectionStart ?? run.length;
    if (at <= 0 || at >= run.length) { input?.focus(); return; }
    const { name, address } = splitNameAddress(run, rest, at);
    setDetails((d) => ({ ...d, suggestedName: name, address, nameSplit: null }));
  };

  const canConfirm = (photoRequired ? !!photo : !!(details || photo)) && !details?.nameSplit;

  const confirm = () => onResult({
    idType: details?.idType || '',
    idNumber: details?.idNumber || '',
    fullName: details?.suggestedName || '',
    birthDate: details?.birthDate || '',
    address: details?.address || '',
    nic: details?.nic || null,
    raw: details?.raw || '',
    tokens: details?.tokens || [],
    photo: photo?.file || null,
  });

  return (
    <div className="scanner">
      <div className="row" style={{ marginBottom: 10 }}>
        <button type="button" className={`btn${scanMode === 'camera' ? ' primary' : ''}`} onClick={() => setScanMode('camera')}>Camera</button>
        <button type="button" className={`btn${scanMode === 'handheld' ? ' primary' : ''}`} onClick={() => setScanMode('handheld')}>Handheld scanner</button>
      </div>
      {scanMode === 'handheld' ? (
        <div>
          <Field label="Scan barcode with handheld scanner" hint="Point the scanner at the barcode on the back of the ID card and scan it. For a document without a barcode, select Camera to capture a photo and enter the details manually.">
            <textarea
              autoFocus
              rows={2}
              value={scannerText}
              onChange={(event) => setScannerText(event.target.value)}
              onKeyDown={handleDeviceKeyDown}
              placeholder="Click here, then scan the ID"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          {details && <button type="button" className="btn" onClick={rescan}>Scan barcode again</button>}
        </div>
      ) : camError ? (
        <div className="alert serious" role="alert">{camError}</div>
      ) : (
        <>
          <div className="scanner-view">
            <video ref={videoRef} muted playsInline aria-label="Camera preview" />
            <div className={`scanner-frame${details ? ' found' : ''}`} aria-hidden="true" />
            <div className="scanner-status" aria-live="polite">
              {!ready ? 'Starting camera…' : details ? 'Barcode read' : scanning ? 'Looking for a barcode…' : ''}
            </div>
          </div>
          <canvas ref={canvasRef} hidden />
          <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
            {cameras.length > 1 && (
              <Field label="Camera">
                <select value={deviceId} onChange={(e) => { setDeviceId(e.target.value); setRequestedId(e.target.value); }}>
                  {cameras.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
                </select>
              </Field>
            )}
            <button type="button" className="btn" onClick={capture} disabled={!ready}>{photo ? 'Retake photo' : 'Capture photo of ID'}</button>
            {details && <button type="button" className="btn" onClick={rescan}>Scan barcode again</button>}
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>
            Hold the back of the card (the side with the barcode) steady and flat in the frame. For a passport or a card without a barcode, capture a photo and type the details.
          </p>
        </>
      )}

      {photo && (
        <div style={{ marginTop: 12 }}>
          <img src={photo.url} alt="Captured identity document" className="scanner-photo" />
          <p className="small muted">This photo will be stored as the visitor's identity scan. Viewing it later is recorded in the audit log.</p>
        </div>
      )}

      {details?.nameSplit && (
        <div className="alert info" style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 8px' }}>
            The scanner joined the name and the start of the address. Click right after the <b>last letter of the name</b> (check the card), then press <b>Name ends here</b>.
          </p>
          <div className="row" style={{ alignItems: 'center' }}>
            <input
              ref={splitRef}
              readOnly
              value={details.nameSplit.run}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySplit(); } }}
              aria-label="Name and start of address"
              style={{ flex: 1, minWidth: 0, fontFamily: 'monospace' }}
            />
            <button type="button" className="btn primary" onClick={applySplit}>Name ends here</button>
          </div>
          {details.nameSplit.rest && <p className="small muted" style={{ margin: '6px 0 0' }}>Rest of the address: {details.nameSplit.rest}</p>}
        </div>
      )}

      {!photoRequired && details && !details.nameSplit && (
        <dl className="scan-summary" aria-label="Details read from the ID">
          <div><dt>Name</dt><dd>{details.suggestedName || '—'}</dd></div>
          <div><dt>ID number</dt><dd>{details.idNumber || '—'}</dd></div>
          <div><dt>Date of birth</dt><dd>{details.birthDate ? fmtDate(details.birthDate) : '—'}</dd></div>
          <div><dt>Address</dt><dd>{details.address || '—'}</dd></div>
        </dl>
      )}
      {!photoRequired && (
        <p className="small muted" style={{ marginTop: 8 }}>
          Next, the visitor form opens with these details filled in. You can correct them and add the phone number there.
        </p>
      )}

      {photoRequired && details && (
        <div className="alert info" style={{ marginTop: 12 }}>
          Barcode read{details.idNumber ? <> · document number <b>{details.idNumber}</b></> : ''}.
        </div>
      )}

      <div className="actions" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" onClick={confirm} disabled={!canConfirm}>{confirmLabel}</button>
      </div>
    </div>
  );
}
