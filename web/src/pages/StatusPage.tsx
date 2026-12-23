import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAddon } from '../context';
import { errText, useT } from '../i18n';
import { useApi, useFetch } from '../lib/api';
import { fmtDate, fmtDateTime, timeAgo } from '../lib/format';
import { FINISHED, IMPACT_TONE, OVERALL_ICON, PubComponent, PubIncident, PublicStatus } from '../lib/types';
import { Icon } from '../components/icons';
import { Badge, Card, Empty, Notice, PageSkeleton } from '../components/ui';

const BASE = import.meta.env.BASE_URL;

/** État public : aucune authentification (la page doit rester lisible quand le panel est en panne). Rafraîchi toutes les 30 s. */
export function usePublicStatus(): { data: PublicStatus | null; error: boolean; reload: () => void } {
  const [data, setData] = useState<PublicStatus | null>(null);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => fetch(`${BASE}api/public/status`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => { if (live) { setData(j); setError(false); } })
      .catch(() => live && setError(true));
    load();
    const id = setInterval(load, 30_000);
    return () => { live = false; clearInterval(id); };
  }, [tick]);
  return { data, error, reload: () => setTick((n) => n + 1) };
}

export function useLocalized() {
  const { lang } = useAddon();
  return {
    title: (i: { title: string; title_en: string | null }) => (lang === 'en' && i.title_en ? i.title_en : i.title),
    body: (u: { body: string; body_en: string | null }) => (lang === 'en' && u.body_en ? u.body_en : u.body),
  };
}

export function useCompName() {
  const t = useT();
  return (c: { id: string; name: string }) => (['panel', 'proxy', 'pool', 'vpn', 'checker'].includes(c.id) ? t(`comp.${c.id}`) : c.name || c.id.replace(/^(addon|port|cat):/, ''));
}

function UptimeBars({ comp }: { comp: PubComponent }) {
  const t = useT();
  const { lang } = useAddon();
  return (
    <div>
      <div className="bars" role="img" aria-label={t('uptime90')}>
        {comp.days.map((d) => {
          const cls = d.pct === null ? 'none' : d.pct >= 99.9 ? '' : d.pct >= 95 ? 'degraded' : 'down';
          return <i key={d.d} className={cls} title={d.pct === null ? t('dayNone', { d: fmtDate(d.d, lang) }) : t('dayTip', { d: fmtDate(d.d, lang), p: d.pct })} />;
        })}
      </div>
      <div className="bars-legend"><span>{t('daysAgo')}</span><span>{t('today')}</span></div>
    </div>
  );
}

const STATE_TONE = { operational: 'good', maintenance: 'info', degraded: 'warn', outage: 'bad' } as const;

/** Une ligne de composant. Avec des sous-composants (catégories du pool), son titre ouvre la liste. */
function ComponentRow({ comp, children = [], sub = false }: { comp: PubComponent; children?: PubComponent[]; sub?: boolean }) {
  const t = useT();
  const compName = useCompName();
  const [open, setOpen] = useState(false);
  const bad = children.filter((c) => c.state !== 'operational').length;
  const name = <><span className={`dot ${comp.state === 'operational' ? '' : comp.state}`} />{compName(comp)}</>;
  return (
    <div className={sub ? 'comp comp-sub' : 'comp'}>
      <div className="comp-head">
        {children.length > 0 ? (
          <button type="button" className="comp-name comp-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {name}
            <span className={`comp-chevron ${open ? 'open' : ''}`}><Icon name="chevronRight" size={14} /></span>
            <span className="text-xs text-muted">{t('categoriesCount', { n: children.length })}{bad > 0 ? ` · ${t('categoriesBad', { n: bad })}` : ''}</span>
          </button>
        ) : <span className="comp-name">{name}</span>}
        <span className="row gap-3">
          <span className="text-xs text-muted">{comp.uptime === null ? t('noData') : t('uptimeVal', { n: comp.uptime })}</span>
          <Badge tone={STATE_TONE[comp.state]}>{t(`state.${comp.state}`)}</Badge>
        </span>
      </div>
      <UptimeBars comp={comp} />
      {open && <div className="comp-children">{children.map((c) => <ComponentRow key={c.id} comp={c} sub />)}</div>}
    </div>
  );
}

