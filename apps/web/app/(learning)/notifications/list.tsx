"use client";
import Link from "next/link";
import { useEffect } from "react";
import { messageOf } from "@/lib/api";
import { useMarkNotificationsRead, useNotifications } from "@/lib/queries";
import { Empty, Failure, PageHeader, RowsSkeleton, cx } from "@/components/ui";

export function NotificationList() {
  const list = useNotifications();
  const mark = useMarkNotificationsRead();
  const unread = list.data?.some((n) => !n.read);
  // Opening the list marks everything as read; the unread styling stays until the next visit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once when unread items appear
  useEffect(() => {
    if (unread) mark.mutate();
  }, [unread]);
  return (
    <>
      <PageHeader title="Notifications" lede="Messages about your assessments, kept on the server so they reach every device." />
      {list.isPending ? (
        <RowsSkeleton />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty title="No notifications" icon="info">You will be told here when an assessment is ready.</Empty>
      ) : (
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
          {list.data.map((n) => (
            <li key={n.id} className={cx("py-3", !n.read && "font-bold")}>
              <Link href={n.link ?? "/assessments"} className="tap w-full hover:text-primary-ink">
                {n.title}
                {!n.read ? <span className="sr-only"> (new)</span> : null}
              </Link>
              <p className="text-sm font-normal text-ink-muted">
                {n.body} · {new Date(n.created).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
