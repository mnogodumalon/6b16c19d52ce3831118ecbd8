import { useMemo } from 'react';
import { format, parseISO, isSameWeek, addMinutes } from 'date-fns';
import { IconAlertTriangle, IconPlus, IconCalendarEvent, IconCalendarWeek } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import type { EnrichedEntnahmen } from '@/types/enriched';
import { LivingAppsService, extractRecordId } from '@/services/livingAppsService';
import { lookupKey } from '@/lib/formatters';
import { tx, appLabel, dateFnsLocale } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { countOf } from '@/config/plan';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { CalendarWidget, useCalendar, type CalendarEvent } from '@/components/widgets/CalendarWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { artikel, artikelMap, setEntnahmen, fetchAll } = data;
  const crud = useEntityCrud(data);
  const enrichedEntnahmen = crud.enriched.entnahmen;
  const clock = useClock();
  const cal = useCalendar({ initialView: 'week' });

  const todayKey = format(clock, 'yyyy-MM-dd');

  const todays = useMemo(
    () => enrichedEntnahmen.filter(e => e.fields.zeitpunkt && e.fields.zeitpunkt.slice(0, 10) === todayKey),
    [enrichedEntnahmen, todayKey],
  );
  const weekCount = useMemo(
    () => enrichedEntnahmen.filter(e => e.fields.zeitpunkt && isSameWeek(parseISO(e.fields.zeitpunkt), clock, { weekStartsOn: 1 })).length,
    [enrichedEntnahmen, clock],
  );

  const empty = artikel.filter(a => (a.fields.bestand ?? 0) <= 0);
  const low = artikel.filter(a => {
    const b = a.fields.bestand ?? 0;
    const min = a.fields.mindestbestand;
    return b > 0 && min != null && b <= min;
  });

  const events = useMemo<CalendarEvent[]>(
    () => enrichedEntnahmen
      .filter(e => !!e.fields.zeitpunkt)
      .map(e => ({
        id: `entnahme:${e.record_id}`,
        start: e.fields.zeitpunkt!,
        end: format(addMinutes(parseISO(e.fields.zeitpunkt!), 45), "yyyy-MM-dd'T'HH:mm"),
        title: `${e.fields.menge ?? ''}× ${e.artikelName}`,
        subtitle: e.mitarbeiterName,
        tone: 'primary' as const,
      })),
    [enrichedEntnahmen],
  );

  const chartRows = useMemo<ChartRow<EnrichedEntnahmen>[]>(
    () => enrichedEntnahmen.map(e => ({ id: `entnahmen:${e.record_id}`, data: e })),
    [enrichedEntnahmen],
  );

  const reschedule = async (eventId: string, newStart: string) => {
    const rid = eventId.split(':')[1];
    const old = enrichedEntnahmen.find(e => e.record_id === rid);
    if (!rid || !old) return;
    const prev = old.fields.zeitpunkt;
    const next = newStart.slice(0, 16);
    setEntnahmen(list => list.map(e => (e.record_id === rid ? { ...e, fields: { ...e.fields, zeitpunkt: next } } : e)));
    try {
      await LivingAppsService.updateEntnahmenEntry(rid, { zeitpunkt: next });
      undoToast(tx('Entnahme verschoben'), () => {
        setEntnahmen(list => list.map(e => (e.record_id === rid ? { ...e, fields: { ...e.fields, zeitpunkt: prev } } : e)));
        void LivingAppsService.updateEntnahmenEntry(rid, { zeitpunkt: prev }).catch(() => fetchAll());
      });
    } catch {
      void fetchAll();
    }
  };

  const artikelName = (a: (typeof artikel)[number]) => a.fields.bezeichnung ?? a.fields.artikelnummer ?? '';

  let context;
  if (todays.length > 0) {
    context = tx`Heute haben ${namen(todays.map(e => e.mitarbeiterName))} Material entnommen.`;
  } else if (empty.length > 0) {
    context = tx`${namen(empty.map(artikelName))} ist leer und muss nachgefüllt werden.`;
  } else if (low.length > 0) {
    context = tx`${namen(low.map(artikelName))} wird knapp — Zeit zum Nachbestellen.`;
  } else {
    context = tx('Heute ist noch nichts entnommen worden — das Lager ist ruhig.');
  }

  const hero = empty.length > 0 && (
    <HeroBanner
      icon={<IconAlertTriangle size={18} />}
      action={{ label: tx('Bestand erfassen'), onClick: () => crud.artikel.openEdit(empty[0]) }}
    >
      <b>{namen(empty.map(artikelName))}</b> {empty.length === 1 ? tx('ist leer — Lagerort') : tx('sind leer — erster Lagerort')} {empty[0].fields.lagerort ?? '—'}.
    </HeroBanner>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {crud.entnahmen.canWrite && (
          <Button onClick={() => crud.entnahmen.openCreate({ zeitpunkt: format(clock, "yyyy-MM-dd'T'HH:mm") })}>
            <IconPlus size={16} className="shrink-0" />
            {tx('Entnahme erfassen')}
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="split"
        hero={hero}
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Heute entnommen')}
              value={todays.length}
              icon={<IconCalendarEvent size={18} className="text-muted-foreground" />}
              onClick={() => {
                if (cal.view === 'day') { cal.setView('week'); return; }
                cal.setCursor(clock);
                cal.setView('day');
              }}
              active={cal.view === 'day'}
            />
            <StatStripItem
              title={tx('Diese Woche')}
              value={weekCount}
              icon={<IconCalendarWeek size={18} className="text-muted-foreground" />}
              onClick={() => { cal.setCursor(clock); cal.setView('week'); }}
              active={cal.view === 'week'}
            />
          </StatStrip>
        }
        primary={
          <CalendarWidget
            events={events}
            view={cal.view}
            referenceDate={cal.cursor}
            locale={dateFnsLocale()}
            onViewChange={cal.setView}
            onCursorChange={cal.setCursor}
            onEventClick={ev => {
              const rec = enrichedEntnahmen.find(e => e.record_id === ev.id.split(':')[1]);
              if (rec) crud.entnahmen.openDetail(rec);
            }}
            onEventDrop={reschedule}
            onEmptyClick={date => crud.entnahmen.openCreate({ zeitpunkt: format(date, "yyyy-MM-dd'T'HH:mm") })}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Bald nachfüllen')}
              items={low.map(a => ({
                id: a.record_id,
                title: artikelName(a),
                secondLine: (
                  <>
                    <span className="font-medium text-amber-600">{tx('Knapp')}</span>
                    <span className="text-muted-foreground"> · {a.fields.bestand} / {a.fields.mindestbestand} {a.fields.einheit?.label ?? ''}</span>
                  </>
                ),
                action: { label: tx('Bestand'), onClick: () => crud.artikel.openEdit(a) },
              }))}
              onItemClick={id => { const a = artikel.find(x => x.record_id === id); if (a) crud.artikel.openDetail(a); }}
              empty={{ text: tx('Alle Artikel liegen über dem Mindestbestand.') }}
            />
            <ChartWidget<EnrichedEntnahmen>
              title={tx('Verbrauch nach Artikelart')}
              rows={chartRows}
              dimension={{
                kind: 'category',
                accessor: r => {
                  const id = extractRecordId(r.data.fields.artikel);
                  return id ? artikelMap.get(id)?.fields.artikelart : undefined;
                },
                label: tx('Artikelart'),
              }}
              measure={{ aggregate: 'sum', label: tx('Menge'), value: r => r.data.fields.menge ?? null, format: 'number' }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
