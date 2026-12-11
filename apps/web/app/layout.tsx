import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Docu Chat",
  description: "Private document search and grounded chat"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
