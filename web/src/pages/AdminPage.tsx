import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAddon } from '../context';
import { errText, useT } from '../i18n';
import { useApi, useDebounced, useFetch } from '../lib/api';
import { fmtDateTime, timeAgo } from '../lib/format';
import { AdminIncident, FINISHED, IMPACT_TONE, Impact, IncStatus, Overview, Settings } from '../lib/types';
import { Icon } from '../components/icons';
import { Badge, Card, Empty, ErrorBox, Field, Modal, Notice, PageSkeleton, Pagination, SearchInput, Seg, Stat, Switch, Tabs, useConfirm } from '../components/ui';
import { useCompName, useLocalized } from './StatusPage';

type Tab = 'incidents' | 'monitoring' | 'settings';
const PAGE = 15;

/** Administration : incidents manuels et automatiques, maintenances, surveillance, réglages. */
export default function AdminPage() {
  const { token, role } = useAddon();
  const t = useT();
  const ov = useFetch<Overview>(token && role === 'ADMIN' ? 'admin/overview' : null);
  const [tab, setTab] = useState<Tab>('incidents');

  if (!token) return <div className="page"><Empty icon="key" title={t('noToken')} text={t('noTokenText')} /></div>;
  if (role !== 'ADMIN') return <div className="page"><Empty icon="ban" title={t('noAdmin')} text={t('noAdminText')} /></div>;
  if (ov.loading && !ov.data) return <div className="page"><PageSkeleton /></div>;
  if (ov.error && !ov.data) return <div className="page"><ErrorBox message={ov.error} onRetry={ov.reload} /></div>;
  const o = ov.data!;

  return (
    <div className="page stack">
      <div className="page-head">
        <div><h1 className="page-title">{t('adminTitle')}</h1><p className="page-sub">{t('adminSub')}</p></div>
        <a className="btn btn-outline btn-sm" href={`${import.meta.env.BASE_URL}${window.location.search}`}><Icon name="globe" size={14} />{t('pageTitle')}</a>
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'incidents', label: t('tabIncidents'), icon: 'alert', count: o.open }, { id: 'monitoring', label: t('tabMonitoring'), icon: 'activity' }, { id: 'settings', label: t('tabSettings'), icon: 'settings' },
      ]} />
      {tab === 'incidents' && <Incidents ov={o} onChanged={ov.reload} />}
      {tab === 'monitoring' && <Monitoring ov={o} reload={ov.reload} />}
      {tab === 'settings' && <SettingsTab s={o.settings} onSaved={ov.reload} />}
    </div>
  );
}

// ─── Incidents ─────────────────────────────────────────────────────────────────

