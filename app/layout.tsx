import type { Metadata } from 'next';
import './style.css';
export const metadata: Metadata = { title: 'StreamHub — Watch something good', description: 'A fictional demo video platform.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html> }
