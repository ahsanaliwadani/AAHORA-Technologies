import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Bug,
  Check,
  CheckCircle2,
  Cookie,
  Copy,
  Download,
  FileText,
  HelpCircle,
  Lightbulb,
  Lock,
  Mail,
  MessageSquare,
  Printer,
  Scale,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { api } from '../lib/api';
import { openCookiePreferences } from '../lib/cookieConsent';
import { downloadText } from '../lib/devUtils';
import type { AppRoute } from '../types/toolnova';
import { BrandEmblem, BrandLogo } from './BrandLogo';

const LEGAL_EFFECTIVE_DATE = 'December 27, 2026';

interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  callout?: { tone: 'info' | 'warn'; title: string; text: string };
}

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    id: 'overview',
    title: '1. Overview & Operator',
    paragraphs: [
      'This Privacy Policy explains how AAHORA Technologies ("AAHORA", "we", "our", or "us"), founded by Ahsan Ali, handles information when you visit or use AAHORA Tools, AAHORA PDF Studio, AAHORA Dev, and related web services (collectively, the "Services").',
      'We design the platform on a privacy-first, browser-first model: most utilities run completely on your device so sensitive documents, images, code snippets, and data never leave your browser.',
    ],
  },
  {
    id: 'local-processing',
    title: '2. Browser-First Processing',
    paragraphs: [
      'The vast majority of tools on AAHORA — including AAHORA PDF Studio, PDF merge/split/rotate/watermark/form utilities, image converters, code formatters, text utilities, CSV/JSON converters, QR generators, password generators, and client-side hash tools — run directly in your browser using JavaScript and WebAssembly.',
    ],
    bullets: [
      'Files opened in browser-mode tools are processed inside your browser memory and are not uploaded to AAHORA servers.',
      'Draft PDF Studio documents, scratch notes, checklists, and guest favorite tools may be saved inside your browser storage (IndexedDB / browser storage) for convenience.',
      'You can clear stored drafts and preferences at any time by clearing your browser site data.',
    ],
    callout: {
      tone: 'info',
      title: 'Zero unnecessary uploads',
      text: 'When a tool is labeled as processing on your device, your document contents never traverse our servers.',
    },
  },
  {
    id: 'server-lookups',
    title: '3. Server-Assisted Lookups & Safeguards',
    paragraphs: [
      'A small set of clearly labeled network and SEO inspection tools (such as DNS Lookup, HTTP Header Inspector, Meta Tag/OpenGraph Inspector, Redirect Checker, and the API Request Builder) require outbound requests to public destinations on the internet.',
    ],
    bullets: [
      'Only the specific public URL, domain name, or request payload you explicitly submit is forwarded to our backend lookup route.',
      'To protect against abuse and server-side request forgery (SSRF), private, loopback, link-local, carrier-grade NAT, multicast, and internal hostnames (.localhost, .local, .internal, cloud metadata addresses) are blocked.',
      'Outbound requests enforce strict timeouts, redirect re-validation, stripped sensitive headers, and bounded response size limits.',
    ],
  },
  {
    id: 'data-collected',
    title: '4. Information We Collect',
    paragraphs: [
      'You can use most AAHORA utilities without creating an account. If you choose to register, save projects, or contact support, we collect only the information needed to deliver those features:',
    ],
    bullets: [
      'Account details: Your display name, email address, optional Google profile identifier/avatar when signing in with Google, and a salted cryptographic hash of your password (never plaintext).',
      'Payment verification records: If you upgrade to a paid plan via NayaPay/Raast, we record the order reference, expected PKR amount, submitted transaction ID, and verification status (never bank passwords or card numbers).',
      'Saved projects & preferences: Code snippets, text drafts, and favorite tools you explicitly save while signed in.',
      'Tool usage metadata: When tools are opened, lightweight operational entries (tool ID, tool name, processing mode, status, and timestamp) may be recorded for quota tracking and dashboard history. File contents are never included in these logs.',
      'Support requests: Name, email address, subject, and message submitted through the Contact Support form.',
    ],
  },
  {
    id: 'how-we-use',
    title: '5. How We Use Information',
    paragraphs: ['We use collected information strictly to operate, secure, and improve the Services:'],
    bullets: [
      'Authenticate your account, sync favorites, and manage saved workspace projects.',
      'Apply plan quotas, enforce rate limits, and protect server-assisted endpoints from misuse.',
      'Respond to support inquiries, bug reports, and business onboarding requests.',
      'Diagnose reliability issues and maintain platform performance.',
    ],
    callout: {
      tone: 'info',
      title: 'No selling of personal data',
      text: 'AAHORA Technologies does not sell, rent, or broker your personal information or uploaded documents to third parties.',
    },
  },
  {
    id: 'cookies-analytics',
    title: '6. Cookies, Browser Storage & Optional Analytics',
    paragraphs: [
      'AAHORA keeps browser storage minimal and functional:',
    ],
    bullets: [
      'Essential cookies & client storage: When signed in, an HttpOnly session cookie (aahora_session) keeps your account authenticated securely and is cleared on sign-out or password change. Favorite tools, theme, consent choices, scratchpad notes, and optional PDF Studio drafts are stored in your browser.',
      'Optional analytics: Analytics tags (such as Google Analytics 4) are inactive by default and load only if configured by the site operator and after you grant Analytics consent in Cookie Preferences.',
      'Search verification tags: Public meta verification tags do not track visitors or set cookies.',
    ],
  },
  {
    id: 'security',
    title: '7. Security Practices',
    paragraphs: [
      'We follow practical defense-in-depth engineering practices to safeguard platform accounts and API routes:',
    ],
    bullets: [
      'Passwords are stored using per-user randomly salted scrypt hashes and verified in constant time.',
      'API inputs are validated with strict schemas, Markdown previews are sanitized prior to rendering, and rate limiting protects authentication, support, usage, job, and network routes.',
      'No method of internet transmission or electronic storage is 100% immune to risk; please use strong, unique passwords for your account.',
    ],
  },
  {
    id: 'retention-rights',
    title: '8. Data Retention & Your Rights',
    paragraphs: [
      'We retain account data and saved projects while your account remains active, and operational logs only as needed to maintain recent history and service integrity (capped internally to prevent unbounded retention).',
      'Depending on your location, you may request access to, correction of, or deletion of your account information, saved projects, or support tickets at any time. You can also remove saved projects directly in your Dashboard and clear browser-stored drafts in your browser settings.',
    ],
  },
  {
    id: 'children',
    title: '9. Children’s Privacy',
    paragraphs: [
      'AAHORA is intended for general audiences and professionals. We do not knowingly collect personal information from children under 13 (or the minimum age required in your jurisdiction). If you believe a child has submitted personal data, please contact us so we can promptly remove it.',
    ],
  },
  {
    id: 'changes-contact',
    title: '10. Changes to This Policy & Contact',
    paragraphs: [
      'We may update this Privacy Policy as we add new tools or update operational practices. The "Last updated" date at the top of this page reflects the latest revision.',
      'Questions about privacy, data requests, or security concerns can be sent directly through our Contact Support page.',
    ],
  },
];

