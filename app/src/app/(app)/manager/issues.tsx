import { IssuesScreen } from '@/features/shared-screens';

export default function ManagerIssues() {
  return <IssuesScreen title="Issues" subtitle="Properties you look after" canReport emptyMessage="Problems reported at the properties assigned to you appear here." />;
}
