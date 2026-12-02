import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { EmptyState, ErrorState, LoadingState } from "@/components/screen";
import { AppText, Card, Chip } from "@/components/ui";
import type { IssueRow, PropertyRow } from "@/features/data";
import { formatDate } from "@/features/data";
import type { QueryState } from "@/hooks/use-query";

/** Shows loading, error or empty states for any list, then the rows. */
export function ListStates<T>({
  q,
  empty,
  children,
}: {
  q: QueryState<T[]>;
  empty: {
    title: string;
    message: string;
    icon?: Parameters<typeof EmptyState>[0]["icon"];
  };
  children: (rows: T[]) => React.ReactNode;
}) {
  if (q.loading && !q.data) return <LoadingState />;
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />;
  if (!q.data || q.data.length === 0)
    return (
      <EmptyState
        title={empty.title}
        message={empty.message}
        icon={empty.icon}
      />
    );
  return <>{children(q.data)}</>;
}

function issueChip(i: IssueRow) {
  if (i.is_emergency) return <Chip label="Emergency" tone="emergency" />;
  if (i.status === "awaiting_approval")
    return <Chip label="Needs approval" tone="attention" />;
  if (i.is_urgent) return <Chip label="Urgent" tone="attention" />;
  if (i.status === "declined") return <Chip label="Declined" tone="grey" />;
  if (i.status === "cancelled") return <Chip label="Cancelled" tone="grey" />;
  if (i.jobStatus === "closed") return <Chip label="Done" tone="verified" />;
  if (i.jobStatus === "settled_by_dispute_rule") return <Chip label="Not fixed" tone="attention" />;
  if (i.jobStatus === "video_fix_pending") return <Chip label="Please confirm" tone="attention" />;
  return <Chip label="In progress" tone="teal" />;
}

export function IssueCards({
  rows,
  showAddress = true,
}: {
  rows: IssueRow[];
  showAddress?: boolean;
}) {
  return (
    <>
      {rows.map((i, idx) => (
        <Pressable
          key={i.id}
          onPress={() => router.push({ pathname: "/issue/[id]", params: { id: i.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${i.category}. ${i.description}. Open report`}
        >
        <Card delay={Math.min(idx, 6) * 60}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <AppText variant="bodyBold" style={{ flex: 1 }}>
              {i.category}
            </AppText>
            {issueChip(i)}
          </View>
          <AppText numberOfLines={2}>{i.description}</AppText>
          <AppText variant="small">
            {[
              showAddress ? i.address : null,
              i.jobCode,
              formatDate(i.created_at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </AppText>
        </Card>
        </Pressable>
      ))}
    </>
  );
}

export function PropertyCards({ rows, managers }: { rows: PropertyRow[]; managers?: Record<string, string[]> }) {
  return (
    <>
      {rows.map((p, idx) => (
        <Pressable
          key={p.id}
          onPress={() => router.push(`/property/${p.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${p.nickname ?? p.address_line1}. Open property`}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
        >
          <Card delay={Math.min(idx, 6) * 60}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AppText variant="bodyBold" style={{ flex: 1 }}>
                {p.nickname ?? p.address_line1}
              </AppText>
              {p.openIssues > 0 ? (
                <Chip label={`${p.openIssues} open`} tone="attention" />
              ) : (
                <Chip label="All clear" tone="verified" />
              )}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {p.declared_hmo ? <Chip label="HMO" tone="navy" /> : null}
              {p.letting_mode === "by_room" ? (
                <Chip label="Rooms" tone="teal" />
              ) : null}
              <Chip
                label={
                  p.property_use === "commercial"
                    ? "Commercial"
                    : p.property_use === "mixed"
                      ? "Mixed use"
                      : "Residential"
                }
                tone={p.property_use === "commercial" ? "grey" : "teal"}
              />
            </View>
            <AppText variant="small">
              {p.address_line1}, {p.postcode} · {p.tenants}{" "}
              {p.tenants === 1 ? "tenant" : "tenants"}
            </AppText>
            {managers ? (
              <AppText variant="small">
                {managers[p.id]?.length ? `Manager: ${managers[p.id].join(", ")}` : "No manager: you look after it"}
              </AppText>
            ) : null}
          </Card>
        </Pressable>
      ))}
    </>
  );
}
