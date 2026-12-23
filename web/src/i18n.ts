import { useCallback } from 'react';
import { useAddon } from './context';

type Dict = Record<string, string>;

const fr: Dict = {
  'ui.retry': 'Réessayer', 'ui.cancel': 'Annuler', 'ui.confirm': 'Confirmer', 'ui.close': 'Fermer', 'ui.prev': 'Précédent', 'ui.next': 'Suivant',
  'ui.pageOf': 'Page {page} / {pages} — {total} résultats', 'ui.copy': 'Copier', 'ui.copied': 'Copié', 'ui.refresh': 'Actualiser', 'ui.loading': 'Chargement…',
  noToken: 'Connexion requise', noTokenText: 'Ouvrez cette page depuis le panel.', noAdmin: 'Accès réservé aux administrateurs', noAdminText: 'La gestion de la page de statut est réservée aux administrateurs.',
  save: 'Enregistrer', saved: 'Enregistré', delete: 'Supprimer', edit: 'Modifier', back: 'Retour', all: 'Tous', create: 'Créer', add: 'Ajouter',

  // Page publique
  pageTitle: 'État des services', pageSub: 'Disponibilité en temps réel et historique des incidents.',
  'overall.operational': 'Tous les systèmes sont opérationnels', 'overall.degraded': 'Service dégradé', 'overall.partial_outage': 'Panne partielle', 'overall.major_outage': 'Panne majeure', 'overall.maintenance': 'Maintenance en cours',
  'state.operational': 'Opérationnel', 'state.degraded': 'Dégradé', 'state.outage': 'Panne', 'state.maintenance': 'Maintenance',
  'comp.panel': 'Panel et API', 'comp.proxy': 'Service proxy', 'comp.pool': 'Pool de proxies', 'comp.vpn': 'Tunnels VPN', 'comp.checker': 'Vérification des proxies',
  categoriesCount: '{n} catégorie(s)', categoriesBad: '{n} en difficulté', sCategories: 'Détailler le pool par catégorie (les noms des catégories deviennent publics)',
  uptime90: 'Disponibilité sur 90 jours', uptimeVal: '{n} % de disponibilité', noData: 'Pas de données', daysAgo: 'il y a 90 jours', today: 'Aujourd’hui',
  dayTip: '{d} — {p} %', dayNone: '{d} — pas de données',
  activeIncidents: 'Incidents en cours', noActive: 'Aucun incident en cours.', scheduledMaint: 'Maintenances', pastIncidents: 'Incidents des 30 derniers jours', noPast: 'Aucun incident sur les 30 derniers jours.',
  updatedAt: 'Mis à jour {t}', affects: 'Concerne', since: 'Depuis {t}', resolvedAt: 'Résolu {t}', window: 'Du {a} au {b}', auto: 'détecté automatiquement',
  'impact.none': 'Information', 'impact.minor': 'Mineur', 'impact.major': 'Majeur', 'impact.critical': 'Critique',
  'inc.investigating': 'Investigation', 'inc.identified': 'Cause identifiée', 'inc.monitoring': 'Surveillance', 'inc.resolved': 'Résolu',
  'inc.scheduled': 'Planifiée', 'inc.in_progress': 'En cours', 'inc.completed': 'Terminée',
  subscribe: 'Me prévenir par e-mail', subscribed: 'Alertes e-mail activées', subscribeHint: 'Recevez un e-mail à chaque incident et à sa résolution.', unsubscribe: 'Ne plus recevoir',
  loginToSub: 'Connectez-vous au panel pour recevoir les alertes par e-mail.', adminLink: 'Gérer', disabled: 'La page de statut est désactivée.', poweredBy: 'Propulsé par UHQ Panel OS',
  statusDown: 'Le service est indisponible : cette page se met à jour automatiquement.',

  // Admin
  adminTitle: 'Statut et incidents', adminSub: 'Publiez des incidents et des maintenances ; les pannes et redéploiements sont détectés automatiquement.',
  tabIncidents: 'Incidents', tabMonitoring: 'Surveillance', tabSettings: 'Réglages',
  newIncident: 'Nouvel incident', newMaintenance: 'Planifier une maintenance', filterOpen: 'En cours', filterClosed: 'Terminés', noIncidents: 'Aucun incident', noIncidentsText: 'Les pannes détectées automatiquement et vos publications apparaîtront ici.',
  searchInc: 'Rechercher un incident…', colTitle: 'Titre', colImpact: 'Impact', colStatus: 'Statut', colStarted: 'Début', colSource: 'Origine', srcAuto: 'Automatique', srcManual: 'Manuel', hidden: 'Masqué',
  fTitle: 'Titre (FR)', fTitleEn: 'Titre (EN, facultatif)', fImpact: 'Impact', fStatus: 'Statut initial', fBody: 'Message (FR)', fBodyEn: 'Message (EN, facultatif)', fComponents: 'Composants concernés', fComponentsHint: 'Aucun = information générale.',
  fFrom: 'Début', fUntil: 'Fin', fKind: 'Type', kindIncident: 'Incident', kindMaintenance: 'Maintenance',
  addUpdate: 'Publier une mise à jour', updateStatus: 'Nouveau statut', updateBody: 'Message de la mise à jour', publish: 'Publier', published: 'Publié',
  hideIt: 'Masquer de la page publique', showIt: 'Réafficher', hiddenHint: 'Masqué : visible uniquement ici (utile pour un faux positif).',
  deleteInc: 'Supprimer l’incident', deleteConfirmT: 'Supprimer cet incident ?', deleteConfirmB: 'Il disparaît définitivement de l’historique.', deleted: 'Incident supprimé',
  timeline: 'Historique', affectedComps: 'Composants',
  probeTitle: 'Dernière vérification', probeNow: 'Vérifier maintenant', probeSource: 'Source', 'src.full': 'API de statut du panel (complète)', 'src.health': 'Santé du panel seulement', 'src.down': 'Panel injoignable', 'src.none': 'Aucune vérification',
  probeHint: 'Pour surveiller aussi le moteur proxy, le pool et les addons, activez « Page d’état publique » dans Paramètres → Général du panel.',
  panelVersion: 'Version du panel', subscribers: 'Abonnés aux alertes', lastBeat: 'Dernier battement', compsTitle: 'Composants surveillés', compUp: 'OK', compDown: 'En panne', compUnknown: 'Inconnu',
  sPublic: 'Page publique activée', sTitle: 'Titre de la page', sTitleHint: 'Vide = nom du site du panel.', sAnnounce: 'Annonce en haut de page', sAnnounceHint: 'Message libre affiché en haut de la page publique.',
  sInterval: 'Intervalle de vérification (s)', sThreshold: 'Échecs avant incident', sThresholdHint: 'Vérifications consécutives en échec avant d’ouvrir un incident automatique.',
  sAuto: 'Incidents automatiques', sGap: 'Coupure minimale détectée (s)', sGapHint: 'Au redémarrage, une interruption plus longue devient un incident (redéploiement, panne).', sGapMax: 'Coupure maximale (heures)', sGapMaxHint: 'Au-delà, l’addon est considéré comme désactivé volontairement : aucun incident.',
  sAddons: 'Afficher les addons', sPorts: 'Afficher les ports', sNotifyAdmins: 'E-mail aux administrateurs (incidents automatiques)', sNotifySubs: 'E-mail aux abonnés', sWebhook: 'Webhook (Discord, Slack…)', sWebhookHint: 'Reçoit chaque incident ; compatible Discord et Slack.', testWebhook: 'Tester', webhookOk: 'Message de test envoyé', sRetention: 'Historique conservé (jours)',
  'err.MAINTENANCE_WINDOW': 'La fin doit être après le début.', 'err.NO_WEBHOOK': 'Aucun webhook configuré.', 'err.STATUS': 'Statut non valide pour ce type.', 'err.INCIDENT_NOT_FOUND': 'Incident introuvable.',
  widgetLink: 'Détails',
};

