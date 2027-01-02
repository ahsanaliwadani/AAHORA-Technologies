import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Lock, Rocket, Star } from 'lucide-react';
import { TOOL_BY_ID, getCategoryMeta } from '../data/toolRegistry';
import { api } from '../lib/api';
import {
  applyPageSeo,
  BRAND_NAME,
  buildToolSeoContent,
  COMPANY_NAME,
  getCanonicalOrigin,
} from '../lib/seo';
import type { AppRoute, ToolOverrideConfig, UserProfile } from '../types/toolnova';
import { ToolIcon } from './ToolIcon';
import { Button } from './ui';

const DevToolView = lazy(() =>
  import('./tools/DevToolViews').then((m) => ({ default: m.DevToolView }))
);
const FileForgeToolView = lazy(() =>
  import('./tools/FileForgeViews').then((m) => ({ default: m.FileForgeToolView }))
);
const ProductivityToolView = lazy(() =>
  import('./tools/ProductivityViews').then((m) => ({ default: m.ProductivityToolView }))
);
const QrGeneratorToolView = lazy(() =>
  import('./tools/QrGeneratorViews').then((m) => ({ default: m.QrGeneratorToolView }))
);
const SeoNetworkToolView = lazy(() =>
  import('./tools/SeoNetworkViews').then((m) => ({ default: m.SeoNetworkToolView }))
);
const TextDataToolView = lazy(() =>
  import('./tools/TextDataViews').then((m) => ({ default: m.TextDataToolView }))
);
const SignatureStudio = lazy(() =>
  import('./tools/SignatureStudio').then((m) => ({ default: m.SignatureStudio }))
);
const PassportPhotoStudio = lazy(() =>
  import('./tools/PassportPhotoStudio').then((m) => ({ default: m.PassportPhotoStudio }))
);
const IdCardMakerStudio = lazy(() =>
  import('./tools/IdCardMakerStudio').then((m) => ({ default: m.IdCardMakerStudio }))
);
const ImageEditorStudio = lazy(() =>
  import('./tools/ImageEditorWatermarkStudio').then((m) => ({ default: m.ImageEditorStudio }))
);
const ImageWatermarkStudio = lazy(() =>
  import('./tools/ImageEditorWatermarkStudio').then((m) => ({ default: m.ImageWatermarkStudio }))
);
const StylishFontsView = lazy(() =>
  import('./tools/StylishFontsView').then((m) => ({ default: m.StylishFontsView }))
);
const InvoicePdfStudio = lazy(() =>
  import('./tools/DocumentBuildersStudio').then((m) => ({ default: m.InvoicePdfStudio }))
);
const ResumeBuilderStudio = lazy(() =>
  import('./tools/DocumentBuildersStudio').then((m) => ({ default: m.ResumeBuilderStudio }))
);
const RecorderStudio = lazy(() =>
  import('./tools/RecorderStudio').then((m) => ({ default: m.RecorderStudio }))
);
const EmiCalculatorStudio = lazy(() =>
  import('./tools/UtilityStudios').then((m) => ({ default: m.EmiCalculatorStudio }))
);
const CssGradientShadowStudio = lazy(() =>
  import('./tools/UtilityStudios').then((m) => ({ default: m.CssGradientShadowStudio }))
);
const PomodoroTimerStudio = lazy(() =>
  import('./tools/UtilityStudios').then((m) => ({ default: m.PomodoroTimerStudio }))
);
const PdfWatermarkStudio = lazy(() =>
  import('./tools/PdfWatermarkStudio').then((m) => ({ default: m.PdfWatermarkStudio }))
);
const PdfSignerStudio = lazy(() =>
  import('./tools/PdfSignerStudio').then((m) => ({ default: m.PdfSignerStudio }))
);
const MemePosterStudio = lazy(() =>
  import('./tools/MediaCreatorStudios').then((m) => ({ default: m.MemePosterStudio }))
);
const VideoFrameExtractorStudio = lazy(() =>
  import('./tools/MediaCreatorStudios').then((m) => ({ default: m.VideoFrameExtractorStudio }))
);
const AgeCalculatorStudio = lazy(() =>
  import('./tools/MoreUtilityStudios').then((m) => ({ default: m.AgeCalculatorStudio }))
);
const TypingTestStudio = lazy(() =>
  import('./tools/MoreUtilityStudios').then((m) => ({ default: m.TypingTestStudio }))
);
const SpinWheelStudio = lazy(() =>
  import('./tools/MoreUtilityStudios').then((m) => ({ default: m.SpinWheelStudio }))
);
const ColorContrastStudio = lazy(() =>
  import('./tools/MoreUtilityStudios').then((m) => ({ default: m.ColorContrastStudio }))
);
const TextToSpeechStudio = lazy(() =>
  import('./tools/MoreUtilityStudios').then((m) => ({ default: m.TextToSpeechStudio }))
);

