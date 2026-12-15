import { AuthShowcase } from "@/components/brand/auth-showcase";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <AuthShowcase />
      <main className="flex items-center justify-center px-5 py-10 sm:px-10">{children}</main>
    </div>
  );
}
