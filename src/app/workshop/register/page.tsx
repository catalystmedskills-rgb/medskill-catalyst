import { whatsappReady } from "@/src/modules/workshop/whatsapp";
import { pageState } from "@/src/modules/workshop/event";
import { redirect } from "next/navigation";
import Booking from "../booking";
import "../workshop.css";
import "./register.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Registration | MedTech Foundations",
  robots: { index: false, follow: false },
};
export default async function Register({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = pageState();
  if (state === "soon") {
    const utm = new URLSearchParams();
    for (const [k, v] of Object.entries(await searchParams))
      if (
        /^utm_(source|medium|campaign|content)$/.test(k) &&
        typeof v === "string"
      )
        utm.set(k, v.slice(0, 100));
    redirect("/workshop" + (utm.size ? "?" + utm : ""));
  }
  return (
    <main className="foundation signup">
      <Booking state={state} wa={state === "preview" || whatsappReady()} />
    </main>
  );
}