export function IncidentCard({ inc, compact = false }: { inc: PubIncident; compact?: boolean }) {
  const t = useT();
  const { lang } = useAddon();
  const loc = useLocalized();
  const finished = FINISHED.includes(inc.status);
  return (
    <div className="inc-card">
      <div className="row-between">
        <div className="inc-title">{loc.title(inc)}</div>
        <div className="row">
          {inc.kind === 'incident' && <Badge tone={IMPACT_TONE[inc.impact]}>{t(`impact.${inc.impact}`)}</Badge>}
          <Badge tone={finished ? 'good' : inc.kind === 'maintenance' ? 'info' : 'warn'}>{t(`inc.${inc.status}`)}</Badge>
        </div>
      </div>
      <div className="text-xs text-muted mt-1">
        {inc.kind === 'maintenance' && inc.scheduled_for && inc.scheduled_until
          ? t('window', { a: fmtDateTime(inc.scheduled_for, lang), b: fmtDateTime(inc.scheduled_until, lang) })
          : finished && inc.resolved_at ? `${fmtDateTime(inc.started_at, lang)} → ${fmtDateTime(inc.resolved_at, lang)}` : t('since', { t: timeAgo(inc.started_at, lang) })}
        {inc.source === 'auto' && ` · ${t('auto')}`}
      </div>
      {!compact && [...inc.updates].reverse().map((u, i) => (
        <div key={i} className="upd">
          <div className="when"><b>{t(`inc.${u.status}`)}</b> · {fmtDateTime(u.at, lang)}</div>
          <div className="txt">{loc.body(u)}</div>
        </div>
      ))}
    </div>
  );
}

/** Bandeau global (page + widget). */
export function OverallBanner({ data, small = false }: { data: PublicStatus; small?: boolean }) {
  const t = useT();
  const { lang } = useAddon();
  const icon = OVERALL_ICON[data.overall];
  if (small) return <div className={`widget-banner banner ${data.overall}`}><Icon name={icon} size={18} />{t(`overall.${data.overall}`)}</div>;
  return (
    <div className={`banner ${data.overall}`}>
      <Icon name={icon} size={26} />
      <div><div>{t(`overall.${data.overall}`)}</div>{data.updated_at && <div className="sub">{t('updatedAt', { t: timeAgo(data.updated_at, lang) })}</div>}</div>
    </div>
  );
}

export default function StatusPage() {
  const { token, lang } = useAddon();
  const t = useT();
  const api = useApi();
  const { data, error } = usePublicStatus();
  const me = useFetch<{ admin: boolean; subscribed: boolean; email: string }>(token ? 'me' : null);
  const [sub, setSub] = useState<boolean | null>(null);
  useEffect(() => { if (me.data) setSub(me.data.subscribed); }, [me.data]);

  if (!data) return <div className="page">{error ? <Notice tone="warn">{t('statusDown')}</Notice> : <PageSkeleton rows={4} />}</div>;
  if (!data.enabled && !me.data?.admin) return <div className="page"><Empty icon="eyeOff" title={t('disabled')} /></div>;

  const toggle = async () => {
    try { const r = await api.post<{ subscribed: boolean }>('subscribe', { on: !sub }); setSub(r.subscribed); toast.success(r.subscribed ? t('subscribed') : t('saved')); }
    catch (e) { toast.error(errText(t, e)); }
  };

  return (
    <div className="page stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">{data.title || t('pageTitle')}</h1>
          <p className="page-sub">{t('pageSub')}</p>
        </div>
        <div className="row">
          {me.data?.admin && <a className="btn btn-outline btn-sm" href={`${BASE}admin${window.location.search}`}><Icon name="settings" size={14} />{t('adminLink')}</a>}
          {token && sub !== null && (
            <button className={`btn btn-sm ${sub ? 'btn-outline' : 'btn-primary'}`} onClick={toggle} title={t('subscribeHint')}><Icon name="bell" size={14} />{sub ? t('subscribed') : t('subscribe')}</button>
          )}
        </div>
      </div>

      {data.announcement && <Notice tone="info" icon="megaphone">{data.announcement}</Notice>}
      {error && <Notice tone="warn">{t('statusDown')}</Notice>}
      <OverallBanner data={data} />

      {data.active.length > 0 && <section><h2 className="section-title">{t('activeIncidents')}</h2>{data.active.map((i) => <IncidentCard key={i.id} inc={i} />)}</section>}
      {data.maintenance.length > 0 && <section><h2 className="section-title">{t('scheduledMaint')}</h2>{data.maintenance.map((i) => <IncidentCard key={i.id} inc={i} />)}</section>}

      <Card flush title={t('uptime90')}>
        {data.components.map((c) => <ComponentRow key={c.id} comp={c} children={c.id === 'pool' ? data.categories ?? [] : []} />)}
      </Card>

      <section>
        <h2 className="section-title">{t('pastIncidents')}</h2>
        {data.past.length === 0 ? <p className="text-sm text-muted">{t('noPast')}</p> : data.past.map((i) => <IncidentCard key={i.id} inc={i} />)}
      </section>

      <p className="text-xs text-muted" style={{ textAlign: 'center' }}>{t('poweredBy')} · {lang.toUpperCase()}</p>
    </div>
  );
}
