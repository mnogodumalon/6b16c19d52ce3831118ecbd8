/**
 * Material entnehmen — 4-Schritt-Wizard.
 * Steps: 1) Mitarbeiter wählen → 2) Artikel wählen → 3) Menge & Zeitpunkt → 4) Prüfen & buchen.
 * Reads: mitarbeiter (nur aktive), artikel (nur Bestand > 0). Writes: entnahmen (create) + artikel (Bestand reduzieren).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, BudgetTracker, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IconAlertTriangle } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { BudgetTracker } from '@/components/blocks/BudgetTracker';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldNumber, nowIso,
} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { tx } from '@/i18n';

const toNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export default function MaterialEntnehmenPage() {
  const [step, setStep] = useState(1);

  const mitarbeiter = useRecordSearch(servicePort, 'mitarbeiter', {
    searchFields: ['vorname', 'nachname', 'email'],
    filter: 'r.v_aktiv != False',
    where: r => r.fields.aktiv !== false,
    toItem: m => ({
      id: m.id,
      title: `${fieldText(m, 'vorname')} ${fieldText(m, 'nachname')}`.trim(),
      subtitle: fieldLookup(m, 'gewerk')?.label,
    }),
    orderby: ['r.v_nachname asc'],
  });

  const artikel = useRecordSearch(servicePort, 'artikel', {
    searchFields: ['artikelnummer', 'bezeichnung', 'lagerort'],
    filter: 'r.v_bestand > 0',
    where: r => (fieldNumber(r, 'bestand') ?? 0) > 0,
    toItem: a => {
      const bestand = fieldNumber(a, 'bestand') ?? 0;
      const min = fieldNumber(a, 'mindestbestand');
      const low = min != null && bestand <= min;
      return {
        id: a.id,
        title: fieldText(a, 'bezeichnung'),
        subtitle: `${fieldText(a, 'artikelnummer')} · ${fieldText(a, 'lagerort')}`,
        status: low ? { key: 'knapp', label: tx('Bestand knapp') } : undefined,
        stats: [{ label: tx('Bestand'), value: `${bestand} ${fieldLookup(a, 'einheit')?.label ?? ''}`.trim() }],
      };
    },
    orderby: ['r.v_bezeichnung asc'],
  });

  const f = useStepForm('entnahmen', {
    fields: ['mitarbeiter', 'artikel', 'menge', 'zeitpunkt', 'bemerkung'],
    steps: { mitarbeiter: 1, artikel: 2, menge: 3, zeitpunkt: 3, bemerkung: 3 },
    initial: { zeitpunkt: nowIso() },
  });

  const artikelId = f.get('artikel') as string | null;
  const rec = artikelId ? artikel.recordOf(artikelId) : undefined;
  const bestand = rec ? fieldNumber(rec, 'bestand') ?? 0 : 0;
  const mindest = rec ? fieldNumber(rec, 'mindestbestand') : null;
  const einheit = rec ? fieldLookup(rec, 'einheit')?.label ?? '' : '';
  const menge = toNumber(f.get('menge'));
  const mengeOk = Number.isFinite(menge) && menge > 0;
  const tooMuch = mengeOk && menge > bestand;
  const rest = mengeOk ? Math.round((bestand - menge) * 10000) / 10000 : bestand;

  const submit = useJourneySubmit(servicePort, [
    { key: 'entnahme', entity: 'entnahmen', form: f, primary: true },
    {
      key: 'bestand',
      entity: 'artikel',
      label: tx('Bestand des Artikels reduzieren'),
      updates: () => (f.get('artikel') as string | undefined) || undefined,
      values: () => ({ bestand: Math.max(0, rest) }),
      needs: ['entnahme'],
      verb: 'update',
    },
  ], {
    draftKey: 'material-entnehmen',
    check: async () => {
      const id = f.get('artikel') as string | undefined;
      if (!id) return tx('Bitte zuerst einen Artikel wählen.');
      const fresh = await servicePort.get('artikel', id);
      const current = fresh ? fieldNumber(fresh, 'bestand') ?? 0 : 0;
      if (current !== bestand) return tx`Der Bestand hat sich inzwischen auf ${current} geändert — bitte Artikel neu wählen.`;
      if (menge > current) return tx`Es sind nur noch ${current} auf Lager.`;
      return null;
    },
  });

  const ma = f.get('mitarbeiter') as string | null;
  const maRec = ma ? mitarbeiter.recordOf(ma) : undefined;

  return (
    <IntentWizardShell
      title={tx('Material entnehmen')}
      currentStep={step}
      onStepChange={setStep}
      forms={[f]}
      draftKey="material-entnehmen"
      intro={{
        description: tx('Ein Mitarbeiter entnimmt Material, der Bestand sinkt automatisch.'),
        needs: [tx('Name des Mitarbeiters'), tx('Artikel und Menge')],
      }}
    >
      <WizardStep label={tx('Mitarbeiter')} description={tx('Wer entnimmt das Material? Nur aktive Mitarbeiter.')}>
        <EntitySelectStep
          {...mitarbeiter.select}
          avatar="initials"
          searchPlaceholder={tx('Name oder E-Mail …')}
          selectedId={ma}
          onSelect={id => { f.set('mitarbeiter', id, mitarbeiter.labelOf(id)); setStep(2); }}
        />
      </WizardStep>

      <WizardStep label={tx('Artikel')} description={tx('Was wird entnommen? Leere Artikel sind nicht auswählbar.')}>
        <EntitySelectStep
          {...artikel.select}
          avatar="none"
          create={false}
          emptyText={tx('Kein Artikel hat aktuell Bestand.')}
          searchPlaceholder={tx('Artikelnummer, Bezeichnung oder Lagerort …')}
          selectedId={artikelId}
          onSelect={id => { f.set('artikel', id, artikel.labelOf(id)); setStep(3); }}
        />
      </WizardStep>

      <WizardStep label={tx('Menge')} description={tx('Wie viel wird entnommen?')} needs={['artikel']}>
        <div className="space-y-4">
          <BudgetTracker
            format="count"
            unit={einheit || tx('Stück')}
            budget={bestand}
            booked={mengeOk ? Math.min(menge, bestand) : 0}
            label={tx`Bestand: ${fieldText(rec ?? { id: '', fields: {}, createdAt: null }, 'bezeichnung')}`}
            texts={{ booked: tx('Entnahme'), of: tx('von'), remaining: tx('bleiben übrig') }}
          />
          {rec && mindest != null && rest <= mindest && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-800">
              <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                {bestand <= mindest
                  ? tx`Der Bestand liegt schon jetzt auf oder unter dem Mindestbestand (${mindest}).`
                  : tx`Nach dieser Entnahme liegt der Bestand auf oder unter dem Mindestbestand (${mindest}).`}
              </span>
            </p>
          )}
          <Bound form={f} name="menge" hint={tx`Verfügbar: ${bestand} ${einheit}`} />
          {tooMuch && (
            <p className="text-xs text-destructive">{tx`Zu viel: Es sind nur ${bestand} ${einheit} auf Lager.`}</p>
          )}
          <Bound form={f} name="zeitpunkt" />
          <Bound form={f} name="bemerkung" rows={3} />
          <StepNav
            onBack={() => setStep(2)}
            nextStepLabel={tx('Prüfen')}
            onNext={() => {
              if (!f.validate(['menge', 'zeitpunkt'])) return false;
              if (!mengeOk) return tx('Die Menge muss größer als 0 sein.');
              if (tooMuch) return tx`Es sind nur ${bestand} ${einheit} auf Lager.`;
              return true;
            }}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} needs={['mitarbeiter', 'artikel', 'menge']}>
        {!submit.done && (
          <SummaryStep
            forms={[f]}
            submit={submit}
            items={[
              {
                key: 'rest',
                label: tx('Bestand danach'),
                value: `${rest} ${einheit}`.trim(),
              },
            ]}
            whatHappensNext={tx`Die Entnahme wird gebucht und der Bestand von ${bestand} auf ${rest} reduziert.`}
          />
        )}
      </WizardStep>

      {submit.result && (
        <SuccessStep
          result={submit.result}
          forms={[f]}
          submit={submit}
          title={tx('Entnahme gebucht')}
          verb="created"
          restartLabel={tx('Weitere Entnahme')}
          whatHappensNext={maRec ? tx`Der Bestand von ${fieldText(rec ?? maRec, 'bezeichnung') || tx('Artikel')} ist jetzt ${rest} ${einheit}.` : undefined}
          next={[{ label: tx('Zum Dashboard'), href: '#/' }]}
        />
      )}
    </IntentWizardShell>
  );
}
