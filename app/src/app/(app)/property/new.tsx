import { router } from 'expo-router';
import { useState } from 'react';

import { StepProgress } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { Banner, Button } from '@/components/ui';
import { loadMyOrg, loadPropertyBundle, loadRegistration, type PropertyBundle } from '@/features/property/api';
import { DocumentsList } from '@/features/property/documents';
import { AlarmsStep, BasicsStep, BuildingStep, HmoDetailsStep, type StepProps } from '@/features/property/steps';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/errors';

type StepKey = 'basics' | 'building' | 'alarms' | 'hmo' | 'documents';

const TITLES: Record<StepKey, { title: string; sub: string }> = {
  basics: { title: 'Add property', sub: 'the basics' },
  building: { title: 'The building', sub: 'heating, access, pets' },
  alarms: { title: 'Alarms', sub: 'three separate systems' },
  hmo: { title: 'HMO details', sub: 'licence' },
  documents: { title: 'Documents', sub: 'certificates' },
};

/** Add-property wizard: 5 steps for an HMO, 4 for other lets, 3 for a homeowner's home. */
export default function NewProperty() {
  const org = useQuery(async () => {
    const o = await loadMyOrg();
    return o ? { org: o, registration: o.kind === 'landlord' ? await loadRegistration(o.id) : null } : null;
  });
  const [index, setIndex] = useState(0);
  const [bundle, setBundle] = useState<PropertyBundle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  if (org.loading && !org.data) {
    return (
      <Screen title="Add property" back>
        <LoadingState />
      </Screen>
    );
  }
  if (org.error || !org.data) {
    return (
      <Screen title="Add property" back>
        <ErrorState message={org.error ?? 'Only landlords and homeowners can add a property.'} onRetry={org.error ? org.reload : undefined} />
      </Screen>
    );
  }

  const { org: myOrg, registration } = org.data;
  const isHomeowner = myOrg.kind === 'homeowner';
  const isHmo = bundle?.property.declared_hmo ?? false;
  const steps: StepKey[] = isHomeowner ? ['basics', 'building', 'alarms'] : ['basics', 'building', 'alarms', ...(isHmo ? (['hmo', 'documents'] as StepKey[]) : (['documents'] as StepKey[]))];
  const key = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;

  async function reload(id: string) {
    try {
      const b = await loadPropertyBundle(id);
      setBundle(b);
      setLoadError(null);
      return b;
    } catch (e) {
      setLoadError(friendlyError(e));
      return null;
    }
  }

  async function next(id: string) {
    const b = await reload(id);
    if (!b) return;
    if (last) router.replace(`/property/${id}`);
    else setIndex((i) => i + 1);
  }

  const props: StepProps = {
    org: myOrg,
    bundle,
    registration,
    isHomeowner,
    submitLabel: last ? 'Save property' : 'Next',
    onDone: (id) => void next(id),
  };
  const t = key === 'documents' && isHmo ? { title: 'HMO documents', sub: 'what the council needs' } : TITLES[key];
  const title = isHomeowner && key === 'basics' ? 'Tell us about your home' : t.title;

  return (
    <Screen title={title} subtitle={`Step ${index + 1} of ${steps.length}: ${t.sub}`} back={index === 0}>
      <StepProgress step={index + 1} total={steps.length} />
      {loadError ? <Banner text={loadError} /> : null}
      {index > 0 ? <Button label="Back to previous step" kind="secondary" icon="chevron-back" onPress={() => setIndex((i) => i - 1)} style={{ marginTop: 0, marginBottom: 8 }} /> : null}

      {key === 'basics' ? <BasicsStep key="basics" {...props} /> : null}
      {key === 'building' && bundle ? <BuildingStep key={`building-${bundle.property.id}`} {...props} /> : null}
      {key === 'alarms' && bundle ? <AlarmsStep key="alarms" {...props} /> : null}
      {key === 'hmo' && bundle ? <HmoDetailsStep key="hmo" {...props} /> : null}
      {key === 'documents' && bundle ? (
        <>
          <DocumentsList bundle={bundle} org={myOrg} hmoMode={isHmo} onChanged={() => void reload(bundle.property.id)} />
          <Button label="Save property" onPress={() => router.replace(`/property/${bundle.property.id}`)} />
        </>
      ) : null}
    </Screen>
  );
}
