import "./globals.css";

export const metadata = {
  title: "DMAG TalentOS",
  description: "Enterprise ATS + HR system"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
