import type { Metadata } from "next";
import { NavMovil } from "@/app/components/landing/nav-movil";

export const metadata: Metadata = {
    title: "Seguimiento de pedido",
    robots: { index: false, follow: false },
};

export default function Layout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-screen flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
            <NavMovil />
        </div>
    );
}
