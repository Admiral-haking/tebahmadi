import TelegramOrderLink from "@/components/cart/TelegramOrderLink";
import type { Metadata } from "next";

import CartPageContent from "@/components/cart/CartPageContent";
import BuyLinkHandler from "@/components/cart/BuyLinkHandler";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
import { campaignFocus } from "@/components/cart/reward-focus";

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
    const { metadata } = await generatePageMetadata({ slug: "/cart", defaults: { noindex: true } });
    return metadata;
}

export default async function Page({ searchParams }: {
    searchParams: Promise<{ campaign?: string | string[] }>;
}) {
    const focus = campaignFocus((await searchParams).campaign);
    return <>
        <BuyLinkHandler />
        <TelegramOrderLink />
        <CartPageContent campaignFocus={focus} />
    </>
}
