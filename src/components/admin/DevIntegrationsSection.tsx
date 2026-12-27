import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { DeveloperApiKey, WebhookDelivery, WebhookEndpoint } from '../../types/toolnova';
import { ConfirmModal, EmptyState, StatusPill } from './UiPrimitives';

interface DevIntegrationsSectionProps {
  appUrl: string;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
}

const AVAILABLE_SCOPES = ['tools:read', 'usage:read', 'analytics:read'];
const AVAILABLE_EVENTS = [
  'user.registered',
  'payment.submitted',
  'payment.verified',
  'payment.refunded',
  'ticket.created',
  'admin.test',
];

export function DevIntegrationsSection({ appUrl, onToast, onChanged }: DevIntegrationsSectionProps) {
  const [apiKeys, setApiKeys] = useState<DeveloperApiKey[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [loading, setLoading] = useState(true);

  // Create API Key form
  const [keyName, setKeyName] = useState('');
  const [keyRate, setKeyRate] = useState('120');
  const [keyScopes, setKeyScopes] = useState<string[]>(['tools:read', 'usage:read']);
  const [creatingKey, setCreatingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Create Webhook form
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['payment.verified', 'user.registered']);
  const [creatingWh, setCreatingWh] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  const [deleteKeyTarget, setDeleteKeyTarget] = useState<DeveloperApiKey | null>(null);
  const [deleteWhTarget, setDeleteWhTarget] = useState<WebhookEndpoint | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [kRes, wRes] = await Promise.all([api.adminListApiKeys(), api.adminListWebhooks()]);
      setApiKeys(kRes.apiKeys);
      setWebhooks(wRes.webhooks);
      setDeliveries(wRes.deliveries);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load developer integrations.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const cleanOrigin = (appUrl || 'https://aahora.ahsanali.bond').replace(/\/+$/, '');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Developer Center & Integrations</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Provision SHA-256 hashed Bearer API keys for <span className="font-mono">/api/v1/*</span> and manage SSRF-protected signed outbound webhooks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl cc-elevated text-xs font-medium cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* API Keys */}
      <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
        <div className="flex items-center gap-2 font-display text-sm font-bold">
          <KeyRound className="w-4 h-4 text-[#A78BFA]" /> Developer API Keys (/api/v1/*)
        </div>

        {revealedKey && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
            <div className="font-semibold text-emerald-300">
              API Key Created — Copy now (shown only once, stored SHA-256 hashed)
            </div>
            <div className="flex items-center gap-2">
              <input readOnly value={revealedKey} className="cc-input flex-1 h-9 px-3 rounded-lg font-mono text-xs" />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(revealedKey).catch(() => {});
                  setCopiedKey(true);
                  window.setTimeout(() => setCopiedKey(false), 1800);
                }}
                className="px-3 h-9 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!keyName.trim() || keyScopes.length === 0) return;
            setCreatingKey(true);
            try {
              const res = await api.adminCreateApiKey({
                name: keyName.trim(),
                scopes: keyScopes,
                rateLimitPerMin: Number(keyRate) || 60,
              });
              setRevealedKey(res.plaintextKey);
              setKeyName('');
              await loadAll();
              onChanged();
              onToast('success', 'API key created.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Key creation failed.');
            } finally {
              setCreatingKey(false);
            }
          }}
          className="grid grid-cols-1 md:grid-cols-[1fr_140px_auto] gap-3 items-end"
        >
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Key Name</label>
            <input
              required
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="e.g. Production Analytics Sync"
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
            />
          </div>
          <div>
            <label style={{ color: 'var(--cc-muted)' }}>Rate Limit / min</label>
            <input
              type="number"
              min={5}
              max={10000}
              value={keyRate}
              onChange={(e) => setKeyRate(e.target.value)}
              className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={creatingKey || keyScopes.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {creatingKey ? 'Generating...' : 'Generate Key'}
          </button>

          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            <span style={{ color: 'var(--cc-muted)' }}>Scopes:</span>
            {AVAILABLE_SCOPES.map((sc) => (
              <label key={sc} className="inline-flex items-center gap-1.5 font-mono cursor-pointer">
                <input
                  type="checkbox"
                  checked={keyScopes.includes(sc)}
                  onChange={() =>
                    setKeyScopes((prev) => (prev.includes(sc) ? prev.filter((x) => x !== sc) : [...prev, sc]))
                  }
                  className="accent-[#7654F6]"
                />
                {sc}
              </label>
            ))}
          </div>
        </form>

        {apiKeys.length === 0 ? (
          <EmptyState
            title="No developer API keys issued"
            description="Generate a scoped Bearer key to call /api/v1/status or /api/v1/tools."
          />
        ) : (
          <div className="overflow-x-auto border rounded-xl" style={{ borderColor: 'var(--cc-border)' }}>
            <table className="w-full text-xs">
              <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                <tr>
                  <th className="py-2.5 px-4">Name / Prefix</th>
                  <th className="py-2.5 px-4">Scopes</th>
                  <th className="py-2.5 px-4">Limit / Usage</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
                {apiKeys.map((k) => (
                  <tr key={k.id} className="cc-row">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold">{k.name}</div>
                      <div className="font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                        {k.prefix}...
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{k.scopes.join(', ')}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {k.rateLimitPerMin}/min · {k.usageCount} calls
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusPill label={k.status} tone={k.status === 'active' ? 'success' : 'danger'} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminUpdateApiKey(k.id, k.status === 'active' ? 'revoked' : 'active');
                          await loadAll();
                          onToast('info', `API key ${k.status === 'active' ? 'revoked' : 'reactivated'}.`);
                        }}
                        className="px-2.5 py-1 rounded-lg cc-elevated cursor-pointer"
                      >
                        {k.status === 'active' ? 'Revoke' : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteKeyTarget(k)}
                        className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer inline-flex"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="cc-elevated rounded-xl p-3.5 space-y-1.5">
          <div className="font-semibold inline-flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-[#A78BFA]" /> Quick cURL Verification
          </div>
          <pre className="font-mono text-[11px] overflow-x-auto opacity-85">
            {`curl -H "x-api-key: YOUR_API_KEY" ${cleanOrigin}/api/v1/tools`}
          </pre>
        </div>
      </div>

      {/* Outbound Webhooks */}
      <div className="cc-card rounded-2xl p-5 space-y-4 text-xs">
        <div className="flex items-center gap-2 font-display text-sm font-bold">
          <Webhook className="w-4 h-4 text-[#F09BCB]" /> Outbound Webhooks (HMAC-SHA256 Signed)
        </div>

        {revealedSecret && (
          <div className="p-4 rounded-xl bg-violet-500/10 border border-violet-500/35 space-y-1">
            <div className="font-semibold text-[#A78BFA]">
              Webhook Signing Secret (Copy now — used to verify X-AAHORA-Webhook-Sig)
            </div>
            <div className="font-mono text-xs select-all">{revealedSecret}</div>
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!whName.trim() || !whUrl.trim() || whEvents.length === 0) return;
            setCreatingWh(true);
            try {
              const res = await api.adminCreateWebhook({
                name: whName.trim(),
                url: whUrl.trim(),
                events: whEvents,
                enabled: true,
              });
              setRevealedSecret(res.signingSecret);
              setWhName('');
              setWhUrl('');
              await loadAll();
              onChanged();
              onToast('success', 'Webhook endpoint registered.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'Failed to create webhook.');
            } finally {
              setCreatingWh(false);
            }
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-[240px_1fr_auto] gap-3 items-end">
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>Endpoint Name</label>
              <input
                required
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Billing Slack Relay"
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl"
              />
            </div>
            <div>
              <label style={{ color: 'var(--cc-muted)' }}>HTTPS Target URL (SSRF-guarded)</label>
              <input
                required
                type="url"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://example.com/webhooks/aahora"
                className="cc-input w-full mt-1 h-9 px-3 rounded-xl font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={creatingWh || whEvents.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-[#7654F6] hover:bg-[#6442e8] disabled:opacity-50 text-white font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {creatingWh ? 'Saving...' : 'Add Webhook'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span style={{ color: 'var(--cc-muted)' }}>Events:</span>
            {AVAILABLE_EVENTS.map((ev) => (
              <label key={ev} className="inline-flex items-center gap-1.5 font-mono cursor-pointer">
                <input
                  type="checkbox"
                  checked={whEvents.includes(ev)}
                  onChange={() =>
                    setWhEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]))
                  }
                  className="accent-[#7654F6]"
                />
                {ev}
              </label>
            ))}
          </div>
        </form>

        {webhooks.length > 0 && (
          <div className="overflow-x-auto border rounded-xl" style={{ borderColor: 'var(--cc-border)' }}>
            <table className="w-full text-xs">
              <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                <tr>
                  <th className="py-2.5 px-4">Endpoint</th>
                  <th className="py-2.5 px-4">Subscribed Events</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
                {webhooks.map((w) => (
                  <tr key={w.id} className="cc-row">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold">{w.name}</div>
                      <div className="font-mono text-[11px]" style={{ color: 'var(--cc-muted)' }}>
                        {w.url}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{w.events.join(', ')}</td>
                    <td className="py-2.5 px-4">
                      <StatusPill label={w.enabled ? 'Enabled' : 'Paused'} tone={w.enabled ? 'success' : 'warning'} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.adminTestWebhook(w.id);
                            await loadAll();
                            onToast(
                              res.delivery.success ? 'success' : 'error',
                              `Test ping ${res.delivery.success ? 'succeeded' : 'failed'} (HTTP ${res.delivery.statusCode ?? 'ERR'}).`
                            );
                          } catch (err) {
                            onToast('error', err instanceof Error ? err.message : 'Test failed.');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7654F6]/20 text-[#A78BFA] hover:bg-[#7654F6]/30 cursor-pointer"
                      >
                        <Send className="w-3 h-3" /> Test
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminToggleWebhook(w.id, !w.enabled);
                          await loadAll();
                          onToast('info', `Webhook ${!w.enabled ? 'enabled' : 'paused'}.`);
                        }}
                        className="px-2.5 py-1 rounded-lg cc-elevated cursor-pointer"
                      >
                        {w.enabled ? 'Pause' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteWhTarget(w)}
                        className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer inline-flex"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Recent Webhook Deliveries */}
        {deliveries.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="font-semibold">Recent Delivery Attempts</div>
            <div className="overflow-x-auto border rounded-xl max-h-64 overflow-y-auto" style={{ borderColor: 'var(--cc-border)' }}>
              <table className="w-full text-xs">
                <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
                  <tr>
                    <th className="py-2 px-3">Event</th>
                    <th className="py-2 px-3">Target</th>
                    <th className="py-2 px-3">Result</th>
                    <th className="py-2 px-3">Latency</th>
                    <th className="py-2 px-3 text-right">Retry</th>
                  </tr>
                </thead>
                <tbody className="divide-y font-mono" style={{ borderColor: 'var(--cc-border)' }}>
                  {deliveries.slice(0, 25).map((d) => (
                    <tr key={d.id} className="cc-row">
                      <td className="py-2 px-3 text-[#A78BFA]">{d.event}</td>
                      <td className="py-2 px-3 truncate max-w-[220px]">{d.webhookName}</td>
                      <td className="py-2 px-3">
                        <StatusPill
                          label={d.success ? `HTTP ${d.statusCode}` : `ERR ${d.statusCode ?? ''}`}
                          tone={d.success ? 'success' : 'danger'}
                        />
                      </td>
                      <td className="py-2 px-3">{d.durationMs}ms</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await api.adminRetryWebhookDelivery(d.id);
                            await loadAll();
                            onToast(res.delivery.success ? 'success' : 'error', `Retry status: ${res.delivery.statusCode ?? 'error'}`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded cc-elevated cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" /> Retry
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteKeyTarget)}
        title="Delete API Key"
        description={`Delete API key "${deleteKeyTarget?.name}"? Applications using this bearer token will immediately receive 401 Unauthorized.`}
        confirmLabel="Delete Key"
        danger
        onCancel={() => setDeleteKeyTarget(null)}
        onConfirm={async () => {
          if (!deleteKeyTarget) return;
          await api.adminDeleteApiKey(deleteKeyTarget.id);
          setDeleteKeyTarget(null);
          await loadAll();
          onChanged();
          onToast('info', 'API key deleted.');
        }}
      />

      <ConfirmModal
        open={Boolean(deleteWhTarget)}
        title="Delete Webhook Endpoint"
        description={`Remove webhook "${deleteWhTarget?.name}"?`}
        confirmLabel="Delete Webhook"
        danger
        onCancel={() => setDeleteWhTarget(null)}
        onConfirm={async () => {
          if (!deleteWhTarget) return;
          await api.adminDeleteWebhook(deleteWhTarget.id);
          setDeleteWhTarget(null);
          await loadAll();
          onChanged();
          onToast('info', 'Webhook deleted.');
        }}
      />
    </div>
  );
}
