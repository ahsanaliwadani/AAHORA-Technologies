import { useEffect, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';
import { CreditCard, Download, FlipHorizontal, Printer, Upload, UserSquare2 } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSegBtnCls, wbSegmentedCls } from './WorkbenchPrimitives';

type CardMode = 'visiting' | 'id';
type CardTemplate = 'obsidian' | 'violet' | 'minimal' | 'slate';

const TEMPLATES: Array<{ id: CardTemplate; label: string; bg: string; fg: string; muted: string; accent: string }> = [
  { id: 'obsidian', label: 'Obsidian', bg: '#090811', fg: '#F8F7FF', muted: '#A5A0BE', accent: '#7654F6' },
  { id: 'minimal', label: 'Minimal White', bg: '#FFFFFF', fg: '#0F0D1A', muted: '#646078', accent: '#7654F6' },
  { id: 'violet', label: 'Brand Violet', bg: '#151222', fg: '#F8F7FF', muted: '#C4B5FD', accent: '#F09BCB' },
  { id: 'slate', label: 'Executive Slate', bg: '#F4F3F8', fg: '#151222', muted: '#57536A', accent: '#0F766E' },
];

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function IdCardMakerStudio() {
  const [mode, setMode] = useState<CardMode>('visiting');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [templateId, setTemplateId] = useState<CardTemplate>('obsidian');
  const [fullName, setFullName] = useState('Ahsan Ali');
  const [roleTitle, setRoleTitle] = useState('Founder & Product Engineer');
  const [orgName, setOrgName] = useState('AAHORA Technologies');
  const [email, setEmail] = useState('aahora@ahsanali.bond');
  const [phone, setPhone] = useState('+92 300 0000000');
  const [website, setWebsite] = useState('https://aahora.ahsanali.bond');
  const [address, setAddress] = useState('Islamabad, Pakistan');
  const [idNumber, setIdNumber] = useState('AAH-2026-0042');
  const [validUntil, setValidUntil] = useState('Dec 2027');
  const [includeQr, setIncludeQr] = useState(true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [exporting, setExporting] = useState(false);

  const tpl = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];

  useEffect(() => {
    if (!includeQr) {
      setQrDataUrl('');
      return;
    }
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${fullName}`,
      `ORG:${orgName}`,
      `TITLE:${roleTitle}`,
      phone ? `TEL:${phone}` : '',
      email ? `EMAIL:${email}` : '',
      website ? `URL:${website}` : '',
      'END:VCARD',
    ]
      .filter(Boolean)
      .join('\n');

    QRCode.toDataURL(vcard, {
      margin: 1,
      width: 220,
      color: { dark: '#0F0D1A', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [includeQr, fullName, orgName, roleTitle, phone, email, website]);

  const handleImageUpload = (file: File | undefined, kind: 'photo' | 'logo') => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (kind === 'photo') setPhotoUrl(reader.result);
        else setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const renderCardCanvas = async (targetSide: 'front' | 'back'): Promise<HTMLCanvasElement> => {
    // Print 300 DPI: Visiting Card 3.5×2" = 1050×600, ID Badge vertical 2.125×3.375" = 638×1013
    const isVisiting = mode === 'visiting';
    const w = isVisiting ? 1050 : 638;
    const h = isVisiting ? 600 : 1013;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = tpl.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle accent bar
    ctx.fillStyle = tpl.accent;
    if (isVisiting) {
      ctx.fillRect(0, 0, 14, h);
    } else {
      ctx.fillRect(0, 0, w, 16);
    }

    const loadImg = (src: string | null): Promise<HTMLImageElement | null> =>
      src
        ? new Promise((res) => {
            const im = new Image();
            im.onload = () => res(im);
            im.onerror = () => res(null);
            im.src = src;
          })
        : Promise.resolve(null);

    const [qrImg, photoImg, logoImg] = await Promise.all([
      includeQr && qrDataUrl ? loadImg(qrDataUrl) : Promise.resolve(null),
      photoUrl ? loadImg(photoUrl) : Promise.resolve(null),
      logoUrl ? loadImg(logoUrl) : Promise.resolve(null),
    ]);

    if (isVisiting) {
      if (targetSide === 'front') {
        if (logoImg) {
          ctx.drawImage(logoImg, 64, 54, 72, 72);
        }
        ctx.fillStyle = tpl.accent;
        ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(orgName.toUpperCase(), logoImg ? 156 : 64, 98);

        ctx.fillStyle = tpl.fg;
        ctx.font = '700 54px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(fullName, 64, 290);

        ctx.fillStyle = tpl.accent;
        ctx.font = '500 26px "DM Sans", sans-serif';
        ctx.fillText(roleTitle, 64, 338);

        ctx.fillStyle = tpl.muted;
        ctx.font = '400 22px "DM Sans", sans-serif';
        let yy = 428;
        if (phone) {
          ctx.fillText(phone, 64, yy);
          yy += 36;
        }
        if (email) {
          ctx.fillText(email, 64, yy);
          yy += 36;
        }
        if (website) {
          ctx.fillText(website.replace(/^https?:\/\//, ''), 64, yy);
        }

        if (qrImg) {
          drawRoundedRect(ctx, w - 252, h - 252, 188, 188, 16);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.drawImage(qrImg, w - 240, h - 240, 164, 164);
        }
      } else {
        ctx.textAlign = 'center';
        if (logoImg) {
          ctx.drawImage(logoImg, w / 2 - 48, 160, 96, 96);
        }
        ctx.fillStyle = tpl.fg;
        ctx.font = '800 50px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(orgName, w / 2, logoImg ? 320 : 285);
        ctx.fillStyle = tpl.muted;
        ctx.font = '400 24px "DM Sans", sans-serif';
        ctx.fillText(website.replace(/^https?:\/\//, ''), w / 2, logoImg ? 368 : 335);
        if (address) {
          ctx.font = '400 21px "DM Sans", sans-serif';
          ctx.fillText(address, w / 2, logoImg ? 410 : 380);
        }
        ctx.textAlign = 'left';
      }
    } else {
      // Vertical ID Badge
      if (targetSide === 'front') {
        ctx.textAlign = 'center';
        if (logoImg) {
          ctx.drawImage(logoImg, w / 2 - 36, 54, 72, 72);
        }
        ctx.fillStyle = tpl.accent;
        ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(orgName.toUpperCase(), w / 2, logoImg ? 162 : 112);

        // Photo frame
        const px = w / 2 - 125;
        const py = logoImg ? 196 : 158;
        ctx.save();
        drawRoundedRect(ctx, px, py, 250, 290, 24);
        ctx.clip();
        if (photoImg) {
          const ir = photoImg.naturalWidth / photoImg.naturalHeight;
          const br = 250 / 290;
          const dw = ir > br ? 290 * ir : 250;
          const dh = ir > br ? 290 : 250 / ir;
          ctx.drawImage(photoImg, px + (250 - dw) / 2, py + (290 - dh) / 2, dw, dh);
        } else {
          ctx.fillStyle = 'rgba(118,84,246,0.16)';
          ctx.fillRect(px, py, 250, 290);
          ctx.fillStyle = tpl.muted;
          ctx.font = '600 24px "DM Sans", sans-serif';
          ctx.fillText('PHOTO', w / 2, py + 152);
        }
        ctx.restore();

        ctx.fillStyle = tpl.fg;
        ctx.font = '700 42px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(fullName, w / 2, py + 356);

        ctx.fillStyle = tpl.accent;
        ctx.font = '500 24px "DM Sans", sans-serif';
        ctx.fillText(roleTitle, w / 2, py + 398);

        ctx.fillStyle = tpl.muted;
        ctx.font = '600 22px "JetBrains Mono", monospace';
        ctx.fillText(`ID: ${idNumber}`, w / 2, py + 458);

        ctx.font = '400 20px "DM Sans", sans-serif';
        ctx.fillText(`Valid thru: ${validUntil}`, w / 2, py + 498);

        if (qrImg) {
          drawRoundedRect(ctx, w / 2 - 76, h - 208, 152, 152, 14);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.drawImage(qrImg, w / 2 - 66, h - 198, 132, 132);
        }
        ctx.textAlign = 'left';
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = tpl.accent;
        ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('IDENTIFICATION NOTICE', w / 2, 140);

        ctx.fillStyle = tpl.muted;
        ctx.font = '400 22px "DM Sans", sans-serif';
        ctx.fillText('This badge remains the property of', w / 2, 230);
        ctx.fillStyle = tpl.fg;
        ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(orgName, w / 2, 274);

        ctx.fillStyle = tpl.muted;
        ctx.font = '400 21px "DM Sans", sans-serif';
        if (email) ctx.fillText(email, w / 2, 360);
        if (phone) ctx.fillText(phone, w / 2, 398);
        if (address) ctx.fillText(address, w / 2, 436);

        if (qrImg) {
          drawRoundedRect(ctx, w / 2 - 110, 520, 220, 220, 18);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.drawImage(qrImg, w / 2 - 96, 534, 192, 192);
        }

        ctx.fillStyle = tpl.muted;
        ctx.font = '600 20px "JetBrains Mono", monospace';
        ctx.fillText(idNumber, w / 2, 820);
        ctx.textAlign = 'left';
      }
    }

    return canvas;
  };

  const handleDownloadPng = async () => {
    setExporting(true);
    try {
      const c = await renderCardCanvas(side);
      c.toBlob((b) => {
        if (b) triggerDownload(b, `${mode}-card-${side}.png`);
        setExporting(false);
      }, 'image/png');
    } catch {
      setExporting(false);
    }
  };

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      const frontCanvas = await renderCardCanvas('front');
      const backCanvas = await renderCardCanvas('back');
      const doc = await PDFDocument.create();
      // Standard card size in points: Visiting 3.5×2" = 252×144pt; ID CR80 2.125×3.375" = 153×243pt
      const pw = mode === 'visiting' ? 252 : 153;
      const ph = mode === 'visiting' ? 144 : 243;

      for (const c of [frontCanvas, backCanvas]) {
        const bytes = await fetch(c.toDataURL('image/png')).then((r) => r.arrayBuffer());
        const img = await doc.embedPng(bytes);
        const page = doc.addPage([pw, ph]);
        page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      }
      const pdfBytes = await doc.save();
      triggerDownload(new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' }), `${mode}-card-print.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className={wbSegmentedCls}>
            <button
              type="button"
              onClick={() => setMode('visiting')}
              className={`${wbSegBtnCls(mode === 'visiting')} inline-flex items-center gap-1.5`}
            >
              <CreditCard className="w-3.5 h-3.5" /> Visiting Card
            </button>
            <button
              type="button"
              onClick={() => setMode('id')}
              className={`${wbSegBtnCls(mode === 'id')} inline-flex items-center gap-1.5`}
            >
              <UserSquare2 className="w-3.5 h-3.5" /> ID Badge
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSide((s) => (s === 'front' ? 'back' : 'front'))}
            className={wbBtnSecondaryCls}
          >
            <FlipHorizontal className="w-3.5 h-3.5" /> {side === 'front' ? 'Show Back' : 'Show Front'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleDownloadPng} disabled={exporting} className={wbBtnSecondaryCls}>
            <Download className="w-3.5 h-3.5" /> Export PNG
          </button>
          <button type="button" onClick={handleDownloadPdf} disabled={exporting} className={wbBtnPrimaryCls}>
            <Printer className="w-3.5 h-3.5" /> Print PDF (Front + Back)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Preview */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-bg-secondary)]/60 p-6 sm:p-10 min-h-[420px] space-y-5">
          {mode === 'visiting' ? (
            <div
              className="relative w-full max-w-[490px] aspect-[1.75/1] rounded-2xl shadow-2xl overflow-hidden flex flex-col justify-between p-6 sm:p-8 transition-colors"
              style={{ backgroundColor: tpl.bg, color: tpl.fg }}
            >
              <div className="absolute left-0 top-0 bottom-0 w-2" style={{ backgroundColor: tpl.accent }} />
              {side === 'front' ? (
                <>
                  <div className="flex items-center gap-3 pl-2">
                    {logoUrl && <img src={logoUrl} alt="Logo" className="w-9 h-9 object-contain rounded" />}
                    <span className="text-xs font-bold tracking-widest uppercase" style={{ color: tpl.accent }}>
                      {orgName}
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-4 pl-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl sm:text-3xl font-bold truncate">{fullName}</h3>
                      <p className="text-xs sm:text-sm font-medium mt-0.5 truncate" style={{ color: tpl.accent }}>
                        {roleTitle}
                      </p>
                      <div className="mt-4 space-y-1 text-[11px] sm:text-xs" style={{ color: tpl.muted }}>
                        {phone && <div className="truncate">{phone}</div>}
                        {email && <div className="truncate">{email}</div>}
                        {website && <div className="truncate">{website.replace(/^https?:\/\//, '')}</div>}
                      </div>
                    </div>
                    {includeQr && qrDataUrl && (
                      <div className="w-20 h-20 sm:w-24 sm:h-24 bg-white rounded-xl p-1.5 shrink-0 shadow">
                        <img src={qrDataUrl} alt="vCard QR" className="w-full h-full object-contain" />
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-2">
                  {logoUrl && <img src={logoUrl} alt="Logo" className="w-14 h-14 object-contain mb-1" />}
                  <div className="font-display text-2xl font-bold">{orgName}</div>
                  <div className="text-xs" style={{ color: tpl.muted }}>
                    {website.replace(/^https?:\/\//, '')}
                  </div>
                  {address && (
                    <div className="text-[11px] mt-1" style={{ color: tpl.muted }}>
                      {address}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              className="relative w-full max-w-[290px] aspect-[2.125/3.375] rounded-2xl shadow-2xl overflow-hidden flex flex-col items-center text-center p-6 transition-colors"
              style={{ backgroundColor: tpl.bg, color: tpl.fg }}
            >
              <div className="absolute top-0 left-0 right-0 h-2" style={{ backgroundColor: tpl.accent }} />
              {side === 'front' ? (
                <div className="flex flex-col items-center justify-between flex-1 w-full pt-2">
                  <div className="flex flex-col items-center gap-1.5">
                    {logoUrl && <img src={logoUrl} alt="Logo" className="w-9 h-9 object-contain" />}
                    <span className="text-[11px] font-bold tracking-widest uppercase" style={{ color: tpl.accent }}>
                      {orgName}
                    </span>
                  </div>
                  <div
                    className="w-28 h-32 rounded-2xl overflow-hidden flex items-center justify-center border"
                    style={{ borderColor: `${tpl.accent}40`, backgroundColor: 'rgba(118,84,246,0.1)' }}
                  >
                    {photoUrl ? (
                      <img src={photoUrl} alt="Portrait" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[11px] font-medium" style={{ color: tpl.muted }}>
                        PHOTO
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5 w-full">
                    <div className="font-display text-lg font-bold truncate">{fullName}</div>
                    <div className="text-xs truncate" style={{ color: tpl.accent }}>
                      {roleTitle}
                    </div>
                    <div className="font-mono text-[11px] pt-1.5" style={{ color: tpl.muted }}>
                      ID: {idNumber}
                    </div>
                    <div className="text-[10px]" style={{ color: tpl.muted }}>
                      Valid thru: {validUntil}
                    </div>
                  </div>
                  {includeQr && qrDataUrl && (
                    <div className="w-16 h-16 bg-white rounded-lg p-1 shadow">
                      <img src={qrDataUrl} alt="vCard QR" className="w-full h-full object-contain" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-between flex-1 w-full py-6">
                  <span className="text-[11px] font-bold tracking-widest uppercase" style={{ color: tpl.accent }}>
                    Identification Notice
                  </span>
                  <div className="space-y-1 text-xs" style={{ color: tpl.muted }}>
                    <p>This badge remains the property of</p>
                    <p className="font-semibold text-sm" style={{ color: tpl.fg }}>
                      {orgName}
                    </p>
                    <p className="pt-2">{email}</p>
                    <p>{phone}</p>
                    <p>{address}</p>
                  </div>
                  {includeQr && qrDataUrl && (
                    <div className="w-24 h-24 bg-white rounded-xl p-1.5 shadow">
                      <img src={qrDataUrl} alt="vCard QR" className="w-full h-full object-contain" />
                    </div>
                  )}
                  <div className="font-mono text-[11px]" style={{ color: tpl.muted }}>
                    {idNumber}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Template Picker */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplateId(t.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-2 cursor-pointer transition-all ${
                  templateId === t.id
                    ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-text)] font-medium'
                    : 'border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)]'
                }`}
              >
                <span className="w-3 h-3 rounded-full border border-white/30" style={{ backgroundColor: t.bg }} />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Form Controls */}
        <div className="lg:col-span-5 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--aa-muted)]">Full Name</label>
              <input className={`${wbInputCls} w-full`} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--aa-muted)]">Role / Title</label>
              <input className={`${wbInputCls} w-full`} value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Company / Institution</label>
            <input className={`${wbInputCls} w-full`} value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--aa-muted)]">Email</label>
              <input className={`${wbInputCls} w-full`} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--aa-muted)]">Phone</label>
              <input className={`${wbInputCls} w-full`} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Website</label>
            <input className={`${wbInputCls} w-full`} value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Address / City</label>
            <input className={`${wbInputCls} w-full`} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>

          {mode === 'id' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--aa-muted)]">ID Number</label>
                <input className={`${wbInputCls} w-full font-mono`} value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--aa-muted)]">Valid Thru</label>
                <input className={`${wbInputCls} w-full`} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <label className={`${wbBtnSecondaryCls} cursor-pointer justify-center`}>
              <Upload className="w-3.5 h-3.5" /> {logoUrl ? 'Change Logo' : 'Upload Logo'}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleImageUpload(e.target.files?.[0], 'logo')} />
            </label>
            {mode === 'id' && (
              <label className={`${wbBtnSecondaryCls} cursor-pointer justify-center`}>
                <Upload className="w-3.5 h-3.5" /> {photoUrl ? 'Change Photo' : 'Upload Photo'}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => handleImageUpload(e.target.files?.[0], 'photo')} />
              </label>
            )}
          </div>

          <label className="flex items-center justify-between pt-2 border-t border-[var(--aa-border)] text-xs text-[var(--aa-text)] cursor-pointer">
            <span>Embed scannable vCard QR code</span>
            <input
              type="checkbox"
              checked={includeQr}
              onChange={(e) => setIncludeQr(e.target.checked)}
              className="w-4 h-4 accent-[#7654F6]"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
