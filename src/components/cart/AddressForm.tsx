"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Autocomplete, Grid, TextField } from "@mui/material";
import { useCart, type CartAddress } from "./useCart";
import { useAuth } from "@/auth";
import {
  isValidIranMobile,
  isValidIranPostalCode,
  normalizeDigits,
  normalizePersianText,
} from "@/lib/format";
import { PROVINCE_NAMES, getCitiesByProvinceName, isCityInProvince } from "@/utils/location";
import { loadSavedAddressAction } from "@/app/(public)/cart/actions";

const emptyAddress: CartAddress = {
  fname: "",
  lname: "",
  phone: "",
  state: "",
  city: "",
  address: "",
  postalCode: "",
};

type AddressFormProps = {
  validationAttempt?: number;
};

export default function AddressForm({ validationAttempt = 0 }: AddressFormProps) {
  const { state, setAddress } = useCart();
  const { user, status } = useAuth();
  const [values, setValues] = useState<CartAddress>(state.address ?? emptyAddress);
  const latestValuesRef = useRef(values);
  latestValuesRef.current = values;
  const [touched, setTouched] = useState<Partial<Record<keyof CartAddress, boolean>>>({});
  const savedAddressLoadAttemptedRef = useRef(false);
  const editedRef = useRef(false);
  const persistenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHydratedAddressRef = useRef<string | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  // Preserve the last edit when the customer returns to the cart before the debounce fires.
  useEffect(() => () => {
    if (!editedRef.current) return;
    const latest = latestValuesRef.current;
    const hasAnyValue = Object.values(latest).some((value) => Boolean(value?.toString().trim()));
    setAddress(hasAnyValue ? latest : null);
  }, [setAddress]);

  useEffect(() => {
    if (status !== 'authenticated' || savedAddressLoadAttemptedRef.current || state.address) return;
    savedAddressLoadAttemptedRef.current = true;
    let cancelled = false;
    void loadSavedAddressAction().then((savedAddress) => {
      if (!cancelled && !editedRef.current && savedAddress) setAddress(savedAddress as CartAddress);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [setAddress, state.address, status]);

  useEffect(() => {
    const candidateState = normalizePersianText(state.address?.state || user?.state || "").trim();
    const normalizedState = PROVINCE_NAMES.includes(candidateState) ? candidateState : "";
    const candidateCity = normalizePersianText(state.address?.city || user?.city || "").trim();
    const normalizedCity = normalizedState && isCityInProvince(candidateCity, normalizedState) ? candidateCity : "";

    const nextValues: CartAddress = {
      fname: state.address?.fname || user?.fname || "",
      lname: state.address?.lname || user?.lname || "",
      phone: state.address?.phone || user?.phone || "",
      state: normalizedState,
      city: normalizedCity,
      address: state.address?.address || user?.address || "",
      postalCode: state.address?.postalCode || "",
    };
    const fingerprint = JSON.stringify(nextValues);
    if (fingerprint === lastHydratedAddressRef.current) return;
    lastHydratedAddressRef.current = fingerprint;
    setValues((previous) => JSON.stringify(previous) === fingerprint ? previous : nextValues);
  }, [
    state.address,
    user?.fname,
    user?.lname,
    user?.phone,
    user?.state,
    user?.city,
    user?.address,
  ]);

  useEffect(() => {
    if (validationAttempt === 0) return;
    setTouched({
      fname: true,
      lname: true,
      phone: true,
      state: true,
      city: true,
      address: true,
      postalCode: true,
    });
    window.requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }, [validationAttempt]);

  const cityOptions = useMemo(() => getCitiesByProvinceName(values.state), [values.state]);

  useEffect(() => {
    setValues((previous) => {
      if (!previous.state) return previous.city ? { ...previous, city: "" } : previous;
      if (previous.city && !isCityInProvince(previous.city, previous.state)) {
        return { ...previous, city: "" };
      }
      return previous;
    });
  }, [values.state, values.city]);

  useEffect(() => {
    if (persistenceTimerRef.current) clearTimeout(persistenceTimerRef.current);
    persistenceTimerRef.current = setTimeout(() => {
      const hasAnyValue = Object.values(values).some((value) => Boolean(value?.toString().trim()));
      setAddress(hasAnyValue ? values : null);
    }, 250);
    return () => {
      if (persistenceTimerRef.current) clearTimeout(persistenceTimerRef.current);
    };
  }, [setAddress, values]);

  const handleChange = (field: keyof CartAddress) => (event: ChangeEvent<HTMLInputElement>) => {
    editedRef.current = true;
    const raw = event.target.value;
    const value =
      field === "phone" || field === "postalCode"
        ? normalizeDigits(raw)
        : field === "fname" || field === "lname" || field === "address"
          ? normalizePersianText(raw)
          : raw;
    setValues((previous) => ({ ...previous, [field]: value }));
  };

  const handleBlur = (field: keyof CartAddress) => () => {
    setTouched((previous) => ({ ...previous, [field]: true }));
    setAddress(values);
  };

  const handleStateSelect = (_: unknown, newValue: string | null) => {
    editedRef.current = true;
    setValues((previous) => {
      const nextState = newValue ?? "";
      if (previous.state === nextState) return previous;
      return {
        ...previous,
        state: nextState,
        city: nextState && isCityInProvince(previous.city, nextState) ? previous.city : "",
      };
    });
  };

  const handleCitySelect = (_: unknown, newValue: string | null) => {
    editedRef.current = true;
    setValues((previous) => ({ ...previous, city: newValue ?? "" }));
  };

  const fnameError = touched.fname && !values.fname.trim() ? "نام گیرنده را وارد کنید." : "";
  const lnameError = touched.lname && !values.lname.trim() ? "نام خانوادگی را وارد کنید." : "";
  const phoneError = touched.phone
    ? !values.phone.trim()
      ? "شماره تماس الزامی است."
      : !isValidIranMobile(values.phone)
        ? "شمارهٔ موبایل معتبر وارد کنید؛ مانند ۰۹۱۲۳۴۵۶۷۸۹."
        : ""
    : "";
  const stateError = touched.state && !values.state ? "استان را انتخاب کنید." : "";
  const cityError = touched.city && !values.city ? "شهر را انتخاب کنید." : "";
  const postalError = touched.postalCode
    ? !values.postalCode?.trim()
      ? "کد پستی گیرنده الزامی است."
      : !isValidIranPostalCode(values.postalCode)
        ? "کد پستی باید ۱۰ رقم باشد."
        : ""
    : "";
  const addressError = touched.address && !values.address?.trim() ? "نشانی کامل محل تحویل را وارد کنید." : "";

  return (
    <Grid container ref={formRef} spacing={2}>
      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField
          id="checkout-fname"
          label="نام *"
          required
          autoComplete="given-name"
          value={values.fname}
          onChange={handleChange("fname")}
          onBlur={handleBlur("fname")}
          error={Boolean(fnameError)}
          helperText={fnameError || undefined}
          fullWidth
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField
          id="checkout-lname"
          label="نام خانوادگی *"
          required
          autoComplete="family-name"
          value={values.lname}
          onChange={handleChange("lname")}
          onBlur={handleBlur("lname")}
          error={Boolean(lnameError)}
          helperText={lnameError || undefined}
          fullWidth
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField
          id="checkout-phone"
          label="شماره تماس *"
          required
          autoComplete="tel-national"
          value={values.phone}
          onChange={handleChange("phone")}
          onBlur={handleBlur("phone")}
          error={Boolean(phoneError)}
          helperText={phoneError || undefined}
          fullWidth
          inputProps={{ dir: "ltr", inputMode: "tel", style: { direction: "ltr", textAlign: "left" } }}
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <Autocomplete
          options={PROVINCE_NAMES}
          value={values.state || null}
          onChange={handleStateSelect}
          onBlur={handleBlur("state")}
          renderInput={(params) => (
            <TextField {...params} label="استان *" required error={Boolean(stateError)} helperText={stateError || undefined} fullWidth />
          )}
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <Autocomplete
          options={cityOptions}
          value={values.city || null}
          onChange={handleCitySelect}
          onBlur={handleBlur("city")}
          disabled={!values.state}
          renderInput={(params) => (
            <TextField {...params} label="شهر *" required error={Boolean(cityError)} helperText={cityError || undefined} fullWidth />
          )}
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField
          id="checkout-postal"
          label="کد پستی *"
          required
          autoComplete="postal-code"
          value={values.postalCode ?? ""}
          onChange={handleChange("postalCode")}
          onBlur={handleBlur("postalCode")}
          error={Boolean(postalError)}
          helperText={postalError || "کد پستی ۱۰ رقمی محل تحویل"}
          fullWidth
          inputProps={{ dir: "ltr", inputMode: "numeric", style: { direction: "ltr", textAlign: "left" } }}
        />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <TextField
          id="checkout-address"
          label="نشانی کامل محل تحویل *"
          required
          autoComplete="street-address"
          value={values.address ?? ""}
          onChange={handleChange("address")}
          onBlur={handleBlur("address")}
          error={Boolean(addressError)}
          helperText={addressError || undefined}
          fullWidth
          multiline
          minRows={3}
        />
      </Grid>
    </Grid>
  );
}