const TERMS_SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    title: '1. Acceptance of Terms',
    paragraphs: [
      'By accessing or using AAHORA ("AAHORA Technologies", founded by Ahsan Ali), including AAHORA Tools, AAHORA PDF Studio, and AAHORA Dev, you agree to be bound by these Terms of Service and our Privacy Policy.',
      'If you are using the Services on behalf of an organization, you confirm that you have authority to accept these Terms on its behalf. If you do not agree, please discontinue use of the Services.',
    ],
  },
  {
    id: 'services',
    title: '2. Description of the Services',
    paragraphs: [
      'AAHORA provides online productivity utilities covering PDF editing and management, image and file conversion, developer encoding/formatting, text and data transformation, QR/barcode utilities, SEO checks, network lookups, and everyday workspace tools.',
      'We may add, modify, pause, or retire individual tools to maintain reliability, security, and quality across the platform.',
    ],
  },
  {
    id: 'accounts',
    title: '3. Accounts & Security Responsibilities',
    paragraphs: [
      'Many utilities are available without signing in. Creating an account unlocks saved projects, synced favorites, usage history, and plan management.',
    ],
    bullets: [
      'Provide accurate account details and keep your login credentials confidential.',
      'You are responsible for activity conducted under your account and must notify us promptly if you suspect unauthorized access.',
      'Administrator access is restricted exclusively to authorized platform operators.',
    ],
  },
  {
    id: 'acceptable-use',
    title: '4. Acceptable Use Policy',
    paragraphs: [
      'You agree to use AAHORA only for lawful purposes and only on files, content, URLs, and domains that you own or are explicitly authorized to process or inspect. You must not:',
    ],
    bullets: [
      'Use network, DNS, HTTP inspection, or API Request Builder tools to scan, probe, attack, or disrupt third-party or private/internal infrastructure without permission.',
      'Attempt to bypass SSRF protections, rate limits, authentication gates, or plan quotas.',
      'Upload or distribute malware, unlawful content, or material infringing another party’s intellectual property rights.',
      'Reverse-engineer, interfere with, or overload platform infrastructure or automated endpoints.',
    ],
  },
  {
    id: 'pdf-disclosures',
    title: '5. PDF Studio Signatures & Text Editing Disclosures',
    paragraphs: [
      'Please review these important technical disclosures before relying on edited PDFs for formal, legal, or regulatory submissions:',
    ],
    bullets: [
      'Visual signatures: Signatures drawn, typed, or placed inside AAHORA PDF Studio are visual image annotations suitable for everyday approvals and agreements. They are not legally qualified PKI/eIDAS digital certificates.',
      'Existing-text editing: When modifying existing PDF text with the Edit Text tool, AAHORA places a background-matched cover mask over the original line and draws your replacement wording as vector text with matched font family, size, style, and color. It does not rewrite embedded low-level binary font glyph streams.',
      'Original backups: Always keep a backup of your original documents and inspect exported PDFs before signing, filing, or sending them externally.',
    ],
    callout: {
      tone: 'warn',
      title: 'Always verify critical documents',
      text: 'For government-mandated PKI/eIDAS digital signatures or court-certified filings, use a qualified certificate authority and verify the final exported file.',
    },
  },
  {
    id: 'ip',
    title: '6. Your Content & Intellectual Property',
    paragraphs: [
      'You retain full ownership of all documents, images, code, text, and data you open or process using AAHORA. We claim no ownership rights over your content.',
      'The AAHORA name, AA emblem logo, visual identity, interface design, documentation, and underlying platform software remain the exclusive property of AAHORA Technologies and its licensors.',
    ],
  },
  {
    id: 'subscriptions',
    title: '7. Plans, Quotas & Billing',
    paragraphs: [
      'AAHORA offers Free, Pro, and Business tiers governed by published daily operation limits, maximum upload sizes, and batch job limits.',
    ],
    bullets: [
      'Plan features, pricing, and resource quotas may be updated with notice on the Pricing page.',
      'Paid plan upgrades submitted via NayaPay/Raast are matched against verified incoming payment confirmations or reviewed by an administrator before activation.',
      'No separate cloud file-storage quota is bundled into subscription tiers; browser-mode processing happens directly on your device.',
    ],
  },
  {
    id: 'disclaimers',
    title: '8. Disclaimers & Limitation of Liability',
    paragraphs: [
      'The Services are provided "as is" and "as available" without warranties of any kind, whether express or implied, including merchantability, fitness for a particular purpose, uninterrupted uptime, or lossless compatibility with every proprietary file format.',
      'To the maximum extent permitted by applicable law, AAHORA Technologies and its founder, contributors, and affiliates will not be liable for indirect, incidental, special, consequential, or punitive damages, or loss of data, revenue, or profits arising from your use of the Services.',
    ],
  },
  {
    id: 'termination',
    title: '9. Suspension, Termination & Governing Terms',
    paragraphs: [
      'We may suspend or terminate access to accounts or requests that violate these Terms, abuse rate limits, or pose a security risk to the platform or third parties.',
      'If any provision of these Terms is found unenforceable, the remaining provisions continue in full force and effect. Any failure to enforce a right does not constitute a waiver of that right.',
    ],
  },
  {
    id: 'updates-contact',
    title: '10. Updates & Contact Information',
    paragraphs: [
      'We may revise these Terms periodically to reflect new capabilities, legal requirements, or operational changes. Continued use of AAHORA after updated Terms are posted indicates acceptance of the revised Terms.',
      'For questions about these Terms, licensing, or abuse reports, please reach out via our Contact Support page.',
    ],
  },
];

