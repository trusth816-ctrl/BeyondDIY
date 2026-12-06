import { Badge, Card, LoadState, ReasonButton } from '../components/ui';
import { rpc, type ReportedReview } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendly } from '../lib/errors';
import { useAsync } from '../lib/use-async';

export default function Reviews() {
  const { staff } = useAuth();
  const q = useAsync(() => rpc<ReportedReview[]>('staff_reported_reviews'));
  return (
    <>
      <h1>Reported reviews</h1>
      <p className="muted">Hide a review only if it breaks the rules (abuse, personal details, not about the job). Honest bad reviews stay. (confirm with your review policy)</p>
      <LoadState loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {q.data?.length === 0 ? <p className="muted empty">No reported reviews.</p> : null}
        {(q.data ?? []).map((r) => (
          <Card key={r.review_id} title={<>{'★'.repeat(r.rating)}{'☆'.repeat(Math.max(0, 5 - r.rating))} · {r.job_code}</>}
            actions={<Badge tone={r.status === 'hidden' ? 'grey' : 'teal'}>{r.status === 'hidden' ? 'Hidden' : 'Showing'}</Badge>}>
            <p className="small muted">By {r.author ?? '—'} about {r.subject ?? '—'} · {r.reports} report{r.reports === 1 ? '' : 's'}</p>
            <p>{r.body || <span className="muted">(No text)</span>}</p>
            {r.reasons.length ? <p className="small"><strong>Why reported:</strong> {r.reasons.join(' · ')}</p> : null}
            {r.moderation_reason ? <p className="small muted">Last decision: {r.moderation_reason}</p> : null}
            {isAdmin(staff) ? (
              <ReasonButton kind={r.status === 'hidden' ? 'secondary' : 'danger'} title={r.status === 'hidden' ? 'Show this review again' : 'Hide this review'}
                onConfirm={async (reason) => {
                  try { await rpc('staff_moderate_review', { p_review_id: r.review_id, p_hide: r.status !== 'hidden', p_reason: reason }); q.reload(); }
                  catch (e) { throw new Error(friendly(e)); }
                }}>
                {r.status === 'hidden' ? 'Show again' : 'Hide'}
              </ReasonButton>
            ) : null}
          </Card>
        ))}
      </LoadState>
    </>
  );
}
