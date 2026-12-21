import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title:'UBL Product Knowledge Hub', description:'Product catalogue for call centre agents', robots:{index:false,follow:false} };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
