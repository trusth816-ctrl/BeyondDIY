import { IssuesScreen } from '@/features/shared-screens';

export default function OwnerIssues() {
  return <IssuesScreen title="Issues" subtitle="Across all your properties" account canReport emptyMessage="When you or a tenant reports a problem, it appears here for you to approve." />;
}
