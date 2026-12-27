import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Pedidos",
    robots: { index: false, follow: false },
};

export default function Layout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
        </div>
    );
}
