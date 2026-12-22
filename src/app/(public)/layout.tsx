import SmartPopup from "@/components/smart-popup/SmartPopup";
import CartRecoveryPrompt from "@/components/cart/CartRecoveryPrompt";
import OptionalLoginPrompt from "@/auth/optional-login-prompt";
import { loadSiteConfig } from "@/lib/cache";
import { Suspense } from "react";
import { YaldaFloatingEntry } from "@/components/yalda/YaldaEntries";
import { FavoritesProvider } from '@/features/favorites/FavoritesProvider';

export const dynamic = "force-dynamic";

export default async function Layout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const config = await loadSiteConfig();

    return (
        <FavoritesProvider>
            {children}
            <OptionalLoginPrompt />
            <CartRecoveryPrompt />
            {config?.smartPopup?.enabled && <SmartPopup config={config.smartPopup} />}
            <Suspense fallback={null}><YaldaFloatingEntry /></Suspense>
        </FavoritesProvider>
    );
}
