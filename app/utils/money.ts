// Helper bersama untuk input nominal Rupiah.
// Nilai disimpan sebagai string digit (tanpa pemisah) di state form.

export const digitsOnly = (value: string): string => value.replace(/\D/g, "");

// "1000000" -> "1.000.000"
export const formatRupiahInput = (raw: string): string => {
  const digits = digitsOnly(raw).replace(/^0+(?=\d)/, "");
  return digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "";
};

export const parseRupiah = (raw: string): number | null => {
  const digits = digitsOnly(raw);
  return digits ? Number(digits) : null;
};

const SATUAN_WORDS = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];
const SCALE_WORDS = ["", "ribu", "juta", "miliar", "triliun"];

const belowThousand = (n: number): string => {
  if (n < 12) return SATUAN_WORDS[n];
  if (n < 20) return `${belowThousand(n - 10)} belas`;
  if (n < 100) {
    const rest = n % 10 ? ` ${belowThousand(n % 10)}` : "";
    return `${belowThousand(Math.floor(n / 10))} puluh${rest}`;
  }
  const rest = n % 100 ? ` ${belowThousand(n % 100)}` : "";
  if (n < 200) return `seratus${rest}`;
  return `${belowThousand(Math.floor(n / 100))} ratus${rest}`;
};

// 1000000 -> "satu juta rupiah"
export const terbilangRupiah = (value: number): string => {
  if (!Number.isFinite(value) || value < 0) return "";
  let rest = Math.floor(value);
  if (rest === 0) return "nol rupiah";

  const groups: number[] = [];
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  if (groups.length > SCALE_WORDS.length) return "";

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const group = groups[i];
    if (!group) continue;
    if (i === 1 && group === 1) {
      parts.push("seribu");
    } else {
      parts.push(
        SCALE_WORDS[i] ? `${belowThousand(group)} ${SCALE_WORDS[i]}` : belowThousand(group)
      );
    }
  }
  return `${parts.join(" ")} rupiah`;
};

export const capitalize = (text: string): string =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

// Pesan error validasi nominal; "" berarti valid.
export const validateRupiah = (
  raw: string,
  options: { required?: boolean; max?: number | null; maxLabel?: string } = {}
): string => {
  const value = parseRupiah(raw);
  if (value === null) return options.required ? "Nominal wajib diisi." : "";
  if (value <= 0 && options.required) return "Nominal harus lebih besar dari 0.";
  if (options.max !== undefined && options.max !== null && value > options.max) {
    return `Nominal tidak boleh melebihi ${options.maxLabel ?? "batas yang tersedia"}.`;
  }
  return "";
};
