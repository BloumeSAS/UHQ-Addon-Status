import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export type Impact = 'none' | 'minor' | 'major' | 'critical';
/** Incident : investigating → identified → monitoring → resolved. Maintenance : scheduled → in_progress → completed. */
export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved' | 'scheduled' | 'in_progress' | 'completed';

export interface IncidentUpdate { id: string; status: IncidentStatus; body: string; body_en?: string; at: string; author: string; auto: boolean }

export interface Incident {
  id: string;
  title: string;
  title_en?: string;
  kind: 'incident' | 'maintenance';
  impact: Impact;
  status: IncidentStatus;
  source: 'manual' | 'auto';
  /** Clé de dédoublonnage d'un incident automatique (ex. « comp:proxy »). */
  auto_key: string | null;
  components: string[];
  started_at: string;
  resolved_at: string | null;
  scheduled_for: string | null;
  scheduled_until: string | null;
  /** Masqué de la page publique (faux positif) — conservé pour l'administrateur. */
  hidden: boolean;
  updates: IncidentUpdate[];
  created_at: string;
  updated_at: string;
}

export interface ComponentInfo { id: string; name: string; order: number; last_seen: string; last_ok: boolean | null; last_change: string | null; degraded?: boolean }

export interface StatusSettings {
  public_enabled: boolean;
  /** Titre de la page (vide = nom du site du panel). */
  title: string;
  /** Message affiché en haut de la page publique (vide = aucun). */
  announcement: string;
  interval_s: number;
  /** Sondes en échec consécutives avant d'ouvrir un incident automatique. */
  fail_threshold: number;
  /** Coupure (entre deux démarrages) à partir de laquelle un incident automatique est créé, en secondes. */
  gap_threshold_s: number;
  /** Coupures plus longues que ça = addon désactivé volontairement : ignorées. */
  gap_max_hours: number;
  auto_incidents: boolean;
  show_addons: boolean;
  show_ports: boolean;
  /** Détail par catégorie sous « Pool de proxies » (noms des catégories visibles sur la page publique). */
  show_categories: boolean;
  notify_admins: boolean;
  notify_subscribers: boolean;
  /** Webhook Discord / Slack / JSON (champs `content` et `text`). */
  webhook_url: string;
  retention_days: number;
}

export const DEFAULT_SETTINGS: StatusSettings = {
  public_enabled: true, title: '', announcement: '', interval_s: 30, fail_threshold: 3, gap_threshold_s: 30, gap_max_hours: 48,
  auto_incidents: true, show_addons: true, show_ports: false, show_categories: true, notify_admins: true, notify_subscribers: true, webhook_url: '', retention_days: 90,
};

export interface DayCount { up: number; down: number }

interface StoreData {
  settings: StatusSettings;
  incidents: Record<string, Incident>;
  components: Record<string, ComponentInfo>;
  /** composant → jour (AAAA-MM-JJ, UTC) → secondes de disponibilité / d'indisponibilité. */
  days: Record<string, Record<string, DayCount>>;
  subscribers: Record<string, { email: string; at: string }>;
  last_beat: string | null;
  last_version: string | null;
  last_stop: string | null;
}

/** Persistance JSON atomique (fichier 0600), mise de côté d'un fichier illisible — même mécanique que les autres addons. */
@Injectable()
export class StoreService implements OnModuleInit {
  private readonly logger = new Logger(StoreService.name);
  private readonly dbPath: string;
  data: StoreData = { settings: { ...DEFAULT_SETTINGS }, incidents: {}, components: {}, days: {}, subscribers: {}, last_beat: null, last_version: null, last_stop: null };
  private readOnly = false;
  private timer: NodeJS.Timeout | null = null;

  constructor() {
    const defaultDb = path.resolve(__dirname, '..', '..', '..', 'status-data.json');
    this.dbPath = path.resolve(process.env.DB_PATH ?? defaultDb);
  }

  onModuleInit() {
    try {
      if (fs.existsSync(this.dbPath)) {
        const p = JSON.parse(fs.readFileSync(this.dbPath, 'utf8'));
        this.data = {
          settings: { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) }, incidents: p?.incidents ?? {}, components: p?.components ?? {}, days: p?.days ?? {},
          subscribers: p?.subscribers ?? {}, last_beat: p?.last_beat ?? null, last_version: p?.last_version ?? null, last_stop: p?.last_stop ?? null,
        };
        this.logger.log(`Données chargées depuis ${this.dbPath}`);
      } else {
        this.persistNow();
      }
    } catch {
      const aside = `${this.dbPath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.dbPath, aside);
        this.logger.error(`${this.dbPath} illisible — conservé sous ${aside} ; démarrage avec des données vides.`);
      } catch {
        this.logger.error(`${this.dbPath} illisible et impossible à mettre de côté — écritures désactivées pour ne rien écraser.`);
        this.readOnly = true;
      }
    }
  }

  restore(d: Partial<StoreData>): void {
    this.data = {
      settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) }, incidents: d.incidents ?? {}, components: d.components ?? {}, days: d.days ?? {},
      subscribers: d.subscribers ?? {}, last_beat: null, last_version: d.last_version ?? null, last_stop: null,
    };
    this.persistNow();
  }

  persist(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.persistNow(); }, 500);
  }

  persistNow(): void {
    if (this.readOnly) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const tmp = this.dbPath + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.data), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.dbPath);
    } catch (err) {
      this.logger.error('Erreur de persistance :', err);
    }
  }
}