const STANDALONE_TOOL_IDS = new Set([
  'name-signature-maker',
  'passport-photo-sheet',
  'id-card-maker',
  'image-editor-pro',
  'image-watermark',
  'stylish-bio-fonts',
  'invoice-pdf-generator',
  'resume-builder',
  'screen-camera-recorder',
  'emi-calculator',
  'css-gradient-shadow',
  'pomodoro-timer',
  'watermark-pdf',
  'pdf-signer',
  'meme-poster-maker',
  'video-frame-extractor',
  'age-calculator',
  'typing-test',
  'spin-wheel',
  'color-contrast-wcag',
  'text-to-speech',
]);

interface ToolRunnerProps {
  toolId: string;
  user: UserProfile | null;
  favorites: string[];
  disabledTools: string[];
  toolOverrides?: Record<string, ToolOverrideConfig>;
  lockedForLaunch?: boolean;
  onBackToPoster?: () => void;
  onToggleFavorite: (toolId: string) => void;
  onNavigate: (r: AppRoute) => void;
}

export function ToolRunner({
  toolId,
  user,
  favorites,
  disabledTools,
  toolOverrides = {},
  lockedForLaunch = false,
  onBackToPoster,
  onToggleFavorite,
  onNavigate,
}: ToolRunnerProps) {
  const baseTool = TOOL_BY_ID[toolId];
  const ov = toolOverrides[toolId];
  const tool = baseTool
    ? {
        ...baseTool,
        category: ov?.category || baseTool.category,
        tier: ov?.tier || baseTool.tier,
        description: ov?.description || baseTool.description,
      }
    : undefined;
  const [savedToast, setSavedToast] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const seoContent = useMemo(() => (tool ? buildToolSeoContent(tool) : null), [tool]);

  useEffect(() => {
    if (!tool || !seoContent) {
      applyPageSeo({
        title: `Tool Not Found (404) | ${BRAND_NAME}`,
        description: `The requested tool could not be found on ${BRAND_NAME}.`,
        canonicalPath: `/tool/${toolId}`,
        noindex: true,
      });
      return;
    }

    const origin = getCanonicalOrigin();
    const cat = getCategoryMeta(tool.category);
    applyPageSeo({
      title: tool.seoTitle,
      description: tool.description,
      canonicalPath: `/tool/${tool.id}`,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: tool.name,
          description: tool.description,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Web Browser',
          url: `${origin}/tool/${tool.id}`,
          publisher: { '@type': 'Organization', name: COMPANY_NAME },
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: BRAND_NAME, item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: cat.name, item: `${origin}/tools/${cat.id}` },
            { '@type': 'ListItem', position: 3, name: tool.name, item: `${origin}/tool/${tool.id}` },
          ],
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: seoContent.faqs.map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
        },
      ],
    });

    api
      .logUsage({
        toolId: tool.id,
        toolName: tool.name,
        processing: tool.processing,
        durationMs: 0,
        status: 'ok',
      })
      .catch(() => {});
  }, [tool, toolId, seoContent]);

  if (!tool || !seoContent) {
    return (
      <div className="aa-card rounded-2xl p-12 text-center space-y-3">
        <div className="font-mono text-xs font-medium text-[var(--aa-primary)]">404</div>
        <h1 className="font-display text-2xl font-semibold text-[var(--aa-text)]">Tool not found</h1>
        <p className="text-sm text-[var(--aa-muted)]">This tool link does not match any active {BRAND_NAME} utility.</p>
        <div className="pt-2">
          <Button variant="primary" size="md" onClick={() => onNavigate({ page: 'tools', category: 'all' })}>
            Browse all tools
          </Button>
        </div>
      </div>
    );
  }

  if (disabledTools.includes(tool.id) || ov?.enabled === false || ov?.maintenance) {
    return (
      <div className="aa-card rounded-2xl p-12 text-center space-y-3">
        <h1 className="font-display text-xl font-semibold text-[var(--aa-text)]">
          {ov?.maintenance ? `${tool.name} is undergoing scheduled maintenance` : `${tool.name} is temporarily disabled`}
        </h1>
        <p className="text-sm text-[var(--aa-muted)] mt-2">
          {ov?.maintenance
            ? 'This utility will return shortly once updates complete.'
            : 'An administrator has paused this tool.'}
        </p>
      </div>
    );
  }

  const cat = getCategoryMeta(tool.category);
  const isFav = favorites.includes(tool.id);

  const handleSaveProject = async (title: string, data: string) => {
    if (!user) {
      onNavigate({ page: 'auth', mode: 'login' });
      return;
    }
    try {
      await api.saveProject({
        toolId: tool.id,
        title,
        category: tool.category,
        payloadSummary: data.slice(0, 120),
        data,
      });
      setSavedToast('Saved to your account projects.');
      setTimeout(() => setSavedToast(''), 2500);
    } catch (err) {
      setSavedToast(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6 aa-animate-in">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[var(--aa-border)]">
        <div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'tools', category: tool.category })}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--aa-muted)] hover:text-[var(--aa-text)] mb-3 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {cat.name}
          </button>
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-[var(--aa-bg-secondary)] border border-[var(--aa-border)] flex items-center justify-center shrink-0">
              <ToolIcon name={tool.icon} className="w-5 h-5 text-[var(--aa-primary)]" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--aa-text)]">
              {tool.name}
            </h1>
          </div>
          <p className="mt-2.5 text-sm text-[var(--aa-muted)] max-w-2xl leading-relaxed">
            {seoContent.intro}
          </p>
          <div className="mt-2.5 text-xs text-[var(--aa-subtle)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{tool.subcategory}</span>
            <span aria-hidden="true">·</span>
            <span>
              {tool.id === 'ai-background-remover'
                ? 'Private on-device studio'
                : tool.processing === 'browser'
                  ? 'Processes privately in your browser'
                  : tool.processing === 'server'
                    ? 'Uses protected server lookup'
                    : 'Hybrid processing'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{tool.tier} tier</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyLink}
            leftIcon={
              copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )
            }
          >
            {copiedLink ? 'Copied' : 'Copy link'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onToggleFavorite(tool.id)}
            className={isFav ? '!border-amber-500/40 !text-amber-600 dark:!text-amber-300' : ''}
            leftIcon={
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
            }
          >
            {isFav ? 'Saved' : 'Save'}
          </Button>
        </div>
      </div>

      {savedToast && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
          {savedToast}
        </div>
      )}

      {/* Real Tool Engine (locked during Pre-Launch Preview) */}
      {lockedForLaunch ? (
        <div className="aa-output-card rounded-2xl p-8 sm:p-12 text-center space-y-5 border border-[#7654F6]/25">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#7654F6]/15 border border-[#7654F6]/30 flex items-center justify-center text-[#7654F6] dark:text-[#A78BFA]">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--aa-text)]">
              {tool.name} unlocks on launch day
            </h2>
            <p className="text-sm text-[var(--aa-muted)] leading-relaxed">
              You are previewing AAHORA ahead of our public release. You can explore every tool page, guide, and feature specification now — interactive processing activates when the launch timer reaches zero.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {onBackToPoster && (
              <Button variant="primary" size="md" onClick={onBackToPoster} leftIcon={<Rocket className="w-4 h-4" />}>
                Join Launch Waitlist
              </Button>
            )}
            <Button variant="secondary" size="md" onClick={() => onNavigate({ page: 'tools', category: tool.category })}>
              Browse More Tools
            </Button>
          </div>
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="aa-output-card rounded-2xl p-12 text-center text-sm text-[var(--aa-muted)]">
              Loading {tool.name}...
            </div>
          }
        >
          <div>
            {tool.id === 'name-signature-maker' && <SignatureStudio />}
            {tool.id === 'passport-photo-sheet' && <PassportPhotoStudio />}
            {tool.id === 'id-card-maker' && <IdCardMakerStudio />}
            {tool.id === 'image-editor-pro' && <ImageEditorStudio />}
            {tool.id === 'image-watermark' && <ImageWatermarkStudio />}
            {tool.id === 'stylish-bio-fonts' && <StylishFontsView />}
            {tool.id === 'invoice-pdf-generator' && <InvoicePdfStudio />}
            {tool.id === 'resume-builder' && <ResumeBuilderStudio />}
            {tool.id === 'screen-camera-recorder' && <RecorderStudio />}
            {tool.id === 'emi-calculator' && <EmiCalculatorStudio />}
            {tool.id === 'css-gradient-shadow' && <CssGradientShadowStudio />}
            {tool.id === 'pomodoro-timer' && <PomodoroTimerStudio />}
            {tool.id === 'watermark-pdf' && <PdfWatermarkStudio />}
            {tool.id === 'pdf-signer' && <PdfSignerStudio />}
            {tool.id === 'meme-poster-maker' && <MemePosterStudio />}
            {tool.id === 'video-frame-extractor' && <VideoFrameExtractorStudio />}
            {tool.id === 'age-calculator' && <AgeCalculatorStudio />}
            {tool.id === 'typing-test' && <TypingTestStudio />}
            {tool.id === 'spin-wheel' && <SpinWheelStudio />}
            {tool.id === 'color-contrast-wcag' && <ColorContrastStudio />}
            {tool.id === 'text-to-speech' && <TextToSpeechStudio />}
            {!STANDALONE_TOOL_IDS.has(tool.id) && (
              <>
                {tool.category === 'developer' && <DevToolView toolId={tool.id} onSaveProject={handleSaveProject} />}
                {(tool.category === 'pdf' ||
                  tool.category === 'image' ||
                  ['txt-to-pdf', 'text-file-merger', 'file-size-converter', 'file-metadata-viewer'].includes(tool.id)) && (
                  <FileForgeToolView toolId={tool.id} />
                )}
                {(tool.category === 'text' || tool.category === 'data' || tool.id === 'csv-to-json' || tool.id === 'json-to-csv') && (
                  <TextDataToolView toolId={tool.id} />
                )}
                {tool.category === 'qr' && <QrGeneratorToolView toolId={tool.id} />}
                {(tool.category === 'seo' || tool.category === 'network') && <SeoNetworkToolView toolId={tool.id} />}
                {tool.category === 'productivity' && <ProductivityToolView toolId={tool.id} />}
              </>
            )}
          </div>
        </Suspense>
      )}

      {/* Open Editorial Documentation, FAQs & Related Tools */}
      <section className="mt-12 pt-10 border-t border-[var(--aa-border)] space-y-10 text-sm">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
          <div className="space-y-3">
            <h2 className="font-display font-semibold text-sm text-[var(--aa-text)]">
              How to use {tool.name}
            </h2>
            <ol className="list-decimal pl-5 space-y-1.5 text-[var(--aa-muted)] text-xs leading-relaxed">
              {tool.howTo.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="space-y-2.5 text-xs text-[var(--aa-muted)] leading-relaxed">
            <h2 className="font-display font-semibold text-sm text-[var(--aa-text)]">
              Formats &amp; limits
            </h2>
            <p>
              <strong className="text-[var(--aa-text)] font-medium">Input:</strong> {seoContent.inputFormats}
            </p>
            <p>
              <strong className="text-[var(--aa-text)] font-medium">Output:</strong> {seoContent.outputFormats}
            </p>
            <p>
              <strong className="text-[var(--aa-text)] font-medium">Limits:</strong> {seoContent.limitations}
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-display font-semibold text-sm text-[var(--aa-text)]">
              Privacy model
            </h2>
            <p className="text-xs text-[var(--aa-muted)] leading-relaxed">
              {tool.id === 'ai-background-remover'
                ? 'Your images remain strictly on your device during cutout, edge refinement, background replacement, and PNG export.'
                : tool.processing === 'browser'
                  ? 'Runs directly in your browser using client-side JavaScript/WebAssembly. Inputs and files stay on your device.'
                  : 'Sends only the requested URL or domain to the AAHORA server with loopback blocking, timeouts, and size caps.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'pdf-studio' })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--aa-primary)] hover:underline cursor-pointer"
            >
              Open PDF Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="pt-8 border-t border-[var(--aa-border)] grid grid-cols-1 md:grid-cols-3 gap-8">
          {seoContent.faqs.map((faq) => (
            <div key={faq.q} className="space-y-1.5">
              <h3 className="font-display text-xs font-semibold text-[var(--aa-text)]">{faq.q}</h3>
              <p className="text-xs text-[var(--aa-muted)] leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>

        {seoContent.related.length > 0 && (
          <div className="pt-8 border-t border-[var(--aa-border)]">
            <h2 className="font-display font-semibold text-sm text-[var(--aa-text)] mb-4">
              Related tools
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-[var(--aa-border)]">
              {seoContent.related.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() =>
                    onNavigate(
                      rel.id === 'pdf-studio'
                        ? { page: 'pdf-studio' }
                        : rel.id === 'humanizer-studio'
                          ? { page: 'humanizer-studio' }
                          : { page: 'tool', toolId: rel.id }
                    )
                  }
                  className="group text-left py-4 px-3 border-b border-[var(--aa-border)] hover:bg-[var(--aa-hover)] transition-colors cursor-pointer flex items-start gap-3"
                >
                  <ToolIcon name={rel.icon} className="w-4 h-4 text-[var(--aa-primary)] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium text-xs text-[var(--aa-text)] truncate">{rel.name}</div>
                    <div className="text-[11px] text-[var(--aa-muted)] mt-0.5 line-clamp-2">{rel.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
