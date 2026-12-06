/**
 * Where staff check a document with the official body. Links open the public checking page;
 * nothing is sent automatically. (confirm each body's checking process before launch)
 */
export type CheckLink = { label: string; url: string; how: string };

const SCHEME: Record<string, CheckLink> = {
  gas_safe: { label: 'Gas Safe Register', url: 'https://www.gassaferegister.co.uk/', how: 'Search the register by the Gas Safe number and check the name, photo and gas work types.' },
  niceic: { label: 'NICEIC', url: 'https://www.niceic.com/', how: 'Use “Find a contractor” and check the business name and number.' },
  napit: { label: 'NAPIT', url: 'https://www.napit.org.uk/', how: 'Use “Find an installer” and check the member number.' },
  oftec: { label: 'OFTEC', url: 'https://www.oftec.org/', how: 'Use “Find a technician” and check the registration number.' },
  f_gas: { label: 'F-gas certification', url: 'https://www.gov.uk/guidance/f-gas-certification-for-businesses-and-technicians', how: 'Ask for the certificate and check it with the certification body named on it.' },
};

export function checkFor(step: string, details: Record<string, unknown>): CheckLink | null {
  if (step === 'right_to_work') {
    if (details.irish_citizen === true || details.british_or_irish === true) {
      return { label: 'GOV.UK: right to work checks', url: 'https://www.gov.uk/government/publications/right-to-work-checklist', how: 'British or Irish citizens: check the passport document itself (no share code).' };
    }
    return { label: 'GOV.UK: view right to work', url: 'https://www.gov.uk/view-right-to-work', how: 'Enter the share code and date of birth below. Save or print the result for your records.' };
  }
  if (step === 'trade_registration') return SCHEME[String(details.scheme ?? '')] ?? null;
  if (step === 'insurance') return { label: 'Call the insurer', url: '', how: 'There is no public insurance register: phone the insurer named on the certificate and quote the policy number.' };
  if (step === 'business' && typeof details.company_number === 'string' && details.company_number) {
    return { label: 'Companies House', url: `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(details.company_number)}`, how: 'Check the company is active and the person is a director.' };
  }
  return null;
}

export function credentialCheck(kind: string): CheckLink | null {
  if (kind === 'public_liability_insurance') return checkFor('insurance', {});
  return SCHEME[kind] ?? null;
}
