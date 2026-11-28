import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';

import { ChoiceChips, DateField, MultiChips, SwitchRow } from '@/components/form';
import { ErrorState, LoadingState, Screen } from '@/components/screen';
import { AppText, Banner, Button, Card, Checkbox, LinkText, TextField } from '@/components/ui';
import { loadMyStep, loadTrades, STEP_INFO, submitStep, type StepKey } from '@/features/verify/api';
import { FileSlot } from '@/features/verify/file-slot';
import { useQuery } from '@/hooks/use-query';
import { useAuth } from '@/lib/auth';
import { isoToUk, ukToIso } from '@/lib/dates';
import { friendlyError } from '@/lib/errors';

const STEPS: StepKey[] = ['id_selfie', 'right_to_work', 'insurance', 'trade_registration', 'criminal_record', 'reference', 'business', 'agreement'];
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const bool = (v: unknown) => v === true;

type Saved = Record<string, unknown>;
type FormProps = { saved: Saved; isWorker: boolean; onSubmit: (details: Saved, files?: string[]) => Promise<void>; setError: (m: string | null) => void; busy: boolean };

/** One verification step: fill in, attach documents, submit for review. */
export default function VerifyStep() {
  const { step } = useLocalSearchParams<{ step: string }>();
  const { profile } = useAuth();
  const key = (STEPS as string[]).includes(step) ? (step as StepKey) : null;
  const q = useQuery(async () => (key ? loadMyStep(key) : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!key) {
    return (
      <Screen title="Verification" back>
        <ErrorState message="This step doesn’t exist." />
      </Screen>
    );
  }
  const info = STEP_INFO[key];
  if (q.loading && !q.data) {
    return (
      <Screen title={info.title} back>
        <LoadingState />
      </Screen>
    );
  }
  if (q.error) {
    return (
      <Screen title={info.title} back>
        <ErrorState message={q.error} onRetry={q.reload} />
      </Screen>
    );
  }
  const saved = q.data?.details ?? {};
  const status = q.data?.status ?? null;

  async function onSubmit(details: Saved, files: string[] = []) {
    setBusy(true);
    setError(null);
    try {
      await submitStep(key!, details, files);
      router.back();
    } catch (e) {
      setError(friendlyError(e, 'That didn’t send. Please check the form and try again.'));
    } finally {
      setBusy(false);
    }
  }

  const props: FormProps = { saved, isWorker: profile?.account_type === 'worker', onSubmit, setError, busy };
  return (
    <Screen title={info.title} subtitle={info.subtitle} back>
      {status === 'verified' && key !== 'agreement' ? <Banner tone="verified" text="✓ Verified. If you change anything, it goes back to review." /> : null}
      {status === 'in_review' ? <Banner tone="attention" text="Waiting for Beyond DIY to review this." /> : null}
      {status === 'rejected' ? <Banner tone="attention" text={`Needs changes${q.data?.reviewNote ? `: ${q.data.reviewNote}` : '.'}`} /> : null}
      {error ? <Banner text={error} /> : null}
      {key === 'id_selfie' ? <IdForm {...props} /> : null}
      {key === 'right_to_work' ? <RtwForm {...props} /> : null}
      {key === 'insurance' ? <InsuranceForm {...props} /> : null}
      {key === 'trade_registration' ? <RegistrationForm {...props} /> : null}
      {key === 'criminal_record' ? <CriminalForm {...props} /> : null}
      {key === 'reference' ? <ReferenceForm {...props} /> : null}
      {key === 'business' ? <BusinessForm {...props} /> : null}
      {key === 'agreement' ? <AgreementForm {...props} signed={status === 'verified'} /> : null}
    </Screen>
  );
}

// ------------------------------------------------------------------ ID and selfie
function IdForm({ saved, onSubmit, setError, busy }: FormProps) {
  const [doc, setDoc] = useState<'passport' | 'driving_licence' | 'irish_passport_card' | null>((str(saved.document) as 'passport') || null);
  const [front, setFront] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const [face, setFace] = useState<string | null>(null);
  const needsBack = doc === 'driving_licence' || doc === 'irish_passport_card';
  function send() {
    if (!doc) return setError('Choose your ID document.');
    if (!front || (needsBack && !back) || !face) return setError('Add every photo, including a live selfie.');
    void onSubmit({ document: doc }, [front, ...(needsBack && back ? [back] : []), face]);
  }
  return (
    <Card animate={false}>
      <AppText variant="small">Use your passport or driving licence. Photos are kept only as long as needed to verify you (confirm).</AppText>
      <ChoiceChips
        label="Document"
        options={[
          { value: 'passport', label: 'Passport' },
          { value: 'driving_licence', label: 'Driving licence' },
          { value: 'irish_passport_card', label: 'Irish passport card' },
        ]}
        value={doc}
        onChange={setDoc}
      />
      <FileSlot label="ID front" path={front} onChange={setFront} onError={setError} />
      {needsBack ? <FileSlot label="ID back" path={back} onChange={setBack} onError={setError} /> : null}
      <FileSlot label="Live selfie" path={face} onChange={setFace} selfieOnly onError={setError} />
      <AppText variant="small">For the selfie, look straight at the camera in good light.</AppText>
      <Button label="Submit for review" onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Right to work
function RtwForm({ saved, onSubmit, setError, busy }: FormProps) {
  const [irish, setIrish] = useState(bool(saved.irish_citizen));
  const [code, setCode] = useState('');
  const [dob, setDob] = useState('');
  const [limited, setLimited] = useState(bool(saved.time_limited));
  function send() {
    if (irish) return void onSubmit({ irish_citizen: true });
    const c = code.replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{9}$/.test(c)) return setError('Enter the 9-character share code.');
    const iso = ukToIso(dob);
    if (!iso) return setError('Enter your date of birth as DD/MM/YYYY.');
    void onSubmit({ share_code: c, date_of_birth: iso, time_limited: limited });
  }
  return (
    <Card animate={false}>
      <SwitchRow label="I’m an Irish citizen" hint="Irish citizens can’t get a share code. We check your Irish passport or passport card from the ID step instead (confirm)." value={irish} onChange={setIrish} />
      {!irish ? (
        <>
          <AppText variant="small">Get a share code from the Home Office, then enter it here with your date of birth.</AppText>
          <LinkText label="Get a share code on GOV.UK" onPress={() => void WebBrowser.openBrowserAsync('https://www.gov.uk/prove-right-to-work')} />
          <TextField label="Share code" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={11} placeholder="W4X 7Y2 Z9P" />
          <DateField label="Date of birth" value={dob} onChange={setDob} showError />
          <SwitchRow label="Time-limited permission?" hint="We remind you before it expires so you stay active." value={limited} onChange={setLimited} />
          <AppText variant="small">Once checked, we keep only the outcome and date. The share code and date of birth are deleted.</AppText>
        </>
      ) : null}
      <Button label={irish ? 'Submit for review' : 'Check my right to work'} onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Insurance
const LIMITS = [
  { value: '200000000', label: '£2m' },
  { value: '500000000', label: '£5m' },
  { value: '1000000000', label: '£10m' },
] as const;

function InsuranceForm({ saved, onSubmit, setError, busy }: FormProps) {
  const [cert, setCert] = useState<string | null>(null);
  const [insurer, setInsurer] = useState(str(saved.insurer));
  const [policy, setPolicy] = useState(str(saved.policy_number));
  const [limit, setLimit] = useState<(typeof LIMITS)[number]['value'] | null>((String(saved.cover_limit_pence ?? '') as '200000000') || null);
  const [starts, setStarts] = useState(isoToUk(str(saved.starts) || null));
  const [ends, setEnds] = useState(isoToUk(str(saved.ends) || null));
  const [employees, setEmployees] = useState(bool(saved.employees));
  function send() {
    if (!cert) return setError('Add the certificate (photo or PDF).');
    if (!insurer.trim() || !policy.trim()) return setError('Enter the insurer and policy number.');
    if (!limit) return setError('Choose the cover limit.');
    const s = ukToIso(starts);
    const e = ukToIso(ends);
    if (!s || !e) return setError('Enter the start and end dates as DD/MM/YYYY.');
    void onSubmit({ insurer, policy_number: policy, cover_limit_pence: limit, starts: s, ends: e, employees }, [cert]);
  }
  return (
    <Card animate={false}>
      <FileSlot label="Certificate" path={cert} onChange={setCert} onError={setError} />
      <TextField label="Insurer" value={insurer} onChangeText={setInsurer} maxLength={80} />
      <TextField label="Policy number" value={policy} onChangeText={setPolicy} maxLength={60} />
      <ChoiceChips label="Cover limit" options={[...LIMITS]} value={limit} onChange={setLimit} />
      <DateField label="Starts" value={starts} onChange={setStarts} showError />
      <DateField label="Ends" value={ends} onChange={setEnds} showError />
      <SwitchRow label="I have employees" hint="Employers’ liability cover is usually a legal requirement if you employ people (confirm)." value={employees} onChange={setEmployees} />
      <Button label="Submit for review" onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Trade registration
type Scheme = 'gas_safe' | 'niceic' | 'napit' | 'oftec' | 'f_gas';
const GAS_WORK = [
  { value: 'boilers', label: 'Boilers' },
  { value: 'cookers', label: 'Cookers' },
  { value: 'fires', label: 'Fires' },
  { value: 'water_heaters', label: 'Water heaters' },
] as const;

function RegistrationForm({ saved, isWorker, onSubmit, setError, busy }: FormProps) {
  const [scheme, setScheme] = useState<Scheme | null>((str(saved.scheme) as Scheme) || (isWorker ? 'gas_safe' : null));
  const [number, setNumber] = useState(str(saved.number));
  const [expires, setExpires] = useState(isoToUk(str(saved.expires_on) || null));
  const [gasWork, setGasWork] = useState<string[]>(Array.isArray(saved.gas_work) ? (saved.gas_work as string[]) : []);
  const [eicr, setEicr] = useState(bool(saved.eicr));
  const [front, setFront] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  function send() {
    if (!scheme) return setError('Choose the scheme.');
    if (scheme === 'gas_safe' && !/^[0-9]{6,7}$/.test(number.trim())) return setError('A Gas Safe number has 6 or 7 digits.');
    if (!number.trim()) return setError('Enter the licence or member number.');
    const exp = expires ? ukToIso(expires) : null;
    if (expires && !exp) return setError('Enter the expiry date as DD/MM/YYYY.');
    if (!front) return setError('Add a photo of the card.');
    void onSubmit({ scheme, number: number.trim(), ...(exp ? { expires_on: exp } : {}), gas_work: scheme === 'gas_safe' ? gasWork : [], eicr }, [front, ...(back ? [back] : [])]);
  }
  const options: { value: Scheme; label: string }[] = isWorker
    ? [{ value: 'gas_safe', label: 'Gas Safe' }]
    : [
        { value: 'gas_safe', label: 'Gas Safe' },
        { value: 'niceic', label: 'NICEIC' },
        { value: 'napit', label: 'NAPIT' },
        { value: 'oftec', label: 'OFTEC' },
        { value: 'f_gas', label: 'F-gas' },
      ];
  return (
    <Card animate={false}>
      <ChoiceChips label="Scheme" options={options} value={scheme} onChange={setScheme} />
      <TextField label="Licence or member number" value={number} onChangeText={setNumber} maxLength={40} keyboardType={scheme === 'gas_safe' ? 'number-pad' : 'default'} />
      <DateField label="Expiry date (if shown)" value={expires} onChange={setExpires} showError />
      {scheme === 'gas_safe' ? <MultiChips label="Work you are registered for" options={[...GAS_WORK]} values={gasWork} onChange={setGasWork} /> : null}
      {scheme === 'niceic' || scheme === 'napit' ? <Checkbox checked={eicr} onChange={setEicr} label="I can issue electrical reports (EICR)" /> : null}
      <FileSlot label="Card front" path={front} onChange={setFront} onError={setError} />
      <FileSlot label="Card back" path={back} onChange={setBack} onError={setError} />
      <AppText variant="small">We check the number on the official register.</AppText>
      <Button label="Submit for review" onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Criminal record check
function CriminalForm({ saved, onSubmit, setError, busy }: FormProps) {
  const [issued, setIssued] = useState(isoToUk(str(saved.issued_on) || null));
  const [shared, setShared] = useState(false);
  function send() {
    const iso = ukToIso(issued);
    if (!iso) return setError('Enter the date the certificate was issued as DD/MM/YYYY.');
    if (!shared) return setError('Share the certificate with us first, then tick the box.');
    void onSubmit({ issued_on: iso, shared: true });
  }
  return (
    <Card animate={false}>
      <AppText variant="bodyBold">1. Apply on nidirect</AppText>
      <AppText variant="small">Ask for an AccessNI basic check. The fee is about £16, so check the current price.</AppText>
      <LinkText label="Open AccessNI basic checks on nidirect" onPress={() => void WebBrowser.openBrowserAsync('https://www.nidirect.gov.uk/articles/basic-checks')} />
      <AppText variant="bodyBold">2. Share the certificate with us</AppText>
      <AppText variant="small">Use Share in your nidirect account. We can see it for a limited time, so share it today (confirm).</AppText>
      <DateField label="Date the certificate was issued" value={issued} onChange={setIssued} showError />
      <Checkbox checked={shared} onChange={setShared} label="I have shared it with Beyond DIY" />
      <AppText variant="small">We record only the outcome and the date, not the certificate.</AppText>
      <Button label="Submit for review" onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Reference
function ReferenceForm({ saved, onSubmit, setError, busy }: FormProps) {
  const [name, setName] = useState(str(saved.name));
  const [relationship, setRelationship] = useState(str(saved.relationship));
  const [contact, setContact] = useState(str(saved.contact));
  const [consent, setConsent] = useState(bool(saved.consent));
  function send() {
    if (!name.trim() || !relationship.trim() || !contact.trim()) return setError('Enter their name, relationship and phone or email.');
    if (!consent) return setError('Your reference must agree to be contacted.');
    void onSubmit({ name, relationship, contact, consent: true });
  }
  return (
    <Card animate={false}>
      <TextField label="Name" value={name} onChangeText={setName} maxLength={80} />
      <TextField label="Relationship, e.g. landlord" value={relationship} onChangeText={setRelationship} maxLength={60} />
      <TextField label="Phone or email" value={contact} onChangeText={setContact} maxLength={120} autoCapitalize="none" />
      <Checkbox checked={consent} onChange={setConsent} label="They agree to be contacted" />
      <Button label="Save reference" onPress={send} loading={busy} />
      <Button label="Skip for now" kind="secondary" onPress={() => router.back()} />
    </Card>
  );
}

// ------------------------------------------------------------------ Business and payouts
type BizType = 'sole_trader' | 'limited_company' | 'partnership';
function BusinessForm({ saved, onSubmit, setError, busy }: FormProps) {
  const trades = useQuery(loadTrades);
  const [type, setType] = useState<BizType | null>((str(saved.business_type) as BizType) || null);
  const [name, setName] = useState(str(saved.trading_name));
  const [utr, setUtr] = useState(str(saved.utr));
  const [vat, setVat] = useState(str(saved.vat_number));
  const [company, setCompany] = useState(str(saved.company_number));
  const [picked, setPicked] = useState<string[]>(Array.isArray(saved.trades) ? (saved.trades as string[]) : []);
  function send() {
    if (!type || !name.trim()) return setError('Choose how you trade and enter the business name.');
    if (utr && !/^[0-9]{10}$/.test(utr)) return setError('A UTR has 10 digits.');
    if (type === 'limited_company' && !company.trim()) return setError('Enter the Companies House number.');
    if (picked.length < 1 || picked.length > 8) return setError('Choose the trades you do (1 to 8).');
    void onSubmit({ business_type: type, trading_name: name, utr, vat_number: vat.replace(/\s/g, '').toUpperCase(), company_number: company.trim().toUpperCase(), trades: picked });
  }
  return (
    <Card animate={false}>
      <ChoiceChips
        label="How you trade"
        options={[
          { value: 'sole_trader', label: 'Sole trader' },
          { value: 'limited_company', label: 'Limited company' },
          { value: 'partnership', label: 'Partnership' },
        ]}
        value={type}
        onChange={setType}
      />
      <TextField label="Business name" value={name} onChangeText={setName} maxLength={120} />
      <TextField label="UTR (optional)" value={utr} onChangeText={(v) => setUtr(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={10} hint="Your 10-digit Unique Taxpayer Reference." />
      <TextField label="VAT number (optional)" value={vat} onChangeText={setVat} maxLength={16} autoCapitalize="characters" />
      {type === 'limited_company' ? <TextField label="Companies House number" value={company} onChangeText={setCompany} maxLength={10} autoCapitalize="characters" /> : null}
      {trades.data ? <MultiChips label="Trades you do" options={trades.data.map((t) => ({ value: t.code, label: t.label }))} values={picked} onChange={setPicked} /> : null}
      <Card tone="grey" animate={false}>
        <AppText variant="bodyBold">Payouts through PayPal (placeholder)</AppText>
        <AppText variant="small">PayPal will check your identity and payout account; the account name must match your ID. Not connected in the demo.</AppText>
      </Card>
      <Button label="Save" onPress={send} loading={busy} />
    </Card>
  );
}

// ------------------------------------------------------------------ Agreement
function AgreementForm({ onSubmit, setError, busy, signed }: FormProps & { signed: boolean }) {
  const [a, setA] = useState(false);
  const [b, setB] = useState(false);
  const [c, setC] = useState(false);
  const [d, setD] = useState(false);
  if (signed) return <Banner tone="verified" text="✓ You’ve signed the platform agreement (draft version)." />;
  function send() {
    if (!(a && b && c && d)) return setError('Tick every point to sign.');
    void onSubmit({ only_checked_people: true, no_subcontracting: true, rtw_audits: true, code_of_conduct: true });
  }
  return (
    <Card animate={false}>
      <Checkbox checked={a} onChange={setA} label="Only checked people attend jobs" />
      <Checkbox checked={b} onChange={setB} label="No subcontracting without written consent" />
      <Checkbox checked={c} onChange={setC} label="I accept right-to-work audits" />
      <Checkbox checked={d} onChange={setD} label="I accept the code of conduct" />
      <AppText variant="small">Draft agreement: the final wording will be checked by a solicitor (confirm).</AppText>
      <Button label="Sign agreement" onPress={send} loading={busy} />
    </Card>
  );
}
