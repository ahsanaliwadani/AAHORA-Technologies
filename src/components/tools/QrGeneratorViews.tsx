import { useEffect, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { Download, RefreshCw, Upload } from 'lucide-react';
import { computeHashes, downloadBlob, downloadText } from '../../lib/devUtils';
import { CopyButton } from './DevToolViews';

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
  const [urlVal, setUrlVal] = useState('https://aahora.app');
  const [wifiSsid, setWifiSsid] = useState('Office-WiFi');
  const [wifiPass, setWifiPass] = useState('');
  const [vcName, setVcName] = useState('Ayesha Khan');
  const [vcPhone, setVcPhone] = useState('+92 300 0000000');
  const [vcEmail, setVcEmail] = useState('ayesha@example.com');
  const [emTo, setEmTo] = useState('support@aahora.app');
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
    if (!payload.trim()) return;
    QRCode.toDataURL(payload, { width: 420, margin: 2, color: { dark: fg, light: bg } })
      .then(setQrPng)
      .catch(() => {});
    QRCode.toString(payload, { type: 'svg', margin: 2, color: { dark: fg, light: bg } })
      .then(setQrSvg)
      .catch(() => {});
  }, [payload, fg, bg]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-4">
        <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs">
          {(['url', 'wifi', 'vcard', 'email'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-md font-medium capitalize cursor-pointer ${kind === k ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
              {k === 'vcard' ? 'vCard' : k.toUpperCase()}
            </button>
          ))}
        </div>

        {kind === 'url' && (
          <input value={urlVal} onChange={(e) => setUrlVal(e.target.value)} placeholder="https://example.com or plain text" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
        )}
        {kind === 'wifi' && (
          <div className="grid sm:grid-cols-2 gap-3">
            <input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="Network SSID" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
            <input value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} placeholder="WPA Password" className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          </div>
        )}
        {kind === 'vcard' && (
          <div className="space-y-3">
            <input value={vcName} onChange={(e) => setVcName(e.target.value)} placeholder="Full Name" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
            <input value={vcPhone} onChange={(e) => setVcPhone(e.target.value)} placeholder="Phone" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
            <input value={vcEmail} onChange={(e) => setVcEmail(e.target.value)} placeholder="Email" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          </div>
        )}
        {kind === 'email' && (
          <div className="space-y-3">
            <input value={emTo} onChange={(e) => setEmTo(e.target.value)} placeholder="Recipient Email" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
            <input value={emSubj} onChange={(e) => setEmSubj(e.target.value)} placeholder="Subject" className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm" />
          </div>
        )}

        <div className="flex items-center gap-6 text-xs text-slate-500">
          <label className="flex items-center gap-2">Foreground <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} className="h-8 w-10 rounded cursor-pointer" /></label>
          <label className="flex items-center gap-2">Background <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-8 w-10 rounded cursor-pointer" /></label>
        </div>
      </div>

      <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col items-center gap-4">
        {qrPng && <img src={qrPng} alt="Generated QR code" className="w-56 h-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-2" />}
        <div className="flex gap-2">
          <button onClick={() => { const a = document.createElement('a'); a.href = qrPng; a.download = 'aahora-qr.png'; a.click(); }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
          <button onClick={() => downloadText(qrSvg, 'aahora-qr.svg', 'image/svg+xml')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer">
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
    img.onerror = () => setError('Could not decode image.');
    img.src = url;
  };

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center p-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] cursor-pointer">
        <Upload className="w-6 h-6 text-[#7654F6] mb-2" />
        <span className="text-sm font-medium">Upload an image containing a QR code</span>
        <input type="file" accept="image/*" onChange={(e) => scanFile(e.target.files?.[0])} className="hidden" />
      </label>
      {error && <div className="text-xs text-red-500">{error}</div>}
      {result && (
        <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-between gap-4">
          <span className="font-mono text-sm break-all">{result}</span>
          <CopyButton text={result} />
        </div>
      )}
    </div>
  );
}

function BarcodeView() {
  const [value, setValue] = useState('TN-2026-00481');
  // Deterministic compact Code-39-style visual bar encoding in pure SVG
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
      <div className="flex flex-wrap gap-3">
        <input value={value} onChange={(e) => setValue(e.target.value)} className="w-72 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
        <button onClick={() => downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `barcode-${value}.svg`)} className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">
          <Download className="w-3.5 h-3.5" /> Download SVG
        </button>
      </div>
      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white inline-block overflow-x-auto max-w-full">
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
    let s = noHyphen ? id.replace(/-/g, '') : id;
    return upper ? s.toUpperCase() : s;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-20 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] text-sm tabular-nums" />
        <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> Uppercase</label>
        <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={noHyphen} onChange={(e) => setNoHyphen(e.target.checked)} /> Strip hyphens</label>
        <button onClick={regen} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Generate</button>
        <CopyButton text={formatted.join('\n')} label="Copy All" />
      </div>
      <textarea readOnly value={formatted.join('\n')} className="w-full h-64 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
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
    <div className="space-y-4 max-w-xl">
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] flex items-center justify-between gap-3">
        <span className="font-mono text-base break-all">{pwd}</span>
        <CopyButton text={pwd} />
      </div>
      <div className="text-xs text-slate-500 tabular-nums">Estimated entropy: {entropy} bits (Web Crypto CSPRNG)</div>
      <div className="space-y-2">
        <div className="flex justify-between text-xs"><span>Length</span><span className="font-mono tabular-nums">{length}</span></div>
        <input type="range" min={8} max={64} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-[#7654F6]" />
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={incUpper} onChange={(e) => setIncUpper(e.target.checked)} /> Uppercase</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={incLower} onChange={(e) => setIncLower(e.target.checked)} /> Lowercase</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={incNums} onChange={(e) => setIncNums(e.target.checked)} /> Numbers</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={incSym} onChange={(e) => setIncSym(e.target.checked)} /> Symbols</label>
      </div>
      <button onClick={generate} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Regenerate Password</button>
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
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste text to hash locally..." className="w-full h-28 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0E18] font-mono text-sm" />
      <div className="space-y-2.5">
        {Object.entries(hashes).map(([algo, digest]) => (
          <div key={algo} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">{algo}</div>
              <div className="font-mono text-xs break-all mt-0.5 text-slate-900 dark:text-slate-100">{digest}</div>
            </div>
            <CopyButton text={digest} />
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <h3 className="font-display font-semibold text-sm">Random Integer</h3>
        <div className="grid grid-cols-2 gap-2">
          <input type="number" value={min} onChange={(e) => setMin(Number(e.target.value))} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
          <input type="number" value={max} onChange={(e) => setMax(Number(e.target.value))} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
        </div>
        <div className="font-display text-4xl font-bold tabular-nums text-[#7654F6] dark:text-[#A78BFA]">{numOut}</div>
        <button onClick={rollNum} className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">Generate Number</button>
      </div>

      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
        <h3 className="font-display font-semibold text-sm">Random Alphanumeric String</h3>
        <input type="number" min={1} max={128} value={strLen} onChange={(e) => setStrLen(Number(e.target.value))} className="w-28 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E18] text-sm tabular-nums" />
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0E18] font-mono text-sm break-all">{strOut}</div>
        <div className="flex gap-2">
          <button onClick={rollStr} className="px-4 py-2 rounded-lg bg-[#7654F6] text-white text-xs font-medium cursor-pointer">Generate String</button>
          <CopyButton text={strOut} />
        </div>
      </div>
    </div>
  );
}
