import { Alert, Button } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function NotStaff() {
  const { signOut } = useAuth();
  return (
    <main className="login">
      <h1>Not a staff account</h1>
      <Alert tone="attention">This account isn’t on the Beyond DIY staff list, or its access was removed. Ask a super admin to add you.</Alert>
      <Button onClick={() => void signOut()}>Sign out</Button>
    </main>
  );
}
