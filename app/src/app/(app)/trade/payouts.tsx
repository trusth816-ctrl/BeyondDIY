import { EmptyState, Screen } from '@/components/screen';

export default function TradePayouts() {
  return (
    <Screen title="Payouts">
      <EmptyState
        icon="wallet-outline"
        title="Payouts arrive in Part 7"
        message="You receive your full price for every job. Beyond DIY's commission is added on top for the customer, never taken from you."
      />
    </Screen>
  );
}