const COOKIES_SECTIONS: LegalSection[] = [
  {
    id: 'overview',
    title: '1. How AAHORA Uses Cookies',
    paragraphs: [
      'AAHORA uses cookies and browser storage (such as localStorage and sessionStorage) to keep the platform running smoothly, preserve your workspace preferences, secure authenticated sessions, and understand overall performance.',
      'You can accept all cookies, reject optional cookies, or customize each optional category at any time using our Cookie Preferences dialog.',
    ],
  },
  {
    id: 'essential',
    title: '2. Essential Cookies (Always Active)',
    paragraphs: [
      'These technologies are strictly necessary for core platform functionality, security, fraud prevention, and account authentication. They cannot be turned off.',
    ],
    bullets: [
      'HttpOnly session authentication cookie (aahora_session) and origin/CSRF security protections.',
      'Remembering your saved Cookie Preferences choice.',
      'Maintaining temporary state during active tool execution and checkout verification.',
    ],
  },
  {
    id: 'analytics',
    title: '3. Analytics Cookies',
    paragraphs: [
      'Analytics cookies help us understand how visitors navigate AAHORA, which tools are most useful, and where errors or slowdowns occur so we can improve reliability and speed.',
      'Optional analytics scripts are only initialized after you grant Analytics consent.',
    ],
  },
  {
    id: 'functional',
    title: '4. Functional Cookies & Storage',
    paragraphs: [
      'Functional storage remembers your personalization preferences for a smoother repeat experience across visits.',
    ],
    bullets: [
      'Dark or light theme selection and workspace layout preferences.',
      'Recently used tools and local favorite tool shortcuts.',
      'Dismissed announcement bar and popup frequency limits.',
    ],
  },
  {
    id: 'marketing',
    title: '5. Marketing Cookies',
    paragraphs: [
      'Where enabled, marketing cookies help measure promotional campaign effectiveness and present relevant platform offers. These remain off if you choose Reject Optional.',
    ],
  },
  {
    id: 'manage',
    title: '6. Managing Your Preferences',
    paragraphs: [
      'You can change or withdraw your consent at any time by clicking "Cookie Preferences" in the website footer or using the button on this page. You may also clear or block cookies in your browser settings.',
    ],
    callout: {
      tone: 'info',
      title: 'Browser-First Privacy',
      text: 'Even when optional cookies are enabled, files processed by browser-mode tools and PDF Studio remain local on your device and are not sent to analytics or advertising services.',
    },
  },
];

