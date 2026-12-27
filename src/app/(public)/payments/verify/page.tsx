import type { Metadata } from "next";
import { ReactElement } from "react";
import { connectMongoose } from "@/lib/mongoose";
import { verifyAndFinalize } from "@/payments/paymentService";
import { InvoiceModel } from "@/models/Invoice";
import PaymentVerificationView from "@/views/payment";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
import { getPaymentVerificationDecision } from "@/payments/paymentVerificationPolicy";

interface VerifyPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

type GatewayVerifyInput = {
  gateway: "zibal" | "zarinpal" | "torob" | "azkivam" | "digipay" | "snapppay" | "bajetpay";
  tx: string;
  invoiceId: string;
  authority?: string;
  state?: string;
  digipay?: {
    trackingCode?: string;
    providerId?: string;
    result?: string;
    type?: string;
    amount?: string;
  };
  snapppay?: {
    transactionId?: string;
    state?: string;
    amount?: string;
  };
  bajetpay?: {
    referenceId?: string;
    amount?: string;
  };
};

function toStringValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}


function isSuccessState(value: string | undefined, accepted: string[]): boolean {
  const normalized = (value ?? '').trim().toUpperCase();
  if (!normalized) return false;
  return accepted.includes(normalized);
}

function parseVerifyInput(searchParams?: Record<string, string | string[] | undefined>): GatewayVerifyInput | null {
  const gatewayRaw = toStringValue(searchParams?.gateway)?.toLowerCase();
  const tx = toStringValue(searchParams?.tx) ?? toStringValue(searchParams?.transactionId) ?? toStringValue(searchParams?.paymentTransactionId);
  const invoiceId = toStringValue(searchParams?.invoiceId) ?? toStringValue(searchParams?.invoice_id) ?? toStringValue(searchParams?.orderId);
  const authority = toStringValue(searchParams?.Authority);
  const zibalTrackId = toStringValue(searchParams?.trackId) ?? toStringValue(searchParams?.trackID);
  const zarinStatus = toStringValue(searchParams?.Status);
  const torobState = toStringValue(searchParams?.state);
  const snappPayState = toStringValue(searchParams?.state);
  const azkivamState = toStringValue(searchParams?.state);
  const digipayState = toStringValue(searchParams?.result) ?? toStringValue(searchParams?.state);

  if (!tx || !invoiceId) return null;
  const objectIdRegex = /^[0-9a-fA-F]{24}$/;
  if (!objectIdRegex.test(tx) || !objectIdRegex.test(invoiceId)) return null;

  if (gatewayRaw === "zibal") {
    return {
      gateway: "zibal",
      tx,
      invoiceId,
      authority: zibalTrackId,
      state: toStringValue(searchParams?.success) ?? toStringValue(searchParams?.status),
    };
  }

  if (gatewayRaw === "torob" || (!gatewayRaw && !!torobState && !authority)) {
    return {
      gateway: "torob",
      tx,
      invoiceId,
      state: torobState,
    };
  }

  if (gatewayRaw === "snapppay") {
    return {
      gateway: "snapppay",
      tx,
      invoiceId,
      state: snappPayState,
      snapppay: {
        transactionId: tx,
        state: snappPayState,
        amount: toStringValue(searchParams?.amount),
      },
    };
  }

  if (gatewayRaw === "azkivam") {
    return {
      gateway: "azkivam",
      tx,
      invoiceId,
      state: azkivamState,
    };
  }

  if (gatewayRaw === "digipay") {
    return {
      gateway: "digipay",
      tx,
      invoiceId,
      state: digipayState,
      digipay: {
        trackingCode: toStringValue(searchParams?.trackingCode),
        providerId: toStringValue(searchParams?.providerId),
        result: digipayState,
        type: toStringValue(searchParams?.type),
        amount: toStringValue(searchParams?.amount),
      },
    };
  }

  if (gatewayRaw === "bajetpay") {
    return {
      gateway: "bajetpay",
      tx,
      invoiceId,
      state: toStringValue(searchParams?.state) ?? toStringValue(searchParams?.status),
      bajetpay: {
        referenceId:
          toStringValue(searchParams?.referenceId) ??
          toStringValue(searchParams?.refId) ??
          toStringValue(searchParams?.authority),
        amount: toStringValue(searchParams?.amount),
      },
    };
  }

  if (!authority || !zarinStatus) return null;
  return {
    gateway: "zarinpal",
    tx,
    invoiceId,
    authority,
    state: zarinStatus,
  };
}

async function renderResult(input: GatewayVerifyInput | null): Promise<ReactElement> {
  if (!input) return <PaymentVerificationView status={false} />;
  const decision = getPaymentVerificationDecision(input.gateway, { allowLegacyZarinpal: false });
  if (!decision.allowed) return <PaymentVerificationView status={false} failureReason="unavailable" />;

  // Browser query parameters are not proof of payment or cancellation. Only
  // a server-to-server verification may change the transaction or the order.
  if (input.gateway === "zibal" && !input.authority) return <PaymentVerificationView status={false} />;
  if (input.gateway === "zarinpal" && !isSuccessState(input.state, ["OK"])) return <PaymentVerificationView status={false} />;
  if (["torob", "snapppay"].includes(input.gateway) &&
      !isSuccessState(input.state, ["OK", "SUCCESS", "SUCCEEDED", "VERIFIED"])) {
    return <PaymentVerificationView status={false} />;
  }
  if (["azkivam", "digipay", "bajetpay"].includes(input.gateway) &&
      ["FAILED", "CANCEL", "CANCELED", "CANCELLED", "NOK"].includes((input.state ?? "").toUpperCase())) {
    return <PaymentVerificationView status={false} />;
  }
  try {
    const result = await verifyAndFinalize({
      gateway: input.gateway, authority: input.authority, invoiceId: input.invoiceId, transactionId: input.tx,
      digipay: input.digipay, snapppay: input.snapppay, bajetpay: input.bajetpay,
    });
    if (!result.ok) return <PaymentVerificationView status={false} />;
    const invoice = await InvoiceModel.findById(input.invoiceId).lean();
    return <PaymentVerificationView status invoiceNumber={invoice?.number} transactionId={result.refId}
      accountCartBound={typeof invoice?.accountCartRevision === "number"} />;
  } catch {
    // A timeout can follow a successful provider operation. Keep the outcome
    // pending for a safe retry or review.
    return <PaymentVerificationView status={false} failureReason="unavailable" />;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { metadata } = await generatePageMetadata({ slug: "/payments/verify", defaults: { noindex: true } });
  return metadata;
}

export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const resolvedSearchParams = await searchParams;
  const input = parseVerifyInput(resolvedSearchParams);

  try {
    await connectMongoose();
  } catch (error) {
    console.warn("Payment verification is temporarily unavailable", error);
    return (
      <PaymentVerificationView
        status={false}
        failureReason="unavailable"
      />
    );
  }

  return renderResult(input);
}