function Incidents({ ov, onChanged }: { ov: Overview; onChanged: () => void }) {
  const t = useT();
  const { lang } = useAddon();
  const loc = useLocalized();
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [filter, q]);
  const list = useFetch<{ total: number; incidents: AdminIncident[] }>(`admin/incidents?status=${filter}&limit=${PAGE}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const [creating, setCreating] = useState<'incident' | 'maintenance' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const reload = () => { list.reload(); onChanged(); };
  const opened = list.data?.incidents.find((i) => i.id === openId) ?? null;

  return (
    <div className="stack-sm">
      <div className="row">
        <Seg<'open' | 'closed' | 'all'> value={filter} onChange={setFilter} options={[{ id: 'open', label: t('filterOpen') }, { id: 'closed', label: t('filterClosed') }, { id: 'all', label: t('all') }]} />
        <SearchInput value={search} onChange={setSearch} placeholder={t('searchInc')} />
        <button className="btn btn-primary btn-sm" onClick={() => setCreating('incident')}><Icon name="plus" size={14} />{t('newIncident')}</button>
        <button className="btn btn-outline btn-sm" onClick={() => setCreating('maintenance')}><Icon name="wrench" size={14} />{t('newMaintenance')}</button>
      </div>
      {list.error && !list.data && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.data && (list.data.incidents.length === 0 ? <Card><Empty icon="checkCircle" title={t('noIncidents')} text={t('noIncidentsText')} /></Card> : (
        <Card flush>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('colTitle')}</th><th>{t('colImpact')}</th><th>{t('colStatus')}</th><th>{t('colSource')}</th><th>{t('colStarted')}</th></tr></thead>
              <tbody>
                {list.data.incidents.map((i) => (
                  <tr key={i.id} className="clickable" onClick={() => setOpenId(i.id)}>
                    <td><b>{loc.title(i)}</b>{i.hidden && <> <Badge icon="eyeOff">{t('hidden')}</Badge></>}</td>
                    <td>{i.kind === 'maintenance' ? <Badge tone="info" icon="wrench">{t('kindMaintenance')}</Badge> : <Badge tone={IMPACT_TONE[i.impact]}>{t(`impact.${i.impact}`)}</Badge>}</td>
                    <td><Badge tone={FINISHED.includes(i.status) ? 'good' : 'warn'}>{t(`inc.${i.status}`)}</Badge></td>
                    <td className="text-muted">{i.source === 'auto' ? t('srcAuto') : t('srcManual')}</td>
                    <td className="text-muted">{fmtDateTime(i.started_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={list.data.total} limit={PAGE} offset={offset} onChange={setOffset} />
        </Card>
      ))}
      {creating && <CreateModal kind={creating} comps={ov.all_components} onClose={() => setCreating(null)} onDone={() => { setCreating(null); reload(); }} />}
      {opened && <IncidentDrawer inc={opened} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : undefined);

function CreateModal({ kind, comps, onClose, onDone }: { kind: 'incident' | 'maintenance'; comps: { id: string; name: string }[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const api = useApi();
  const compName = useCompName();
  const [f, setF] = useState({ title: '', title_en: '', impact: (kind === 'maintenance' ? 'none' : 'minor') as Impact, status: 'investigating', body: '', body_en: '', components: [] as string[], from: '', until: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const submit = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('admin/incidents', {
        kind, title: f.title, title_en: f.title_en || undefined, impact: f.impact, status: kind === 'incident' ? f.status : undefined,
        body: f.body || undefined, body_en: f.body_en || undefined, components: f.components,
        scheduled_for: kind === 'maintenance' ? toIso(f.from) : undefined, scheduled_until: kind === 'maintenance' ? toIso(f.until) : undefined,
      });
      toast.success(t('published'));
      onDone();
    } catch (e) { setErr(errText(t, e)); } finally { setBusy(false); }
  };
  return (
    <Modal title={kind === 'maintenance' ? t('newMaintenance') : t('newIncident')} size="lg" onClose={onClose} busy={busy}
      footer={<><button className="btn btn-outline" onClick={onClose} disabled={busy}>{t('ui.cancel')}</button><button className="btn btn-primary" onClick={submit} disabled={busy || f.title.trim().length < 3 || (kind === 'maintenance' && (!f.from || !f.until))}>{t('publish')}</button></>}>
      <div className="stack-sm">
        {err && <Notice tone="error">{err}</Notice>}
        <div className="form-grid">
          <Field label={t('fTitle')}><input className="input" value={f.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} autoFocus /></Field>
          <Field label={t('fTitleEn')}><input className="input" value={f.title_en} maxLength={160} onChange={(e) => set({ title_en: e.target.value })} /></Field>
        </div>
        {kind === 'incident' ? (
          <div className="form-grid">
            <Field label={t('fImpact')}><select className="input" value={f.impact} onChange={(e) => set({ impact: e.target.value as Impact })}>{(['none', 'minor', 'major', 'critical'] as Impact[]).map((x) => <option key={x} value={x}>{t(`impact.${x}`)}</option>)}</select></Field>
            <Field label={t('fStatus')}><select className="input" value={f.status} onChange={(e) => set({ status: e.target.value })}>{['investigating', 'identified', 'monitoring', 'resolved'].map((x) => <option key={x} value={x}>{t(`inc.${x}`)}</option>)}</select></Field>
          </div>
        ) : (
          <div className="form-grid">
            <Field label={t('fFrom')}><input className="input" type="datetime-local" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
            <Field label={t('fUntil')}><input className="input" type="datetime-local" value={f.until} onChange={(e) => set({ until: e.target.value })} /></Field>
          </div>
        )}
        <Field label={t('fBody')}><textarea className="input" rows={4} value={f.body} maxLength={4000} onChange={(e) => set({ body: e.target.value })} /></Field>
        <Field label={t('fBodyEn')}><textarea className="input" rows={3} value={f.body_en} maxLength={4000} onChange={(e) => set({ body_en: e.target.value })} /></Field>
        <Field label={t('fComponents')} hint={t('fComponentsHint')}>
          <div className="row">{comps.map((c) => (
            <label key={c.id} className="check"><input type="checkbox" checked={f.components.includes(c.id)} onChange={(e) => set({ components: e.target.checked ? [...f.components, c.id] : f.components.filter((x) => x !== c.id) })} />{compName(c)}</label>
          ))}</div>
        </Field>
      </div>
    </Modal>
  );
}

function IncidentDrawer({ inc, onClose, onChanged }: { inc: AdminIncident; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const { lang } = useAddon();
  const api = useApi();
  const loc = useLocalized();
  const compName = useCompName();
  const [status, setStatus] = useState<string>(inc.kind === 'maintenance' ? 'in_progress' : 'monitoring');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmEl] = useConfirm();
  const statuses = inc.kind === 'maintenance' ? ['scheduled', 'in_progress', 'completed'] : ['investigating', 'identified', 'monitoring', 'resolved'];
  const run = async (fn: () => Promise<unknown>, ok?: string) => { setBusy(true); try { await fn(); if (ok) toast.success(ok); onChanged(); } catch (e) { toast.error(errText(t, e)); } finally { setBusy(false); } };

  return (
    <Modal drawer title={loc.title(inc)} onClose={onClose} busy={busy}>
      <div className="stack-sm">
        <div className="row">
          {inc.kind === 'maintenance' ? <Badge tone="info" icon="wrench">{t('kindMaintenance')}</Badge> : <Badge tone={IMPACT_TONE[inc.impact]}>{t(`impact.${inc.impact}`)}</Badge>}
          <Badge tone={FINISHED.includes(inc.status) ? 'good' : 'warn'}>{t(`inc.${inc.status}`)}</Badge>
          <Badge>{inc.source === 'auto' ? t('srcAuto') : t('srcManual')}</Badge>
        </div>
        {inc.components.length > 0 && <p className="text-sm"><b>{t('affectedComps')} :</b> {inc.components.map((c) => compName({ id: c, name: '' })).join(', ')}</p>}
        {inc.hidden && <Notice tone="info" icon="eyeOff">{t('hiddenHint')}</Notice>}

        <h4 className="section-title" style={{ marginBottom: 0 }}>{t('timeline')}</h4>
        {[...inc.updates].reverse().map((u, i) => (
          <div key={i} className="upd"><div className="when"><b>{t(`inc.${u.status}`)}</b> · {fmtDateTime(u.at, lang)}{u.auto && ` · ${t('auto')}`}</div><div className="txt">{loc.body(u)}</div></div>
        ))}

        <div className="card card-sm stack-sm">
          <b className="text-sm">{t('addUpdate')}</b>
          <Field label={t('updateStatus')}><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{statuses.map((s) => <option key={s} value={s}>{t(`inc.${s}`)}</option>)}</select></Field>
          <textarea className="input" rows={3} placeholder={t('updateBody')} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
          <div><button className="btn btn-primary btn-sm" disabled={busy || !body.trim()} onClick={() => run(async () => { await api.post(`admin/incidents/${inc.id}/updates`, { status: status as IncStatus, body }); setBody(''); }, t('published'))}>{t('publish')}</button></div>
        </div>

        <div className="row">
          <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => api.patch(`admin/incidents/${inc.id}`, { hidden: !inc.hidden }))}><Icon name={inc.hidden ? 'eye' : 'eyeOff'} size={14} />{inc.hidden ? t('showIt') : t('hideIt')}</button>
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={async () => { if (await confirm({ title: t('deleteConfirmT'), message: t('deleteConfirmB'), confirmLabel: t('delete') })) run(async () => { await api.del(`admin/incidents/${inc.id}`); onClose(); }, t('deleted')); }}><Icon name="trash" size={14} />{t('deleteInc')}</button>
        </div>
      </div>
      {confirmEl}
    </Modal>
  );
}

// ─── Surveillance ──────────────────────────────────────────────────────────────

function Monitoring({ ov, reload }: { ov: Overview; reload: () => void }) {
  const t = useT();
  const { lang } = useAddon();
  const api = useApi();
  const compName = useCompName();
  const [busy, setBusy] = useState(false);
  const p = ov.probe;
  return (
    <div className="stack">
      <div className="stat-grid">
        <Stat label={t('probeTitle')} value={p.last_at ? timeAgo(p.last_at, lang) : '—'} sub={t(`src.${p.source}`)} tone={p.source === 'full' ? 'good' : p.source === 'down' ? 'bad' : 'warn'} />
        <Stat label={t('panelVersion')} value={p.panel_version ?? ov.version ?? '—'} />
        <Stat label={t('subscribers')} value={ov.subscribers} />
        <Stat label={t('lastBeat')} value={ov.last_beat ? timeAgo(ov.last_beat, lang) : '—'} />
      </div>
      {p.source === 'health' && <Notice tone="warn">{t('probeHint')}</Notice>}
      <Card title={t('compsTitle')} right={<button className="btn btn-outline btn-sm" disabled={busy} onClick={async () => { setBusy(true); try { await api.post('admin/probe'); reload(); } finally { setBusy(false); } }}><Icon name="refresh" size={13} />{t('probeNow')}</button>} flush>
        {ov.components.map((c) => (
          <div key={c.id} className="tx-row">
            <span className={`dot ${c.ok === false ? 'outage' : ''}`} />
            <div className="grow"><b>{compName(c)}</b><div className="text-xs text-muted">{c.id}</div></div>
            <Badge tone={c.ok === null ? 'muted' : c.ok ? 'good' : 'bad'}>{c.ok === null ? t('compUnknown') : c.ok ? t('compUp') : t('compDown')}</Badge>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ─── Réglages ──────────────────────────────────────────────────────────────────

function SettingsTab({ s: initial, onSaved }: { s: Settings; onSaved: () => void }) {
  const t = useT();
  const api = useApi();
  const [s, setS] = useState<Settings>(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });
  const save = async () => { setBusy(true); try { await api.put('admin/settings', s); toast.success(t('saved')); onSaved(); } catch (e) { toast.error(errText(t, e)); } finally { setBusy(false); } };
  const sw = (k: keyof Settings, label: string) => <label className="row gap-2"><Switch checked={!!s[k]} onChange={(v) => set(k, v as never)} label={label} />{label}</label>;
  return (
    <Card>
      <div className="stack-sm">
        {sw('public_enabled', t('sPublic'))}
        <div className="form-grid">
          <Field label={t('sTitle')} hint={t('sTitleHint')}><input className="input" value={s.title} maxLength={80} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label={t('sRetention')}><input className="input" type="number" min={30} max={365} value={s.retention_days} onChange={(e) => set('retention_days', Number(e.target.value))} /></Field>
        </div>
        <Field label={t('sAnnounce')} hint={t('sAnnounceHint')}><textarea className="input" rows={2} value={s.announcement} maxLength={500} onChange={(e) => set('announcement', e.target.value)} /></Field>
        {sw('auto_incidents', t('sAuto'))}
        <div className="form-grid">
          <Field label={t('sInterval')}><input className="input" type="number" min={10} max={600} value={s.interval_s} onChange={(e) => set('interval_s', Number(e.target.value))} /></Field>
          <Field label={t('sThreshold')} hint={t('sThresholdHint')}><input className="input" type="number" min={1} max={20} value={s.fail_threshold} onChange={(e) => set('fail_threshold', Number(e.target.value))} /></Field>
          <Field label={t('sGap')} hint={t('sGapHint')}><input className="input" type="number" min={20} max={3600} value={s.gap_threshold_s} onChange={(e) => set('gap_threshold_s', Number(e.target.value))} /></Field>
          <Field label={t('sGapMax')} hint={t('sGapMaxHint')}><input className="input" type="number" min={1} max={720} value={s.gap_max_hours} onChange={(e) => set('gap_max_hours', Number(e.target.value))} /></Field>
        </div>
        {sw('show_addons', t('sAddons'))}
        {sw('show_ports', t('sPorts'))}
        {sw('show_categories', t('sCategories'))}
        {sw('notify_admins', t('sNotifyAdmins'))}
        {sw('notify_subscribers', t('sNotifySubs'))}
        <Field label={t('sWebhook')} hint={t('sWebhookHint')}>
          <div className="row"><input className="input grow" value={s.webhook_url} placeholder="https://discord.com/api/webhooks/…" onChange={(e) => set('webhook_url', e.target.value)} />
            <button className="btn btn-outline btn-sm" disabled={!s.webhook_url} onClick={async () => { try { await api.put('admin/settings', s); await api.post('admin/test-webhook'); toast.success(t('webhookOk')); } catch (e) { toast.error(errText(t, e)); } }}>{t('testWebhook')}</button></div>
        </Field>
        <div><button className="btn btn-primary" disabled={busy} onClick={save}>{t('save')}</button></div>
      </div>
    </Card>
  );
}
