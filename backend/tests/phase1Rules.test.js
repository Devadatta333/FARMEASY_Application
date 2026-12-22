import test from "node:test";
import assert from "node:assert/strict";
import { isNonNegativeInteger, isPositiveInteger } from "../utils/quantity.js";
import {
  PAYMENT_METHODS,
  canAdminSetPaymentStatus,
  canCustomerClaimPayment,
  canTransitionOrderStatus,
  getNextOrderStatuses,
  initialPaymentStatusFor,
} from "../utils/orderRules.js";

test("positive integer quantities accept whole kilograms only", () => {
  for (const value of [1, 2, 5, "1", "12"]) {
    assert.equal(isPositiveInteger(value), true, `expected ${value} to be valid`);
  }
  for (const value of [0, -1, 1.5, "", "1.5", null, undefined, NaN]) {
    assert.equal(isPositiveInteger(value), false, `expected ${value} to be invalid`);
  }
});

test("inventory quantity allows zero but never fractions", () => {
  for (const value of [0, 1, 80, "0"]) {
    assert.equal(isNonNegativeInteger(value), true, `expected ${value} to be valid stock`);
  }
  for (const value of [-1, 1.5, "2.5", null]) {
    assert.equal(isNonNegativeInteger(value), false, `expected ${value} to be invalid stock`);
  }
});

test("fulfillment transitions are forward-only and cancellation stays separate", () => {
  assert.equal(canTransitionOrderStatus("Pending", "Confirmed"), true);
  assert.equal(canTransitionOrderStatus("Confirmed", "Processing"), true);
  assert.equal(canTransitionOrderStatus("Processing", "Shipped"), true);
  assert.equal(canTransitionOrderStatus("Shipped", "Delivered"), true);
  assert.equal(canTransitionOrderStatus("Delivered", "Pending"), false);
  assert.equal(canTransitionOrderStatus("Pending", "Delivered"), false);
  assert.equal(canTransitionOrderStatus("Pending", "Cancelled"), false);
  assert.deepEqual(getNextOrderStatuses("Delivered"), []);
});

test("demo payments never become genuine Paid at order creation", () => {
  assert.equal(initialPaymentStatusFor("COD"), "Pending");
  for (const method of PAYMENT_METHODS.filter((m) => m !== "COD")) {
    assert.equal(initialPaymentStatusFor(method), "DemoPaid");
  }
});

test("customer claims require admin verification before Paid", () => {
  assert.equal(canCustomerClaimPayment("Pending"), true);
  assert.equal(canCustomerClaimPayment("Failed"), true);
  assert.equal(canCustomerClaimPayment("DemoPaid"), false);
  assert.equal(canCustomerClaimPayment("Paid"), false);
  assert.equal(canAdminSetPaymentStatus("PaymentClaimed", "Paid"), true);
  assert.equal(canAdminSetPaymentStatus("DemoPaid", "Paid"), false);
  assert.equal(canAdminSetPaymentStatus("PaymentClaimed", "Failed"), true);
  assert.equal(canAdminSetPaymentStatus("Paid", "Failed"), false);
});
