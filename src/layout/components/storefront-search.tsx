import Form from "next/form";
import { BrandIcon } from "@/components/brand-icons";

/** A native GET form also works before the storefront JavaScript is ready. */
export default function StorefrontSearch({ id, className = "" }: { id: string; className?: string }) {
  return (
    <Form action="/search" prefetch={false} role="search" className={`teb-header-search ${className}`}>
      <label className="teb-header-search__label" htmlFor={id}>جست‌وجوی محصولات</label>
      <BrandIcon name="search" size={21} />
      <input id={id} name="q" type="search" enterKeyHint="search" maxLength={100} placeholder="جست‌وجوی محصولات..." />
      <button type="submit">جست‌وجو</button>
    </Form>
  );
}
