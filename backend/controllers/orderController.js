import mongoose from "mongoose";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import User from "../models/User.js";
import { isNonNegativeInteger, isPositiveInteger } from "../utils/quantity.js";
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  canAdminSetPaymentStatus,
  canCustomerClaimPayment,
  canTransitionOrderStatus,
  initialPaymentStatusFor,
} from "../utils/orderRules.js";

const fail = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

const handleControllerError = (error, res, next) => {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  return next(error);
};

// @desc    Create a new customer order
// @route   POST /api/orders
// @access  Private (Consumer / User)
export const createOrder = async (req, res, next) => {
  let session;
  try {
    const { orderItems, shippingAddress, paymentMethod = "COD" } = req.body;

    if (!Array.isArray(orderItems) || orderItems.length === 0) {
      return res.status(400).json({ message: "No items in order" });
    }

    if (
      !shippingAddress ||
      !shippingAddress.fullName ||
      !shippingAddress.streetAddress ||
      !shippingAddress.city ||
      !shippingAddress.pincode
    ) {
      return res.status(400).json({ message: "Please provide a complete shipping address" });
    }

    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ message: "Please select a valid payment method" });
    }

    // Aggregate duplicate product lines so stock is deducted once per product.
    const requestedQuantities = new Map();
    for (const item of orderItems) {
      if (!isPositiveInteger(item.quantity)) {
        return res.status(400).json({
          message: "Each order item quantity must be a whole number greater than 0",
        });
      }
      const productId = item.product || item._id;
      if (!productId) {
        return res.status(400).json({ message: "Every order item must reference a product" });
      }
      const key = String(productId);
      requestedQuantities.set(key, (requestedQuantities.get(key) || 0) + Number(item.quantity));
    }

    session = await mongoose.startSession();

    const order = await session.withTransaction(async () => {
      const verifiedItems = [];
      const farmerIds = new Set();
      let calculatedSubtotal = 0;

      // Verify products from authoritative database values inside the transaction.
      for (const [productId, quantity] of requestedQuantities.entries()) {
        const product = await Product.findById(productId).session(session);
        if (!product) {
          fail(404, `Product for "${productId}" not found`);
        }
        if (!isNonNegativeInteger(product.quantity)) {
          fail(400, `Stored inventory for "${product.name}" is invalid`);
        }
        if (product.quantity < quantity) {
          fail(400, `Insufficient stock for "${product.name}". Available: ${product.quantity} ${product.unit || "kg"}`);
        }
        if (!product.farmer) {
          fail(400, `Product "${product.name}" has no assigned farmer`);
        }

        farmerIds.add(product.farmer.toString());
        calculatedSubtotal += product.price * quantity;

        const image =
          product.images && product.images.length > 0
            ? product.images[0].url || product.images[0]
            : "";

        verifiedItems.push({
          product,
          quantity,
          orderItemData: {
            product: product._id,
            name: product.name,
            price: product.price,
            quantity,
            unit: product.unit || "kg",
            image: typeof image === "string" ? image : "",
            farmer: product.farmer,
          },
        });
      }

      if (farmerIds.size > 1) {
        fail(400, "An order can only contain products from a single farmer");
      }

      // Atomic stock deduction: the guard prevents overselling under concurrency.
      for (const { product, quantity, orderItemData } of verifiedItems) {
        const updated = await Product.updateOne(
          { _id: product._id, quantity: { $gte: quantity } },
          { $inc: { quantity: -quantity } },
          { session }
        );
        if (updated.matchedCount !== 1) {
          fail(400, `Insufficient stock for "${orderItemData.name}". Please refresh and try again.`);
        }
      }

      // Save/update address on User model if the profile has no street address.
      if (req.user) {
        const currentUser = await User.findById(req.user._id).session(session);
        if (currentUser && (!currentUser.address || !currentUser.address.streetAddress)) {
          currentUser.address = {
            streetAddress: shippingAddress.streetAddress,
            city: shippingAddress.city,
            state: shippingAddress.state || "",
            pincode: shippingAddress.pincode,
          };
          if (!currentUser.location) {
            currentUser.location = `${shippingAddress.city}${shippingAddress.state ? ", " + shippingAddress.state : ""}`;
          }
          await currentUser.save({ session });
        }
      }

      // Tiered delivery fee: 0-299 => 60, 300-499 => 40, 500-999 => 20, 1000+ => FREE.
      let deliveryFee = 60;
      if (calculatedSubtotal >= 1000) {
        deliveryFee = 0;
      } else if (calculatedSubtotal >= 500) {
        deliveryFee = 20;
      } else if (calculatedSubtotal >= 300) {
        deliveryFee = 40;
      }

      const totalAmount = calculatedSubtotal + deliveryFee;
      const orderNumber = `FE-ORD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

      const createdOrders = await Order.create(
        [
          {
            orderNumber,
            user: req.user._id,
            orderItems: verifiedItems.map((v) => v.orderItemData),
            shippingAddress,
            paymentMethod,
            paymentStatus: initialPaymentStatusFor(paymentMethod),
            subtotal: calculatedSubtotal,
            deliveryFee,
            totalAmount,
            orderStatus: "Pending",
          },
        ],
        { session }
      );

      return createdOrders[0];
    });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully!",
      order,
    });
  } catch (error) {
    return handleControllerError(error, res, next);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

// @desc    Get logged in consumer's order history
// @route   GET /api/orders/my-orders
// @access  Private (Consumer)
export const getMyOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({ user: req.user._id })
      .populate("orderItems.farmer", "name email phone location avatar")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get orders containing produce listed by current farmer
// @route   GET /api/orders/farmer-orders
// @access  Private (Farmer)
export const getFarmerOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({ "orderItems.farmer": req.user._id })
      .populate("user", "name email phone location avatar")
      .sort({ createdAt: -1 });

    const farmerSpecificOrders = orders.map((order) => {
      const orderObj = order.toObject();
      orderObj.orderItems = orderObj.orderItems.filter(
        (item) => item.farmer && item.farmer.toString() === req.user._id.toString()
      );
      const farmerItemsTotal = orderObj.orderItems.reduce(
        (acc, it) => acc + it.price * it.quantity,
        0
      );
      orderObj.farmerTotalAmount = farmerItemsTotal;
      orderObj.totalAmount = farmerItemsTotal;
      return orderObj;
    });

    return res.status(200).json({
      success: true,
      count: farmerSpecificOrders.length,
      orders: farmerSpecificOrders,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all orders across system
// @route   GET /api/orders/admin
// @access  Private (Admin)
export const getAllOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({})
      .populate("user", "name email phone location")
      .populate("orderItems.farmer", "name email phone")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single order details by ID
// @route   GET /api/orders/:id
// @access  Private
export const getOrderById = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate("user", "name email phone location avatar")
      .populate("orderItems.farmer", "name email phone location avatar");

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const isBuyer = order.user._id.toString() === req.user._id.toString();
    const isFarmerInvolved = order.orderItems.some(
      (item) => item.farmer && item.farmer._id.toString() === req.user._id.toString()
    );
    const isAdmin = req.user.role === "admin";

    if (!isBuyer && !isFarmerInvolved && !isAdmin) {
      return res.status(403).json({ message: "Not authorized to view this order" });
    }

    return res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update fulfillment status (farmer-controlled, validated transitions)
// @route   PATCH /api/orders/:id/status
// @access  Private (Farmer involved or Admin)
export const updateOrderStatus = async (req, res, next) => {
  let session;
  try {
    const { orderStatus } = req.body;

    if (req.body.paymentStatus !== undefined) {
      return res.status(400).json({
        message: "Payment status must be changed through the payment verification endpoint",
      });
    }

    if (!ORDER_STATUSES.includes(orderStatus) || orderStatus === "Cancelled") {
      return res.status(400).json({
        message: "Invalid fulfillment status. Use the cancel endpoint to cancel an order.",
      });
    }

    session = await mongoose.startSession();

    const order = await session.withTransaction(async () => {
      const currentOrder = await Order.findById(req.params.id).session(session);
      if (!currentOrder) {
        fail(404, "Order not found");
      }

      const isFarmerInvolved = currentOrder.orderItems.some(
        (item) => item.farmer && item.farmer.toString() === req.user._id.toString()
      );
      const isAdmin = req.user.role === "admin";

      if (!isFarmerInvolved && !isAdmin) {
        fail(403, "Not authorized to update this order status");
      }

      if (!canTransitionOrderStatus(currentOrder.orderStatus, orderStatus)) {
        fail(400, `Cannot change order status from "${currentOrder.orderStatus}" to "${orderStatus}"`);
      }

      const update = { orderStatus };
      if (orderStatus === "Delivered") {
        update.deliveredAt = new Date();
      }

      const updatedOrder = await Order.findOneAndUpdate(
        { _id: currentOrder._id, orderStatus: currentOrder.orderStatus },
        { $set: update },
        { new: true, session }
      );

      if (!updatedOrder) {
        fail(409, "Order status changed concurrently. Refresh and try again.");
      }

      return updatedOrder;
    });

    return res.status(200).json({
      success: true,
      message: `Order status updated to "${order.orderStatus}"`,
      order,
    });
  } catch (error) {
    return handleControllerError(error, res, next);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

// @desc    Customer submits a manual real-payment claim (never marks Paid)
// @route   PATCH /api/orders/:id/payment-claim
// @access  Private (Buyer only)
export const claimPayment = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to submit a payment claim for this order" });
    }

    if (!canCustomerClaimPayment(order.paymentStatus)) {
      return res.status(400).json({
        message: `A payment claim cannot be submitted while payment status is "${order.paymentStatus}"`,
      });
    }

    order.paymentStatus = "PaymentClaimed";
    order.paymentClaimedAt = new Date();
    order.paymentClaimNote = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 500) : "";
    await order.save();

    return res.status(200).json({
      success: true,
      message: "Payment claim submitted for admin verification",
      order,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Admin records verified real payment outcome
// @route   PATCH /api/orders/:id/payment
// @access  Private (Admin only)
export const verifyPayment = async (req, res, next) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Only an admin can verify payments" });
    }

    const { paymentStatus, note } = req.body;
    if (paymentStatus !== "Paid" && paymentStatus !== "Failed") {
      return res.status(400).json({ message: "Invalid payment status" });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const currentStatus = order.paymentStatus;
    if (!canAdminSetPaymentStatus(currentStatus, paymentStatus)) {
      return res.status(400).json({
        message: `Cannot change payment status from "${currentStatus}" to "${paymentStatus}"`,
      });
    }

    order.paymentStatus = paymentStatus;
    order.paymentVerifiedAt = new Date();
    order.paymentVerifiedBy = req.user._id;
    order.paymentVerificationNote = typeof note === "string" ? note.trim().slice(0, 500) : "";
    await order.save();

    return res.status(200).json({
      success: true,
      message: `Payment status updated to "${paymentStatus}" after admin verification`,
      order,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel an order and restore inventory transaction-safely
// @route   PATCH /api/orders/:id/cancel
// @access  Private (Buyer, involved farmer, or Admin)
export const cancelOrder = async (req, res, next) => {
  let session;
  try {
    const { reason } = req.body;
    session = await mongoose.startSession();

    const cancelledOrder = await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);
      if (!order) {
        fail(404, "Order not found");
      }

      const isBuyer = order.user.toString() === req.user._id.toString();
      const isFarmerInvolved = order.orderItems.some(
        (item) => item.farmer && item.farmer.toString() === req.user._id.toString()
      );
      const isAdmin = req.user.role === "admin";

      if (!isBuyer && !isFarmerInvolved && !isAdmin) {
        fail(403, "Not authorized to cancel this order");
      }

      if (order.orderStatus === "Delivered") {
        fail(400, "Cannot cancel an order that has already been delivered");
      }

      if (order.orderStatus === "Cancelled") {
        fail(400, "Order is already cancelled");
      }

      const updatedOrder = await Order.findOneAndUpdate(
        { _id: order._id, orderStatus: { $nin: ["Delivered", "Cancelled"] } },
        {
          $set: {
            orderStatus: "Cancelled",
            cancelledAt: new Date(),
            cancellationReason: reason || "Cancelled by user",
          },
        },
        { new: true, session }
      );

      if (!updatedOrder) {
        fail(409, "Order status changed concurrently. Refresh and try again.");
      }

      for (const item of updatedOrder.orderItems) {
        if (!isPositiveInteger(item.quantity)) {
          fail(400, "Stored order item quantity is invalid; inventory was not restored");
        }
        await Product.updateOne(
          { _id: item.product },
          { $inc: { quantity: item.quantity } },
          { session }
        );
      }

      return updatedOrder;
    });

    return res.status(200).json({
      success: true,
      message: "Order cancelled successfully and product inventory restored",
      order: cancelledOrder,
    });
  } catch (error) {
    return handleControllerError(error, res, next);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};
