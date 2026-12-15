import { apiUrl } from "./config";

export type PaymentOrder = {
  order_id: string;
  amount: number;
  currency: string;
  order_token: string;
};

export type CheckoutResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

async function postPayment<T>(path: string, body: object): Promise<T> {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "Payment service authentication failed. Please try again later."
        : "Payment could not be processed. Please try again.",
    );
  }
  return (await response.json()) as T;
}

export function createPaymentOrder(amount: number) {
  return postPayment<PaymentOrder>("/api/create-order", {
    amount,
    currency: "INR",
  });
}

export function verifyPayment(
  payment: CheckoutResponse,
  orderToken: string,
) {
  return postPayment<{ success: boolean }>("/api/verify-payment", {
    ...payment,
    order_token: orderToken,
  });
}
