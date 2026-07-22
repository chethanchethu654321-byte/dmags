import "./globals.css";

export const metadata = {
  title: "DMAG's TalentOS",
  description: "DMAG's TalentOS — enterprise ATS + HR system"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {/* Keyboard/screen-reader skip link — visible only when focused. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-indigo-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