export function HelpView({
  contactEmail,
  onNavigate,
}: {
  contactEmail?: string;
  onNavigate?: (r: AppRoute) => void;
}) {
  const supportEmail = contactEmail?.trim() || 'aahora@ahsanali.bond';
  const faqs = [
    {
      q: 'Are my PDFs and files uploaded to a server?',
      a: 'No. AAHORA PDF Studio, PDF/Image converters, Developer formatters, Text, Data, and QR tools process directly inside your browser so sensitive files stay private on your device. Only explicitly labeled live URL, SEO, and DNS checks route through our secure server lookup.',
    },
    {
      q: 'How does existing-text editing work inside AAHORA PDF Studio?',
      a: 'Select the Edit Text tool and click directly on a text line. The editor places a background-matched cover mask over the original line and redraws your updated wording as crisp vector text with matched font family, size, style, and color on export.',
    },
    {
      q: 'Are visual signatures in PDF Studio legally qualified digital signatures?',
      a: 'Placed signatures are crisp visual signatures ideal for everyday agreements, approvals, and contracts. For government-mandated PKI or eIDAS certificates, use a qualified certificate authority.',
    },
    {
      q: 'Do I need to install any software or browser extension?',
      a: 'No installation required. AAHORA runs in modern desktop, tablet, and mobile browsers with both dark and light workspace themes.',
    },
    {
      q: 'Where can I review Privacy Policy and Terms of Service?',
      a: 'Both documents are available anytime from the footer links and cover browser-first privacy, server lookup safeguards, acceptable use, and PDF Studio technical disclosures.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-12 aa-animate-in">
      <div className="flex flex-col sm:flex-row sm:items-center gap-6 pb-8 border-b border-[var(--aa-border)]">
        <BrandEmblem className="w-20 h-20 sm:w-24 sm:h-24" alt="AAHORA Technologies" />
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-semibold text-[var(--aa-text)]">Help Center</h1>
          <p className="text-sm text-[var(--aa-muted)] leading-relaxed">
            Clear answers about AAHORA PDF Studio, browser privacy, file tools, accounts, and plans.
          </p>
        </div>
      </div>

      <div className="divide-y divide-[var(--aa-border)] border-b border-[var(--aa-border)]">
        {faqs.map((f) => (
          <div key={f.q} className="py-5 space-y-1.5">
            <h2 className="font-display font-semibold text-base text-[var(--aa-text)]">{f.q}</h2>
            <p className="text-sm text-[var(--aa-muted)] leading-relaxed">{f.a}</p>
          </div>
        ))}
      </div>

      {onNavigate && (
        <div className="grid sm:grid-cols-3 gap-8 text-xs">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'privacy' })}
            className="group text-left pt-5 border-t border-[var(--aa-border-strong)] cursor-pointer flex flex-col justify-between gap-3"
          >
            <div>
              <ShieldCheck className="w-4 h-4 text-[var(--aa-primary)] mb-2.5" />
              <div className="font-display text-sm font-semibold text-[var(--aa-text)]">Privacy Policy</div>
              <p className="text-[var(--aa-muted)] mt-1 leading-relaxed">How browser processing and data safeguards work.</p>
            </div>
            <span className="inline-flex items-center gap-1 text-[var(--aa-primary)] font-medium group-hover:underline">
              Read policy <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'terms' })}
            className="group text-left pt-5 border-t border-[var(--aa-border-strong)] cursor-pointer flex flex-col justify-between gap-3"
          >
            <div>
              <Scale className="w-4 h-4 text-[var(--aa-primary)] mb-2.5" />
              <div className="font-display text-sm font-semibold text-[var(--aa-text)]">Terms of Service</div>
              <p className="text-[var(--aa-muted)] mt-1 leading-relaxed">Acceptable use, quotas, and PDF disclosures.</p>
            </div>
            <span className="inline-flex items-center gap-1 text-[var(--aa-primary)] font-medium group-hover:underline">
              Read terms <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
          <div className="pt-5 border-t border-[var(--aa-border-strong)] flex flex-col justify-between gap-3">
            <div>
              <Mail className="w-4 h-4 text-[var(--aa-primary)] mb-2.5" />
              <div className="font-display text-sm font-semibold text-[var(--aa-text)]">Contact Support</div>
              <p className="text-[var(--aa-muted)] mt-1 leading-relaxed">
                Send feedback, bug reports, or email{' '}
                <a
                  href={`mailto:${supportEmail}`}
                  className="text-[var(--aa-primary)] hover:underline break-all"
                >
                  {supportEmail}
                </a>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'contact' })}
              className="inline-flex items-center gap-1 text-[var(--aa-primary)] font-medium hover:underline cursor-pointer w-fit"
            >
              Open form <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const CONTACT_TOPICS = [
  {
    id: 'general',
    label: 'General Question',
    desc: 'Product guidance & accounts',
    prefix: 'General inquiry: ',
    icon: MessageSquare,
    accent: 'text-[#A78BFA]',
  },
  {
    id: 'bug',
    label: 'Bug Report',
    desc: 'Tool glitch or unexpected export',
    prefix: 'Bug report: ',
    icon: Bug,
    accent: 'text-[#38BDF8]',
  },
  {
    id: 'feature',
    label: 'Feature Request',
    desc: 'Suggest a new utility or option',
    prefix: 'Feature request: ',
    icon: Lightbulb,
    accent: 'text-amber-300',
  },
  {
    id: 'business',
    label: 'Business & Plans',
    desc: 'Team onboarding or quotas',
    prefix: 'Business inquiry: ',
    icon: Briefcase,
    accent: 'text-[#C4B5FD]',
  },
  {
    id: 'privacy',
    label: 'Privacy & Data',
    desc: 'Deletion, access, or security',
    prefix: 'Privacy request: ',
    icon: ShieldCheck,
    accent: 'text-emerald-300',
  },
] as const;

