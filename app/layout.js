import './globals.css';

export const metadata = { title: 'Scan invoice non-PO', description: 'Foto invoice, cek datanya, unduh Excel untuk Odoo.', robots: { index: false } };
export const viewport = { width: 'device-width', initialScale: 1, colorScheme: 'light dark' };

export default function Layout({ children }) {
  return <html lang="id"><body><main>{children}</main></body></html>;
}
