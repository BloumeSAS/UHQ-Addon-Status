import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PanelMailClient } from './mail.client';
import { Impact, Incident, IncidentStatus, IncidentUpdate, StatusSettings, StoreService } from './store.service';
import { own, safeKey } from '../common/own';

type CompState = 'operational' | 'degraded' | 'outage' | 'maintenance';
type Overall = 'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance';

interface Sample { id: string; name: string; order: number; ok: boolean; degraded?: boolean }

/** Au-delà, le panel répond « lentement » (état dégradé après plusieurs sondes d'affilée). */
const SLOW_MS = 2_000;
/** Un composant qui change d'état autant de fois en une heure est « instable ». */
const FLAPS_PER_HOUR = 4;
const TOP = ['panel', 'proxy', 'pool', 'vpn', 'checker'];

/** Textes générés par l'addon (incidents automatiques) : FR par défaut, EN en parallèle — la page choisit selon la langue du visiteur. */
const TXT: Record<string, { fr: string; en: string }> = {
  'down.panel': { fr: 'Panel indisponible', en: 'Panel unavailable' },
  'down.proxy': { fr: 'Service proxy indisponible', en: 'Proxy service unavailable' },
  'down.pool': { fr: 'Pool de proxies vide', en: 'Proxy pool empty' },
  'down.addon': { fr: 'Addon « {name} » indisponible', en: 'Addon "{name}" unavailable' },
  'down.vpn': { fr: 'Tunnels VPN indisponibles', en: 'VPN tunnels unavailable' },
  'down.checker': { fr: 'Vérification des proxies en retard', en: 'Proxy verification is late' },
  'down.cat': { fr: 'Catégorie « {name} » indisponible', en: 'Category "{name}" unavailable' },
  'down.port': { fr: 'Port {name} injoignable', en: 'Port {name} unreachable' },
  'detected': { fr: 'Détecté automatiquement : {n} vérifications consécutives en échec.', en: 'Detected automatically: {n} consecutive failed checks.' },
  'recovered': { fr: 'Rétabli automatiquement après {d}.', en: 'Recovered automatically after {d}.' },
  'boot.update': { fr: 'Mise à jour déployée ({from} → {to})', en: 'Update deployed ({from} → {to})' },
  'boot.restart': { fr: 'Redémarrage du service', en: 'Service restart' },
  'boot.body.update': { fr: 'Le service a été redéployé en version {to} (précédemment {from}). Interruption : {d}.', en: 'The service was redeployed as version {to} (previously {from}). Downtime: {d}.' },
  'boot.body.restart': { fr: 'Le service a redémarré. Interruption : {d}.', en: 'The service restarted. Downtime: {d}.' },
  'maint.start': { fr: 'La maintenance a commencé.', en: 'Maintenance has started.' },
  'maint.end': { fr: 'La maintenance est terminée.', en: 'Maintenance is complete.' },
};
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '');
const tx = (key: string, v: Record<string, string> = {}) => ({ fr: fill(TXT[key].fr, v), en: fill(TXT[key].en, v) });

function human(sec: number, lang: 'fr' | 'en'): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 90) return lang === 'fr' ? `${s} s` : `${s}s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min`;
  const h = Math.floor(m / 60);
  return lang === 'fr' ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const IMPACT_RANK: Record<Impact, number> = { none: 0, minor: 1, major: 2, critical: 3 };

