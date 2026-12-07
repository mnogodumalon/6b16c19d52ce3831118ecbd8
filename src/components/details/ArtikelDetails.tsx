import type { Artikel, Entnahmen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface ArtikelDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Artikel;
  /** 1:N „Entnahmen" (artikel): VOLLE Liste — der Block filtert auf diesen Record. */
  entnahmenList: Entnahmen[];
  /** Zeilen-Klick → overlay.push auf das Entnahmen-Detail (nie der Edit-Dialog). */
  onOpenEntnahmen: (record: Entnahmen) => void;
  /** Kontextuelles „+": öffnet den Entnahmen-Dialog mit diesem Record vorgesetzt. */
  onAddEntnahmen?: () => void;
}

export function ArtikelDetails({
  record,
  entnahmenList,
  onOpenEntnahmen,
  onAddEntnahmen,
}: ArtikelDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('artikel', 'artikelnummer')} value={record.fields.artikelnummer} format="text" />
        <RecordField label={fieldLabel('artikel', 'bezeichnung')} value={record.fields.bezeichnung} format="text" />
        <RecordField label={fieldLabel('artikel', 'artikelart')} value={record.fields.artikelart} format="pill" />
        <RecordField label={fieldLabel('artikel', 'lagerort')} value={record.fields.lagerort} format="text" />
        <RecordField label={fieldLabel('artikel', 'einheit')} value={record.fields.einheit} format="pill" />
        <RecordField label={fieldLabel('artikel', 'bestand')} value={record.fields.bestand} format="text" />
        <RecordField label={fieldLabel('artikel', 'mindestbestand')} value={record.fields.mindestbestand} format="text" />
        <RecordField label={fieldLabel('artikel', 'beschreibung')} value={record.fields.beschreibung} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('entnahmen')}
        items={entnahmenList.filter(r => extractRecordId(r.fields.artikel) === record.record_id)}
        map={r => ({ name: displayNameOf('entnahmen', r.fields as Record<string, unknown>) || appLabel('entnahmen'), meta: displayPart(r.fields.zeitpunkt) })}
        onOpen={onOpenEntnahmen}
        onAdd={onAddEntnahmen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.ARTIKEL} recordId={record.record_id} readOnly={!perms.canWrite('artikel')} />
    </>
  );
}
