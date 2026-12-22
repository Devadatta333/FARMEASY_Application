// Authoritative fulfillment and payment rules for FarmEasy Phase 1.

export const ORDER_STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
];

// Fulfillment is controlled manually by the farmer (or admin). Cancellation is
// handled by the dedicated cancel endpoint so inventory restoration stays in
// the same transaction.
const FULFILLMENT_TRANSITIONS = {
  Pending: ["Confirmed"],
  Confirmed: ["Processing"],
  Processing: ["Shipped"],
  Shipped: ["Delivered"],
  Delivered: [],
  Cancelled: [],
};

export const canTransitionOrderStatus = (from, to) => {
  const allowed = FULFILLMENT_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
};

export const getNextOrderStatuses = (from) => [...(FULFILLMENT_TRANSITIONS[from] || [])];

// Payment status is independent of fulfillment status. "Paid" is reserved for
// admin-confirmed real receipt; demo flows never produce it.
export const PAYMENT_STATUSES = [
  "Pending",
  "DemoPaid",
  "PaymentClaimed",
  "Paid",
  "Failed",
];

export const PAYMENT_METHODS = ["COD", "Card", "UPI", "NetBanking"];

export const DEMO_PAYMENT_METHODS = ["Card", "UPI", "NetBanking"];

export const initialPaymentStatusFor = (paymentMethod) =>
  DEMO_PAYMENT_METHODS.includes(paymentMethod) ? "DemoPaid" : "Pending";

export const canCustomerClaimPayment = (status) =>
  status === "Pending" || status === "Failed";

// "Paid" represents independently verified real receipt, so it requires a
// customer claim first. Demo/simulated states never become genuine "Paid".
export const canAdminSetPaymentStatus = (status, next) => {
  if (next === "Paid") return status === "PaymentClaimed";
  if (next === "Failed") return status !== "Paid";
  return false;
};