@Injectable()
export class StatusService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StatusService.name);
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private lastTick = 0;
  private bootChecked = false;
  private lastUptime: number | null = null;
  private readonly counters = new Map<string, { fail: number; ok: number }>();
  private readonly flips = new Map<string, number[]>();
  private slowCount = 0;
  private cache: { at: number; body: any } | null = null;
  probe = { last_at: null as string | null, panel_version: null as string | null, source: 'none' as 'full' | 'health' | 'down' | 'none', last_error: null as string | null };

  constructor(private readonly store: StoreService, private readonly mail: PanelMailClient) {}

  private get panelUrl(): string { return (process.env.PANEL_URL ?? 'http://localhost:8000').replace(/\/+$/, ''); }
  private get s(): StatusSettings { return this.store.data.settings; }

  onModuleInit() { this.schedule(2_000); }

  /** Arrêt propre (redéploiement, désactivation) : l'instant d'arrêt sert à mesurer la durée réelle de l'interruption au redémarrage. */
  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.store.data.last_stop = new Date().toISOString();
    this.store.persistNow();
  }

  private schedule(ms: number) {
    if (this.stopped) return;
    this.timer = setTimeout(async () => {
      try { await this.tick(); } catch (e: any) { this.logger.warn(`Sonde : ${e?.message ?? e}`); }
      this.schedule(Math.max(10, this.s.interval_s) * 1000);
    }, ms);
  }

  // ─── Sondes ──────────────────────────────────────────────────────────────────

  private async getJson(path: string, timeout: number): Promise<{ ok: boolean; status: number; json: any }> {
    try {
      const res = await fetch(`${this.panelUrl}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
      const json = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, json };
    } catch {
      return { ok: false, status: 0, json: null };
    }
  }

  async tick(): Promise<void> {
    const now = Date.now();
    const elapsed = this.lastTick ? Math.min((now - this.lastTick) / 1000, this.s.interval_s * 3) : this.s.interval_s;
    this.lastTick = now;

    const started = Date.now();
    const health = await this.getJson('/health', 5000);
    this.slowCount = Date.now() - started > SLOW_MS ? this.slowCount + 1 : 0;
    const panelUp = health.ok && health.json?.status === 'running';
    const version: string | null = panelUp && typeof health.json?.version === 'string' ? health.json.version : null;
    /** Depuis combien de secondes le processus du panel tourne (absent des panels antérieurs à la 2.15). */
    const uptime: number | null = panelUp && typeof health.json?.uptimeSec === 'number' ? health.json.uptimeSec : null;
    const samples: Sample[] = [];
    let full = false;

    if (panelUp) {
      const st = await this.getJson('/api/status', 8000);
      const comps: any[] = Array.isArray(st.json?.components) ? st.json.components : [];
      full = st.ok && comps.length > 0;
      const get = (id: string) => comps.find((c) => c?.id === id);
      samples.push({ id: 'panel', name: '', order: 0, ok: full ? get('panel')?.ok !== false : true, degraded: this.slowCount >= this.s.fail_threshold });
      if (full) {
        if (get('proxy')) samples.push({ id: 'proxy', name: '', order: 1, ok: !!get('proxy').ok });
        if (get('pool')) samples.push({ id: 'pool', name: '', order: 2, ok: !!get('pool').ok });
        // Panel 2.31+ : VPN, retard de la vérification automatique et détail par catégorie (absents avant).
        if (typeof st.json.vpn === 'string') samples.push({ id: 'vpn', name: '', order: 3, ok: st.json.vpn !== 'outage', degraded: st.json.vpn === 'degraded' });
        if (typeof st.json.checker === 'boolean') samples.push({ id: 'checker', name: '', order: 4, ok: true, degraded: !st.json.checker });
        if (this.s.show_categories) (Array.isArray(st.json.categories) ? st.json.categories : []).slice(0, 100).forEach((c: any, i: number) => {
          const name = String(c?.name ?? '').slice(0, 40);
          const id = `cat:${name}`;
          // Catégorie vide jamais vue avec des proxies : pas encore utilisée, on l'ignore.
          if (!name || (c.state === 'empty' && !own(this.store.data.components, id))) return;
          samples.push({ id: safeKey(id), name, order: 100 + i, ok: c.state !== 'outage' && c.state !== 'empty', degraded: c.state === 'degraded' });
        });
        if (this.s.show_addons) (st.json.addons ?? []).slice(0, 40).forEach((a: any, i: number) => samples.push({ id: `addon:${String(a.id).slice(0, 40)}`, name: String(a.name ?? a.id).slice(0, 60), order: 10 + i, ok: !!a.ok }));
        if (this.s.show_ports) (st.json.ports ?? []).filter((p: any) => p?.id !== 'proxy').slice(0, 40).forEach((p: any, i: number) => samples.push({ id: `port:${String(p.id).slice(0, 40)}`, name: `${String(p.label ?? '').slice(0, 40)} (${Number(p.port)})`.trim(), order: 30 + i, ok: !!p.ok }));
      }
      this.probe.source = full ? 'full' : 'health';
    } else {
      samples.push({ id: 'panel', name: '', order: 0, ok: false });
      this.probe.source = 'down';
    }
    this.probe.last_at = new Date(now).toISOString();
    if (version) this.probe.panel_version = version;

    if (panelUp && !this.bootChecked && version) { this.bootChecked = true; this.checkBootGap(version, uptime, now); }
    else if (panelUp && uptime !== null) this.checkUptimeReset(version, uptime, now);
    if (panelUp) {
      this.lastUptime = uptime; this.store.data.last_beat = new Date(now).toISOString(); this.store.data.last_stop = null; }

    this.tickMaintenance(now);
    for (const sm of samples) this.record(sm, elapsed, now);
    this.prune(now);
    this.cache = null;
    this.store.persist();
  }

  /** Enregistre un échantillon : comptabilité jour par jour + ouverture / résolution des incidents automatiques. */
  private record(sm: Sample, elapsed: number, now: number): void {
    const st = this.store.data;
    const prev = st.components[sm.id];
    const iso = new Date(now).toISOString();
    const flips = (this.flips.get(sm.id) ?? []).filter((t) => now - t < 3_600_000);
    if (prev && prev.last_ok !== null && prev.last_ok !== sm.ok) flips.push(now);
    this.flips.set(sm.id, flips);
    const degraded = sm.degraded === true || flips.length >= FLAPS_PER_HOUR;
    st.components[sm.id] = { id: sm.id, name: sm.name || prev?.name || '', order: sm.order, last_seen: iso, last_ok: sm.ok, last_change: prev && prev.last_ok === sm.ok ? prev.last_change : iso, degraded };

    const maint = this.maintenanceFor(sm.id);
    if (!maint) {
      const d = ((st.days[sm.id] ??= {})[dayKey(now)] ??= { up: 0, down: 0 });
      if (sm.ok) d.up += elapsed; else d.down += elapsed;
    }
    const c = this.counters.get(sm.id) ?? { fail: 0, ok: 0 };
    if (maint) { this.counters.set(sm.id, { fail: 0, ok: 0 }); return; }
    if (sm.ok) { c.ok += 1; c.fail = 0; } else { c.fail += 1; c.ok = 0; }
    this.counters.set(sm.id, c);

    if (!this.s.auto_incidents) return;
    const open = this.openAuto(`comp:${sm.id}`);
    if (!sm.ok && c.fail >= this.s.fail_threshold && !open) this.openComponentIncident(sm, c.fail);
    else if (sm.ok && c.ok >= 2 && open) this.resolveAuto(open, now);
  }

  private openAuto(key: string): Incident | undefined {
    return Object.values(this.store.data.incidents).find((i) => i.auto_key === key && i.status !== 'resolved' && i.status !== 'completed');
  }

  private openComponentIncident(sm: Sample, fails: number): void {
    const kind = TOP.includes(sm.id) ? sm.id : sm.id.startsWith('cat:') ? 'cat' : sm.id.startsWith('addon:') ? 'addon' : 'port';
    const title = tx(`down.${kind}`, { name: sm.name || sm.id });
    const impact: Impact = sm.id === 'panel' ? 'critical' : sm.id === 'proxy' ? 'major' : 'minor';
    const inc = this.create({
      title: title.fr, title_en: title.en, kind: 'incident', impact, status: 'investigating', source: 'auto', auto_key: `comp:${sm.id}`, components: [sm.id],
      started_at: new Date(Date.now() - (fails - 1) * this.s.interval_s * 1000).toISOString(), author: 'auto',
      body: tx('detected', { n: String(fails) }),
    });
    this.notify('opened', inc, true);
  }

  private resolveAuto(inc: Incident, now: number): void {
    const dur = (now - Date.parse(inc.started_at)) / 1000;
    this.addUpdate(inc, 'resolved', tx('recovered', { d: human(dur, 'fr') }), 'auto', true, { en: tx('recovered', { d: human(dur, 'en') }).en });
    this.notify('resolved', inc, true);
  }

  // ─── Détection d'un redéploiement / d'une coupure ────────────────────────────

  /** Compare l'instant d'arrêt (ou la dernière sonde) à maintenant : une coupure notable devient un incident déjà résolu. */
  private checkBootGap(version: string, uptime: number | null, now: number): void {
    const st = this.store.data;
    const from = st.last_stop ?? st.last_beat;
    const prevVersion = st.last_version;
    st.last_version = version;
    if (!from || !this.s.auto_incidents) return;
    // Le panel tournait déjà avant l'arrêt de l'addon : seul l'ADDON était coupé (désactivé puis réactivé), le service n'a pas été interrompu.
    if (uptime !== null && now - uptime * 1000 < Date.parse(from) - 20_000) return;
    const gap = (now - Date.parse(from)) / 1000;
    if (!(gap >= this.s.gap_threshold_s) || gap > this.s.gap_max_hours * 3600) return;
    this.openRestartIncident(from, now, prevVersion, version);
  }

  /**
   * Redémarrage du panel survenu ENTRE deux sondes (addon resté en vie : déploiement externe) : l'uptime du panel repart de zéro.
   * Sans ça, un redémarrage plus court que le seuil d'échecs passerait totalement inaperçu.
   */
  private checkUptimeReset(version: string | null, uptime: number, now: number): void {
    const prev = this.lastUptime;
    if (prev === null || uptime + 5 >= prev || !this.s.auto_incidents) return;
    const st = this.store.data;
    const panelStart = now - uptime * 1000;
    const from = st.last_beat ? Math.min(Date.parse(st.last_beat), panelStart) : panelStart;
    const prevVersion = st.last_version;
    if (version) st.last_version = version;
    // Déjà couvert par un incident « Panel indisponible » en cours : il sera résolu normalement.
    if (this.openAuto('comp:panel')) return;
    const gap = (now - from) / 1000;
    this.openRestartIncident(new Date(from).toISOString(), now, prevVersion, version ?? prevVersion ?? '?', Math.max(gap, 1));
  }

  private openRestartIncident(from: string, now: number, prevVersion: string | null, version: string, gapOverride?: number): void {
    const st = this.store.data;
    const gap = gapOverride ?? (now - Date.parse(from)) / 1000;
    const changed = !!prevVersion && prevVersion !== version;
    const vars = { from: prevVersion ?? '?', to: version, d: '' };
    const title = tx(changed ? 'boot.update' : 'boot.restart', vars);
    const body = tx(changed ? 'boot.body.update' : 'boot.body.restart', { ...vars, d: human(gap, 'fr') });
    const bodyEn = tx(changed ? 'boot.body.update' : 'boot.body.restart', { ...vars, d: human(gap, 'en') }).en;
    const impact: Impact = gap > 600 ? 'major' : 'minor';
    const inc = this.create({
      title: title.fr, title_en: title.en, kind: 'incident', impact, status: 'resolved', source: 'auto', auto_key: 'boot', components: ['panel', 'proxy'],
      started_at: from, resolved_at: new Date(now).toISOString(), author: 'auto', body: { fr: body.fr, en: bodyEn },
    });
    // Disponibilité : l'interruption (entre l'arrêt et maintenant) est comptée comme indisponibilité des composants concernés.
    for (const comp of ['panel', 'proxy']) {
      let t = Date.parse(from);
      while (t < now) {
        const dayEnd = Math.min(now, Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate() + 1));
        const d = ((st.days[comp] ??= {})[dayKey(t)] ??= { up: 0, down: 0 });
        d.down += (dayEnd - t) / 1000;
        t = dayEnd;
      }
    }
    this.notify('opened', inc, gap >= 300);
    this.logger.log(`Coupure détectée (${human(gap, 'fr')}) : ${title.fr}`);
  }

  // ─── Maintenances planifiées ─────────────────────────────────────────────────

  private maintenanceFor(compId: string): Incident | undefined {
    return Object.values(this.store.data.incidents).find((i) => i.kind === 'maintenance' && i.status === 'in_progress' && (!i.components.length || i.components.includes(compId) || (compId.startsWith('cat:') && i.components.includes('pool'))));
  }

  private tickMaintenance(now: number): void {
    for (const m of Object.values(this.store.data.incidents)) {
      if (m.kind !== 'maintenance') continue;
      if (m.status === 'scheduled' && m.scheduled_for && Date.parse(m.scheduled_for) <= now) {
        this.addUpdate(m, 'in_progress', tx('maint.start'), 'auto', true, { en: tx('maint.start').en });
        this.notify('update', m, true);
      } else if (m.status === 'in_progress' && m.scheduled_until && Date.parse(m.scheduled_until) <= now) {
        this.addUpdate(m, 'completed', tx('maint.end'), 'auto', true, { en: tx('maint.end').en });
        this.notify('resolved', m, true);
      }
    }
  }

  private prune(now: number): void {
    const limit = dayKey(now - this.s.retention_days * 86_400_000);
    for (const days of Object.values(this.store.data.days)) for (const k of Object.keys(days)) if (k < limit) delete days[k];
    const oldComp = now - 3 * 86_400_000;
    for (const [id, c] of Object.entries(this.store.data.components)) if (Date.parse(c.last_seen) < oldComp && id !== 'panel') delete this.store.data.components[safeKey(id)];
  }

  // ─── Incidents ───────────────────────────────────────────────────────────────

  private create(p: {
    title: string; title_en?: string; kind: 'incident' | 'maintenance'; impact: Impact; status: IncidentStatus; source: 'manual' | 'auto'; auto_key?: string | null;
    components: string[]; started_at?: string; resolved_at?: string | null; scheduled_for?: string | null; scheduled_until?: string | null; author: string;
    body?: { fr: string; en?: string };
  }): Incident {
    const now = new Date().toISOString();
    const inc: Incident = {
      id: randomUUID(), title: p.title.slice(0, 160), kind: p.kind, impact: p.impact, status: p.status, source: p.source, auto_key: p.auto_key ?? null,
      components: p.components, started_at: p.started_at ?? now, resolved_at: p.resolved_at ?? (p.status === 'resolved' || p.status === 'completed' ? now : null),
      scheduled_for: p.scheduled_for ?? null, scheduled_until: p.scheduled_until ?? null, hidden: false, updates: [], created_at: now, updated_at: now,
    };
    if (p.title_en) inc.title_en = p.title_en.slice(0, 160);
    if (p.body?.fr) inc.updates.push({ id: randomUUID(), status: p.status, body: p.body.fr.slice(0, 4000), at: p.started_at ?? now, author: p.author, auto: p.source === 'auto', ...(p.body.en ? { body_en: p.body.en.slice(0, 4000) } : {}) });
    this.store.data.incidents[safeKey(inc.id)] = inc;
    this.store.persistNow();
    this.cache = null;
    return inc;
  }

  private addUpdate(inc: Incident, status: IncidentStatus, body: { fr: string; en?: string }, author: string, auto: boolean, extra: { en?: string } = {}): void {
    const at = new Date().toISOString();
    inc.updates.push({ id: randomUUID(), status, body: body.fr.slice(0, 4000), at, author, auto, ...(extra.en || body.en ? { body_en: (extra.en ?? body.en)!.slice(0, 4000) } : {}) });
    inc.status = status;
    inc.updated_at = at;
    if (status === 'resolved' || status === 'completed') inc.resolved_at = at;
    else inc.resolved_at = null;
    this.store.persistNow();
    this.cache = null;
  }

  adminCreate(author: string, dto: { title: string; title_en?: string; kind?: string; impact?: string; status?: string; body?: string; body_en?: string; components?: string[]; scheduled_for?: string; scheduled_until?: string }) {
    const kind = dto.kind === 'maintenance' ? 'maintenance' : 'incident';
    const impact = (['none', 'minor', 'major', 'critical'].includes(dto.impact ?? '') ? dto.impact : kind === 'maintenance' ? 'none' : 'minor') as Impact;
    let status = dto.status as IncidentStatus;
    if (kind === 'maintenance') {
      const f = dto.scheduled_for ? Date.parse(dto.scheduled_for) : NaN;
      const u = dto.scheduled_until ? Date.parse(dto.scheduled_until) : NaN;
      if (!Number.isFinite(f) || !Number.isFinite(u) || u <= f) throw new BadRequestException('MAINTENANCE_WINDOW');
      status = Date.now() >= u ? 'completed' : Date.now() >= f ? 'in_progress' : 'scheduled';
    } else if (!['investigating', 'identified', 'monitoring', 'resolved'].includes(status)) {
      status = 'investigating';
    }
    const inc = this.create({
      title: dto.title, title_en: dto.title_en, kind, impact, status, source: 'manual', components: this.validComponents(dto.components),
      started_at: kind === 'maintenance' ? dto.scheduled_for : undefined, scheduled_for: kind === 'maintenance' ? dto.scheduled_for : null,
      scheduled_until: kind === 'maintenance' ? dto.scheduled_until : null, author, body: dto.body ? { fr: dto.body, en: dto.body_en } : undefined,
    });
    this.notify('opened', inc, kind === 'incident' ? true : true);
    return inc;
  }

  private validComponents(list?: string[]): string[] {
    return [...new Set((list ?? []).map(String).filter((c) => own(this.store.data.components, c)))].slice(0, 60);
  }

  private find(id: string): Incident {
    const i = own(this.store.data.incidents, id);
    if (!i) throw new NotFoundException('INCIDENT_NOT_FOUND');
    return i;
  }

  adminUpdate(id: string, dto: { title?: string; title_en?: string; impact?: string; components?: string[]; hidden?: boolean; scheduled_for?: string; scheduled_until?: string }) {
    const inc = this.find(id);
    if (dto.title) inc.title = dto.title.slice(0, 160);
    if (dto.title_en !== undefined) inc.title_en = dto.title_en.slice(0, 160) || undefined;
    if (dto.impact && ['none', 'minor', 'major', 'critical'].includes(dto.impact)) inc.impact = dto.impact as Impact;
    if (dto.components) inc.components = this.validComponents(dto.components);
    if (typeof dto.hidden === 'boolean') inc.hidden = dto.hidden;
    if (inc.kind === 'maintenance') {
      if (dto.scheduled_for) inc.scheduled_for = dto.scheduled_for;
      if (dto.scheduled_until) inc.scheduled_until = dto.scheduled_until;
    }
    inc.updated_at = new Date().toISOString();
    this.store.persistNow();
    this.cache = null;
    return inc;
  }

  adminAddUpdate(id: string, author: string, dto: { status: string; body: string; body_en?: string }) {
    const inc = this.find(id);
    const allowed: IncidentStatus[] = inc.kind === 'maintenance' ? ['scheduled', 'in_progress', 'completed'] : ['investigating', 'identified', 'monitoring', 'resolved'];
    if (!allowed.includes(dto.status as IncidentStatus)) throw new BadRequestException('STATUS');
    const was = inc.status;
    this.addUpdate(inc, dto.status as IncidentStatus, { fr: dto.body, en: dto.body_en }, author, false);
    const finished = dto.status === 'resolved' || dto.status === 'completed';
    this.notify(finished && was !== dto.status ? 'resolved' : 'update', inc, true);
    return inc;
  }

  adminDelete(id: string): void {
    this.find(id);
    delete this.store.data.incidents[safeKey(id)];
    this.store.persistNow();
    this.cache = null;
  }

  // ─── Notifications ───────────────────────────────────────────────────────────

  private tt(inc: Incident): { fr: string; en: string } {
    return { fr: inc.title, en: inc.title_en ?? inc.title };
  }

  private notify(event: 'opened' | 'update' | 'resolved', inc: Incident, toSubscribers: boolean): void {
    const t = this.tt(inc);
    const last = inc.updates[inc.updates.length - 1] as IncidentUpdate | undefined;
    const label: Record<string, string> = { opened: 'Nouvel incident', update: 'Mise à jour', resolved: 'Résolu' };
    const icon = event === 'resolved' ? '✅' : inc.kind === 'maintenance' ? '🛠️' : inc.impact === 'critical' || inc.impact === 'major' ? '🔴' : '🟠';
    const subject = t.fr === t.en ? t.fr : `${t.fr} — ${t.en}`;
    const body = last ? (last.body_en && last.body_en !== last.body ? `${last.body}\n${last.body_en}` : last.body) : '';
    const text = `${icon} ${label[event]} — ${subject}${body ? `\n${body}` : ''}`;
    void this.webhook(text, event, inc);
    if (this.s.notify_admins && inc.source === 'auto') void this.mail.send('status.admin-alert', 'admins', { title: subject, state: label[event], body });
    if (toSubscribers && this.s.notify_subscribers && !inc.hidden) {
      const list = Object.values(this.store.data.subscribers).slice(0, 500);
      void (async () => {
        for (const sub of list) await this.mail.send('status.incident', sub.email, { title: subject, state: label[event], body });
      })();
    }
  }

  private async webhook(text: string, event: string, inc: Incident): Promise<void> {
    const url = this.s.webhook_url;
    if (!url) return;
    try {
      await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
        body: JSON.stringify({ content: text.slice(0, 1900), text: text.slice(0, 3000), event, incident: { id: inc.id, title: inc.title, impact: inc.impact, status: inc.status, kind: inc.kind } }),
      });
    } catch (e: any) {
      this.logger.warn(`Webhook : ${e?.message ?? e}`);
    }
  }

  async testWebhook(): Promise<boolean> {
    const url = this.s.webhook_url;
    if (!url) throw new BadRequestException('NO_WEBHOOK');
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ content: '✅ UHQ Statut — test du webhook', text: '✅ UHQ Statut — test du webhook', event: 'test' }) });
    if (!res.ok) throw new BadRequestException(`WEBHOOK_HTTP_${res.status}`);
    return true;
  }

  subscribe(user: { id: string; email: string }, on: boolean): boolean {
    if (on) this.store.data.subscribers[safeKey(user.id)] = { email: user.email, at: new Date().toISOString() };
    else delete this.store.data.subscribers[safeKey(user.id)];
    this.store.persistNow();
    return on;
  }
  isSubscribed(id: string): boolean { return !!own(this.store.data.subscribers, id); }

  // ─── Vues ────────────────────────────────────────────────────────────────────

  private impactState(i: Impact): CompState { return i === 'none' ? 'operational' : i === 'minor' ? 'degraded' : 'outage'; }

  private visibleComponents() {
    const st = this.store.data;
    return Object.values(st.components)
      .filter((c) => (this.s.show_addons || !c.id.startsWith('addon:')) && (this.s.show_ports || !c.id.startsWith('port:')) && (this.s.show_categories || !c.id.startsWith('cat:')))
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  private pub(i: Incident) {
    return {
      id: i.id, title: i.title, title_en: i.title_en ?? null, kind: i.kind, impact: i.impact, status: i.status, source: i.source, components: i.components,
      started_at: i.started_at, resolved_at: i.resolved_at, scheduled_for: i.scheduled_for, scheduled_until: i.scheduled_until,
      updates: i.updates.map((u) => ({ status: u.status, body: u.body, body_en: u.body_en ?? null, at: u.at, auto: u.auto })),
    };
  }

  /** Page publique : aucune donnée interne (pas d'identifiants, pas de versions, pas de journal). */
  publicView() {
    if (this.cache && Date.now() - this.cache.at < 5_000) return this.cache.body;
    const st = this.store.data;
    const now = Date.now();
    const incidents = Object.values(st.incidents).filter((i) => !i.hidden);
    const active = incidents.filter((i) => i.kind === 'incident' && i.status !== 'resolved').sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
    const maint = incidents.filter((i) => i.kind === 'maintenance' && i.status !== 'completed').sort((a, b) => Date.parse(a.scheduled_for ?? a.started_at) - Date.parse(b.scheduled_for ?? b.started_at));
    const past = incidents.filter((i) => (i.kind === 'incident' ? i.status === 'resolved' : i.status === 'completed') && now - Date.parse(i.resolved_at ?? i.updated_at) < 30 * 86_400_000)
      .sort((a, b) => Date.parse(b.resolved_at ?? b.updated_at) - Date.parse(a.resolved_at ?? a.updated_at)).slice(0, 25);

    const comps = this.visibleComponents().map((c) => {
      let state: CompState = c.last_ok === false ? (c.id === 'panel' || c.id === 'proxy' || c.id.startsWith('cat:') ? 'outage' : 'degraded') : c.degraded ? 'degraded' : 'operational';
      for (const i of active) if (i.components.includes(c.id)) { const s = this.impactState(i.impact); if (s === 'outage' || (s === 'degraded' && state === 'operational')) state = s; }
      if (this.maintenanceFor(c.id)) state = 'maintenance';
      const days = this.dayBars(c.id, now);
      const tot = days.reduce((a, d) => ({ up: a.up + d.up, down: a.down + d.down }), { up: 0, down: 0 });
      return { id: c.id, name: c.name, state, uptime: tot.up + tot.down > 0 ? Math.round((tot.up / (tot.up + tot.down)) * 10000) / 100 : null, days: days.map((d) => ({ d: d.d, pct: d.pct })) };
    });

    // Les catégories sont repliées sous « Pool de proxies » : une catégorie en panne dégrade l'ensemble sans le déclarer en panne.
    const categories = comps.filter((c) => c.id.startsWith('cat:'));
    const top = comps.filter((c) => !c.id.startsWith('cat:'));

    let overall: Overall = 'operational';
    if (categories.some((c) => c.state !== 'operational' && c.state !== 'maintenance')) overall = 'degraded';
    if (top.some((c) => c.state === 'maintenance')) overall = 'maintenance';
    if (top.some((c) => c.state === 'degraded') || active.some((i) => i.impact === 'minor')) overall = 'degraded';
    if (top.some((c) => c.state === 'outage') || active.some((i) => i.impact === 'major')) overall = 'partial_outage';
    if (top.some((c) => (c.id === 'panel' || c.id === 'proxy') && c.state === 'outage') || active.some((i) => i.impact === 'critical')) overall = 'major_outage';

    const body = {
      enabled: this.s.public_enabled, overall, title: this.s.title, announcement: this.s.announcement, updated_at: this.probe.last_at,
      components: top, categories, active: active.map((i) => this.pub(i)), maintenance: maint.map((i) => this.pub(i)), past: past.map((i) => this.pub(i)),
    };
    this.cache = { at: now, body };
    return body;
  }

  private dayBars(id: string, now: number): { d: string; pct: number | null; up: number; down: number }[] {
    const out = [];
    const days = own(this.store.data.days, id) ?? {};
    for (let n = 89; n >= 0; n--) {
      const k = dayKey(now - n * 86_400_000);
      const v = days[k];
      out.push({ d: k, up: v?.up ?? 0, down: v?.down ?? 0, pct: v && v.up + v.down > 5 ? Math.round((v.up / (v.up + v.down)) * 10000) / 100 : null });
    }
    return out;
  }

  adminOverview() {
    const st = this.store.data;
    return {
      settings: this.s, probe: this.probe, components: this.visibleComponents().map((c) => ({ id: c.id, name: c.name, ok: c.last_ok, last_seen: c.last_seen, last_change: c.last_change })),
      subscribers: Object.keys(st.subscribers).length, last_beat: st.last_beat, version: st.last_version,
      open: Object.values(st.incidents).filter((i) => i.status !== 'resolved' && i.status !== 'completed').length,
      all_components: Object.values(st.components).map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.id.localeCompare(b.id)),
    };
  }

  adminList(q: { status?: string; kind?: string; q?: string; limit?: number; offset?: number }) {
    let rows = Object.values(this.store.data.incidents);
    if (q.status === 'open') rows = rows.filter((i) => i.status !== 'resolved' && i.status !== 'completed');
    else if (q.status === 'closed') rows = rows.filter((i) => i.status === 'resolved' || i.status === 'completed');
    if (q.kind) rows = rows.filter((i) => i.kind === q.kind);
    const needle = (q.q ?? '').toLowerCase().trim();
    if (needle) rows = rows.filter((i) => `${i.title} ${i.title_en ?? ''}`.toLowerCase().includes(needle));
    rows.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
    const limit = Math.min(100, Math.max(1, q.limit ?? 20)), offset = Math.max(0, q.offset ?? 0);
    return { total: rows.length, limit, offset, incidents: rows.slice(offset, offset + limit) };
  }

  updateSettings(dto: Partial<StatusSettings>): StatusSettings {
    const next: StatusSettings = { ...this.s };
    const num = (k: keyof StatusSettings, min: number, max: number) => { const v = (dto as any)[k]; if (v !== undefined) (next as any)[k] = Math.min(max, Math.max(min, Math.round(Number(v) || 0))); };
    num('interval_s', 10, 600); num('fail_threshold', 1, 20); num('gap_threshold_s', 20, 3600); num('gap_max_hours', 1, 24 * 30); num('retention_days', 30, 365);
    for (const k of ['public_enabled', 'auto_incidents', 'show_addons', 'show_ports', 'show_categories', 'notify_admins', 'notify_subscribers'] as const) if (typeof dto[k] === 'boolean') next[k] = dto[k] as boolean;
    if (typeof dto.title === 'string') next.title = dto.title.trim().slice(0, 80);
    if (typeof dto.announcement === 'string') next.announcement = dto.announcement.trim().slice(0, 500);
    if (typeof dto.webhook_url === 'string') next.webhook_url = /^https?:\/\/[^\s]+$/.test(dto.webhook_url.trim()) ? dto.webhook_url.trim().slice(0, 500) : '';
    this.store.data.settings = next;
    this.store.persistNow();
    this.cache = null;
    return next;
  }
}
