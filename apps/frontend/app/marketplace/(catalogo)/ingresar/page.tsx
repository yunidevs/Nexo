import type { Metadata } from "next";
import { SelectorRol } from "./selector-rol";

export const metadata: Metadata = {
    title: "Ingresar",
    description:
        "Elegí cómo querés ingresar: como cliente del marketplace o como empresa.",
};

export default function IngresarPage() {
    return <SelectorRol />;
}
