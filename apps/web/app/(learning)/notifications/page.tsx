import type { Metadata } from "next";
import { NotificationList } from "./list";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return <NotificationList />;
}
