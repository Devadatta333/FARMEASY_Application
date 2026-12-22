// FarmEasy quantities are whole-number kilograms. Product inventory may be 0
// (out of stock), but cart and order item quantities must be at least 1.

const integerFrom = (value) => {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
};

export const isNonNegativeInteger = (value) => {
  const parsed = integerFrom(value);
  return parsed !== null && parsed >= 0;
};

export const isPositiveInteger = (value) => {
  const parsed = integerFrom(value);
  return parsed !== null && parsed > 0;
};

export const toNonNegativeInteger = (value, fallback = 0) => {
  const parsed = integerFrom(value);
  return parsed !== null && parsed >= 0 ? parsed : fallback;
};

export const toPositiveInteger = (value, fallback = 1) => {
  const parsed = integerFrom(value);
  return parsed !== null && parsed > 0 ? parsed : fallback;
};
