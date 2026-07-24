import "./globals.css";

export const metadata = {
  title: "DMAG's TalentOS",
  description: "DMAG's TalentOS — enterprise ATS + HR system"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
