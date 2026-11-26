import type { ReactNode } from "react";
import "./style.css";
export const metadata = {
  title: "FullSD · Căutare locală piese",
  description: "Căutări la furnizori executate pe calculatorul service-ului.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ro">
      <body>{children}</body>
    </html>
  );
}