const en: Dict = {
  'ui.retry': 'Retry', 'ui.cancel': 'Cancel', 'ui.confirm': 'Confirm', 'ui.close': 'Close', 'ui.prev': 'Previous', 'ui.next': 'Next',
  'ui.pageOf': 'Page {page} / {pages} — {total} results', 'ui.copy': 'Copy', 'ui.copied': 'Copied', 'ui.refresh': 'Refresh', 'ui.loading': 'Loading…',
  noToken: 'Sign-in required', noTokenText: 'Open this page from the panel.', noAdmin: 'Administrators only', noAdminText: 'Managing the status page is reserved for administrators.',
  save: 'Save', saved: 'Saved', delete: 'Delete', edit: 'Edit', back: 'Back', all: 'All', create: 'Create', add: 'Add',

  pageTitle: 'Service status', pageSub: 'Real-time availability and incident history.',
  'overall.operational': 'All systems operational', 'overall.degraded': 'Degraded service', 'overall.partial_outage': 'Partial outage', 'overall.major_outage': 'Major outage', 'overall.maintenance': 'Maintenance in progress',
  'state.operational': 'Operational', 'state.degraded': 'Degraded', 'state.outage': 'Outage', 'state.maintenance': 'Maintenance',
  'comp.panel': 'Panel and API', 'comp.proxy': 'Proxy service', 'comp.pool': 'Proxy pool', 'comp.vpn': 'VPN tunnels', 'comp.checker': 'Proxy verification',
  categoriesCount: '{n} categories', categoriesBad: '{n} with issues', sCategories: 'Detail the pool by category (category names become public)',
  uptime90: '90-day uptime', uptimeVal: '{n}% uptime', noData: 'No data', daysAgo: '90 days ago', today: 'Today',
  dayTip: '{d} — {p}%', dayNone: '{d} — no data',
  activeIncidents: 'Ongoing incidents', noActive: 'No ongoing incident.', scheduledMaint: 'Maintenance', pastIncidents: 'Incidents in the last 30 days', noPast: 'No incident in the last 30 days.',
  updatedAt: 'Updated {t}', affects: 'Affects', since: 'Since {t}', resolvedAt: 'Resolved {t}', window: 'From {a} to {b}', auto: 'detected automatically',
  'impact.none': 'Notice', 'impact.minor': 'Minor', 'impact.major': 'Major', 'impact.critical': 'Critical',
  'inc.investigating': 'Investigating', 'inc.identified': 'Identified', 'inc.monitoring': 'Monitoring', 'inc.resolved': 'Resolved',
  'inc.scheduled': 'Scheduled', 'inc.in_progress': 'In progress', 'inc.completed': 'Completed',
  subscribe: 'Notify me by e-mail', subscribed: 'E-mail alerts on', subscribeHint: 'Get an e-mail for each incident and when it is resolved.', unsubscribe: 'Stop receiving',
  loginToSub: 'Sign in to the panel to receive e-mail alerts.', adminLink: 'Manage', disabled: 'The status page is disabled.', poweredBy: 'Powered by UHQ Panel OS',
  statusDown: 'The service is unavailable: this page refreshes automatically.',

  adminTitle: 'Status and incidents', adminSub: 'Publish incidents and maintenance; outages and redeploys are detected automatically.',
  tabIncidents: 'Incidents', tabMonitoring: 'Monitoring', tabSettings: 'Settings',
  newIncident: 'New incident', newMaintenance: 'Schedule maintenance', filterOpen: 'Ongoing', filterClosed: 'Closed', noIncidents: 'No incidents', noIncidentsText: 'Automatically detected outages and your posts will appear here.',
  searchInc: 'Search an incident…', colTitle: 'Title', colImpact: 'Impact', colStatus: 'Status', colStarted: 'Started', colSource: 'Source', srcAuto: 'Automatic', srcManual: 'Manual', hidden: 'Hidden',
  fTitle: 'Title (FR)', fTitleEn: 'Title (EN, optional)', fImpact: 'Impact', fStatus: 'Initial status', fBody: 'Message (FR)', fBodyEn: 'Message (EN, optional)', fComponents: 'Affected components', fComponentsHint: 'None = general notice.',
  fFrom: 'Start', fUntil: 'End', fKind: 'Type', kindIncident: 'Incident', kindMaintenance: 'Maintenance',
  addUpdate: 'Post an update', updateStatus: 'New status', updateBody: 'Update message', publish: 'Publish', published: 'Published',
  hideIt: 'Hide from the public page', showIt: 'Show again', hiddenHint: 'Hidden: only visible here (useful for a false positive).',
  deleteInc: 'Delete incident', deleteConfirmT: 'Delete this incident?', deleteConfirmB: 'It is permanently removed from the history.', deleted: 'Incident deleted',
  timeline: 'History', affectedComps: 'Components',
  probeTitle: 'Last check', probeNow: 'Check now', probeSource: 'Source', 'src.full': 'Panel status API (full)', 'src.health': 'Panel health only', 'src.down': 'Panel unreachable', 'src.none': 'No check yet',
  probeHint: 'To also monitor the proxy engine, pool and addons, enable “Public status page” in the panel’s Settings → General.',
  panelVersion: 'Panel version', subscribers: 'Alert subscribers', lastBeat: 'Last heartbeat', compsTitle: 'Monitored components', compUp: 'OK', compDown: 'Down', compUnknown: 'Unknown',
  sPublic: 'Public page enabled', sTitle: 'Page title', sTitleHint: 'Empty = panel site name.', sAnnounce: 'Banner announcement', sAnnounceHint: 'Free message shown at the top of the public page.',
  sInterval: 'Check interval (s)', sThreshold: 'Failures before incident', sThresholdHint: 'Consecutive failed checks before an automatic incident is opened.',
  sAuto: 'Automatic incidents', sGap: 'Minimum outage detected (s)', sGapHint: 'On restart, a longer interruption becomes an incident (redeploy, outage).', sGapMax: 'Maximum outage (hours)', sGapMaxHint: 'Beyond this the addon is assumed to have been disabled on purpose: no incident.',
  sAddons: 'Show addons', sPorts: 'Show ports', sNotifyAdmins: 'E-mail administrators (automatic incidents)', sNotifySubs: 'E-mail subscribers', sWebhook: 'Webhook (Discord, Slack…)', sWebhookHint: 'Receives every incident; Discord and Slack compatible.', testWebhook: 'Test', webhookOk: 'Test message sent', sRetention: 'History kept (days)',
  'err.MAINTENANCE_WINDOW': 'The end must be after the start.', 'err.NO_WEBHOOK': 'No webhook configured.', 'err.STATUS': 'Status not valid for this type.', 'err.INCIDENT_NOT_FOUND': 'Incident not found.',
  widgetLink: 'Details',
};

const DICT: Record<'fr' | 'en', Dict> = { fr, en };
export type Params = Record<string, string | number | null | undefined>;

export function translate(lang: 'fr' | 'en', key: string, params: Params = {}): string {
  const tpl = DICT[lang][key] ?? DICT.fr[key] ?? key;
  return tpl.replace(/\{(\w+)\}/g, (_m, name: string) => (params[name] === undefined || params[name] === null ? '' : String(params[name])));
}

export function useT() {
  const { lang } = useAddon();
  return useCallback((key: string, params?: Params) => translate(lang, key, params), [lang]);
}

export function errText(t: (k: string) => string, e: any): string {
  const m = String(e?.message ?? e);
  const k = `err.${m}`;
  return t(k) !== k ? t(k) : m;
}
