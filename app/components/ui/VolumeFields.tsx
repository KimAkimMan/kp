"use client";

import React from "react";
import { Input, Select } from "./Input";
import {
  LAINNYA_UNIT,
  VOLUME_UNITS,
  VolumeDimension,
  VolumeFormState,
  buildVolumeFormula,
  formatVolume,
  getVolumeUnit,
  hasDimensions,
  isKnownVolumeUnit,
  resolveVolumeState,
  volumeStateToDimensions,
} from "../../utils/volume";

const DIMENSION_LABEL: Record<VolumeDimension, string> = {
  panjang: "Panjang (m)",
  lebar: "Lebar (m)",
  tinggi: "Tinggi / Kedalaman (m)",
};

interface VolumeFieldsProps {
  value: VolumeFormState;
  onChange: (next: VolumeFormState) => void;
  targetLabel?: string;
  error?: string;
  // Mode baca-saja: dipakai saat nilai berasal dari survei (tidak boleh diubah operator).
  readOnly?: boolean;
}

export const ReadonlyValue: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-[#E0EBF2] bg-[#F6F9FB] px-3 py-2">
    <p className="text-[10px] font-bold text-[#35536F] uppercase tracking-wider">{label}</p>
    <p className="text-sm font-semibold text-[#1E4E8C]">{value}</p>
  </div>
);

// Satuan + dimensi + hasil target. Dipakai di semua form yang punya target volume.
export const VolumeFields: React.FC<VolumeFieldsProps> = ({
  value,
  onChange,
  targetLabel = "Target Volume",
  error,
  readOnly = false,
}) => {
  const selectValue = isKnownVolumeUnit(value.satuan) ? value.satuan : LAINNYA_UNIT;
  const dimensional = hasDimensions(value.satuan);
  const unit = getVolumeUnit(value.satuan);
  const volume = resolveVolumeState(value);
  const formula = dimensional
    ? buildVolumeFormula(value.satuan, volumeStateToDimensions(value), volume)
    : "";

  const update = (patch: Partial<VolumeFormState>) => onChange({ ...value, ...patch });

  if (readOnly) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <ReadonlyValue label="Satuan" value={unit?.label ?? value.satuan} />
          {dimensional &&
            unit?.dimensions.map((dim) => (
              <ReadonlyValue
                key={dim}
                label={DIMENSION_LABEL[dim]}
                value={value[dim] || "-"}
              />
            ))}
        </div>
        <ReadonlyValue
          label={`${targetLabel}${dimensional ? " (dihitung otomatis)" : ""}`}
          value={
            dimensional
              ? volume !== null
                ? formatVolume(volume, value.satuan)
                : "Belum lengkap"
              : value.manual || "-"
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          label="Satuan"
          value={selectValue}
          onChange={(e) =>
            update({ satuan: e.target.value === LAINNYA_UNIT ? "" : e.target.value })
          }
        >
          {VOLUME_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </Select>
        {selectValue === LAINNYA_UNIT && (
          <Input
            label="Nama Satuan"
            placeholder="mis. bidang, set, lembar"
            value={value.satuan}
            onChange={(e) => update({ satuan: e.target.value })}
          />
        )}
      </div>

      {dimensional && unit && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {unit.dimensions.map((dim) => (
            <Input
              key={dim}
              type="number"
              step="any"
              min="0"
              label={DIMENSION_LABEL[dim]}
              value={value[dim]}
              onChange={(e) => update({ [dim]: e.target.value })}
            />
          ))}
        </div>
      )}

      {dimensional ? (
        <div className="rounded-xl border border-[#CCD9E4] bg-[#F4F8FB] px-3 py-2">
          <p className="text-[10px] font-bold text-[#35536F] uppercase tracking-wider">
            {targetLabel} (dihitung otomatis)
          </p>
          <p className="text-sm font-bold text-[#1E4E8C]">
            {volume !== null ? formatVolume(volume, value.satuan) : "Lengkapi dimensi"}
          </p>
          {formula && <p className="text-[10px] text-[#65778B]">{formula}</p>}
        </div>
      ) : (
        <Input
          type="number"
          step="any"
          min="0"
          label={`${targetLabel} (jumlah)`}
          placeholder="Contoh: 12"
          value={value.manual}
          onChange={(e) => update({ manual: e.target.value })}
          error={error}
        />
      )}
      {dimensional && error && (
        <p className="text-[10px] text-[#BD493B] font-semibold leading-tight">{error}</p>
      )}
    </div>
  );
};

export default VolumeFields;
