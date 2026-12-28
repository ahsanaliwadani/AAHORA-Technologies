import { useEffect, useMemo, useState } from 'react';
import { CheckSquare, EyeOff, Search, Settings2, Square, Wrench, X } from 'lucide-react';
import { TOOL_CATEGORIES, TOOL_REGISTRY } from '../../data/toolRegistry';
import { api } from '../../lib/api';
import type { PlanTier, ToolCategoryId, ToolDefinition, ToolOverrideConfig } from '../../types/toolnova';
import { SelectMenu } from '../ui';
import { StatusPill } from './UiPrimitives';

export function ToolsSection({
  disabledTools,
  toolOverrides,
  onToast,
  onChanged,
}: {
  disabledTools: string[];
  toolOverrides: Record<string, ToolOverrideConfig>;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
  onChanged: () => void;
}) {
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'active' | 'disabled' | 'hidden' | 'maintenance'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolDefinition | null>(null);
  const [analytics, setAnalytics] = useState<Record<string, { runs: number; errors: number; avgMs: number }>>({});

  // Override edit state
  const [ovEnabled, setOvEnabled] = useState(true);
  const [ovHidden, setOvHidden] = useState(false);
  const [ovMaint, setOvMaint] = useState(false);
  const [ovTier, setOvTier] = useState<PlanTier>('free');
  const [ovCategory, setOvCategory] = useState<ToolCategoryId>('developer');
  const [ovDesc, setOvDesc] = useState('');
  const [ovDailyLimit, setOvDailyLimit] = useState(40);
  const [ovMaxMb, setOvMaxMb] = useState(15);

  useEffect(() => {
    api
      .adminToolAnalytics()
      .then((res) => {
        const map: Record<string, { runs: number; errors: number; avgMs: number }> = {};
        for (const m of res.metrics) map[m.toolId] = m;
        setAnalytics(map);
      })
      .catch(() => {});
  }, []);

  const disabledSet = useMemo(() => new Set(disabledTools), [disabledTools]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return TOOL_REGISTRY.filter((t) => {
      const ov = toolOverrides[t.id] || {};
      const isEnabled = !disabledSet.has(t.id) && ov.enabled !== false;
      const isHidden = Boolean(ov.hidden);
      const isMaint = Boolean(ov.maintenance);
      const effectiveCat = ov.category || t.category;

      if (catFilter !== 'all' && effectiveCat !== catFilter) return false;
      if (stateFilter === 'active' && (!isEnabled || isHidden || isMaint)) return false;
      if (stateFilter === 'disabled' && isEnabled) return false;
      if (stateFilter === 'hidden' && !isHidden) return false;
      if (stateFilter === 'maintenance' && !isMaint) return false;
      if (
        ql &&
        !t.name.toLowerCase().includes(ql) &&
        !t.id.toLowerCase().includes(ql) &&
        !effectiveCat.toLowerCase().includes(ql)
      ) {
        return false;
      }
      return true;
    });
  }, [q, catFilter, stateFilter, disabledSet, toolOverrides]);

  const openEdit = (t: ToolDefinition) => {
    const ov = toolOverrides[t.id] || {};
    setEditingTool(t);
    setOvEnabled(!disabledSet.has(t.id) && ov.enabled !== false);
    setOvHidden(Boolean(ov.hidden));
    setOvMaint(Boolean(ov.maintenance));
    setOvTier(ov.tier || t.tier);
    setOvCategory(ov.category || t.category);
    setOvDesc(ov.description || t.description);
    setOvDailyLimit(ov.dailyLimitFree ?? t.dailyLimitFree);
    setOvMaxMb(ov.maxUploadMb ?? 25);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTool) return;
    setBusy(true);
    try {
      await api.adminUpdateTool(editingTool.id, {
        enabled: ovEnabled,
        hidden: ovHidden,
        maintenance: ovMaint,
        tier: ovTier,
        category: ovCategory,
        description: ovDesc.trim(),
        dailyLimitFree: ovDailyLimit,
        maxUploadMb: ovMaxMb,
      });
      onToast('success', `Saved configuration for ${editingTool.name}.`);
      setEditingTool(null);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save tool settings.');
    } finally {
      setBusy(false);
    }
  };

  const runBulk = async (
    action: 'enable' | 'disable' | 'hide' | 'unhide' | 'maintenance_on' | 'maintenance_off' | 'set_tier',
    tier?: PlanTier
  ) => {
    const ids = selectedIds.length ? selectedIds : filtered.map((t) => t.id);
    if (!ids.length) return;
    setBusy(true);
    try {
      await api.adminBulkTools(ids, action, tier);
      onToast('success', `Applied "${action}" to ${ids.length} tool(s).`);
      setSelectedIds([]);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Bulk tool operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold">Tool Catalog &amp; Controls</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--cc-muted)' }}>
            Manage all {TOOL_REGISTRY.length} AAHORA tools: enable/pause, hide from directory, toggle maintenance, and customize tiers.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="cc-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tools by name, ID, or category..."
            className="cc-input w-full h-9 pl-9 pr-3 rounded-xl text-xs"
          />
        </div>
        <SelectMenu
          variant="cc"
          size="sm"
          fullWidth
          searchable
          ariaLabel="Filter by Category"
          value={catFilter}
          onChange={setCatFilter}
          options={[
            { value: 'all', label: 'All Categories' },
            ...TOOL_CATEGORIES.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        <SelectMenu
          variant="cc"
          size="sm"
          fullWidth
          align="right"
          ariaLabel="Filter by State"
          value={stateFilter}
          onChange={(v) => setStateFilter(v as typeof stateFilter)}
          options={[
            { value: 'all', label: `All States (${TOOL_REGISTRY.length})` },
            { value: 'active', label: 'Active Public' },
            { value: 'disabled', label: 'Disabled' },
            { value: 'hidden', label: 'Hidden' },
            { value: 'maintenance', label: 'Maintenance Mode' },
          ]}
        />
      </div>

      {/* Bulk Toolbar */}
      <div className="cc-elevated rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">
          {selectedIds.length ? `${selectedIds.length} selected` : `Bulk apply to ${filtered.length} filtered tool(s):`}
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} onClick={() => runBulk('enable')} className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 cursor-pointer">
            Enable
          </button>
          <button type="button" disabled={busy} onClick={() => runBulk('disable')} className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-400 cursor-pointer">
            Disable
          </button>
          <button type="button" disabled={busy} onClick={() => runBulk('hide')} className="px-2.5 py-1 rounded-lg cc-card cursor-pointer">
            Hide
          </button>
          <button type="button" disabled={busy} onClick={() => runBulk('unhide')} className="px-2.5 py-1 rounded-lg cc-card cursor-pointer">
            Publish
          </button>
          <button type="button" disabled={busy} onClick={() => runBulk('maintenance_on')} className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 cursor-pointer">
            Maintenance On
          </button>
          <button type="button" disabled={busy} onClick={() => runBulk('maintenance_off')} className="px-2.5 py-1 rounded-lg cc-card cursor-pointer">
            Maintenance Off
          </button>
        </div>
      </div>

      {/* Tool Table */}
      <div className="cc-card rounded-2xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="border-b text-left" style={{ borderColor: 'var(--cc-border)', color: 'var(--cc-muted)' }}>
            <tr>
              <th className="py-3 px-4 w-8">
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = filtered.length > 0 && filtered.every((t) => selectedIds.includes(t.id));
                    setSelectedIds(allSelected ? [] : filtered.map((t) => t.id));
                  }}
                  className="cursor-pointer"
                >
                  {filtered.length > 0 && filtered.every((t) => selectedIds.includes(t.id)) ? (
                    <CheckSquare className="w-4 h-4 text-violet-400" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
              <th className="py-3 px-3">Tool</th>
              <th className="py-3 px-3">Category</th>
              <th className="py-3 px-3">Tier</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3 text-right">Runs / Avg Latency</th>
              <th className="py-3 px-4 text-right">Configure</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--cc-border)' }}>
            {filtered.map((t) => {
              const ov = toolOverrides[t.id] || {};
              const isEnabled = !disabledSet.has(t.id) && ov.enabled !== false;
              const isHidden = Boolean(ov.hidden);
              const isMaint = Boolean(ov.maintenance);
              const metrics = analytics[t.id] || { runs: 0, errors: 0, avgMs: 0 };
              return (
                <tr key={t.id} className="cc-row">
                  <td className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds((prev) =>
                          prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className="cursor-pointer"
                    >
                      {selectedIds.includes(t.id) ? (
                        <CheckSquare className="w-4 h-4 text-violet-400" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold">{t.name}</div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--cc-muted)' }}>
                      {t.id} · {t.processing}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 capitalize">{ov.category || t.category}</td>
                  <td className="py-2.5 px-3 uppercase font-mono">{ov.tier || t.tier}</td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1">
                      <StatusPill label={isEnabled ? 'Enabled' : 'Disabled'} tone={isEnabled ? 'success' : 'danger'} />
                      {isHidden && <StatusPill label="Hidden" tone="neutral" />}
                      {isMaint && <StatusPill label="Maint" tone="warning" />}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    <span>{metrics.runs} runs</span>
                    <span className="ml-2 text-[10px]" style={{ color: 'var(--cc-muted)' }}>
                      ({metrics.errors} err · {metrics.avgMs}ms)
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.adminToggleTool(t.id, !isEnabled);
                          onToast('success', `${t.name} ${!isEnabled ? 'enabled' : 'disabled'}.`);
                          onChanged();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          isEnabled ? 'bg-red-500/15 text-red-400' : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {isEnabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="p-1.5 rounded-lg cc-elevated cursor-pointer"
                        title="Edit Tool Overrides"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Edit Tool Modal */}
      {editingTool && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={() => setEditingTool(null)}>
          <form
            onSubmit={saveEdit}
            className="w-full max-w-lg cc-card rounded-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b pb-3" style={{ borderColor: 'var(--cc-border)' }}>
              <div>
                <div className="text-[11px] font-semibold uppercase" style={{ color: 'var(--cc-secondary)' }}>
                  Tool Configuration
                </div>
                <h3 className="font-display text-lg font-bold">{editingTool.name}</h3>
              </div>
              <button type="button" onClick={() => setEditingTool(null)} className="p-1.5 rounded-lg cc-elevated cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setOvEnabled((v) => !v)}
                className={`p-2.5 rounded-xl border font-medium cursor-pointer ${
                  ovEnabled ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400' : 'border-red-500/40 bg-red-500/10 text-red-400'
                }`}
              >
                {ovEnabled ? '✓ Enabled' : '✕ Disabled'}
              </button>
              <button
                type="button"
                onClick={() => setOvHidden((v) => !v)}
                className={`p-2.5 rounded-xl border font-medium cursor-pointer flex items-center justify-center gap-1 ${
                  ovHidden ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'cc-elevated'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" /> {ovHidden ? 'Hidden' : 'Visible'}
              </button>
              <button
                type="button"
                onClick={() => setOvMaint((v) => !v)}
                className={`p-2.5 rounded-xl border font-medium cursor-pointer flex items-center justify-center gap-1 ${
                  ovMaint ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'cc-elevated'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" /> {ovMaint ? 'Maint On' : 'Normal'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block mb-1 font-medium">Access Tier</label>
                <SelectMenu
                  variant="cc"
                  size="sm"
                  fullWidth
                  ariaLabel="Access Tier"
                  value={ovTier}
                  onChange={(v) => setOvTier(v as PlanTier)}
                  options={[
                    { value: 'free', label: 'Free' },
                    { value: 'pro', label: 'Pro' },
                    { value: 'business', label: 'Business' },
                  ]}
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Category</label>
                <SelectMenu
                  variant="cc"
                  size="sm"
                  fullWidth
                  searchable
                  align="right"
                  ariaLabel="Tool Category"
                  value={ovCategory}
                  onChange={(v) => setOvCategory(v as ToolCategoryId)}
                  options={TOOL_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Daily Free Limit</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={ovDailyLimit}
                  onChange={(e) => setOvDailyLimit(Number(e.target.value))}
                  className="cc-input w-full h-9 px-3 rounded-xl font-mono"
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">Max Upload (MB)</label>
                <input
                  type="number"
                  min={1}
                  max={2048}
                  value={ovMaxMb}
                  onChange={(e) => setOvMaxMb(Number(e.target.value))}
                  className="cc-input w-full h-9 px-3 rounded-xl font-mono"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="block mb-1 font-medium">Public Description Override</label>
              <textarea
                rows={3}
                value={ovDesc}
                onChange={(e) => setOvDesc(e.target.value)}
                className="cc-input w-full p-3 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingTool(null)} className="px-4 py-2 rounded-xl cc-elevated text-xs cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--cc-primary)' }}
              >
                {busy ? 'Saving...' : 'Save Overrides'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
