import { useEffect, useMemo, useState } from 'react';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { Download, Plus, Trash2, Upload } from 'lucide-react';
import { wbBtnPrimaryCls, wbBtnSecondaryCls, wbInputCls, wbSelectCls } from './WorkbenchPrimitives';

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

// Replace characters unsupported by WinAnsi/Helvetica so pdf-lib never throws
function pdfSafe(text: string): string {
  return (text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '');
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = pdfSafe(text).split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/* =====================================================================
 * INVOICE PDF GENERATOR
 * ===================================================================== */

interface InvoiceItem {
  id: string;
  description: string;
  qty: number;
  rate: number;
}

const CURRENCIES = [
  { code: 'PKR', label: 'PKR (Rs.)', prefix: 'Rs. ' },
  { code: 'USD', label: 'USD ($)', prefix: '$' },
  { code: 'EUR', label: 'EUR (€)', prefix: 'EUR ' },
  { code: 'GBP', label: 'GBP (£)', prefix: 'GBP ' },
  { code: 'AED', label: 'AED', prefix: 'AED ' },
  { code: 'SAR', label: 'SAR', prefix: 'SAR ' },
];

export function InvoicePdfStudio() {
  const today = new Date().toISOString().slice(0, 10);
  const dueDefault = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const [currency, setCurrency] = useState('PKR');
  const [invoiceNumber, setInvoiceNumber] = useState('INV-2026-001');
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(dueDefault);
  const [fromName, setFromName] = useState('AAHORA Technologies');
  const [fromDetails, setFromDetails] = useState('aahora@ahsanali.bond\nIslamabad, Pakistan');
  const [toName, setToName] = useState('Client Name');
  const [toDetails, setToDetails] = useState('client@company.com\nCity, Country');
  const [taxPct, setTaxPct] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('Thank you for your business. Please remit payment by the due date.');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([
    { id: '1', description: 'Product Design & Web Development', qty: 1, rate: 45000 },
    { id: '2', description: 'SEO & Performance Optimization', qty: 1, rate: 15000 },
  ]);
  const [exporting, setExporting] = useState(false);

  const cur = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.rate) || 0), 0);
    const disc = Math.max(0, Number(discount) || 0);
    const taxable = Math.max(0, subtotal - disc);
    const tax = (taxable * (Math.max(0, Number(taxPct) || 0))) / 100;
    const grand = taxable + tax;
    return { subtotal, disc, tax, grand };
  }, [items, taxPct, discount]);

  const fmt = (n: number) =>
    `${cur.prefix}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleLogo = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const r = new FileReader();
    r.onload = () => typeof r.result === 'string' && setLogoDataUrl(r.result);
    r.readAsDataURL(file);
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage([595.28, 841.89]); // A4
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 595.28;
      const H = 841.89;
      const M = 46;

      // Top accent bar
      page.drawRectangle({ x: 0, y: H - 10, width: W, height: 10, color: rgb(0.46, 0.33, 0.96) });

      let y = H - 62;
      if (logoDataUrl) {
        try {
          const bytes = await fetch(logoDataUrl).then((r) => r.arrayBuffer());
          const img = logoDataUrl.includes('image/png') ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
          const ratio = img.width / img.height;
          const lh = 38;
          page.drawImage(img, { x: M, y: y - 24, width: lh * ratio, height: lh });
          y -= 42;
        } catch {
          // Ignore unsupported image bytes
        }
      }

      page.drawText(pdfSafe(fromName), { x: M, y, size: 17, font: bold, color: rgb(0.06, 0.05, 0.1) });
      page.drawText('INVOICE', { x: W - M - bold.widthOfTextAtSize('INVOICE', 24), y: H - 66, size: 24, font: bold, color: rgb(0.46, 0.33, 0.96) });
      page.drawText(pdfSafe(`# ${invoiceNumber}`), {
        x: W - M - font.widthOfTextAtSize(pdfSafe(`# ${invoiceNumber}`), 10),
        y: H - 84,
        size: 10,
        font,
        color: rgb(0.4, 0.38, 0.48),
      });

      y -= 16;
      for (const line of fromDetails.split(/\r?\n/)) {
        page.drawText(pdfSafe(line), { x: M, y, size: 9.5, font, color: rgb(0.38, 0.36, 0.45) });
        y -= 13;
      }

      // Bill To & Dates row
      y = Math.min(y - 18, H - 155);
      page.drawText('BILL TO', { x: M, y, size: 8.5, font: bold, color: rgb(0.46, 0.33, 0.96) });
      page.drawText('ISSUE DATE', { x: W - M - 165, y, size: 8.5, font: bold, color: rgb(0.46, 0.33, 0.96) });
      page.drawText('DUE DATE', { x: W - M - 75, y, size: 8.5, font: bold, color: rgb(0.46, 0.33, 0.96) });

      y -= 15;
      page.drawText(pdfSafe(toName), { x: M, y, size: 11.5, font: bold, color: rgb(0.06, 0.05, 0.1) });
      page.drawText(pdfSafe(issueDate), { x: W - M - 165, y, size: 10, font, color: rgb(0.2, 0.18, 0.28) });
      page.drawText(pdfSafe(dueDate), { x: W - M - 75, y, size: 10, font, color: rgb(0.2, 0.18, 0.28) });

      y -= 14;
      for (const line of toDetails.split(/\r?\n/)) {
        page.drawText(pdfSafe(line), { x: M, y, size: 9.5, font, color: rgb(0.38, 0.36, 0.45) });
        y -= 13;
      }

      // Table Header
      y -= 24;
      page.drawRectangle({ x: M, y: y - 8, width: W - M * 2, height: 24, color: rgb(0.95, 0.94, 0.98) });
      page.drawText('DESCRIPTION', { x: M + 10, y, size: 8.5, font: bold, color: rgb(0.2, 0.18, 0.28) });
      page.drawText('QTY', { x: W - M - 205, y, size: 8.5, font: bold, color: rgb(0.2, 0.18, 0.28) });
      page.drawText('RATE', { x: W - M - 140, y, size: 8.5, font: bold, color: rgb(0.2, 0.18, 0.28) });
      page.drawText('AMOUNT', { x: W - M - 60, y, size: 8.5, font: bold, color: rgb(0.2, 0.18, 0.28) });
      y -= 26;

      for (const item of items) {
        const lineTotal = (Number(item.qty) || 0) * (Number(item.rate) || 0);
        const descLines = wrapLines(item.description || 'Item', font, 10, W - M * 2 - 225);
        for (let i = 0; i < descLines.length; i++) {
          page.drawText(descLines[i], { x: M + 10, y, size: 10, font, color: rgb(0.08, 0.07, 0.14) });
          if (i === 0) {
            page.drawText(String(item.qty), { x: W - M - 205, y, size: 10, font, color: rgb(0.2, 0.18, 0.28) });
            page.drawText(pdfSafe(fmt(Number(item.rate) || 0)), { x: W - M - 140, y, size: 9.5, font, color: rgb(0.2, 0.18, 0.28) });
            const amtStr = pdfSafe(fmt(lineTotal));
            page.drawText(amtStr, { x: W - M - 10 - font.widthOfTextAtSize(amtStr, 9.5), y, size: 9.5, font: bold, color: rgb(0.08, 0.07, 0.14) });
          }
          y -= 15;
        }
        page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.5, color: rgb(0.88, 0.87, 0.92) });
        y -= 10;
      }

      // Totals
      y -= 12;
      const totX = W - M - 190;
      const drawTotalRow = (label: string, val: string, isGrand = false) => {
        if (isGrand) {
          page.drawRectangle({ x: totX - 10, y: y - 8, width: 200, height: 28, color: rgb(0.08, 0.07, 0.13) });
          page.drawText(label, { x: totX, y: y + 1, size: 10, font: bold, color: rgb(1, 1, 1) });
          const v = pdfSafe(val);
          page.drawText(v, { x: W - M - 10 - bold.widthOfTextAtSize(v, 11), y: y + 1, size: 11, font: bold, color: rgb(1, 1, 1) });
          y -= 32;
        } else {
          page.drawText(label, { x: totX, y, size: 9.5, font, color: rgb(0.38, 0.36, 0.45) });
          const v = pdfSafe(val);
          page.drawText(v, { x: W - M - 10 - font.widthOfTextAtSize(v, 9.5), y, size: 9.5, font, color: rgb(0.1, 0.08, 0.16) });
          y -= 18;
        }
      };
      drawTotalRow('Subtotal', fmt(totals.subtotal));
      if (totals.disc > 0) drawTotalRow('Discount', `-${fmt(totals.disc)}`);
      if (totals.tax > 0) drawTotalRow(`Tax (${taxPct}%)`, fmt(totals.tax));
      y -= 4;
      drawTotalRow('TOTAL DUE', fmt(totals.grand), true);

      // Notes
      if (notes.trim()) {
        y -= 16;
        page.drawText('NOTES', { x: M, y, size: 8.5, font: bold, color: rgb(0.46, 0.33, 0.96) });
        y -= 14;
        for (const l of wrapLines(notes, font, 9.5, W - M * 2)) {
          page.drawText(l, { x: M, y, size: 9.5, font, color: rgb(0.38, 0.36, 0.45) });
          y -= 13;
        }
      }

      const bytes = await doc.save();
      triggerDownload(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), `${invoiceNumber || 'invoice'}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Editor Form */}
      <div className="xl:col-span-6 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Invoice #</label>
            <input className={`${wbInputCls} w-full font-mono text-xs`} value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Currency</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${wbSelectCls} w-full`}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1 col-span-2 sm:col-span-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Logo</label>
            <label className={`${wbBtnSecondaryCls} w-full h-10 justify-center cursor-pointer`}>
              <Upload className="w-3.5 h-3.5" /> {logoDataUrl ? 'Change' : 'Upload'}
              <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => handleLogo(e.target.files?.[0])} />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Issue Date</label>
            <input type="date" className={`${wbInputCls} w-full`} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Due Date</label>
            <input type="date" className={`${wbInputCls} w-full`} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">From (Business)</label>
            <input className={`${wbInputCls} w-full`} value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Your Company" />
            <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-16 resize-none" value={fromDetails} onChange={(e) => setFromDetails(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Bill To (Client)</label>
            <input className={`${wbInputCls} w-full`} value={toName} onChange={(e) => setToName(e.target.value)} placeholder="Client Name" />
            <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-16 resize-none" value={toDetails} onChange={(e) => setToDetails(e.target.value)} />
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--aa-border)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--aa-text)]">Line Items</span>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, { id: String(Date.now()), description: '', qty: 1, rate: 0 }])}
              className="text-xs text-[var(--aa-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>
          {items.map((it) => (
            <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
              <input
                className={`${wbInputCls} col-span-6 h-9 text-xs`}
                placeholder="Description"
                value={it.description}
                onChange={(e) => setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, description: e.target.value } : x)))}
              />
              <input
                type="number"
                min={0}
                className={`${wbInputCls} col-span-2 h-9 text-xs`}
                value={it.qty}
                onChange={(e) => setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, qty: Number(e.target.value) } : x)))}
              />
              <input
                type="number"
                min={0}
                className={`${wbInputCls} col-span-3 h-9 text-xs`}
                value={it.rate}
                onChange={(e) => setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, rate: Number(e.target.value) } : x)))}
              />
              <button
                type="button"
                disabled={items.length === 1}
                onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                className="col-span-1 h-9 flex items-center justify-center text-[var(--aa-muted)] hover:text-rose-500 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Tax (%)</label>
            <input type="number" min={0} max={100} className={`${wbInputCls} w-full`} value={taxPct} onChange={(e) => setTaxPct(Number(e.target.value))} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Discount ({cur.code})</label>
            <input type="number" min={0} className={`${wbInputCls} w-full`} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[var(--aa-muted)]">Payment Notes / Terms</label>
          <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-16 resize-none" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <button type="button" onClick={handleExportPdf} disabled={exporting} className={`${wbBtnPrimaryCls} w-full`}>
          <Download className="w-4 h-4" /> Download Invoice PDF
        </button>
      </div>

      {/* Live Print Preview */}
      <div className="xl:col-span-6 rounded-2xl border border-[var(--aa-border)] bg-white text-[#0F0D1A] shadow-xl overflow-hidden">
        <div className="h-2 bg-[#7654F6]" />
        <div className="p-6 sm:p-8 space-y-6 text-xs">
          <div className="flex justify-between items-start gap-4">
            <div className="space-y-1.5">
              {logoDataUrl && <img src={logoDataUrl} alt="Logo" className="h-10 w-auto object-contain mb-2" />}
              <div className="font-display text-lg font-bold">{fromName}</div>
              <div className="text-[#5C5870] whitespace-pre-line">{fromDetails}</div>
            </div>
            <div className="text-right">
              <div className="font-display text-2xl font-extrabold text-[#7654F6] tracking-tight">INVOICE</div>
              <div className="font-mono text-[11px] text-[#5C5870] mt-0.5"># {invoiceNumber}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#ECEAF4]">
            <div className="col-span-1">
              <div className="text-[10px] font-bold text-[#7654F6] uppercase tracking-wider mb-1">Bill To</div>
              <div className="font-semibold">{toName}</div>
              <div className="text-[#5C5870] whitespace-pre-line">{toDetails}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#7654F6] uppercase tracking-wider mb-1">Issue Date</div>
              <div>{issueDate}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-[#7654F6] uppercase tracking-wider mb-1">Due Date</div>
              <div>{dueDate}</div>
            </div>
          </div>

          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F2FA] text-[10px] uppercase tracking-wider text-[#433F58]">
                <th className="py-2 px-3 rounded-l">Description</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-3 text-right rounded-r">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEAF4]">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2.5 px-3">{it.description || 'Item'}</td>
                  <td className="py-2.5 px-2 text-right font-mono">{it.qty}</td>
                  <td className="py-2.5 px-2 text-right font-mono">{fmt(Number(it.rate) || 0)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold">
                    {fmt((Number(it.qty) || 0) * (Number(it.rate) || 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end">
            <div className="w-60 space-y-1.5">
              <div className="flex justify-between text-[#5C5870]">
                <span>Subtotal</span>
                <span className="font-mono">{fmt(totals.subtotal)}</span>
              </div>
              {totals.disc > 0 && (
                <div className="flex justify-between text-[#5C5870]">
                  <span>Discount</span>
                  <span className="font-mono">-{fmt(totals.disc)}</span>
                </div>
              )}
              {totals.tax > 0 && (
                <div className="flex justify-between text-[#5C5870]">
                  <span>Tax ({taxPct}%)</span>
                  <span className="font-mono">{fmt(totals.tax)}</span>
                </div>
              )}
              <div className="flex justify-between bg-[#0F0D1A] text-white px-3 py-2 rounded-lg font-semibold mt-2">
                <span>TOTAL DUE</span>
                <span className="font-mono">{fmt(totals.grand)}</span>
              </div>
            </div>
          </div>

          {notes.trim() && (
            <div className="pt-4 border-t border-[#ECEAF4]">
              <div className="text-[10px] font-bold text-[#7654F6] uppercase tracking-wider mb-1">Notes</div>
              <p className="text-[#5C5870] leading-relaxed">{notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * RESUME & CV PDF BUILDER
 * ===================================================================== */

interface ExperienceEntry {
  id: string;
  role: string;
  company: string;
  period: string;
  bullets: string;
}

const RESUME_STORAGE_KEY = 'aahora_resume_draft_v1';

export function ResumeBuilderStudio() {
  const [fullName, setFullName] = useState('Ahsan Ali');
  const [headline, setHeadline] = useState('Full-Stack Software Engineer');
  const [contact, setContact] = useState('aahora@ahsanali.bond · Islamabad, Pakistan · github.com/username');
  const [summary, setSummary] = useState(
    'Product-focused software engineer specializing in modern React, TypeScript, and scalable SaaS platforms. Experienced in shipping fast, accessible, privacy-first web applications.'
  );
  const [skills, setSkills] = useState('TypeScript, React, Node.js, Express, Tailwind CSS, PostgreSQL, REST APIs, Security');
  const [education, setEducation] = useState('B.S. Computer Science — University Name (2020 - 2024)');
  const [accent, setAccent] = useState<'violet' | 'charcoal' | 'teal'>('violet');
  const [experiences, setExperiences] = useState<ExperienceEntry[]>([
    {
      id: 'e1',
      role: 'Senior Frontend Engineer',
      company: 'AAHORA Technologies',
      period: '2024 - Present',
      bullets:
        'Architected a suite of 80+ browser-based PDF, image, and developer utilities.\nImproved core web vitals and mobile responsiveness across all product flows.',
    },
    {
      id: 'e2',
      role: 'Software Engineer',
      company: 'Digital Studio',
      period: '2022 - 2024',
      bullets:
        'Delivered full-stack client portals using React, Node.js, and SQL databases.\nAutomated testing and CI deployments, reducing release regressions by 40%.',
    },
  ]);
  const [exporting, setExporting] = useState(false);

  // Restore saved draft once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RESUME_STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.fullName) setFullName(d.fullName);
      if (d.headline) setHeadline(d.headline);
      if (d.contact) setContact(d.contact);
      if (d.summary) setSummary(d.summary);
      if (d.skills) setSkills(d.skills);
      if (d.education) setEducation(d.education);
      if (Array.isArray(d.experiences) && d.experiences.length) setExperiences(d.experiences);
    } catch {
      // Ignore corrupt draft
    }
  }, []);

  // Autosave
  useEffect(() => {
    try {
      localStorage.setItem(
        RESUME_STORAGE_KEY,
        JSON.stringify({ fullName, headline, contact, summary, skills, education, experiences })
      );
    } catch {
      // Ignore quota errors
    }
  }, [fullName, headline, contact, summary, skills, education, experiences]);

  const accentHex = accent === 'violet' ? '#7654F6' : accent === 'teal' ? '#0F766E' : '#18181B';
  const accentRgb = accent === 'violet' ? rgb(0.46, 0.33, 0.96) : accent === 'teal' ? rgb(0.06, 0.46, 0.43) : rgb(0.09, 0.09, 0.11);

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage([595.28, 841.89]);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const W = 595.28;
      const H = 841.89;
      const M = 48;
      const maxW = W - M * 2;
      let y = H - 56;

      page.drawText(pdfSafe(fullName), { x: M, y, size: 22, font: bold, color: rgb(0.06, 0.05, 0.1) });
      y -= 18;
      page.drawText(pdfSafe(headline), { x: M, y, size: 11.5, font: bold, color: accentRgb });
      y -= 15;
      page.drawText(pdfSafe(contact), { x: M, y, size: 9, font, color: rgb(0.38, 0.36, 0.45) });
      y -= 12;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.4, color: accentRgb });
      y -= 22;

      const drawSectionHeader = (title: string) => {
        page.drawText(title.toUpperCase(), { x: M, y, size: 9.5, font: bold, color: accentRgb });
        y -= 15;
      };

      if (summary.trim()) {
        drawSectionHeader('Profile Summary');
        for (const l of wrapLines(summary, font, 9.8, maxW)) {
          page.drawText(l, { x: M, y, size: 9.8, font, color: rgb(0.16, 0.15, 0.22) });
          y -= 13.5;
        }
        y -= 12;
      }

      if (experiences.length) {
        drawSectionHeader('Experience');
        for (const exp of experiences) {
          page.drawText(pdfSafe(`${exp.role} - ${exp.company}`), { x: M, y, size: 10.5, font: bold, color: rgb(0.06, 0.05, 0.1) });
          const pText = pdfSafe(exp.period);
          page.drawText(pText, { x: W - M - font.widthOfTextAtSize(pText, 9), y, size: 9, font, color: rgb(0.4, 0.38, 0.48) });
          y -= 14;
          for (const rawBullet of exp.bullets.split(/\r?\n/).map((b) => b.trim()).filter(Boolean)) {
            const wrapped = wrapLines(rawBullet, font, 9.5, maxW - 14);
            wrapped.forEach((wl, idx) => {
              if (idx === 0) page.drawText('-', { x: M + 4, y, size: 9.5, font: bold, color: accentRgb });
              page.drawText(wl, { x: M + 14, y, size: 9.5, font, color: rgb(0.2, 0.18, 0.28) });
              y -= 13;
            });
          }
          y -= 9;
        }
        y -= 6;
      }

      if (education.trim()) {
        drawSectionHeader('Education');
        for (const l of wrapLines(education, font, 9.8, maxW)) {
          page.drawText(l, { x: M, y, size: 9.8, font, color: rgb(0.16, 0.15, 0.22) });
          y -= 13.5;
        }
        y -= 12;
      }

      if (skills.trim()) {
        drawSectionHeader('Skills');
        for (const l of wrapLines(skills, font, 9.5, maxW)) {
          page.drawText(l, { x: M, y, size: 9.5, font, color: rgb(0.16, 0.15, 0.22) });
          y -= 13.5;
        }
      }

      const bytes = await doc.save();
      const slug = (fullName || 'resume').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), `${slug}-resume.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-6 rounded-2xl border border-[var(--aa-border)] bg-[var(--aa-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--aa-muted)]">Accent Tone</span>
          <div className="flex gap-1.5">
            {(['violet', 'charcoal', 'teal'] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAccent(a)}
                className={`px-2.5 py-1 rounded-md border text-[11px] capitalize cursor-pointer ${
                  accent === a
                    ? 'border-[var(--aa-primary)] bg-[var(--aa-primary)]/10 text-[var(--aa-text)] font-medium'
                    : 'border-[var(--aa-border)] text-[var(--aa-muted)]'
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Full Name</label>
            <input className={`${wbInputCls} w-full`} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--aa-muted)]">Professional Headline</label>
            <input className={`${wbInputCls} w-full`} value={headline} onChange={(e) => setHeadline(e.target.value)} />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[var(--aa-muted)]">Contact Details (Email · City · Links)</label>
          <input className={`${wbInputCls} w-full`} value={contact} onChange={(e) => setContact(e.target.value)} />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[var(--aa-muted)]">Profile Summary</label>
          <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-20 resize-y" value={summary} onChange={(e) => setSummary(e.target.value)} />
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--aa-border)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--aa-text)]">Experience</span>
            <button
              type="button"
              onClick={() =>
                setExperiences((prev) => [
                  ...prev,
                  { id: String(Date.now()), role: '', company: '', period: '', bullets: '' },
                ])
              }
              className="text-xs text-[var(--aa-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Role
            </button>
          </div>
          {experiences.map((exp) => (
            <div key={exp.id} className="rounded-xl border border-[var(--aa-border)] p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  className={`${wbInputCls} flex-1 h-9 text-xs`}
                  placeholder="Job Title"
                  value={exp.role}
                  onChange={(e) => setExperiences((prev) => prev.map((x) => (x.id === exp.id ? { ...x, role: e.target.value } : x)))}
                />
                <input
                  className={`${wbInputCls} w-32 h-9 text-xs`}
                  placeholder="2023 - Now"
                  value={exp.period}
                  onChange={(e) => setExperiences((prev) => prev.map((x) => (x.id === exp.id ? { ...x, period: e.target.value } : x)))}
                />
                <button
                  type="button"
                  onClick={() => setExperiences((prev) => prev.filter((x) => x.id !== exp.id))}
                  className="text-[var(--aa-muted)] hover:text-rose-500 p-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                className={`${wbInputCls} w-full h-9 text-xs`}
                placeholder="Company"
                value={exp.company}
                onChange={(e) => setExperiences((prev) => prev.map((x) => (x.id === exp.id ? { ...x, company: e.target.value } : x)))}
              />
              <textarea
                className="aa-field w-full p-2 rounded-lg text-xs h-16 resize-y"
                placeholder="One achievement per line..."
                value={exp.bullets}
                onChange={(e) => setExperiences((prev) => prev.map((x) => (x.id === exp.id ? { ...x, bullets: e.target.value } : x)))}
              />
            </div>
          ))}
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[var(--aa-muted)]">Education</label>
          <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-14 resize-y" value={education} onChange={(e) => setEducation(e.target.value)} />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-[var(--aa-muted)]">Skills (comma-separated)</label>
          <textarea className="aa-field w-full p-2.5 rounded-lg text-xs h-14 resize-y" value={skills} onChange={(e) => setSkills(e.target.value)} />
        </div>

        <button type="button" onClick={handleExportPdf} disabled={exporting} className={`${wbBtnPrimaryCls} w-full`}>
          <Download className="w-4 h-4" /> Export ATS Resume PDF
        </button>
        <p className="text-[11px] text-[var(--aa-muted)] text-center">Draft autosaves locally in your browser.</p>
      </div>

      {/* A4 Live Preview */}
      <div className="xl:col-span-6 rounded-2xl border border-[var(--aa-border)] bg-white text-[#0F0D1A] shadow-xl p-7 sm:p-9 space-y-5 text-xs">
        <div className="border-b-2 pb-4" style={{ borderColor: accentHex }}>
          <h2 className="font-display text-2xl font-bold tracking-tight">{fullName}</h2>
          <div className="font-semibold text-sm mt-0.5" style={{ color: accentHex }}>{headline}</div>
          <div className="text-[11px] text-[#5C5870] mt-1">{contact}</div>
        </div>

        {summary.trim() && (
          <div className="space-y-1">
            <h3 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: accentHex }}>Profile Summary</h3>
            <p className="text-[#2D2A3D] leading-relaxed">{summary}</p>
          </div>
        )}

        {experiences.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: accentHex }}>Experience</h3>
            {experiences.map((exp) => (
              <div key={exp.id} className="space-y-1">
                <div className="flex justify-between items-baseline gap-2">
                  <div className="font-bold text-[12px]">
                    {exp.role || 'Role'} <span className="font-normal text-[#5C5870]">· {exp.company}</span>
                  </div>
                  <div className="text-[11px] text-[#5C5870] shrink-0">{exp.period}</div>
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[#2D2A3D] leading-relaxed">
                  {exp.bullets.split(/\r?\n/).map((b) => b.trim()).filter(Boolean).map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {education.trim() && (
          <div className="space-y-1">
            <h3 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: accentHex }}>Education</h3>
            <p className="text-[#2D2A3D] whitespace-pre-line">{education}</p>
          </div>
        )}

        {skills.trim() && (
          <div className="space-y-1.5">
            <h3 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: accentHex }}>Skills</h3>
            <div className="flex flex-wrap gap-1.5">
              {skills.split(',').map((s) => s.trim()).filter(Boolean).map((s) => (
                <span key={s} className="px-2 py-0.5 rounded bg-[#F4F2FA] text-[#2D2A3D] text-[11px]">
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
