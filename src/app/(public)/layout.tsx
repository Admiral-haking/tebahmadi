import SmartPopup from "@/components/smart-popup/SmartPopup";
import CartRecoveryPrompt from "@/components/cart/CartRecoveryPrompt";
import { getSiteConfig } from "@/settings/services/settingsService";

export const dynamic = "force-dynamic";

export default async function Layout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const config = await getSiteConfig();

    return (
        <>
            {children}
            <CartRecoveryPrompt />
            <SmartPopup config={config?.smartPopup ?? null} />
        </>
    );
}
