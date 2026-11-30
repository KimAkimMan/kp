"use client";

import React from "react";
import { Input } from "./Input";
import { capitalize, digitsOnly, formatRupiahInput, parseRupiah, terbilangRupiah } from "../../utils/money";

interface CurrencyInputProps {
  label: string;
  value: string; // digit mentah, tanpa pemisah
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
}

// Input nominal Rupiah: pemisah ribuan saat mengetik dan keterangan terbilang di bawah kolom.
export const CurrencyInput: React.FC<CurrencyInputProps> = ({
  label,
  value,
  onChange,
  error,
  required,
  placeholder = "Contoh: 1.000.000",
  id,
  className,
}) => {
  const parsed = parseRupiah(value);
  const words = parsed !== null ? capitalize(terbilangRupiah(parsed)) : "";

  return (
    <Input
      id={id}
      label={label}
      required={required}
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={formatRupiahInput(value)}
      onChange={(e) => onChange(digitsOnly(e.target.value))}
      error={error}
      helper={words ? `= ${words}` : undefined}
      className={className}
    />
  );
};

export default CurrencyInput;
