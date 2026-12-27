import { redirect } from "next/navigation";

/** The old ₹4,999 Foundation offer has ended. The workshop is the current starting point. */
export default function FoundationPage() {
  redirect("/workshop");
}