type ContactTopicId = (typeof CONTACT_TOPICS)[number]['id'];

export function ContactView({
  contactEmail,
  onNavigate,
}: {
  contactEmail?: string;
  onNavigate?: (r: AppRoute) => void;
}) {
  const supportEmail = contactEmail?.trim() || 'aahora@ahsanali.bond';
  const [topic, setTopic] = useState<ContactTopicId>('general');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [ticket, setTicket] = useState<{ id: string; subject: string; topicLabel: string; email: string } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedTopic = CONTACT_TOPICS.find((t) => t.id === topic) || CONTACT_TOPICS[0];

  const handleSelectTopic = (id: ContactTopicId) => {
    setTopic(id);
    const next = CONTACT_TOPICS.find((t) => t.id === id);
    if (!next) return;
    const knownPrefix = CONTACT_TOPICS.find((t) => subject.startsWith(t.prefix));
    if (!subject.trim()) {
      setSubject(next.prefix);
    } else if (knownPrefix) {
      setSubject(next.prefix + subject.slice(knownPrefix.prefix.length));
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (message.trim().length < 10) {
      setError('Please include at least 10 characters in your message so our team has enough context.');
      return;
    }
    setBusy(true);
    try {
      const cleanSubject = subject.trim() || `${selectedTopic.label}`;
      const res = await api.submitSupport({
        name: name.trim(),
        email: email.trim(),
        subject: cleanSubject,
        message: message.trim(),
      });
      setTicket({
        id: res.ticketId.slice(0, 8).toUpperCase(),
        subject: cleanSubject,
        topicLabel: selectedTopic.label,
        email: email.trim(),
      });
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copyTicketId = async () => {
    if (!ticket) return;
    try {
      await navigator.clipboard.writeText(ticket.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
  };

  return (
    <div className="relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(118,84,246,0.18),transparent_70%)]"
      />

      <div className="relative max-w-[1200px] mx-auto px-6 py-12 sm:py-16 space-y-10">
        {/* Hero Banner */}
        <section className="pb-8 border-b border-[var(--aa-border)]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-7">
            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <BrandEmblem className="w-20 h-20 sm:w-24 sm:h-24" alt="AAHORA Technologies" />
              <div className="space-y-2 max-w-xl">
                <div className="text-xs font-medium text-[var(--aa-primary)]">
                  AAHORA Technologies · Support
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[var(--aa-text)]">
                  How can we help?
                </h1>
                <p className="text-sm sm:text-base text-[var(--aa-muted)] leading-relaxed">
                  Reach our team for tool feedback, bug reports, business onboarding, or privacy requests. Every submission creates a tracked ticket, or email{' '}
                  <a
                    href={`mailto:${supportEmail}`}
                    className="font-medium text-[var(--aa-primary)] hover:underline break-all"
                  >
                    {supportEmail}
                  </a>
                  .
                </p>
              </div>
            </div>

            {onNavigate && (
              <div className="flex flex-wrap gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'help' })}
                  className="aa-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 text-[var(--aa-primary)]" />
                  Help Center
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Main 12-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Topic Selector + Guidance */}
          <aside className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--aa-text)]">Choose a topic</h2>
                <p className="text-xs text-[var(--aa-muted)] mt-0.5">
                  Helps route your message and pre-fills the subject line.
                </p>
              </div>

              <div className="divide-y divide-[var(--aa-border)] border-y border-[var(--aa-border)]">
                {CONTACT_TOPICS.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === topic;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTopic(item.id)}
                      className={`w-full text-left py-3.5 px-2 transition-colors flex items-center gap-3.5 cursor-pointer ${
                        active ? 'bg-[var(--aa-primary)]/8' : 'hover:bg-[var(--aa-hover)]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--aa-primary)]' : 'text-[var(--aa-subtle)]'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[var(--aa-text)]">
                          {item.label}
                        </div>
                        <div className="text-xs text-[var(--aa-muted)] truncate">{item.desc}</div>
                      </div>
                      {active && <Check className="w-4 h-4 text-[var(--aa-primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="aa-card rounded-3xl p-6 sm:p-7 space-y-5">
              <h2 className="font-display text-base font-semibold text-[var(--aa-text)]">Before you write</h2>
              <div className="space-y-4 text-xs text-[var(--aa-muted)] leading-relaxed">
                <div className="flex items-start gap-3">
                  <Lock className="w-4 h-4 text-sky-600 dark:text-[#38BDF8] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[var(--aa-text)]">Keep sensitive files private</div>
                    <p className="text-[var(--aa-muted)] mt-0.5">
                      Please never paste passwords, API keys, or confidential PDF contents into a support message.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <FileText className="w-4 h-4 text-[var(--aa-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[var(--aa-text)]">Instant ticket reference</div>
                    <p className="text-[var(--aa-muted)] mt-0.5">
                      After sending, you receive a unique reference code so your request is easy to follow up on.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[var(--aa-text)]">Direct human review</div>
                    <p className="text-[var(--aa-muted)] mt-0.5">
                      Messages are submitted directly to AAHORA Technologies and never sold or shared with marketers.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-[var(--aa-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-[var(--aa-text)]">Direct email</div>
                    <p className="text-[var(--aa-muted)] mt-0.5">
                      <a
                        href={`mailto:${supportEmail}`}
                        className="font-mono text-[var(--aa-primary)] hover:underline break-all"
                      >
                        {supportEmail}
                      </a>
                    </p>
                  </div>
                </div>
              </div>

              {onNavigate && (
                <div className="pt-4 border-t border-[var(--aa-border)] flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'privacy' })}
                    className="text-[var(--aa-muted)] hover:text-[var(--aa-primary)] transition-colors cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'terms' })}
                    className="text-[var(--aa-muted)] hover:text-[var(--aa-primary)] transition-colors cursor-pointer"
                  >
                    Terms of Service
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'help' })}
                    className="text-[var(--aa-muted)] hover:text-[var(--aa-primary)] transition-colors cursor-pointer"
                  >
                    FAQs
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right Column: Elevated Form or Confirmation */}
          <div className="lg:col-span-7">
            {ticket ? (
              <div className="aa-card-featured aa-card-rim rounded-3xl p-8 sm:p-10 space-y-6 text-center">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-300" />
                </div>
                <div className="space-y-2 max-w-md mx-auto">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--aa-text)]">
                    Message received
                  </h2>
                  <p className="text-sm text-[var(--aa-muted)] leading-relaxed">
                    Thank you for reaching out. Your support ticket has been logged and replies will go to{' '}
                    <span className="text-[var(--aa-text)] font-medium">{ticket.email}</span>.
                  </p>
                </div>

                <div className="max-w-md mx-auto rounded-2xl bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] p-5 text-left space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[var(--aa-muted)]">Reference ID</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--aa-primary)] tabular-nums">
                        {ticket.id}
                      </span>
                      <button
                        type="button"
                        onClick={copyTicketId}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--aa-hover)] hover:bg-[var(--aa-border)] text-[var(--aa-text)] transition-colors cursor-pointer"
                      >
                        {copiedId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copiedId ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-[var(--aa-border)] flex items-center justify-between gap-3">
                    <span className="text-[var(--aa-muted)]">Topic</span>
                    <span className="text-[var(--aa-text)] font-medium">{ticket.topicLabel}</span>
                  </div>
                  <div className="pt-3 border-t border-[var(--aa-border)] flex items-start justify-between gap-3">
                    <span className="text-[var(--aa-muted)] shrink-0">Subject</span>
                    <span className="text-[var(--aa-text)] text-right">{ticket.subject}</span>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTicket(null)}
                    className="aa-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Send Another Message
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'tools', category: 'all' })}
                      className="aa-btn-secondary px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Back to Tools
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form
                onSubmit={submit}
                className="aa-card rounded-2xl p-7 sm:p-9 space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--aa-border)]">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-[var(--aa-text)]">Send a message</h2>
                    <p className="text-xs text-[var(--aa-muted)] mt-0.5">
                      Topic: <span className="text-[var(--aa-primary)] font-medium">{selectedTopic.label}</span>
                    </p>
                  </div>
                  <span className="text-xs text-[var(--aa-subtle)]">All fields required</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="contact-name" className="block text-xs font-medium text-[var(--aa-muted)]">
                      Your name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[var(--aa-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="contact-name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                        className="aa-field w-full h-10.5 pl-10 pr-3.5 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="contact-email" className="block text-xs font-medium text-[var(--aa-muted)]">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--aa-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="contact-email"
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="aa-field w-full h-10.5 pl-10 pr-3.5 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="contact-subject" className="block text-xs font-medium text-[var(--aa-muted)]">
                    Subject
                  </label>
                  <input
                    id="contact-subject"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Briefly summarize how we can help"
                    className="aa-field w-full h-10.5 px-3.5 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="contact-message" className="block text-xs font-medium text-[var(--aa-muted)]">
                      Message
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--aa-subtle)]">
                      {message.length} chars{message.trim().length < 10 ? ' · min 10' : ''}
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    required
                    minLength={10}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share the tool name, what you expected to happen, or details about your request..."
                    className="aa-field w-full h-44 p-3.5 rounded-lg text-sm leading-relaxed resize-y"
                  />
                </div>

                {error && (
                  <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled={busy}
                    className="aa-btn-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg disabled:opacity-60 text-sm font-medium cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {busy ? 'Sending...' : 'Send message'}
                  </button>
                  <p className="text-xs text-[var(--aa-subtle)]">
                    AAHORA Technologies · Founded by Ahsan Ali
                  </p>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegalView({
  type,
  cookiePolicySummary,
  contactEmail,
  onNavigate,
}: {
  type: 'privacy' | 'terms' | 'cookies';
  cookiePolicySummary?: string;
  contactEmail?: string;
  onNavigate?: (r: AppRoute) => void;
}) {
  const supportEmail = contactEmail?.trim() || 'aahora@ahsanali.bond';
  const isPrivacy = type === 'privacy';
  const isCookies = type === 'cookies';
  const sections = useMemo(() => {
    if (isPrivacy) return PRIVACY_SECTIONS;
    if (isCookies) return COOKIES_SECTIONS;
    return TERMS_SECTIONS;
  }, [isPrivacy, isCookies]);
  const [activeId, setActiveId] = useState(sections[0].id);

  const summaryItems = isPrivacy
    ? [
        'Browser-mode PDF, image, code & text tools stay on your device',
        'No selling or brokering of personal data',
        'Server lookups enforce SSRF blocking & 256 KB caps',
        'Optional analytics remain off unless you opt in',
      ]
    : isCookies
      ? [
          'Essential cookies keep login & security functioning',
          'Analytics cookies load only after your consent',
          'Functional storage saves theme & tool preferences',
          'Change or withdraw consent anytime from the footer',
        ]
      : [
          'You retain full ownership of every file you process',
          'Authorized files & public URLs only — no abusive scanning',
          'Visual signatures are not PKI/eIDAS legal certificates',
          'Text editing uses cover masks & matched vector overlays',
        ];

  const scrollToSection = (id: string) => {
    setActiveId(id);
    const el = document.getElementById(`legal-${type}-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-12 space-y-10">
      {/* Polished Hero Header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1322] p-7 sm:p-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#7654F6]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#38BDF8]/10 blur-3xl"
        />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <BrandEmblem className="w-28 h-28 sm:w-32 sm:h-32" alt="AAHORA Technologies emblem" />
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#7654F6] dark:text-[#A78BFA]">
                {isPrivacy ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : isCookies ? (
                  <Cookie className="w-4 h-4" />
                ) : (
                  <Scale className="w-4 h-4" />
                )}
                AAHORA Technologies · Legal
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
                {isPrivacy ? 'Privacy Policy' : isCookies ? 'Cookie Policy' : 'Terms of Service'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Effective &amp; last updated: <strong className="text-slate-800 dark:text-slate-200">{LEGAL_EFFECTIVE_DATE}</strong> · Founded by Ahsan Ali
              </p>
              {isCookies && cookiePolicySummary?.trim() && (
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed pt-1">
                  {cookiePolicySummary.trim()}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
            {onNavigate && (
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#090B14] border border-slate-200 dark:border-slate-800 text-xs font-medium">
                <button
                  onClick={() => onNavigate({ page: 'privacy' })}
                  className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                    isPrivacy
                      ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Privacy
                </button>
                <button
                  onClick={() => onNavigate({ page: 'terms' })}
                  className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                    type === 'terms'
                      ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Terms
                </button>
                <button
                  onClick={() => onNavigate({ page: 'cookies' })}
                  className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                    isCookies
                      ? 'bg-white dark:bg-[#7654F6] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Cookies
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={openCookiePreferences}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-medium cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Cookie Preferences
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        {/* Plain-English Key Highlights */}
        <div className="relative mt-7 pt-6 border-t border-slate-200 dark:border-slate-800/80 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {summaryItems.map((item) => (
            <div
              key={item}
              className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#090B14]/70 border border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 leading-snug"
            >
              <CheckCircle2 className="w-4 h-4 text-[#7654F6] dark:text-[#38BDF8] shrink-0 mt-0.5" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content Grid: Sticky TOC + Structured Articles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 space-y-4 print:hidden">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <FileText className="w-3.5 h-3.5" />
              On this page
            </div>
            <nav className="space-y-1">
              {sections.map((sec) => {
                const active = activeId === sec.id;
                return (
                  <button
                    key={sec.id}
                    onClick={() => scrollToSection(sec.id)}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#7654F6]/12 text-[#6D4AFF] dark:text-[#A78BFA] font-medium'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {sec.title}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
            <BrandLogo size="sm" />
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Need clarification on privacy, data removal, or platform terms? Email{' '}
              <a
                href={`mailto:${supportEmail}`}
                className="font-mono text-[#7654F6] dark:text-[#A78BFA] hover:underline break-all"
              >
                {supportEmail}
              </a>
              .
            </p>
            {onNavigate && (
              <button
                onClick={() => onNavigate({ page: 'contact' })}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7654F6] dark:text-[#A78BFA] hover:underline cursor-pointer"
              >
                Contact Support <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </aside>

        <article className="lg:col-span-8 xl:col-span-9 space-y-5">
          {sections.map((sec) => (
            <section
              key={sec.id}
              id={`legal-${type}-${sec.id}`}
              onMouseEnter={() => setActiveId(sec.id)}
              className="scroll-mt-24 p-6 sm:p-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3.5"
            >
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                {sec.title}
              </h2>
              {sec.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {p}
                </p>
              ))}
              {sec.bullets && (
                <ul className="space-y-2 pt-1 text-sm text-slate-600 dark:text-slate-300">
                  {sec.bullets.map((b, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#7654F6] dark:bg-[#38BDF8] shrink-0 mt-2" />
                      <span className="leading-relaxed">{b}</span>
                    </li>
                  ))}
                </ul>
              )}
              {sec.callout && (
                <div
                  className={`mt-2 p-4 rounded-xl border text-xs leading-relaxed flex items-start gap-3 ${
                    sec.callout.tone === 'warn'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                      : 'border-[#38BDF8]/35 bg-[#38BDF8]/10 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
                  <div>
                    <div className="font-semibold mb-0.5">{sec.callout.title}</div>
                    <div>{sec.callout.text}</div>
                  </div>
                </div>
              )}
            </section>
          ))}

          {/* Bottom Navigation CTA */}
          {onNavigate && (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1322] flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
              <div className="space-y-0.5">
                <div className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                  {isPrivacy
                    ? 'Ready to read our Terms of Service?'
                    : isCookies
                      ? 'Want to review our full Privacy Policy?'
                      : 'Want to review how we handle data?'}
                </div>
                <p className="text-xs text-slate-500">
                  Operated by AAHORA Technologies · Founded by Ahsan Ali
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  onClick={() => onNavigate({ page: isPrivacy ? 'terms' : 'privacy' })}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isPrivacy ? 'Terms of Service' : 'Privacy Policy'}
                </button>
                <button
                  onClick={() => onNavigate({ page: 'contact' })}
                  className="px-4 py-2 rounded-lg bg-[#7654F6] hover:bg-[#6442e8] text-white text-xs font-medium cursor-pointer"
                >
                  Contact Support
                </button>
              </div>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}

const DOCKER_COMPOSE = `services:
  aahora:
    build:
      context: ..
      dockerfile: deploy/Dockerfile
    container_name: aahora-app
    restart: unless-stopped
    env_file: ../.env
    environment:
      NODE_ENV: production
      PORT: "3000"
      DATA_DIR: /data
      MAX_CONCURRENT_JOBS: "2"
    volumes:
      - aahora_data:/data
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3

  postgres:
    image: postgres:16-alpine
    container_name: aahora-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: aahora
      POSTGRES_USER: aahora
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U aahora"]
      interval: 15s
      timeout: 5s
      retries: 5

  nginx:
    image: nginx:1.27-alpine
    container_name: aahora-nginx
    restart: unless-stopped
    depends_on:
      - aahora
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - certbot_www:/var/www/certbot:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro

volumes:
  aahora_data:
  postgres_data:
  certbot_www:
`;

export function DeployKitView() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Deployment Guide</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Reference container configuration and setup files included in <code className="font-mono text-xs">/deploy</code>.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 text-xs">
        {[
          ['deploy/docker-compose.yml', 'Application, database, and reverse proxy stack'],
          ['deploy/Dockerfile', 'Multi-stage production container image'],
          ['deploy/nginx.conf', 'TLS reverse proxy, upload caps & security headers'],
          ['deploy/schema.sql', 'Normalized relational database schema & indexes'],
          ['deploy/install.sh', 'Automated environment preflight installer'],
          ['deploy/backup.sh / health-check.sh', 'Timestamped data backup & live health verification'],
        ].map(([file, desc]) => (
          <div key={file} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <div className="font-mono font-semibold text-[#7654F6] dark:text-[#A78BFA]">{file}</div>
            <div className="text-slate-500 mt-1">{desc}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0B0E18] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono">deploy/docker-compose.yml</span>
          <button onClick={() => downloadText(DOCKER_COMPOSE, 'docker-compose.yml')} className="inline-flex items-center gap-1.5 text-white hover:text-[#A78BFA] cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download
          </button>
        </div>
        <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto">{DOCKER_COMPOSE}</pre>
      </div>
    </div>
  );
}
