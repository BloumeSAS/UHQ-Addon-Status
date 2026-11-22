import { OverallBanner, usePublicStatus } from './StatusPage';

/** Bandeau compact pour le tableau de bord du panel (widget) : état global en un coup d'œil. */
export default function Widget() {
  const { data } = usePublicStatus();
  if (!data || !data.enabled) return null;
  return (
    <div className="widget" style={{ height: 44 }}>
      <OverallBanner data={data} small />
    </div>
  );
}
