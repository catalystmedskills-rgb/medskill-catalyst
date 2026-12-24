import { Directory } from "@/src/modules/workshop/directory";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Certificate directory | MedSkills Catalyst",
  robots: { index: false, follow: false },
};
export default function Alumni() {
  return (
    <main
      style={{
        maxWidth: 960,
        margin: "auto",
        padding: "5vh 5%",
        color: "#0a2a43",
        fontFamily: "var(--font-plus-jakarta)",
      }}
    >
      <a href="/">← MedSkills Catalyst</a>
      <h1
        style={{
          font: "500 clamp(32px,5vw,52px) var(--font-fraunces)",
          margin: "32px 0 16px",
        }}
      >
        Certificate directory
      </h1>
      <Directory />
    </main>
  );
}
