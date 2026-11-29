import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "天门市企业用工时序监测平台",
  description: "天门市劳动就业管理局 · 重点工业企业用工运行监测与决策支持系统",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="light" style={{ colorScheme: "light" }} suppressHydrationWarning>
      <body className="antialiased bg-[#F8FAFC] text-slate-900 selection:bg-blue-600/15 selection:text-blue-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
