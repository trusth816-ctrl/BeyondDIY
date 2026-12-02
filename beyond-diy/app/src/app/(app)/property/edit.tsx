import { router, useLocalSearchParams } from 'expo-router';

import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { Button } from '@/components/ui';
import { loadMyOrg, loadPropertyBundle, loadRegistration, type MyOrg } from '@/features/property/api';
import { DocumentsList } from '@/features/property/documents';
import { AlarmsStep, BasicsStep, BuildingStep, HmoDetailsStep, type StepProps } from '@/features/property/steps';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';

const SECTIONS = {
  basics: 'The basics',
  building: 'The building',
  alarms: 'Alarms',
  hmo: 'HMO details',
  documents: 'Documents',
} as const;
type Section = keyof typeof SECTIONS;

/** Edit one section of a property, reusing the wizard step. */
export default function EditProperty() {
  const { id, section } = useLocalSearchParams<{ id: string; section: string }>();
  const { profile } = useAuth();
  const s: Section | null = section && section in SECTIONS ? (section as Section) : null;
  const q = useQuery(async () => {
    const [bundle, myOrg] = await Promise.all([loadPropertyBundle(id), loadMyOrg()]);
    const sameOrg = myOrg && bundle && myOrg.id === bundle.property.organisation_id;
    // Managers act for the landlord's organisation but can't change its settings.
    const org: MyOrg | null = bundle
      ? sameOrg
        ? myOrg
        : { id: bundle.property.organisation_id, kind: 'landlord', owner_type: 'individual', isLead: false }
      : null;
    const registration = org && sameOrg && org.kind === 'landlord' ? await loadRegistration(org.id) : null;
    return { bundle, org, registration };
  });

  const title = s ? SECTIONS[s] : 'Edit';
  if (q.loading && !q.data) {
    return (
      <Screen title={title} back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error || !q.data?.bundle || !q.data.org || !s) {
    return (
      <Screen title={title} back>
        <ErrorState message={q.error ?? 'This section is not available.'} onRetry={q.error ? q.reload : undefined} />
      </Screen>
    );
  }

  const props: StepProps = {
    org: q.data.org,
    bundle: q.data.bundle,
    registration: q.data.registration,
    isHomeowner: profile?.account_type === 'homeowner',
    submitLabel: 'Save',
    onDone: () => router.back(),
  };

  return (
    <Screen title={title} subtitle={q.data.bundle.property.nickname ?? q.data.bundle.property.address_line1} back>
      {s === 'basics' ? <BasicsStep {...props} /> : null}
      {s === 'building' ? <BuildingStep {...props} /> : null}
      {s === 'alarms' ? <AlarmsStep {...props} /> : null}
      {s === 'hmo' ? <HmoDetailsStep {...props} /> : null}
      {s === 'documents' ? (
        <>
          <DocumentsList bundle={q.data.bundle} org={q.data.org} hmoMode={q.data.bundle.property.declared_hmo} onChanged={q.reload} />
          <Button label="Done" onPress={() => router.back()} />
        </>
      ) : null}
    </Screen>
  );
}
