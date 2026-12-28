import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  ExternalLink,
  Globe,
  Megaphone,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import { SelectMenu } from '../ui';
import { EmptyState, StatusPill } from './UiPrimitives';

interface ContentSeoSectionProps {
  tab: 'seo' | 'announcements';
  overview: AdminOverviewResponse;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
  onConfigChanged: () => void;
}

export function ContentSeoSection({
  tab,
  overview,
  onToast,
  onChanged,
  onConfigChanged,
}: ContentSeoSectionProps) {
  // SEO state
  const [titleSuffix, setTitleSuffix] = useState(overview.seoSettings.globalTitleSuffix);
  const [defaultOgImage, setDefaultOgImage] = useState(overview.seoSettings.defaultOgImage);
  const [homeTitle, setHomeTitle] = useState(overview.seoSettings.homeTitle);
  const [homeDesc, setHomeDesc] = useState(overview.seoSettings.homeDescription);
  const [robotsExtra, setRobotsExtra] = useState(overview.seoSettings.robotsExtraRules);
  const [savingSeo, setSavingSeo] = useState(false);

  // Redirects state
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('');
  const [redirectCode, setRedirectCode] = useState<301 | 302>(301);
  const [addingRedirect, setAddingRedirect] = useState(false);

  // Announcements state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSev, setAnnSev] = useState<'info' | 'update' | 'maintenance'>('info');
  const [publishingAnn, setPublishingAnn] = useState(false);

  useEffect(() => {
    setTitleSuffix(overview.seoSettings.globalTitleSuffix);
    setDefaultOgImage(overview.seoSettings.defaultOgImage);
    setHomeTitle(overview.seoSettings.homeTitle);
    setHomeDesc(overview.seoSettings.homeDescription);
    setRobotsExtra(overview.seoSettings.robotsExtraRules);
  }, [overview.seoSettings]);

  if (tab === 'announcements') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Announcements & Platform Banners</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Publish release highlights, service notices, or maintenance updates directly to the public workspace.
          </p>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!annTitle.trim() || !annBody.trim()) return;
            setPublishingAnn(true);
            try {
              await api.adminCreateAnnouncement({
                title: annTitle.trim(),
                body: annBody.trim(),
                severity: annSev,
              });
              setAnnTitle('');
              setAnnBody('');
              onChanged();
              onConfigChanged();
              onToast('success', 'Announcement published.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Failed to publish announcement.');
            } finally {
              setPublishingAnn(false);
            }
          }}
          className="cc-card rounded-2xl p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Megaphone className="w-4 h-4 text-[#A78BFA]" /> Publish New Announcement
          </div>
          <input
            required
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            placeholder="Announcement headline..."
            className="cc-input w-full h-10 px-3 rounded-xl text-sm"
          />
          <textarea
            required
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            placeholder="Announcement details shown on the public homepage..."
            className="cc-input w-full h-24 p-3 rounded-xl text-sm"
          />
          <div className="flex flex-wrap items-center gap-3">
            <SelectMenu
              variant="cc"
              size="sm"
              ariaLabel="Announcement Severity"
              value={annSev}
              onChange={(v) => setAnnSev(v as 'info' | 'update' | 'maintenance')}
              options={[
                { value: 'info', label: 'Info' },
                { value: 'update', label: 'Product Update' },
                { value: 'maintenance', label: 'Maintenance Notice' },
              ]}
            />
            <button
              type="submit"
              disabled={publishingAnn}
              className="px-4 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {publishingAnn ? 'Publishing...' : 'Publish Announcement'}
            </button>
          </div>
        </form>

        {overview.announcements.length === 0 ? (
          <EmptyState
            title="No active announcements"
            description="Publish an announcement above to notify users on the landing page."
          />
        ) : (
          <div className="space-y-2.5">
            {overview.announcements.map((a) => (
              <div key={a.id} className="cc-card rounded-2xl p-4 flex items-center justify-between gap-4 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-display text-sm font-semibold">{a.title}</span>
                    <StatusPill
                      label={a.severity}
                      tone={a.severity === 'maintenance' ? 'warning' : a.severity === 'update' ? 'accent' : 'neutral'}
                    />
                  </div>
                  <div style={{ color: 'var(--cc-muted)' }}>{a.body}</div>
                  <div className="text-[10px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                    Published {new Date(a.createdAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.adminDeleteAnnouncement(a.id);
                      onChanged();
                      onConfigChanged();
                      onToast('info', 'Announcement removed.');
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'Failed to remove announcement.');
                    }
                  }}
                  className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer shrink-0"
                  title="Delete announcement"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // SEO, Sitemap & Redirects view
  const appUrl = (overview.integrations.appUrl || 'https://aahora.ahsanali.bond').replace(/\/+$/, '');
  const previewTitle = homeTitle || `AAHORA${titleSuffix}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">SEO, Sitemap & Redirect Manager</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Control live homepage metadata, robots.txt directives, sitemap generation, and HTTP 301/302 redirects.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/robots.txt"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl cc-elevated text-xs font-medium"
          >
            robots.txt <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl cc-elevated text-xs font-medium"
          >
            sitemap.xml <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Globe className="w-4 h-4 text-[#A78BFA]" /> Metadata & Crawler Settings
          </div>

          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Homepage Title</label>
            <input
              value={homeTitle}
              onChange={(e) => setHomeTitle(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
            />
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Homepage Meta Description</label>
            <textarea
              value={homeDesc}
              onChange={(e) => setHomeDesc(e.target.value)}
              className="cc-input w-full mt-1 h-20 p-3 rounded-xl"
            />
            <div className="text-[10px] mt-1 font-mono" style={{ color: 'var(--cc-muted)' }}>
              {homeDesc.length} / 300 characters
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Global Title Suffix</label>
              <input
                value={titleSuffix}
                onChange={(e) => setTitleSuffix(e.target.value)}
                placeholder=" — AAHORA"
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Default OG Image Path / URL</label>
              <input
                value={defaultOgImage}
                onChange={(e) => setDefaultOgImage(e.target.value)}
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Extra robots.txt Rules (appended to generated robots.txt)</label>
            <textarea
              value={robotsExtra}
              onChange={(e) => setRobotsExtra(e.target.value)}
              placeholder="Disallow: /private-preview/"
              className="cc-input w-full mt-1 h-20 p-3 rounded-xl font-mono"
            />
          </div>

          <button
            type="button"
            disabled={savingSeo}
            onClick={async () => {
              setSavingSeo(true);
              try {
                await api.adminUpdateSeo({
                  homeTitle,
                  homeDescription: homeDesc,
                  globalTitleSuffix: titleSuffix,
                  defaultOgImage,
                  robotsExtraRules: robotsExtra,
                });
                onChanged();
                onConfigChanged();
                onToast('success', 'SEO & crawler settings saved.');
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Save failed.');
              } finally {
                setSavingSeo(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {savingSeo ? 'Saving...' : 'Save SEO Configuration'}
          </button>
        </div>

        {/* Live Google SERP Preview & Redirect Creator */}
        <div className="space-y-6">
          <div className="cc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-display text-sm font-bold">
              <Search className="w-4 h-4 text-[#F09BCB]" /> Live Search Engine Preview
            </div>
            <div className="cc-elevated rounded-xl p-4 space-y-1.5">
              <div className="text-[11px] font-mono truncate" style={{ color: 'var(--cc-muted)' }}>
                {appUrl}
              </div>
              <div className="text-base font-semibold text-[#8AB4F8] leading-snug line-clamp-1">
                {previewTitle}
              </div>
              <div className="text-xs leading-relaxed line-clamp-2" style={{ color: 'var(--cc-muted)' }}>
                {homeDesc}
              </div>
            </div>
          </div>

          <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 font-display text-sm font-bold">
              <ArrowRightLeft className="w-4 h-4 text-[#A78BFA]" /> URL Redirect Rules (301 / 302)
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!fromPath.trim() || !toPath.trim()) return;
                setAddingRedirect(true);
                try {
                  await api.adminCreateRedirect({
                    fromPath: fromPath.startsWith('/') ? fromPath.trim() : `/${fromPath.trim()}`,
                    toPath: toPath.trim(),
                    statusCode: redirectCode,
                    enabled: true,
                  });
                  setFromPath('');
                  setToPath('');
                  onChanged();
                  onToast('success', 'Redirect rule added.');
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Failed to add redirect.');
                } finally {
                  setAddingRedirect(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_126px_auto] gap-2"
            >
              <input
                required
                value={fromPath}
                onChange={(e) => setFromPath(e.target.value)}
                placeholder="/old-path"
                className="cc-input h-9 px-3 rounded-xl font-mono"
              />
              <input
                required
                value={toPath}
                onChange={(e) => setToPath(e.target.value)}
                placeholder="/new-path"
                className="cc-input h-9 px-3 rounded-xl font-mono"
              />
              <SelectMenu
                variant="cc"
                size="sm"
                ariaLabel="Redirect Status Code"
                value={String(redirectCode)}
                onChange={(v) => setRedirectCode(Number(v) as 301 | 302)}
                options={[
                  { value: '301', label: '301' },
                  { value: '302', label: '302' },
                ]}
              />
              <button
                type="submit"
                disabled={addingRedirect}
                className="inline-flex items-center justify-center gap-1 px-3 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] text-white font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>

            {overview.seoSettings.redirects.length === 0 ? (
              <div className="text-center py-4" style={{ color: 'var(--cc-muted)' }}>
                No HTTP redirect rules configured.
              </div>
            ) : (
              <div className="divide-y rounded-xl border overflow-hidden" style={{ borderColor: 'var(--cc-border)' }}>
                {overview.seoSettings.redirects.map((r) => (
                  <div key={r.id} className="px-3 py-2.5 flex items-center justify-between gap-2 cc-row">
                    <div className="min-w-0 font-mono truncate">
                      <span className="text-[#A78BFA] mr-2">[{r.statusCode}]</span>
                      <span>{r.fromPath}</span>
                      <span className="mx-1.5 opacity-50">-&gt;</span>
                      <span>{r.toPath}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.adminDeleteRedirect(r.id);
                          onChanged();
                          onToast('info', 'Redirect rule removed.');
                        } catch (err) {
                          onToast('error', err instanceof Error ? err.message : 'Delete failed.');
                        }
                      }}
                      className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
