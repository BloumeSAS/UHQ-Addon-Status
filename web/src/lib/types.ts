export type Impact = 'none' | 'minor' | 'major' | 'critical';
export type IncStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved' | 'scheduled' | 'in_progress' | 'completed';
export type Overall = 'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance';
export type CompState = 'operational' | 'degraded' | 'outage' | 'maintenance';

export interface PubUpdate { status: IncStatus; body: string; body_en: string | null; at: string; auto: boolean }
export interface PubIncident {
  id: string; title: string; title_en: string | null; kind: 'incident' | 'maintenance'; impact: Impact; status: IncStatus; source: 'manual' | 'auto';
  components: string[]; started_at: string; resolved_at: string | null; scheduled_for: string | null; scheduled_until: string | null; updates: PubUpdate[];
}
export interface PubComponent { id: string; name: string; state: CompState; uptime: number | null; days: { d: string; pct: number | null }[] }
export interface PublicStatus {
  enabled: boolean; overall: Overall; title: string; announcement: string; updated_at: string | null;
  components: PubComponent[]; categories?: PubComponent[]; active: PubIncident[]; maintenance: PubIncident[]; past: PubIncident[];
}
export interface AdminIncident extends PubIncident { auto_key: string | null; hidden: boolean; created_at: string; updated_at: string }
export interface Settings {
  public_enabled: boolean; title: string; announcement: string; interval_s: number; fail_threshold: number; gap_threshold_s: number; gap_max_hours: number;
  auto_incidents: boolean; show_addons: boolean; show_ports: boolean; show_categories: boolean; notify_admins: boolean; notify_subscribers: boolean; webhook_url: string; retention_days: number;
}
export interface Overview {
  settings: Settings; probe: { last_at: string | null; panel_version: string | null; source: 'full' | 'health' | 'down' | 'none'; last_error: string | null };
  components: { id: string; name: string; ok: boolean | null; last_seen: string; last_change: string | null }[];
  subscribers: number; last_beat: string | null; version: string | null; open: number; all_components: { id: string; name: string }[];
}

export const OVERALL_ICON: Record<Overall, 'checkCircle' | 'alert' | 'xCircle' | 'wrench'> = {
  operational: 'checkCircle', degraded: 'alert', partial_outage: 'alert', major_outage: 'xCircle', maintenance: 'wrench',
};
export const IMPACT_TONE: Record<Impact, 'muted' | 'warn' | 'bad' | 'info'> = { none: 'info', minor: 'warn', major: 'bad', critical: 'bad' };
export const FINISHED: IncStatus[] = ['resolved', 'completed'];
