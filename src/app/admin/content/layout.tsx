import { Suspense, type ReactNode } from "react";
import { ContentNav } from "./content-nav";
import "./ops.css";

export default function ContentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ops">
      <Suspense><ContentNav /></Suspense>
      {children}
    </div>
  );
}
