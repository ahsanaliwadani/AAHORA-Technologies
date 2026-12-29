import { useEffect, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { computeHashes, downloadBlob, downloadText } from '../../lib/devUtils';
import { CopyButton } from './DevToolViews';
import {
  WorkbenchAlert,
  WorkbenchCopyButton,
  WorkbenchEditorPane,
  wbBtnPrimaryCls,
  wbBtnSecondaryCls,
  wbInputCls,
  wbSegBtnCls,
  wbSegmentedCls,
} from './WorkbenchPrimitives';

export function QrGeneratorToolView({ toolId }: { toolId: string }) {
  if (toolId === 'qr-generator') return <QrGenView />;
  if (toolId === 'qr-scanner') return <QrScanView />;
  if (toolId === 'barcode-generator') return <BarcodeView />;
  if (toolId === 'uuid-generator') return <UuidView />;
  if (toolId === 'password-generator') return <PasswordView />;
  if (toolId === 'hash-generator') return <HashView />;
  return <RandomGenView />;
}

function QrGenView() {
  const [kind, setKind] = useState<'url' | 'wifi' | 'vcard' | 'email'>('url');
  const [urlVal, setUrlVal] = useState('https://aahora.ahsanali.bond');
  const [wifiSsid, setWifiSsid] = useState('Office-WiFi');
  const [wifiPass, setWifiPass] = useState('');
  const [vcName, setVcName] = useState('Ahsan Ali');
  const [vcPhone, setVcPhone] = useState('+92 334 6920422');
  const [vcEmail, setVcEmail] = useState('aahora@ahsanali.bond');
  const [emTo, setEmTo] = useState('aahora@ahsanali.bond');
  const [emSubj, setEmSubj] = useState('Hello');
  const [fg, setFg] = useState('#090B14');
  const [bg, setBg] = useState('#FFFFFF');
  const [qrPng, setQrPng] = useState('');
  const [qrSvg, setQrSvg] = useState('');

  const payload =
    kind === 'url'
      ? urlVal
      : kind === 'wifi'
        ? `WIFI:T:WPA;S:${wifiSsid};P:${wifiPass};;`
        : kind === 'vcard'
          ? `BEGIN:VCARD\nVERSION:3.0\nFN:${vcName}\nTEL:${vcPhone}\nEMAIL:${vcEmail}\nEND:VCARD`
          : `mailto:${emTo}?subject=${encodeURIComponent(emSubj)}`;

  useEffect(() => {
    if (!payload.trim()) {
      setQrPng('');
      setQrSvg('');
      return;
    }
    QRCode.toDataURL(payload, { width: 420, margin: 2, color: { dark: fg, light: bg } })
      .then(setQrPng)
      .catch(() => {});
    QRCode.toString(payload, { type: 'svg', margin: 2, color: { dark: fg, light: bg } })
      .then(setQrSvg)
      .catch(() => {});
  }, [payload, fg, bg]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 aa-output-card rounded-2xl p-5 space-y-4">
        <div className={wbSegmentedCls}>
          {(['url', 'wifi', 'vcard', 'email'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={wbSegBtnCls(kind === k)}>
              {k === 'vcard' ? 'vCard' : k.toUpperCase()}
            </button>
          ))}
        </div>

        {kind === 'url' && (
          <input value={urlVal} onChange={(e) => setUrlVal(e.target.value)} placeholder="https://example.com or plain text" className={`${wbInputCls} w-full font-mono`} />
        )}
        {kind === 'wifi' && (
          <div className="grid sm:grid-cols-2 gap-3">
            <input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="Network SSID" className={wbInputCls} />
            <input value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} placeholder="WPA Password" className={wbInputCls} />
          </div>
        )}
        {kind === 'vcard' && (
          <div className="space-y-3">
            <input value={vcName} onChange={(e) => setVcName(e.target.value)} placeholder="Full Name" className={`${wbInputCls} w-full`} />
            <input value={vcPhone} onChange={(e) => setVcPhone(e.target.value)} placeholder="Phone" className={`${wbInputCls} w-full font-mono`} />
            <input value={vcEmail} onChange={(e) => setVcEmail(e.target.value)} placeholder="Email" className={`${wbInputCls} w-full font-mono`} />
          </div>
        )}
        {kind === 'email' && (
          <div className="space-y-3">
            <input value={emTo} onChange={(e) => setEmTo(e.target.value)} placeholder="Recipient Email" className={`${wbInputCls} w-full font-mono`} />
            <input value={emSubj} onChange={(e) => setEmSubj(e.target.value)} placeholder="Subject" className={`${wbInputCls} w-full`} />
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center gap-6 text-xs text-[var(--aa-muted)]">
          <label className="flex items-center gap-2.5 cursor-pointer">
            Foreground
            <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-9 w-12 rounded-lg cursor-pointer bg-transparent border border-[var(--aa-border)]" />
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            Background
            <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-9 w-12 rounded-lg cursor-pointer bg-transparent border border-[var(--aa-border)]" />
          </label>
        </div>
      </div>

      <div className="lg:col-span-5 aa-output-card rounded-2xl p-6 flex flex-col items-center justify-center gap-5">
        {qrPng ? (
          <img src={qrPng} alt="Generated QR code" className="w-56 h-56 rounded-2xl border border-[var(--aa-border)] bg-white p-2 shadow-xl" />
        ) : (
          <div className="w-56 h-56 rounded-2xl border border-dashed border-[var(--aa-border)] flex items-center justify-center text-xs text-[var(--aa-subtle)] text-center px-4">
            Enter content to generate your QR code
          </div>
        )}
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={!qrPng}
            onClick={() => { if (!qrPng) return; const a = document.createElement('a'); a.href = qrPng; a.download = 'aahora-qr.png'; a.click(); }}
            className={`${wbBtnPrimaryCls} h-9 px-4 disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
          <button
            type="button"
            disabled={!qrSvg}
            onClick={() => qrSvg && downloadText(qrSvg, 'aahora-qr.svg', 'image/svg+xml')}
            className={`${wbBtnSecondaryCls} disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Download className="w-3.5 h-3.5" /> SVG
          </button>
        </div>
      </div>
    </div>
  );
}

function QrScanView() {
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  const scanFile = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    setResult('');
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height);
      URL.revokeObjectURL(url);
      if (code) setResult(code.data);
      else setError('No QR code detected in the uploaded image.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError('Could not decode image.');
    };
    img.src = url;
  };

  return (
    <div className="space-y-4">
      <label className="aa-output-card flex flex-col items-center p-12 rounded-2xl border-dashed border-2 border-[var(--aa-border)] hover:border-[#7654F6]/65 cursor-pointer transition-colors text-center">
        <div className="w-12 h-12 rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center mb-3">
          <Upload className="w-5 h-5 text-[var(--aa-primary)]" />
        </div>
        <span className="text-sm font-semibold text-[var(--aa-text)]">Upload an image containing a QR code</span>
        <span className="text-xs text-[var(--aa-muted)] mt-1">Decoded privately inside your browser</span>
        <input type="file" accept="image/*" onChange={(e) => scanFile(e.target.files?.[0])} className="hidden" />
      </label>
      {error && <WorkbenchAlert tone="error">{error}</WorkbenchAlert>}
      {result && (
        <WorkbenchEditorPane label="Decoded QR Payload" formatTag="TEXT" value={result} readOnly heightClass="h-28" />
      )}
    </div>
  );
}

function BarcodeView() {
  const [value, setValue] = useState('AA-2026-00481');
  const bars = value
    .split('')
    .flatMap((ch) => {
      const code = ch.charCodeAt(0);
      return [1, 0, (code >> 4) & 1 ? 2 : 1, 0, (code >> 2) & 1 ? 2 : 1, 0, code & 1 ? 2 : 1, 0];
    });
  let x = 16;
  const rects = bars.map((w, i) => {
    const isBar = i % 2 === 0;
    const width = isBar ? w * 2.2 : 2;
    const el = isBar ? `<rect x="${x}" y="12" width="${width}" height="68" fill="#090B14" />` : '';
    x += width;
    return el;
  });
  const totalW = Math.max(220, x + 16);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="106" viewBox="0 0 ${totalW} 106"><rect width="100%" height="100%" fill="#FFFFFF"/>${rects.join('')}<text x="${totalW / 2}" y="96" font-family="monospace" font-size="12" text-anchor="middle" fill="#090B14">${value.replace(/[<>&]/g, '')}</text></svg>`;

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap gap-3">
        <input value={value} onChange={(e) => setValue(e.target.value)} className={`${wbInputCls} w-72 font-mono`} />
        <button
          type="button"
          onClick={() => downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `barcode-${value}.svg`)}
          className={wbBtnPrimaryCls}
        >
          <Download className="w-3.5 h-3.5" /> Download SVG
        </button>
      </div>
      <div className="p-6 rounded-2xl border border-[var(--aa-border)] bg-white inline-block overflow-x-auto max-w-full shadow-lg">
        <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt="Generated barcode" />
      </div>
    </div>
  );
}

function UuidView() {
  const [count, setCount] = useState(5);
  const [upper, setUpper] = useState(false);
  const [noHyphen, setNoHyphen] = useState(false);
  const [list, setList] = useState<string[]>(() => Array.from({ length: 5 }, () => crypto.randomUUID()));

  const regen = () => {
    const n = Math.max(1, Math.min(100, count));
    setList(Array.from({ length: n }, () => crypto.randomUUID()));
  };

  const formatted = list.map((id) => {
    const s = noHyphen ? id.replace(/-/g, '') : id;
    return upper ? s.toUpperCase() : s;
  });

  return (
    <div className="space-y-4">
      <div className="aa-output-card rounded-2xl p-3 flex flex-wrap items-center gap-4">
        <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${wbInputCls} w-20 tabular-nums font-mono`} />
        <label className="text-xs text-[var(--aa-muted)] flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} className="accent-[#7654F6]" /> Uppercase
        </label>
        <label className="text-xs text-[var(--aa-muted)] flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={noHyphen} onChange={(e) => setNoHyphen(e.target.checked)} className="accent-[#7654F6]" /> Strip hyphens
        </label>
        <button type="button" onClick={regen} className={`${wbBtnPrimaryCls} h-9 px-4`}>
          <RefreshCw className="w-3.5 h-3.5" /> Generate
        </button>
      </div>
      <WorkbenchEditorPane
        label="Generated UUID v4"
        formatTag={`${formatted.length} IDS`}
        value={formatted.join('\n')}
        readOnly
        heightClass="h-64"
        showLineNumbers
        downloadName="uuids.txt"
      />
    </div>
  );
}

function PasswordView() {
  const [length, setLength] = useState(20);
  const [incUpper, setIncUpper] = useState(true);
  const [incLower, setIncLower] = useState(true);
  const [incNums, setIncNums] = useState(true);
  const [incSym, setIncSym] = useState(true);
  const [pwd, setPwd] = useState('');

  const generate = () => {
    let chars = '';
    if (incUpper) chars += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (incLower) chars += 'abcdefghijklmnopqrstuvwxyz';
    if (incNums) chars += '0123456789';
    if (incSym) chars += '!@#$%^&*()-_=+[]{}';
    if (!chars) chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const arr = new Uint32Array(length);
    crypto.getRandomValues(arr);
    setPwd(Array.from(arr, (n) => chars[n % chars.length]).join(''));
  };

  useEffect(() => { generate(); }, []);

  const poolSize = (incUpper ? 26 : 0) + (incLower ? 26 : 0) + (incNums ? 10 : 0) + (incSym ? 18 : 0) || 36;
  const entropy = Math.round(length * Math.log2(poolSize));

  return (
    <div className="aa-output-card rounded-2xl p-6 space-y-5 max-w-xl">
      <div className="p-4 rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-between gap-3">
        <span className="font-mono text-base text-[var(--aa-primary)] break-all select-all">{pwd}</span>
        <CopyButton text={pwd} />
      </div>
      <div className="text-xs text-[var(--aa-muted)] tabular-nums">
        Estimated entropy: <strong className="text-[var(--aa-text)]">{entropy} bits</strong> (Web Crypto CSPRNG)
      </div>
      <div className="space-y-2">
        <div className="flex justify-between text-xs text-[var(--aa-muted)]">
          <span>Length</span>
          <span className="font-mono tabular-nums text-[var(--aa-text)] font-semibold">{length}</span>
        </div>
        <input type="range" min={8} max={64} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-[#7654F6]" />
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-[var(--aa-muted)]">
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={incUpper} onChange={(e) => setIncUpper(e.target.checked)} className="accent-[#7654F6]" /> Uppercase</label>
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={incLower} onChange={(e) => setIncLower(e.target.checked)} className="accent-[#7654F6]" /> Lowercase</label>
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={incNums} onChange={(e) => setIncNums(e.target.checked)} className="accent-[#7654F6]" /> Numbers</label>
        <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={incSym} onChange={(e) => setIncSym(e.target.checked)} className="accent-[#7654F6]" /> Symbols</label>
      </div>
      <button type="button" onClick={generate} className={wbBtnPrimaryCls}>
        <RefreshCw className="w-3.5 h-3.5" /> Regenerate Password
      </button>
    </div>
  );
}

function HashView() {
  const [text, setText] = useState('AAHORA');
  const [hashes, setHashes] = useState<Record<string, string>>({});

  useEffect(() => {
    computeHashes(new TextEncoder().encode(text)).then(setHashes).catch(() => {});
  }, [text]);

  return (
    <div className="space-y-4">
      <WorkbenchEditorPane
        label="Input Text"
        formatTag="UTF-8"
        value={text}
        onChange={setText}
        heightClass="h-32"
        onClear={() => setText('')}
        placeholder="Type or paste text to hash locally..."
      />
      <div className="space-y-2.5">
        {Object.entries(hashes).map(([algo, digest]) => (
          <div key={algo} className="aa-output-card p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--aa-primary)]">{algo}</div>
              <div className="font-mono text-xs break-all mt-1 text-[var(--aa-text)] select-all">{digest}</div>
            </div>
            <WorkbenchCopyButton text={digest} compact />
          </div>
        ))}
      </div>
    </div>
  );
}

function RandomGenView() {
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(1000);
  const [strLen, setStrLen] = useState(16);
  const [numOut, setNumOut] = useState(42);
  const [strOut, setStrOut] = useState('');

  const rollNum = () => {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    const r = new Uint32Array(1);
    crypto.getRandomValues(r);
    setNumOut(lo + (r[0] % (hi - lo + 1)));
  };

  const rollStr = () => {
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const r = new Uint32Array(Math.max(1, Math.min(128, strLen)));
    crypto.getRandomValues(r);
    setStrOut(Array.from(r, (n) => alpha[n % alpha.length]).join(''));
  };

  useEffect(() => { rollStr(); }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div className="aa-output-card p-5 rounded-2xl space-y-4">
        <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">Random Integer</h3>
        <div className="grid grid-cols-2 gap-2.5">
          <input type="number" value={min} onChange={(e) => setMin(Number(e.target.value))} className={`${wbInputCls} font-mono tabular-nums`} />
          <input type="number" value={max} onChange={(e) => setMax(Number(e.target.value))} className={`${wbInputCls} font-mono tabular-nums`} />
        </div>
        <div className="font-display text-4xl font-bold tabular-nums text-[var(--aa-primary)]">{numOut}</div>
        <button type="button" onClick={rollNum} className={wbBtnPrimaryCls}>Generate Number</button>
      </div>

      <div className="aa-output-card p-5 rounded-2xl space-y-4">
        <h3 className="font-display font-semibold text-sm text-[var(--aa-text)]">Random Alphanumeric String</h3>
        <input type="number" min={1} max={128} value={strLen} onChange={(e) => setStrLen(Number(e.target.value))} className={`${wbInputCls} w-28 font-mono tabular-nums`} />
        <div className="p-3.5 rounded-xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] font-mono text-sm text-[var(--aa-text)] break-all select-all">{strOut}</div>
        <div className="flex gap-2.5">
          <button type="button" onClick={rollStr} className={wbBtnPrimaryCls}>Generate String</button>
          <CopyButton text={strOut} />
        </div>
      </div>
    </div>
  );
}
