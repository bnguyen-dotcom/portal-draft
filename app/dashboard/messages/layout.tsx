import type { ReactNode } from "react";
import { MoveNotice } from "./trash";

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return <MoveNotice>{children}</MoveNotice>;
}
